// Stop story: swipeable photos, title, place, date, diary text, next/previous stop.
import { icon } from './icons.js';
import { $, esc, fmtDate, reduceMotion } from './util.js';
import { paint, preload, mediaURL } from './media.js';

export class Story {
  constructor(el, { onClose, onGo }) {
    this.el = el;
    this.onClose = onClose;
    this.onGo = onGo;
    this.track = $('#gal-track', el);
    this.count = $('#gal-count', el);
    this.dots = $('#gal-dots', el);
    this.trip = null; this.n = 0; this.idx = 0; this.isOpen = false;
    $('#story-close', el).innerHTML = icon.close;
    $('#gal-prev', el).innerHTML = icon.back;
    $('#gal-next', el).innerHTML = icon.next;
    $('#story-close', el).addEventListener('click', () => this.onClose());
    $('#gal-prev', el).addEventListener('click', () => this.show(this.idx - 1));
    $('#gal-next', el).addEventListener('click', () => this.show(this.idx + 1));
    $('#story-prev', el).addEventListener('click', () => this.onGo(this.trip, this.n - 1));
    $('#story-next', el).addEventListener('click', () => this.onGo(this.trip, this.n + 1));
    this.track.addEventListener('scroll', () => {
      const i = Math.round(this.track.scrollLeft / Math.max(1, this.track.clientWidth));
      if (i !== this.idx) this.setIdx(i);
    }, { passive: true });
    this.track.addEventListener('click', (e) => {
      const f = e.target.closest('figure');
      if (f) this.lightbox.open(this.photos, +f.dataset.k);
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight') this.show(this.idx + 1);
      if (e.key === 'ArrowLeft') this.show(this.idx - 1);
    });
    this.lightbox = new Lightbox($('#lightbox'));
  }

  open(trip, n) {
    const s = trip.stops[n - 1];
    if (!s) return;
    const same = this.isOpen && this.trip?.id === trip.id && this.n === n;
    this.trip = trip; this.n = n;
    if (!same) this.render(s);
    if (!this.isOpen) {
      this.isOpen = true;
      clearTimeout(this.hideT);
      this.el.hidden = false;
      this.el.scrollTop = 0;
      requestAnimationFrame(() => requestAnimationFrame(() => this.el.classList.add('open')));
      if (!matchMedia('(pointer: coarse)').matches) setTimeout(() => $('#story-close', this.el).focus({ preventScroll: true }), 60);
    }
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.lightbox.close();
    this.el.classList.remove('open');
    this.hideT = setTimeout(() => { if (!this.isOpen) this.el.hidden = true; }, reduceMotion() ? 0 : 520);
  }

  render(s) {
    const t = this.trip, n = this.n, total = t.stops.length;
    this.photos = s.photos || [];
    this.track.innerHTML = this.photos.map((p, k) => `<figure data-k="${k}"><div class="ph"></div><img alt="${esc(s.title)} – Foto ${k + 1}"></figure>`).join('');
    this.dots.innerHTML = this.photos.length > 1 ? this.photos.map(() => '<i></i>').join('') : '';
    this.track.scrollLeft = 0;
    this.idx = -1;
    this.setIdx(0);
    this.el.scrollTop = 0;
    $('#story-kicker', this.el).textContent = `Station ${n} von ${total}${s.date ? ' · ' + fmtDate(s.date) : ''}`;
    $('#story-title', this.el).textContent = s.title || '';
    $('#story-place', this.el).innerHTML = s.place ? `${icon.pin}<span>${esc(s.place)}</span>` : '';
    $('#story-text', this.el).textContent = s.text || '';
    const prev = $('#story-prev', this.el), next = $('#story-next', this.el);
    prev.hidden = n <= 1;
    prev.innerHTML = `${icon.arrowL}<span>Zurück</span>`;
    const nx = t.stops[n];
    next.innerHTML = nx ? `<span>Weiter: ${esc(nx.title)}</span>${icon.arrowR}` : `<span>Ganze Route ansehen</span>${icon.route}`;
    // warm up the next stop's first photo
    if (nx?.photos?.[0]) preload(nx.photos[0]);
  }

  setIdx(i) {
    const n = this.photos.length;
    if (!n) { this.count.textContent = ''; return; }
    i = Math.max(0, Math.min(n - 1, i));
    this.idx = i;
    this.count.textContent = `${i + 1} / ${n}`;
    [...this.dots.children].forEach((d, k) => d.classList.toggle('on', k === i));
    $('#gal-prev', this.el).disabled = i === 0;
    $('#gal-next', this.el).disabled = i === n - 1;
    const figs = this.track.children;
    for (const k of [i, i + 1, i - 1]) {
      const f = figs[k];
      if (f && !f.dataset.painted) { f.dataset.painted = '1'; paint(f, this.photos[k]); }
    }
  }

  show(i) {
    if (i < 0 || i >= this.photos.length) return;
    this.track.scrollTo({ left: i * this.track.clientWidth, behavior: reduceMotion() ? 'auto' : 'smooth' });
  }
}

class Lightbox {
  constructor(el) {
    this.el = el;
    this.track = $('#lb-track', el);
    $('#lb-close', el).innerHTML = icon.close;
    $('#lb-close', el).addEventListener('click', () => this.close());
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); this.close(); } });
  }
  get isOpen() { return !this.el.hidden; }
  open(photos, k) {
    if (!photos?.length) return;
    this.track.innerHTML = photos.map(() => '<figure><img alt=""></figure>').join('');
    [...this.track.children].forEach((f, i) => {
      mediaURL(photos[i].id).then((u) => { f.firstChild.src = u; }).catch(() => {});
    });
    this.el.hidden = false;
    requestAnimationFrame(() => { this.track.scrollLeft = k * this.track.clientWidth; });
    $('#lb-close', this.el).focus({ preventScroll: true });
  }
  close() { if (!this.el.hidden) { this.el.hidden = true; this.track.innerHTML = ''; } }
}
