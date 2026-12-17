// AES-GCM (128 bit). File layout: "LWM1" | 12-byte IV | ciphertext+tag, "LWM1" is also the AAD.
const MAGIC = new Uint8Array([0x4c, 0x57, 0x4d, 0x31]);

// The site normally stores binary files (.bin/.enc). A host that only serves text
// can get base64 copies instead: <meta name="lwm-store" content="b64"> switches to .txt.
export const B64 = typeof document !== 'undefined' && document.querySelector('meta[name="lwm-store"]')?.content === 'b64';
export const fileExt = (binExt) => (B64 ? 'txt' : binExt);

export async function fetchBytes(url, init) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error('fetch ' + res.status);
  if (!url.endsWith('.txt')) return res.arrayBuffer();
  const bin = atob((await res.text()).trim());
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

export const isKey = (hex) => typeof hex === 'string' && /^[0-9a-f]{32}$/.test(hex);

export function importKey(hex) {
  const raw = new Uint8Array(hex.match(/../g).map((h) => parseInt(h, 16)));
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['decrypt']);
}

export async function openBox(key, buffer) {
  const b = new Uint8Array(buffer);
  for (let i = 0; i < 4; i++) if (b[i] !== MAGIC[i]) throw new Error('format');
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(4, 16), additionalData: MAGIC }, key, b.subarray(16));
}

export async function openJSON(key, url) {
  const plain = await openBox(key, await fetchBytes(url, { cache: 'no-cache' }));
  return JSON.parse(new TextDecoder().decode(plain));
}
