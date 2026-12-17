import { openBox, fetchBytes, fileExt } from './crypto.js';
import { safePh } from './util.js';

// Decrypted images are kept as blob: URLs while the page is open.
const cache = new Map();
let KEY = null;
export const setMediaKey = (k) => { KEY = k; };

export function mediaURL(id) {
  if (!/^[0-9a-f]{8,32}$/.test(id || '')) return Promise.reject(new Error('id'));
  let p = cache.get(id);
  if (!p) {
    p = fetchBytes(`media/${id}.${fileExt('bin')}`)
      .then((buf) => openBox(KEY, buf))
      .then((plain) => URL.createObjectURL(new Blob([plain], { type: 'image/jpeg' })));
    p.catch(() => cache.delete(id));
    cache.set(id, p);
  }
  return p;
}

// Fill a <figure>/<div> that holds `.ph` + <img>: blurred preview first, real photo fades in.
export function paint(box, photo, { thumb = false } = {}) {
  if (!box || !photo) return;
  const ph = box.querySelector('.ph');
  const img = box.querySelector('img');
  const prev = safePh(photo.ph);
  if (ph && prev) ph.style.backgroundImage = `url("${prev}")`;
  mediaURL(thumb ? photo.t : photo.id)
    .then((url) => {
      img.src = url;
      return img.decode ? img.decode().catch(() => {}) : null;
    })
    .then(() => img.classList.add('in'))
    .catch(() => box.classList.add('err'));
}

export function preload(photo, thumb = false) {
  if (photo) mediaURL(thumb ? photo.t : photo.id).catch(() => {});
}
