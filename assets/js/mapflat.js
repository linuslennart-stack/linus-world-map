// Fallback map without WebGL: Natural Earth outlines drawn on a 2D canvas
// (Web Mercator), with the same route, halos, markers and camera moves.
import { C, loadWorld } from './maputil.js';

const D = Math.PI / 180;
const T = 256; // pixels per world width at zoom 0
const MX = (lon) => (lon + 180) / 360;
const MY = (lat) => { const s = Math.sin(Math.max(-85, Math.min(85, lat)) * D); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function* polygons(g) {
  if (!g) return;
  if (g.type === 'FeatureCollection') for (const f of g.features) yield* polygons(f.geometry);
  else if (g.type === 'Feature') yield* polygons(g.geometry);
  else if (g.type === 'GeometryCollection') for (const x of g.geometries) yield* polygons(x);
  else if (g.type === 'Polygon') yield g.coordinates;
  else if (g.type === 'MultiPolygon') for (const p of g.coordinates) yield p;
}
function* lines(g) {
  if (!g) return;
  if (g.type === 'FeatureCollection') for (const f of g.features) yield* lines(f.geometry);
  else if (g.type === 'Feature') yield* lines(g.geometry);
  else if (g.type === 'LineString') yield g.coordinates;
  else if (g.type === 'MultiLineString') for (const l of g.coordinates) yield l;
}
function prep(coords) {
  const a = new Float32Array(coords.length * 2);
  let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
  coords.forEach(([lon, lat], i) => {
    const x = MX(lon), y = MY(lat);
    a[2 * i] = x; a[2 * i + 1] = y;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  });
  return { a, x0, y0, x1, y1 };
}
function trace(path, a, s, ox, oy, tol, close) {
  let lx = a[0] * s + ox, ly = a[1] * s + oy;
  path.moveTo(lx, ly);
  const n = a.length;
  for (let i = 2; i < n; i += 2) {
    const x = a[i] * s + ox, y = a[i + 1] * s + oy;
    if (Math.abs(x - lx) + Math.abs(y - ly) > tol || i === n - 2) { path.lineTo(x, y); lx = x; ly = y; }
  }
  if (close) path.closePath();
}

export class FlatMap {
  constructor(container) {
    this.el = container;
    this.cv = document.createElement('canvas');
    this.cv.className = 'flat-canvas';
    this.layer = document.createElement('div');
    this.layer.className = 'flat-markers';
    container.append(this.cv, this.layer);
    this.ctx = this.cv.getContext('2d');
    this.cam = { x: MX(10), y: MY(48), z: 2 };
    this.pad = { top: 0, right: 0, bottom: 0, left: 0 };
    this.rings = []; this.borders = []; this.route = null; this.progress = 1; this.halos = []; this.markers = [];
    this.pointers = new Map(); this.pinch = null; this.raf = 0; this.anim = null;
    new ResizeObserver(() => this.resize()).observe(container);
    this.bind();
  }

  async init() {
    this.resize();
    try {
      const w = await loadWorld();
      for (const poly of polygons(w.land)) for (const ring of poly) this.rings.push(prep(ring));
      for (const l of lines(w.borders)) this.borders.push(prep(l));
    } catch { /* outlines missing: route and markers still work */ }
    this.kick();
    return this;
  }

  // ------------------------------------------------------------ adapter API (same as GLMap)
  resize() {
    const r = this.el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.Wc = r.width; this.Hc = r.height;
    this.W = Math.round(r.width * this.dpr); this.H = Math.round(r.height * this.dpr);
    this.cv.width = this.W; this.cv.height = this.H;
    this.kick();
  }

  setRoute(coords) {
    if (coords.length < 2) { this.route = null; this.kick(); return; }
    const p = prep(coords).a, len = new Float64Array(coords.length);
    for (let i = 1; i < coords.length; i++) len[i] = len[i - 1] + Math.hypot(p[2 * i] - p[2 * i - 2], p[2 * i + 1] - p[2 * i - 1]);
    this.route = { a: p, len, total: len[coords.length - 1] || 1 };
    this.kick();
  }

  setStops(points) { this.halos = points.map(([lon, lat]) => [MX(lon), MY(lat)]); this.kick(); }

  addMarker(el, [lon, lat]) {
    const m = { el, x: MX(lon), y: MY(lat) };
    m.remove = () => { el.remove(); this.markers = this.markers.filter((k) => k !== m); };
    this.layer.append(el);
    this.markers.push(m);
    this.kick();
    return m;
  }

  routeProgress(p) { this.progress = clamp(p, 0, 1); this.kick(); }

  cameraFor([[w, s], [e, n]], padding = this.pad, maxZoom = 10) {
    const x0 = MX(w), x1 = MX(e), y0 = MY(n), y1 = MY(s);
    const aw = Math.max(60, (this.Wc || 360) - padding.left - padding.right);
    const ah = Math.max(60, (this.Hc || 640) - padding.top - padding.bottom);
    const z = Math.log2(Math.min(aw / (Math.max(x1 - x0, 1e-9) * T), ah / (Math.max(y1 - y0, 1e-9) * T)));
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: clamp(Math.min(maxZoom, z), 1, 15) };
  }
  fitZoom(bounds, padding) { return this.cameraFor(bounds, padding, 15).z; }
  jumpTo({ center, zoom }) { this.anim = null; this.cam = { x: MX(center[0]), y: MY(center[1]), z: clamp(zoom ?? this.cam.z, 1, 15) }; this.kick(); }
  // the outlines carry no street detail, so close-ups stop at regional zoom
  flyTo({ center, zoom, padding, duration }) {
    this.go({ x: MX(center[0]), y: MY(center[1]), z: clamp(Math.min(zoom ?? this.cam.z, 8.5), 1, 15) }, padding, duration ?? 1700);
  }
  fitTo(bounds, { padding, duration, maxZoom = 10 }) { this.go(this.cameraFor(bounds, padding || this.pad, Math.min(maxZoom, 8.5)), padding, duration ?? 1600); }

  go(to, padding, duration) {
    const toPad = padding ? { ...padding } : { ...this.pad };
    if (!duration) { this.anim = null; this.cam = to; this.pad = toPad; this.kick(); return; }
    const from = { ...this.cam };
    const dist = Math.hypot(to.x - from.x, to.y - from.y) * T * 2 ** Math.min(from.z, to.z);
    const dip = Math.min(4, Math.max(0, Math.log2(1 + dist / Math.max(this.Wc || 1, this.Hc || 1)) - 0.3));
    this.anim = { from, to, fromPad: { ...this.pad }, toPad, dip, t0: performance.now(), dur: duration };
    this.kick();
  }

  // ------------------------------------------------------------ drawing
  kick() { if (!this.raf) this.raf = requestAnimationFrame((t) => this.frame(t)); }

  frame(now) {
    this.raf = 0;
    const a = this.anim;
    if (a) {
      const k = Math.min(1, (now - a.t0) / a.dur);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      this.cam = {
        x: a.from.x + (a.to.x - a.from.x) * e,
        y: a.from.y + (a.to.y - a.from.y) * e,
        z: a.from.z + (a.to.z - a.from.z) * e - a.dip * Math.sin(Math.PI * e),
      };
      for (const s of ['top', 'right', 'bottom', 'left']) this.pad[s] = a.fromPad[s] + (a.toPad[s] - a.fromPad[s]) * e;
      if (k >= 1) this.anim = null;
    }
    this.draw();
    if (this.anim) this.kick();
  }

  view() {
    const s = T * 2 ** this.cam.z * this.dpr;
    return {
      s,
      ox: this.W / 2 + ((this.pad.left - this.pad.right) / 2) * this.dpr - this.cam.x * s,
      oy: this.H / 2 + ((this.pad.top - this.pad.bottom) / 2) * this.dpr - this.cam.y * s,
    };
  }

  draw() {
    const { ctx, W, H, dpr } = this;
    if (!W) return;
    const { s, ox, oy } = this.view();
    const vx0 = -ox / s, vx1 = (W - ox) / s, vy0 = -oy / s, vy1 = (H - oy) / s;
    ctx.fillStyle = C.ocean;
    ctx.fillRect(0, 0, W, H);

    // faint graticule every 10°
    ctx.strokeStyle = 'rgba(239,231,214,0.035)';
    ctx.lineWidth = dpr;
    ctx.beginPath();
    for (let lon = -180; lon <= 180; lon += 10) { const x = MX(lon) * s + ox; if (x > -2 && x < W + 2) { ctx.moveTo(x, 0); ctx.lineTo(x, H); } }
    for (let lat = -80; lat <= 80; lat += 10) { const y = MY(lat) * s + oy; if (y > -2 && y < H + 2) { ctx.moveTo(0, y); ctx.lineTo(W, y); } }
    ctx.stroke();

    const tol = 0.7 * dpr;
    const land = new Path2D();
    for (const r of this.rings) {
      if (r.x1 < vx0 || r.x0 > vx1 || r.y1 < vy0 || r.y0 > vy1) continue;
      if ((r.x1 - r.x0) * s < 1.5 && (r.y1 - r.y0) * s < 1.5) continue;
      trace(land, r.a, s, ox, oy, tol, true);
    }
    ctx.fillStyle = C.land;
    ctx.fill(land, 'evenodd');
    ctx.strokeStyle = 'rgba(179,164,135,0.16)';
    ctx.lineWidth = dpr;
    ctx.stroke(land);
    const bor = new Path2D();
    for (const l of this.borders) {
      if (l.x1 < vx0 || l.x0 > vx1 || l.y1 < vy0 || l.y0 > vy1) continue;
      trace(bor, l.a, s, ox, oy, tol, false);
    }
    ctx.setLineDash([4 * dpr, 3 * dpr]);
    ctx.strokeStyle = 'rgba(179,164,135,0.38)';
    ctx.lineWidth = 0.9 * dpr;
    ctx.stroke(bor);
    ctx.setLineDash([]);

    for (const [x, y] of this.halos) {
      const X = x * s + ox, Y = y * s + oy, R = 26 * dpr;
      const g = ctx.createRadialGradient(X, Y, 0, X, Y, R);
      g.addColorStop(0, 'rgba(255,75,55,0.22)'); g.addColorStop(1, 'rgba(255,75,55,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(X, Y, R, 0, Math.PI * 2); ctx.fill();
    }

    const r = this.route;
    if (r && this.progress > 0) {
      const lim = this.progress * r.total, n = r.len.length, p = new Path2D();
      p.moveTo(r.a[0] * s + ox, r.a[1] * s + oy);
      for (let i = 1; i < n; i++) {
        if (r.len[i] <= lim) { p.lineTo(r.a[2 * i] * s + ox, r.a[2 * i + 1] * s + oy); continue; }
        const seg = r.len[i] - r.len[i - 1] || 1, u = (lim - r.len[i - 1]) / seg;
        p.lineTo((r.a[2 * i - 2] + (r.a[2 * i] - r.a[2 * i - 2]) * u) * s + ox, (r.a[2 * i - 1] + (r.a[2 * i + 1] - r.a[2 * i - 1]) * u) * s + oy);
        break;
      }
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(255,75,55,0.16)'; ctx.lineWidth = 14 * dpr; ctx.stroke(p);
      ctx.strokeStyle = 'rgba(255,75,55,0.3)'; ctx.lineWidth = 7 * dpr; ctx.stroke(p);
      ctx.strokeStyle = C.route; ctx.lineWidth = 3 * dpr; ctx.stroke(p);
    }

    for (const m of this.markers) {
      const x = (m.x * s + ox) / dpr, y = (m.y * s + oy) / dpr;
      m.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    }
  }

  // ------------------------------------------------------------ input: drag, pinch, wheel
  zoomAt(clientX, clientY, dz) {
    const r = this.cv.getBoundingClientRect();
    const px = clientX - r.left, py = clientY - r.top;
    const cx = this.Wc / 2 + (this.pad.left - this.pad.right) / 2, cy = this.Hc / 2 + (this.pad.top - this.pad.bottom) / 2;
    const s0 = T * 2 ** this.cam.z;
    const wx = this.cam.x + (px - cx) / s0, wy = this.cam.y + (py - cy) / s0;
    this.cam.z = clamp(this.cam.z + dz, 1, 15);
    const s1 = T * 2 ** this.cam.z;
    this.cam.x = wx - (px - cx) / s1;
    this.cam.y = clamp(wy - (py - cy) / s1, 0, 1);
  }

  bind() {
    const c = this.cv;
    c.addEventListener('pointerdown', (e) => {
      try { c.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.anim = null;
    });
    c.addEventListener('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        const s = T * 2 ** this.cam.z;
        this.cam.x -= (e.clientX - prev.x) / s;
        this.cam.y = clamp(this.cam.y - (e.clientY - prev.y) / s, 0, 1);
      } else if (this.pointers.size === 2) {
        const [p, q] = [...this.pointers.values()];
        const d = Math.hypot(p.x - q.x, p.y - q.y), mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
        if (this.pinch) {
          const s = T * 2 ** this.cam.z;
          this.cam.x -= (mx - this.pinch.mx) / s;
          this.cam.y -= (my - this.pinch.my) / s;
          this.zoomAt(mx, my, Math.log2(d / this.pinch.d));
        }
        this.pinch = { d, mx, my };
      }
      this.kick();
    });
    const up = (e) => { this.pointers.delete(e.pointerId); if (this.pointers.size < 2) this.pinch = null; };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.anim = null;
      this.zoomAt(e.clientX, e.clientY, -e.deltaY * (e.ctrlKey ? 0.01 : 0.0022));
      this.kick();
    }, { passive: false });
    c.addEventListener('dblclick', (e) => { this.anim = null; this.zoomAt(e.clientX, e.clientY, 1); this.kick(); });
  }
}
