// Trip view: full-screen map with the drawn route, numbered stop markers and a snapping card rail.
// The map is MapLibre (detailed tiles) where WebGL works, otherwise a 2D-canvas map of the same style.
import { icon, pinSolid } from './icons.js';
import { $, esc, clamp, reduceMotion, fmtRange, countryName, plural, photoCount, sleep } from './util.js';
import { paint } from './media.js';
import { hasWebGL, curve, boundsOf } from './maputil.js';

export class TripView {
  constructor(root, { onOpenStop, onBack }) {
    this.root = root;
    this.onOpenStop = onOpenStop;
    this.onBack = onBack;
    this.rail = $('#rail', root);
    this.info = $('#trip-info', root);
    this.m = null; this.trip = null; this.stops = []; this.cards = []; this.markers = [];
    this.cur = -1; this.storyOpen = false; this.holdUntil = 0;

    $('#trip-back', root).innerHTML = icon.back;
    $('#trip-fit', root).innerHTML = icon.route;
    $('#trip-back', root).addEventListener('click', () => this.onBack());
    $('#trip-fit', root).addEventListener('click', () => this.select(0, { force: true }));

    this.rail.addEventListener('scroll', () => {
      clearTimeout(this.st);
      this.st = setTimeout(() => this.snapSelect(), 120);
    }, { passive: true });
    this.rail.addEventListener('click', (e) => {
      const c = e.target.closest('.card');
      if (!c) return;
      const i = +c.dataset.i;
      if (i === this.cur) { if (i === 0) this.camera(0); else this.onOpenStop(this.trip, i); }
      else this.select(i);
    });
    this.rail.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); this.select(this.cur + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); this.select(this.cur - 1); }
      else if (e.key === 'Enter' && this.cur > 0) { e.preventDefault(); this.onOpenStop(this.trip, this.cur); }
    });
    addEventListener('resize', () => { if (!this.root.hidden && this.m) this.m.resize(); });
  }

  ensureMap() {
    this.mapP ??= this.createMap().catch((e) => { this.mapP = null; throw e; });
    return this.mapP;
  }

  async createMap() {
    const box = $('#map', this.root);
    if (hasWebGL() && !/[?&]flatmap\b/.test(location.search)) {
      try {
        const { GLMap } = await import('./mapgl.js');
        this.m = await new GLMap(box).init();
        return this.m;
      } catch {
        box.textContent = '';
        box.className = 'map';
      }
    }
    const { FlatMap } = await import('./mapflat.js');
    this.m = await new FlatMap(box).init();
    this.root.classList.add('flat');
    return this.m;
  }

  // ------------------------------------------------------------ show / hide
  async show(trip, n = 0) {
    const fresh = this.trip?.id !== trip.id;
    if (this.root.hidden) {
      this.root.hidden = false;
      requestAnimationFrame(() => requestAnimationFrame(() => this.root.classList.add('in')));
    }
    if (fresh) {
      this.trip = trip;
      this.stops = (trip.stops || []).filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon));
      this.cur = -1;
      this.renderInfo();
      this.renderRail();
      this.select(n, { fly: false, force: true });
    }
    try { await this.ensureMap(); } catch { return; }
    this.m.resize();
    if (this.trip !== trip) return;
    if (fresh) {
      this.setData();
      const wait = this.holdUntil - performance.now();
      if (wait > 0) await sleep(wait);
      if (this.trip === trip) this.fly(this.cur);
    } else {
      this.select(n, { force: n !== this.cur });
    }
  }

  hide() {
    if (this.root.hidden) return;
    this.root.classList.remove('in');
    clearTimeout(this.hideT);
    this.hideT = setTimeout(() => { if (!this.root.classList.contains('in')) this.root.hidden = true; }, 460);
  }

  setStoryOpen(open) {
    if (this.storyOpen === open) return;
    this.storyOpen = open;
    this.root.classList.toggle('story-open', open);
    if (this.m && innerWidth >= 980) this.camera(this.cur, 900);
  }

  // ------------------------------------------------------------ content
  renderInfo() {
    const t = this.trip;
    const where = countryName(t.country);
    $('#trip-chip', this.root).innerHTML = `${pinSolid}<span>${t.pin ? `Pin ${esc(t.pin)}` : 'Reise'}${where ? ` · ${esc(where)}` : ''}</span>`;
    $('#trip-kicker', this.root).textContent = t.subtitle || where || '';
    $('#trip-title', this.root).textContent = t.title || '';
    $('#trip-dates', this.root).innerHTML = `${icon.cal}<span>${esc(fmtRange(t.start, t.end))}</span>`;
  }

  renderRail() {
    const t = this.trip, n = this.stops.length, photos = photoCount(t);
    const overview = `<button class="card overview" type="button" role="option" data-i="0" aria-label="Übersicht der ganzen Route">
      <span class="ov">${icon.route}<span><b>Übersicht</b><span>${plural(n, 'Station', 'Stationen')} · ${plural(photos, 'Foto', 'Fotos')}</span></span></span></button>`;
    const cards = this.stops.map((s, k) => `<button class="card" type="button" role="option" data-i="${k + 1}" aria-label="Station ${k + 1}: ${esc(s.title)}">
      <span class="ph"></span><img alt=""><span class="num">${k + 1}</span><span class="open" aria-hidden="true">${icon.photo}</span>
      <span class="ct"><b>${esc(s.title)}</b><span>${esc(s.place || '')}</span></span></button>`).join('');
    this.rail.innerHTML = overview + cards;
    this.cards = [...this.rail.children];
    this.stops.forEach((s, k) => paint(this.cards[k + 1], s.photos?.[0], { thumb: true }));
    this.rail.scrollLeft = 0;
  }

  setData() {
    const pts = this.stops.map((s) => [s.lon, s.lat]);
    this.m.setRoute(curve(pts));
    this.m.setStops(pts);
    this.markers.forEach((h) => h.handle.remove());
    this.markers = this.stops.map((s, k) => {
      const w = document.createElement('div');
      w.className = 'mkw';
      w.innerHTML = `<button class="mk" type="button" aria-label="Station ${k + 1}: ${esc(s.title)}">${k + 1}<span class="lbl">${esc(s.title)}</span></button>`;
      const btn = w.firstChild;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.cur === k + 1) this.onOpenStop(this.trip, k + 1); else this.select(k + 1);
      });
      return { btn, handle: this.m.addMarker(w, [s.lon, s.lat]) };
    });
    this.markers.forEach((mk, k) => mk.btn.classList.toggle('on', k === this.cur - 1));
  }

  bounds() { return boundsOf(this.stops.map((s) => [s.lon, s.lat])); }

  fly(n) {
    const b = this.bounds();
    if (b) {
      const z = this.m.fitZoom(b, this.pad());
      this.m.jumpTo({ center: [(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2], zoom: Math.max(1.6, z - 3.6), pitch: 0, bearing: 0 });
    }
    const rm = reduceMotion();
    this.select(n, { force: true, duration: rm ? 0 : 2600 });
    this.drawRoute(rm ? 0 : 700);
  }

  drawRoute(delay) {
    if (!delay && reduceMotion()) { this.m.routeProgress(1.01); return; }
    this.m.routeProgress(0);
    const tok = (this.drawTok = {});
    const t0 = performance.now() + delay, dur = 2400;
    const step = (now) => {
      if (this.drawTok !== tok) return;
      const k = clamp((now - t0) / dur, 0, 1);
      this.m.routeProgress(k >= 1 ? 1.01 : 1 - Math.pow(1 - k, 3));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  pad() {
    const h = this.root.clientHeight || innerHeight, w = this.root.clientWidth || innerWidth;
    const infoTop = this.info.getBoundingClientRect().top || h * 0.6;
    const top = 112 + (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sat')) || 0);
    const side = Math.max(44, Math.round(w * 0.07));
    let right = side;
    if (this.storyOpen && w >= 980) right += Math.min(500, w * 0.42);
    return { top, bottom: Math.max(140, h - infoTop + 26), left: side, right };
  }

  // ------------------------------------------------------------ selection
  select(i, { fly = true, scroll = true, force = false, duration } = {}) {
    i = clamp(i, 0, this.stops.length);
    if (i === this.cur && !force) return;
    this.cur = i;
    this.cards.forEach((c, k) => { c.classList.toggle('on', k === i); c.setAttribute('aria-selected', String(k === i)); });
    this.markers.forEach((mk, k) => {
      mk.btn.classList.toggle('on', k === i - 1);
      mk.btn.parentElement.style.zIndex = k === i - 1 ? '3' : '';
    });
    if (scroll && this.cards[i]) {
      const c = this.cards[i];
      this.rail.scrollTo({ left: c.offsetLeft - (this.rail.clientWidth - c.offsetWidth) / 2, behavior: reduceMotion() ? 'auto' : 'smooth' });
    }
    if (fly && this.m) this.camera(i, duration);
  }

  snapSelect() {
    const r = this.rail.getBoundingClientRect();
    const mid = r.left + r.width / 2;
    let best = 0, bd = Infinity;
    this.cards.forEach((c, k) => {
      const b = c.getBoundingClientRect();
      const d = Math.abs(b.left + b.width / 2 - mid);
      if (d < bd) { bd = d; best = k; }
    });
    if (best !== this.cur) this.select(best, { scroll: false });
  }

  camera(i, duration) {
    if (!this.m) return;
    const rm = reduceMotion();
    const padding = this.pad();
    if (i <= 0 || !this.stops[i - 1]) {
      const b = this.bounds();
      if (!b) return;
      if (this.stops.length === 1) {
        const s = this.stops[0];
        this.m.flyTo({ center: [s.lon, s.lat], zoom: Math.min(9, s.zoom || 9), pitch: 0, bearing: 0, padding, duration: rm ? 0 : duration ?? 1800 });
      } else {
        this.m.fitTo(b, { padding, maxZoom: 10, duration: rm ? 0 : duration ?? 1800 });
      }
    } else {
      const s = this.stops[i - 1];
      this.m.flyTo({ center: [s.lon, s.lat], zoom: s.zoom || 11, pitch: 40, bearing: (i % 2 ? -1 : 1) * 10, padding, speed: 0.85, curve: 1.5,
        ...(rm ? { duration: 0 } : duration ? { duration } : {}) });
    }
  }
}
