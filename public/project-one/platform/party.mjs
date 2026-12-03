import {
  api,
  el,
  btn,
  list,
  item,
  form,
  sheet,
  close,
  notify,
  uid,
  state,
} from './ui.mjs';
export async function rooms() {
  const d = await api('parties');
  const rows = [
    ...d.items.map((r) =>
      item(r.name, 'Guruh', [btn('Xonani ochish', () => room(r))]),
    ),
    ...d.invitations.map((i) =>
      item(i.name, 'Taklif', [
        btn('Taklifni qabul qilish', async () => {
          await api('parties/join', { party: i.party, invitation: i.id });
          await rooms();
        }),
      ]),
    ),
  ];
  if (d.enabled)
    rows.unshift(
      btn('Guruh yaratish', () =>
        sheet(
          'Yangi guruh',
          form([['name', 'Guruh nomi']], 'Yaratish', async (v) => {
            const r = await api('parties/create', v);
            await room({ ...r, name: v.name, leader: state.me.profile.id });
          }),
        ),
      ),
    );
  sheet('Guruhlar', list(rows.length ? rows : el('p', {}, 'Guruhlar yo‘q.')));
}
async function room(r) {
  const party = r.id,
    me = state.me.profile.id,
    people = el('div', { class: 'list' }),
    messages = el('div', { class: 'list' }),
    audio = el('div', {}),
    status = el('p', { role: 'status' }),
    peers = new Map();
  let stream,
    cursor = 0,
    ended = false,
    busy = false,
    lastRenew = 0,
    version = '';
  const send = (peer, kind, value) =>
    api('parties/signal', {
      party,
      peer,
      kind,
      payload: JSON.stringify(value),
    });
  async function disconnect() {
    const was = !!stream;
    if (stream)
      for (const track of stream.getTracks()) {
        track.onended = null;
        track.stop();
      }
    stream = null;
    for (const p of peers.values()) {
      p.pc.close();
      p.sound.remove();
    }
    peers.clear();
    if (was)
      await api('parties/voice', { party, enabled: false }).catch(() => {});
    voice.textContent = 'Mikrofonni yoqish';
  }
  async function connection(id) {
    if (peers.has(id)) return peers.get(id);
    const pc = new RTCPeerConnection({ iceServers: [] }),
      sound = el('audio', { autoplay: true }),
      p = { pc, sound, ice: [] };
    peers.set(id, p);
    audio.append(sound);
    for (const t of stream.getAudioTracks()) pc.addTrack(t, stream);
    pc.onicecandidate = (e) => {
      if (e.candidate && !ended)
        send(id, 'ice', e.candidate.toJSON()).catch(() => {});
    };
    pc.ontrack = (e) => {
      sound.srcObject = e.streams[0] || new MediaStream([e.track]);
      sound.play().catch(() => {
        status.textContent = 'Ovozni tinglash uchun xonaga qayta kiring.';
      });
    };
    pc.onconnectionstatechange = () => {
      status.textContent = 'Ovoz · ' + pc.connectionState;
    };
    return p;
  }
  async function refresh() {
    if (ended || busy) return;
    busy = true;
    try {
      if (stream && Date.now() - lastRenew > 15000) {
        await api('parties/voice', { party, enabled: true });
        lastRenew = Date.now();
      }
      const d = await api(
        'parties/room?party=' + encodeURIComponent(party) + '&after=' + cursor,
      );
      if (ended) return;
      const next = JSON.stringify([d.members, d.messages]);
      if (version !== next) {
        version = next;
        people.replaceChildren(
          ...d.members.map((m) =>
            item(m.name, m.voice ? 'Mikrofon yoqilgan' : 'Guruh a’zosi'),
          ),
        );
        messages.replaceChildren(
          ...d.messages.map((m) =>
            item(
              d.members.find((x) => x.user_id === m.author)?.name || 'A’zo',
              m.body,
            ),
          ),
        );
      }
      for (const [id, p] of peers)
        if (!d.members.some((m) => m.user_id === id && m.voice)) {
          p.pc.close();
          p.sound.remove();
          peers.delete(id);
        }
      if (stream) {
        for (const m of d.members)
          if (
            m.voice &&
            m.user_id !== me &&
            me < m.user_id &&
            !peers.has(m.user_id)
          ) {
            const p = await connection(m.user_id);
            await p.pc.setLocalDescription(await p.pc.createOffer());
            await send(m.user_id, 'offer', p.pc.localDescription.toJSON());
          }
        for (const sig of d.signals) {
          cursor = sig.seq;
          if (!d.members.some((x) => x.user_id === sig.sender && x.voice))
            continue;
          const p = await connection(sig.sender),
            value = JSON.parse(sig.payload);
          if (sig.kind === 'ice') {
            if (p.pc.remoteDescription) await p.pc.addIceCandidate(value);
            else p.ice.push(value);
          } else {
            await p.pc.setRemoteDescription(value);
            for (const ice of p.ice) await p.pc.addIceCandidate(ice);
            p.ice = [];
            if (sig.kind === 'offer') {
              await p.pc.setLocalDescription(await p.pc.createAnswer());
              await send(sig.sender, 'answer', p.pc.localDescription.toJSON());
            }
          }
        }
      } else if (d.signals.length) cursor = d.signals.at(-1).seq;
    } catch (e) {
      if (!ended) {
        status.textContent = e.message;
        await disconnect();
      }
    } finally {
      busy = false;
    }
  }
  const voice = btn('Mikrofonni yoqish', async () => {
    if (stream) {
      await disconnect();
      await refresh();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia)
      throw Error('Mikrofon uchun himoyalangan ulanish kerak.');
    const got = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: false,
    });
    if (ended) {
      got.getTracks().forEach((t) => t.stop());
      return;
    }
    stream = got;
    for (const t of stream.getTracks()) t.onended = () => disconnect();
    try {
      await api('parties/voice', { party, enabled: true });
      lastRenew = Date.now();
      voice.textContent = 'Mikrofonni o‘chirish';
      await refresh();
    } catch (e) {
      await disconnect();
      throw e;
    }
  });
  const actions = [voice];
  if (r.leader === me) {
    const f = await api('friends');
    for (const other of f.items.filter((x) => x.state === 'accepted'))
      actions.push(
        btn(other.name + 'ni taklif qilish', async () => {
          await api('parties/invite', { party, user: other.id });
          notify('Taklif yuborildi.');
        }),
      );
  }
  actions.push(
    btn('Guruhdan chiqish', async () => {
      await api('parties/leave', { party });
      close();
    }),
  );
  sheet(
    r.name,
    list(
      people,
      el('div', { class: 'actions' }, actions),
      status,
      messages,
      form([['body', 'Guruhga xabar']], 'Yuborish', async (v) => {
        await api('parties/room', { party, key: uid(), ...v });
        await refresh();
      }),
      audio,
    ),
  );
  const timer = setInterval(refresh, 1200);
  document.querySelector('#sheet').addEventListener(
    'close',
    () => {
      ended = true;
      clearInterval(timer);
      disconnect();
    },
    { once: true },
  );
  await refresh();
}
