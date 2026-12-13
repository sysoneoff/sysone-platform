const bytes64 = bytes => btoa(String.fromCharCode(...bytes));
const validItems = items => Array.isArray(items) && items.length >= 2 && items.length <= 20 &&
  items.every(x => /^[a-f0-9-]{16,64}$/i.test(x?.codeId || '') &&
    /^[A-F0-9]{4}(?:-[A-F0-9]{4}){7}$/.test(x?.code || ''));

// Encrypt only the one-time issuance response. Neither passphrase nor plaintext leaves this browser.
export async function encryptKeyExport(items, passphrase) {
  if (!validItems(items))
    throw Error('Kodlar eksport uchun yaroqsiz.');
  if (typeof passphrase !== 'string' || passphrase.length < 16 || passphrase.length > 256)
    throw Error('Kamida 16 belgili maxfiy ibora kiriting.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const encoder = new TextEncoder();
  const material = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:310000,hash:'SHA-256'},
    material,{name:'AES-GCM',length:256},false,['encrypt']);
  const plain = encoder.encode(JSON.stringify({schema:1,created:new Date().toISOString(),items}));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce},key,plain));
  plain.fill(0);
  return {schema:1,kdf:'PBKDF2-SHA256',iterations:310000,cipher:'AES-256-GCM',
    salt:bytes64(salt),nonce:bytes64(nonce),data:bytes64(encrypted)};
}

export async function decryptKeyExport(text, passphrase) {
  if (typeof text !== 'string' || text.length > 32768 || typeof passphrase !== 'string')
    throw Error('Arxiv yaroqsiz.');
  let file;
  try { file=JSON.parse(text); } catch { throw Error('Arxiv yaroqsiz.'); }
  if (file?.schema !== 1 || file.kdf !== 'PBKDF2-SHA256' || file.iterations !== 310000 ||
      file.cipher !== 'AES-256-GCM' || ![file.salt,file.nonce,file.data].every(x=>typeof x==='string' && /^[A-Za-z0-9+/]+={0,2}$/.test(x)))
    throw Error('Arxiv yaroqsiz.');
  const decode = value => Uint8Array.from(atob(value),c=>c.charCodeAt(0));
  let salt,nonce,data;
  try { salt=decode(file.salt);nonce=decode(file.nonce);data=decode(file.data); }
  catch { throw Error('Arxiv yaroqsiz.'); }
  if (salt.length !== 16 || nonce.length !== 12 || data.length < 16 || data.length > 16000)
    throw Error('Arxiv yaroqsiz.');
  const material = await crypto.subtle.importKey('raw',new TextEncoder().encode(passphrase),'PBKDF2',false,['deriveKey']);
  const key = await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:310000,hash:'SHA-256'},
    material,{name:'AES-GCM',length:256},false,['decrypt']);
  let plain;
  try { plain=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:nonce},key,data)); }
  catch { throw Error('Maxfiy ibora xato yoki arxiv o‘zgargan.'); }
  try {
    const decoded=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(plain));
    if (decoded?.schema !== 1 || !validItems(decoded.items)) throw Error();
    return decoded.items;
  } catch { throw Error('Arxiv ichidagi kodlar yaroqsiz.'); }
  finally { plain.fill(0); }
}

export function downloadKeyExport(exported, product) {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(product)) throw Error('Mahsulot ID yaroqsiz.');
  const blob = new Blob([JSON.stringify(exported)+'\n'],{type:'application/json'});
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'sysone-keys-'+product+'-'+new Date().toISOString().slice(0,10)+'.encrypted.json';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
