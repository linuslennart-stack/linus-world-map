import { $, esc, clamp, sleep, reduceMotion, fmtRange, fmtDate, countryName, tripCenter, tripKm, photoCount, haversine, stopsOf, plural, nf } from './util.js';
import { isKey, importKey, openJSON, fileExt } from './crypto.js';
import { setMediaKey, paint } from './media.js';
import { icon, pinSolid } from './icons.js';
import { Board } from './board.js';
import { Globe } from './globe.js';
import { TripView } from './tripmap.js';
import { Story } from './story.js';

const KEY_SESSION = 'lwm.key';
const KEY_KEEP = 'lwm.key.keep';
const store = {
  get(k, local = false) { try { return (local ? localStorage : sessionStorage).getItem(k); } catch { return null; } },
  set(k, v, local = false) { try { (local ? localStorage : sessionStorage).setItem(k, v); } catch { /* private mode */ } },
  del(k, local = false) { try { (local ? localStorage : sessionStorage).removeItem(k); } catch { /* ignore */ } },
};

const state = { hex: null, m: null, trips: [], ready: false };
const app = $('#app');

// ------------------------------------------------------------------ key in the URL
// #p5-<32 hex>  -> pin 5 was scanned       #k-<32 hex> -> home link
function parseKeyHash(h) {
  const s = String(h || '').replace(/^#/, '');
  let m = s.match(/^p(\d{1,3})-([0-9a-f]{32})$/);
  if (m) return { pin: +m[1], hex: m[2] };
  m = s.match(/^k-([0-9a-f]{32})$/);
  return m ? { hex: m[1] } : null;
}

// ------------------------------------------------------------------ UI parts
const board = new Board($('#board'), ['LINUS', 'WORLD MAP']);
const globe = new Globe($('#globe'), {
  onPick: (t) => go('t-' + t.id),
  onHover: (t, x, y) => {
    const tip = $('#globe-tip');
    if (!t) { tip.hidden = true; return; }
    tip.innerHTML = `<b>${esc(t.title)}</b><span>${esc(countryName(t.country))} · ${esc(fmtRange(t.start, t.end))}</span>`;
    tip.style.left = x + 'px';
    tip.style.top = y + 'px';
    tip.hidden = false;
  },
});
const tripView = new TripView($('#trip'), {
  onOpenStop: (trip, n) => go(`s-${trip.id}-${n}`),
  onBack: () => goBack('home'),
});
const story = new Story($('#story'), {
  onClose: () => goBack('t-' + story.trip.id),
  onGo: (trip, n) => {
    if (n < 1) return;
    if (n > trip.stops.length) { goBack('t-' + trip.id); setTimeout(() => tripView.select(0, { force: true }), 80); return; }
    go(`s-${trip.id}-${n}`, { replace: true });
  },
});

// ------------------------------------------------------------------ navigation
// Routes live in the URL hash (#home, #pins, #t-<trip>, #s-<trip>-<n>). The app routes itself
// on every change and also listens for back/forward, so it works even where history is limited.
const nav = { stack: [], replacing: false, current: null, history: true };
function go(route, { replace = false } = {}) {
  nav.replacing = replace;
  try {
    if (replace) history.replaceState(null, '', '#' + route);
    else history.pushState(null, '', '#' + route);
  } catch { nav.history = false; }
  handleRoute(route);
}
function goBack(parent) {
  const st = nav.stack;
  if (nav.history && st.length > 1 && st[st.length - 2] === parent) history.back();
  else go(parent, { replace: true });
}
function track(r) {
  const st = nav.stack;
  if (nav.replacing) { st[st.length ? st.length - 1 : 0] = r; nav.replacing = false; return; }
  if (st.length > 1 && st[st.length - 2] === r) st.pop();
  else if (st[st.length - 1] !== r) st.push(r);
}
const byId = (id) => state.trips.find((t) => t.id === id);
function setHashQuiet(route) {
  try { history.replaceState(null, '', '#' + route); } catch { nav.history = false; }
}

async function handleRoute(routeArg) {
  const raw = routeArg ?? location.hash.slice(1);
  const k = parseKeyHash(raw);
  if (k) { await useLink(k); return; }
  if (!state.m) return;
  const r = raw || 'home';
  if (routeArg === undefined && r === nav.current) return;   // browser event for the view we already show
  nav.current = r;
  track(r);
  let m;
  if ((m = r.match(/^s-([a-z0-9-]+)-(\d+)$/))) {
    const t = byId(m[1]);
    if (!t || !t.stops?.length) return go('home', { replace: true });
    const n = clamp(+m[2], 1, t.stops.length);
    enterTrip(t);
    story.open(t, n);
    tripView.setStoryOpen(true);
    await tripView.show(t, n);
  } else if ((m = r.match(/^t-([a-z0-9-]+)$/))) {
    const t = byId(m[1]);
    if (!t) return go('home', { replace: true });
    const keep = story.isOpen && story.trip?.id === t.id ? story.n : (tripView.trip?.id === t.id ? tripView.cur : 0);
    story.close();
    tripView.setStoryOpen(false);
    enterTrip(t);
    await tripView.show(t, Math.max(0, keep));
  } else {
    story.close();
    leaveTrip();
    if (r === 'pins') openPins(); else closePins();
  }
}

function enterTrip(t) {
  closePins();
  globe.pause();
  document.title = `${t.title} · Linus World Map`;
}
function leaveTrip() {
  tripView.hide();
  globe.resume();
  document.title = 'Linus World Map';
}

// ------------------------------------------------------------------ unlocking
async function unlock(hex) {
  const key = await importKey(hex);
  const m = await openJSON(key, `data/manifest.${fileExt('enc')}`);
  setMediaKey(key);
  state.hex = hex;
  state.m = m;
  state.trips = (Array.isArray(m.trips) ? m.trips : [])
    .filter((t) => /^[a-z0-9][a-z0-9-]*$/.test(t.id || ''))
    .map((t) => ({ ...t, stops: Array.isArray(t.stops) ? t.stops : [], center: tripCenter(t) }));
}

async function useLink({ hex, pin }) {
  if (hex !== state.hex) {
    try {
      await unlock(hex);
    } catch {
      setHashQuiet('home');
      if (!state.m) showLocked('bad'); else toast('Dieser Pin-Link passt nicht mehr.');
      return;
    }
    store.set(KEY_SESSION, hex);
    if (store.get(KEY_KEEP, true)) store.set(KEY_KEEP, hex, true);
    renderHome();
  }
  const trip = pin ? state.trips.find((t) => t.pin === pin) : null;
  const route = trip ? 't-' + trip.id : 'home';
  nav.stack = [];
  setHashQuiet(route);
  if (trip) {
    tripView.holdUntil = performance.now() + (reduceMotion() ? 0 : 1500);
    const intro = playIntro(trip, pin);
    handleRoute(route);
    await intro;
  } else {
    handleRoute(route);
    if (pin) toast(`Pin ${pin} ist noch frei – hier kommt bald eine Reise hin.`, 3600);
  }
}

// ------------------------------------------------------------------ home
function showLocked(reason) {
  state.m = null; state.trips = []; state.hex = null;
  app.classList.remove('is-booting');
  $('#lock').hidden = false;
  $('#lock').classList.toggle('bad', reason === 'bad');
  $('#lock-icon').innerHTML = icon.lock;
  if (reason === 'bad') {
    $('#lock-title').textContent = 'Dieser Link passt nicht.';
    $('#lock-text').textContent = 'Vielleicht wurde der Schlüssel geändert. Scanne einfach noch einmal einen Pin an Linus’ Weltkarte.';
  }
  $('#trips').hidden = true;
  $('#foot').hidden = true;
  $('#stats').hidden = true;
  $('#tagline').textContent = 'Privat. Öffnet sich mit einem Pin.';
  $('#globe-hint').textContent = 'Ziehen zum Drehen';
  globe.setTrips([], null);
  story.close();
  leaveTrip();
  closePins();
}

function renderHome() {
  const trips = state.trips, m = state.m;
  app.classList.remove('is-booting');
  $('#lock').hidden = true;
  $('#tagline').textContent = 'Orte, an denen ich war.';

  // stats
  const countries = new Set(trips.map((t) => t.country).filter(Boolean)).size;
  const photos = trips.reduce((n, t) => n + photoCount(t), 0);
  const home = m.home && Number.isFinite(m.home.lat) ? [m.home.lat, m.home.lon] : null;
  let km = 0;
  for (const t of trips) {
    const s = stopsOf(t);
    km += tripKm(t);
    if (home && s.length) km += haversine(home, [s[0].lat, s[0].lon]) + haversine([s.at(-1).lat, s.at(-1).lon], home);
  }
  const stats = [[trips.length, trips.length === 1 ? 'Reise' : 'Reisen'], [countries, countries === 1 ? 'Land' : 'Länder'], [photos, 'Fotos'], [Math.round(km / 100) * 100, 'km unterwegs']];
  $('#stats').innerHTML = stats.map(([v, l]) => `<li><b>${nf.format(v)}</b><span>${l}</span></li>`).join('');
  $('#stats').hidden = false;

  // trip cards
  $('#trips-count').textContent = trips.some((t) => t.demo) ? 'Beispielreisen' : '';
  const list = $('#trip-list');
  if (!trips.length) {
    list.innerHTML = '<li class="trip-empty">Noch keine Reisen. Die erste kommt bald.</li>';
  } else {
    list.innerHTML = trips.map((t) => {
      const n = stopsOf(t).length, p = photoCount(t), km = Math.round(tripKm(t));
      return `<li><a class="tc" href="#t-${esc(t.id)}" data-id="${esc(t.id)}">
        <div class="ph"></div><img alt="">
        <div class="tc-top">${t.pin ? `<span class="chip"><span class="pinmark">${pinSolid}</span>Pin ${esc(t.pin)}</span>` : ''}${t.demo ? '<span class="chip soft">Beispiel</span>' : ''}</div>
        <div class="tc-body">
          <h3 class="tc-title">${esc(t.title)}</h3>
          <p class="tc-sub">${esc([countryName(t.country) !== t.title ? countryName(t.country) : '', fmtRange(t.start, t.end)].filter(Boolean).join(' · '))}</p>
          <p class="tc-meta"><span>${icon.stops}${plural(n, 'Station', 'Stationen')}</span><span>${icon.photo}${plural(p, 'Foto', 'Fotos')}</span>${km ? `<span>${icon.km}${nf.format(km)} km</span>` : ''}</p>
        </div></a></li>`;
    }).join('');
    [...list.querySelectorAll('.tc')].forEach((el) => {
      const t = byId(el.dataset.id);
      const all = t.stops.flatMap((s) => s.photos || []);
      paint(el, all.find((p) => p.id === t.cover) || all[0], { thumb: true });
      const focus = () => { if (t.center) { globe.focus(t.center.lat, t.center.lon); globe.setActive(t); } };
      el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') focus(); });
      el.addEventListener('focus', focus);
      el.addEventListener('pointerleave', () => globe.setActive(null));
    });
  }
  $('#trips').hidden = false;
  $('#foot').hidden = false;
  $('#globe-hint').textContent = trips.length ? 'Ziehen zum Drehen · Pin antippen' : 'Ziehen zum Drehen';
  globe.setTrips(trips, m.home);
  $('#remember').checked = !!store.get(KEY_KEEP, true);
  $('#updated').textContent = m.updated ? `Zuletzt aktualisiert: ${fmtDate(m.updated)}.` : '';
}

// ------------------------------------------------------------------ pins sheet
function openPins() {
  if (!state.m) return;
  const sheet = $('#pins');
  const base = location.href.split('#')[0];
  const count = clamp(state.m.pinCount || 12, 1, 200);
  const used = new Map(state.trips.filter((t) => t.pin).map((t) => [t.pin, t]));
  const n = Math.max(count, ...used.keys());
  $('#pin-list').innerHTML = Array.from({ length: n }, (_, i) => {
    const p = i + 1, t = used.get(p);
    return `<li class="pin-row${t ? ' used' : ''}"><span class="pin-n">${p}</span>
      <span><b>${t ? esc(t.title) : 'Frei'}</b><small>${t ? esc(fmtRange(t.start, t.end)) : 'Noch keine Reise'}</small></span>
      <button class="btn" type="button" data-pin="${p}">${icon.link}<span>Link kopieren</span></button></li>`;
  }).join('');
  $('#pin-list').onclick = async (e) => {
    const b = e.target.closest('button[data-pin]');
    if (!b) return;
    const link = `${base}#p${b.dataset.pin}-${state.hex}`;
    try {
      await navigator.clipboard.writeText(link);
      b.innerHTML = `${icon.check}<span>Kopiert</span>`;
      setTimeout(() => { b.innerHTML = `${icon.link}<span>Link kopieren</span>`; }, 2000);
    } catch {
      const f = document.createElement('input');
      f.className = 'pin-field'; f.readOnly = true; f.value = link; f.setAttribute('aria-label', 'Link für Pin ' + b.dataset.pin);
      b.replaceWith(f);
      f.focus(); f.select();
      toast('Link markiert – jetzt kopieren.');
    }
  };
  if (sheet.hidden) {
    sheet.hidden = false;
    requestAnimationFrame(() => requestAnimationFrame(() => sheet.classList.add('open')));
  }
}
function closePins() {
  const sheet = $('#pins');
  if (sheet.hidden) return;
  sheet.classList.remove('open');
  setTimeout(() => { if (!sheet.classList.contains('open')) sheet.hidden = true; }, 320);
}
$('#pins-close').innerHTML = icon.close;
$('#pins-close').addEventListener('click', () => goBack('home'));
$('#pins').addEventListener('click', (e) => { if (e.target.id === 'pins') goBack('home'); });

// ------------------------------------------------------------------ footer
$('#open-pins').innerHTML = `${icon.nfc}<span>Pins &amp; NFC-Links</span>`;
$('#lock-now').innerHTML = `${icon.lock}<span>Sperren</span>`;
$('#remember').addEventListener('change', (e) => {
  if (e.target.checked && state.hex) { store.set(KEY_KEEP, state.hex, true); toast('Dieses Gerät bleibt entsperrt.'); }
  else { store.del(KEY_KEEP, true); toast('Nur noch bis zum Schließen entsperrt.'); }
});
$('#lock-now').addEventListener('click', () => {
  store.del(KEY_KEEP, true);
  store.del(KEY_SESSION);
  nav.stack = [];
  nav.current = null;
  setHashQuiet('home');
  showLocked();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

// ------------------------------------------------------------------ intro + toast
async function playIntro(trip, pin) {
  const el = $('#intro');
  $('#intro-pin').innerHTML = pinSolid;
  $('#intro-kicker').textContent = `PIN ${pin}`;
  $('#intro-title').textContent = trip.title;
  $('#intro-sub').textContent = [countryName(trip.country) !== trip.title ? countryName(trip.country) : '', fmtRange(trip.start, trip.end)].filter(Boolean).join(' · ');
  el.classList.remove('out');
  el.hidden = false;
  let skip;
  const skipped = new Promise((r) => { skip = r; el.onclick = r; });
  await Promise.race([sleep(reduceMotion() ? 300 : 2100), skipped]);
  tripView.holdUntil = 0;
  el.classList.add('out');
  await sleep(600);
  el.hidden = true;
  el.onclick = null;
  skip();
}

let toastT;
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.hidden = false;
  requestAnimationFrame(() => t.classList.add('show'));
  clearTimeout(toastT);
  toastT = setTimeout(() => { t.classList.remove('show'); setTimeout(() => { t.hidden = true; }, 400); }, ms);
}

// in-page links (#t-…, #pins) go through the router instead of relying on hash events
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href^="#"]');
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const route = a.getAttribute('href').slice(1);
  if (!/^(home|pins|t-[a-z0-9-]+|s-[a-z0-9-]+-\d+)$/.test(route)) return;
  e.preventDefault();
  go(route);
});

// ------------------------------------------------------------------ keyboard
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (story.lightbox.isOpen) return story.lightbox.close();
  if (story.isOpen) return story.onClose();
  if (!$('#pins').hidden) return goBack('home');
  if (!tripView.root.hidden) return goBack('home');
});

// ------------------------------------------------------------------ boot
async function boot() {
  board.play();
  globe.load(`assets/geo/dots.${fileExt('bin')}`).then(() => $('#globe-stage').classList.add('ready')).catch(() => {});
  addEventListener('hashchange', () => handleRoute());
  addEventListener('popstate', () => handleRoute());
  if (!window.crypto?.subtle) { showLocked(); $('#lock-text').textContent = 'Dieser Browser kann die verschlüsselte Karte nicht öffnen. Bitte Safari oder Chrome verwenden.'; return; }

  const link = parseKeyHash(location.hash);
  if (link) { await useLink(link); return; }

  const saved = store.get(KEY_SESSION) || store.get(KEY_KEEP, true);
  if (saved && isKey(saved)) {
    try {
      await unlock(saved);
      renderHome();
      handleRoute(parseKeyHash(location.hash) ? 'home' : location.hash.slice(1) || 'home');
      return;
    } catch {
      store.del(KEY_SESSION);
      store.del(KEY_KEEP, true);
    }
  }
  showLocked();
}
boot();
