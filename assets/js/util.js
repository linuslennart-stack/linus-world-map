export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// only accept tiny inline JPEG previews from the manifest
export const safePh = (ph) => (typeof ph === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(ph) ? ph : '');

// ---------- dates (date-only strings are parsed as local dates)
const pd = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const fDM = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long' });
const fDMY = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
const fMY = new Intl.DateTimeFormat('de-DE', { month: 'long', year: 'numeric' });

export const fmtDate = (s) => (s ? fDMY.format(pd(s)) : '');
export const fmtMonth = (s) => (s ? fMY.format(pd(s)) : '');
export function fmtRange(a, b) {
  if (!a) return '';
  if (!b || a === b) return fmtDate(a);
  const A = pd(a), B = pd(b);
  if (A.getFullYear() === B.getFullYear()) {
    if (A.getMonth() === B.getMonth()) return `${A.getDate()}.–${fDMY.format(B)}`;
    return `${fDM.format(A)} – ${fDMY.format(B)}`;
  }
  return `${fDMY.format(A)} – ${fDMY.format(B)}`;
}
export const days = (a, b) => (a && b ? Math.round((pd(b) - pd(a)) / 864e5) + 1 : 1);

let regionNames = null;
export function countryName(cc) {
  if (!cc) return '';
  try {
    regionNames ??= new Intl.DisplayNames(['de'], { type: 'region' });
    return regionNames.of(String(cc).toUpperCase()) || cc;
  } catch { return cc; }
}

// ---------- geo
export function haversine(a, b) {
  const r = Math.PI / 180;
  const dLat = (b[0] - a[0]) * r, dLon = (b[1] - a[1]) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(x)));
}
export const stopsOf = (trip) => (trip.stops || []).filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon));
export function tripKm(trip) {
  const s = stopsOf(trip);
  let km = 0;
  for (let i = 1; i < s.length; i++) km += haversine([s[i - 1].lat, s[i - 1].lon], [s[i].lat, s[i].lon]);
  return km;
}
export function tripCenter(trip) {
  const all = stopsOf(trip);
  if (!all.length) return null;
  // Anreise/Rückreise (travel: true) zählt nicht zum Reiseziel, sonst landet der Pin z.B. im Atlantik
  const core = all.filter((p) => !p.travel);
  const s = core.length ? core : all;
  // average of unit vectors -> robust across the antimeridian
  let x = 0, y = 0, z = 0;
  const r = Math.PI / 180;
  for (const p of s) {
    x += Math.cos(p.lat * r) * Math.cos(p.lon * r);
    y += Math.cos(p.lat * r) * Math.sin(p.lon * r);
    z += Math.sin(p.lat * r);
  }
  return { lat: Math.atan2(z, Math.hypot(x, y)) / r, lon: Math.atan2(y, x) / r };
}
export const photoCount = (trip) => (trip.stops || []).reduce((n, s) => n + (s.photos?.length || 0), 0);
export const nf = new Intl.NumberFormat('de-DE');
export const plural = (n, one, many) => `${nf.format(n)} ${n === 1 ? one : many}`;
