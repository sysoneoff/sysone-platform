/* Only immutable shell resources enter this cache. Account, payment, product and Studio API requests always reach their service. */
importScripts('./shell-hashes.js');
const cacheName = 'sysone-shell-' + self.SHELL_VERSION;
const allowed = new Map(
  Object.entries(self.SHELL_FILES).map(([key, value]) => [
    new URL(key, self.location.href).pathname,
    value,
  ]),
);
async function verified(url, expected) {
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),12000);
  try {
  const r = await fetch(url, { cache: 'reload', credentials: 'omit', signal:controller.signal });
  if (!r.ok) throw Error('Shell asset unavailable');
  const check = Array.from(
    new Uint8Array(
      await crypto.subtle.digest('SHA-256', await r.clone().arrayBuffer()),
    ),
    (v) => v.toString(16).padStart(2, '0'),
  ).join('');
  if (check !== expected) throw Error('Asset integrity mismatch');
  // Static hosts may canonicalize index.html to its directory. Cache the verified document itself.
  return r.redirected
    ? new Response(r.body, { status: r.status, headers: r.headers })
    : r;
  }finally{clearTimeout(timeout);}
}
self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      const entries=[...allowed];
      try{
        for(let i=0;i<entries.length;i+=3){
          const batch=await Promise.allSettled(entries.slice(i,i+3).map(async ([path,sha])=>cache.put(path,await verified(path,sha))));
          if(batch.some(x=>x.status==='rejected'))throw Error('Shell precache verification failed');
        }
      }catch(error){await caches.delete(cacheName);throw error;}
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith('sysone-shell-') && name !== cacheName)
          await caches.delete(name);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  const directory = new URL('./', self.location.href).pathname;
  const path =
    url.pathname === directory ? directory + 'index.html' : url.pathname;
  if (
    e.request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    !allowed.has(path)
  )
    return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(cacheName);
      return (
        (await cache.match(path)) || (await verified(path, allowed.get(path)))
      );
    })(),
  );
});
