// Dotted globe on a canvas: land as a halftone of dots, trips as red pins,
// dashed flight arcs from home. Drag to spin, tap a pin to open the trip.
import { reduceMotion } from './util.js';
import { fetchBytes } from './crypto.js';

const D = Math.PI / 180;
const TAU = Math.PI * 2;
const vec = (lat, lon) => { const c = Math.cos(lat * D); return [c * Math.sin(lon * D), Math.sin(lat * D), c * Math.cos(lon * D)]; };

export class Globe {
  constructor(canvas, { onPick, onHover } = {}) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.onPick = onPick;
    this.onHover = onHover;
    this.yaw = -14 * D;
    this.pitch = 30 * D;
    this.restPitch = 26 * D;
    this.vy = 0; this.vp = 0;
    this.spin = reduceMotion() ? 0 : 0.075;
    this.dots = null; this.n = 0;
    this.pins = []; this.arcs = []; this.home = null;
    this.hover = null; this.active = null;
    this.hits = [];
    this.idleAt = 0; this.anim = null;
    this.visible = true; this.running = false; this.paused = false; this.lastDraw = 0;
    this.grat = this.graticule();
    this.bind();
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.kick(); }, { threshold: 0.01 }).observe(canvas);
    document.addEventListener('visibilitychange', () => this.kick());
    this.resize();
  }

  async load(url) {
    const buf = await fetchBytes(url);
    const a = new Int16Array(buf);
    const n = a.length / 2;
    const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = vec(a[2 * i] / 100, a[2 * i + 1] / 100);
      p[3 * i] = v[0]; p[3 * i + 1] = v[1]; p[3 * i + 2] = v[2];
    }
    this.dots = p;
    this.n = n;
    this.draw(performance.now());
    this.kick();
  }

  setTrips(trips, home) {
    this.home = home && Number.isFinite(home.lat) ? vec(home.lat, home.lon) : null;
    this.pins = trips.filter((t) => t.center).map((t) => ({ trip: t, v: vec(t.center.lat, t.center.lon) }));
    this.arcs = this.home ? this.pins.map((p, i) => this.arc(this.home, p.v, i)) : [];
    this.hover = null;
    this.kick();
  }

  arc(a, b, i) {
    const dot = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
    const ang = Math.acos(dot);
    const N = 72, pts = new Float32Array(N * 3), s = Math.sin(ang);
    const h = 0.04 + 0.26 * (ang / Math.PI);
    for (let k = 0; k < N; k++) {
      const t = k / (N - 1);
      const w1 = s > 1e-6 ? Math.sin((1 - t) * ang) / s : 1 - t;
      const w2 = s > 1e-6 ? Math.sin(t * ang) / s : t;
      const lift = 1 + Math.sin(Math.PI * t) * h;
      pts[3 * k] = (a[0] * w1 + b[0] * w2) * lift;
      pts[3 * k + 1] = (a[1] * w1 + b[1] * w2) * lift;
      pts[3 * k + 2] = (a[2] * w1 + b[2] * w2) * lift;
    }
    return { pts, N, phase: (i * 0.29) % 1 };
  }

  graticule() {
    const lines = [];
    for (let lon = -180; lon < 180; lon += 30) {
      const l = []; for (let lat = -80; lat <= 80; lat += 4) l.push(...vec(lat, lon)); lines.push(new Float32Array(l));
    }
    for (let lat = -60; lat <= 60; lat += 30) {
      const l = []; for (let lon = -180; lon <= 180; lon += 4) l.push(...vec(lat, lon)); lines.push(new Float32Array(l));
    }
    return lines;
  }

  // ------------------------------------------------------------ view
  focus(lat, lon, ms = 1300) {
    const ty = -lon * D;
    const tp = Math.max(-0.95, Math.min(0.95, lat * D * 0.8));
    const dy = ((((ty - this.yaw) % TAU) + TAU * 1.5) % TAU) - Math.PI;
    this.anim = { y0: this.yaw, p0: this.pitch, dy, dp: tp - this.pitch, t0: performance.now(), ms: reduceMotion() ? 1 : ms };
    this.idleAt = performance.now() + ms + 3500;
    this.kick();
  }

  setActive(trip) { this.active = trip; this.kick(); }
  pause() { this.paused = true; }
  resume() { this.paused = false; this.kick(); }

  resize() {
    const box = this.cv.parentElement.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.dpr = dpr;
    this.W = Math.round(box.width * dpr);
    this.H = Math.round(box.height * dpr);
    this.cv.width = this.W;
    this.cv.height = this.H;
    this.cx = this.W / 2;
    this.cy = this.H / 2;
    this.R = Math.min(this.W, this.H) * 0.4;
    this.draw(performance.now());
    this.kick();
  }

  kick() {
    if (this.running || this.paused || !this.visible || document.hidden) return;
    this.running = true;
    this.last = performance.now();
    requestAnimationFrame((t) => this.tick(t));
  }

  tick(now) {
    if (this.paused || !this.visible || document.hidden) { this.running = false; return; }
    const busy = this.drag || this.anim || Math.abs(this.vy) > 1e-3 || Math.abs(this.vp) > 1e-3;
    if (!busy && now - this.lastDraw < 30) { requestAnimationFrame((t) => this.tick(t)); return; }
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    if (this.anim) {
      const a = this.anim;
      const k = Math.min(1, (now - a.t0) / a.ms);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      this.yaw = a.y0 + a.dy * e;
      this.pitch = a.p0 + a.dp * e;
      if (k >= 1) this.anim = null;
    } else if (!this.drag) {
      if (Math.abs(this.vy) > 1e-3 || Math.abs(this.vp) > 1e-3) {
        this.yaw += this.vy * dt;
        this.pitch += this.vp * dt;
        const f = Math.pow(0.06, dt);
        this.vy *= f; this.vp *= f;
      } else if (now > this.idleAt && !this.hover) {
        this.yaw += this.spin * dt;
        this.pitch += (this.restPitch - this.pitch) * Math.min(1, dt * 0.7);
      }
    }
    this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch));
    this.draw(now);
    this.lastDraw = now;
    requestAnimationFrame((t) => this.tick(t));
  }

  // ------------------------------------------------------------ drawing
  draw(now) {
    const { ctx, W, H, R, cx, cy, dpr } = this;
    if (!W) return;
    const cyw = Math.cos(this.yaw), syw = Math.sin(this.yaw), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    const P = (x, y, z, o) => { const x1 = x * cyw + z * syw, z1 = z * cyw - x * syw; o[0] = x1; o[1] = y * cp - z1 * sp; o[2] = y * sp + z1 * cp; return o; };
    const q = [0, 0, 0];
    ctx.clearRect(0, 0, W, H);

    // atmosphere + sphere
    let g = ctx.createRadialGradient(cx, cy, R * 0.94, cx, cy, R * 1.36);
    g.addColorStop(0, 'rgba(95,168,154,0.22)'); g.addColorStop(0.4, 'rgba(95,168,154,0.07)'); g.addColorStop(1, 'rgba(95,168,154,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * 1.36, 0, TAU); ctx.fill();
    g = ctx.createRadialGradient(cx - R * 0.4, cy - R * 0.45, R * 0.05, cx, cy, R * 1.02);
    g.addColorStop(0, '#1b3639'); g.addColorStop(0.55, '#102225'); g.addColorStop(1, '#081214');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();

    // graticule
    ctx.lineWidth = 0.8 * dpr; ctx.strokeStyle = 'rgba(239,231,214,0.06)'; ctx.beginPath();
    for (const l of this.grat) {
      let pen = false;
      for (let k = 0; k < l.length; k += 3) {
        P(l[k], l[k + 1], l[k + 2], q);
        if (q[2] > 0) { const X = cx + R * q[0], Y = cy - R * q[1]; if (pen) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); pen = true; } else pen = false;
      }
    }
    ctx.stroke();

    // land dots
    if (this.dots) {
      const p = this.dots, n = this.n;
      const paths = [new Path2D(), new Path2D(), new Path2D(), new Path2D()];
      const r0 = R * 0.0062;
      for (let i = 0; i < n; i++) {
        const x = p[3 * i], y = p[3 * i + 1], z = p[3 * i + 2];
        const x1 = x * cyw + z * syw, z1 = z * cyw - x * syw;
        const z2 = y * sp + z1 * cp;
        if (z2 < 0.04) continue;
        const y2 = y * cp - z1 * sp;
        const X = cx + R * x1, Y = cy - R * y2;
        const r = r0 * (0.42 + 0.58 * z2);
        const b = z2 > 0.72 ? 3 : z2 > 0.48 ? 2 : z2 > 0.24 ? 1 : 0;
        paths[b].moveTo(X + r, Y);
        paths[b].arc(X, Y, r, 0, TAU);
      }
      const A = [0.2, 0.42, 0.66, 0.92];
      for (let b = 0; b < 4; b++) { ctx.fillStyle = `rgba(217,199,164,${A[b]})`; ctx.fill(paths[b]); }
    }

    // shade (night side) + rim
    g = ctx.createRadialGradient(cx - R * 0.25, cy - R * 0.3, R * 0.35, cx, cy, R * 1.05);
    g.addColorStop(0, 'rgba(8,16,18,0)'); g.addColorStop(1, 'rgba(8,16,18,0.55)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill();
    ctx.lineWidth = 1 * dpr; ctx.strokeStyle = 'rgba(239,231,214,0.12)'; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke();

    // flight arcs
    const vis = (o) => o[2] > 0 || o[0] * o[0] + o[1] * o[1] > 1;
    if (this.arcs.length) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineWidth = 1.6 * dpr;
      ctx.setLineDash([R * 0.016, R * 0.02]);
      ctx.lineDashOffset = -(now / 1000) * R * 0.05;
      for (const a of this.arcs) {
        const on = this.active && this.pins[this.arcs.indexOf(a)]?.trip === this.active;
        ctx.strokeStyle = on ? 'rgba(255,125,97,0.95)' : 'rgba(255,75,55,0.6)';
        ctx.beginPath();
        let pen = false;
        for (let k = 0; k < a.N; k++) {
          P(a.pts[3 * k], a.pts[3 * k + 1], a.pts[3 * k + 2], q);
          if (vis(q)) { const X = cx + R * q[0], Y = cy - R * q[1]; if (pen) ctx.lineTo(X, Y); else ctx.moveTo(X, Y); pen = true; } else pen = false;
        }
        ctx.stroke();
      }
      ctx.setLineDash([]);
      // travelling sparks
      for (const a of this.arcs) {
        const t = ((now / 1000) * 0.16 + a.phase) % 1;
        const f = t * (a.N - 1), k = Math.floor(f), u = f - k, k2 = Math.min(a.N - 1, k + 1);
        P(a.pts[3 * k] * (1 - u) + a.pts[3 * k2] * u, a.pts[3 * k + 1] * (1 - u) + a.pts[3 * k2 + 1] * u, a.pts[3 * k + 2] * (1 - u) + a.pts[3 * k2 + 2] * u, q);
        if (!vis(q)) continue;
        const X = cx + R * q[0], Y = cy - R * q[1];
        const gl = ctx.createRadialGradient(X, Y, 0, X, Y, 7 * dpr);
        gl.addColorStop(0, 'rgba(255,214,200,0.95)'); gl.addColorStop(1, 'rgba(255,75,55,0)');
        ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(X, Y, 7 * dpr, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }

    // home
    if (this.home) {
      P(this.home[0], this.home[1], this.home[2], q);
      if (q[2] > 0) {
        const X = cx + R * q[0], Y = cy - R * q[1];
        ctx.fillStyle = 'rgba(239,231,214,0.95)'; ctx.beginPath(); ctx.arc(X, Y, 2.6 * dpr, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(239,231,214,0.55)'; ctx.lineWidth = 1.4 * dpr; ctx.beginPath(); ctx.arc(X, Y, 6.5 * dpr, 0, TAU); ctx.stroke();
      }
    }

    // pins (back to front)
    this.hits = [];
    const list = [];
    for (const p of this.pins) {
      P(p.v[0], p.v[1], p.v[2], q);
      if (q[2] > 0.06) list.push({ p, X: cx + R * q[0], Y: cy - R * q[1], z: q[2] });
    }
    list.sort((a, b) => a.z - b.z);
    for (const it of list) this.pin(it, now);

    if (this.hover && this.onHover) {
      const h = this.hits.find((x) => x.trip === this.hover);
      if (h) this.onHover(this.hover, h.x / dpr, (h.y - h.r) / dpr); else this.onHover(null);
    }
  }

  pin({ p, X, Y, z }, now) {
    const { ctx, dpr, R } = this;
    const on = p.trip === this.hover || p.trip === this.active;
    const k = (0.6 + 0.4 * z) * (on ? 1.22 : 1) * Math.max(0.8, Math.min(1.3, R / (260 * dpr))) * dpr;
    const hr = 9.5 * k, hh = 25 * k;
    // ground shadow + pulse
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath(); ctx.ellipse(X, Y, 6.5 * k, 2.6 * k, 0, 0, TAU); ctx.fill();
    const t = ((now / 1600) + (p.trip.pin || 0) * 0.17) % 1;
    ctx.strokeStyle = `rgba(255,75,55,${0.55 * (1 - t)})`;
    ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath(); ctx.ellipse(X, Y, (6 + 16 * t) * k, (2.4 + 6.4 * t) * k, 0, 0, TAU); ctx.stroke();
    // body
    const g = ctx.createLinearGradient(X - hr, Y - hh - hr, X + hr, Y);
    g.addColorStop(0, '#ff8a70'); g.addColorStop(0.55, '#ff4b37'); g.addColorStop(1, '#c92a19');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(X, Y);
    ctx.bezierCurveTo(X - hr * 0.25, Y - hh * 0.42, X - hr, Y - hh + hr * 0.62, X - hr, Y - hh);
    ctx.arc(X, Y - hh, hr, Math.PI, 0);
    ctx.bezierCurveTo(X + hr, Y - hh + hr * 0.62, X + hr * 0.25, Y - hh * 0.42, X, Y);
    ctx.fill();
    // face
    ctx.fillStyle = '#0a1416';
    ctx.beginPath(); ctx.arc(X, Y - hh, hr * 0.6, 0, TAU); ctx.fill();
    if (p.trip.pin && hr > 7 * dpr) {
      ctx.fillStyle = '#efe7d6';
      ctx.font = `600 ${Math.round(hr * 0.95)}px "Barlow Condensed", "Arial Narrow", sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(p.trip.pin), X, Y - hh + hr * 0.06);
    } else {
      ctx.fillStyle = '#ff7d61';
      ctx.beginPath(); ctx.arc(X, Y - hh, hr * 0.22, 0, TAU); ctx.fill();
    }
    this.hits.push({ x: X, y: Y - hh, r: hr + 10 * dpr, trip: p.trip });
  }

  // ------------------------------------------------------------ input
  hit(x, y) {
    const X = x * this.dpr, Y = y * this.dpr;
    let best = null, bd = Infinity;
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      const d = Math.hypot(h.x - X, h.y - Y);
      if (d < h.r && d < bd) { bd = d; best = h.trip; }
    }
    return best;
  }

  setHover(trip) {
    if (trip === this.hover) return;
    this.hover = trip;
    this.cv.style.cursor = trip ? 'pointer' : '';
    if (!trip) this.onHover?.(null);
    this.kick();
  }

  bind() {
    const c = this.cv, stage = c.parentElement;
    const local = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    c.addEventListener('pointerdown', (e) => {
      if (e.button && e.button !== 0) return;
      this.drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), moved: false, id: e.pointerId, mouse: e.pointerType === 'mouse' };
      this.vy = this.vp = 0;
      this.anim = null;
      if (this.drag.mouse) c.setPointerCapture(e.pointerId);
      this.kick();
    });
    c.addEventListener('pointermove', (e) => {
      const d = this.drag;
      if (d && d.id === e.pointerId) {
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > 6) {
          d.moved = true;
          stage.classList.add('grabbing');
          if (!d.mouse) { try { c.setPointerCapture(e.pointerId); } catch { /* ignore */ } }
          this.setHover(null);
        }
        if (d.moved) {
          const Rc = this.R / this.dpr;
          const now = performance.now();
          const dts = Math.max(8, now - d.t) / 1000;
          this.yaw += dx / Rc;
          if (d.mouse) this.pitch += dy / Rc;
          this.vy = this.vy * 0.5 + (dx / Rc / dts) * 0.5;
          this.vp = d.mouse ? this.vp * 0.5 + (dy / Rc / dts) * 0.5 : 0;
          d.t = now;
        }
        d.x = e.clientX; d.y = e.clientY;
        this.kick();
      } else if (e.pointerType === 'mouse') {
        const [x, y] = local(e);
        this.setHover(this.hit(x, y));
      }
    });
    const end = (e) => {
      const d = this.drag;
      if (!d || d.id !== e.pointerId) return;
      stage.classList.remove('grabbing');
      if (!d.moved && e.type === 'pointerup') {
        const [x, y] = local(e);
        const t = this.hit(x, y);
        if (t) this.onPick?.(t);
      }
      if (performance.now() - d.t > 90) { this.vy = 0; this.vp = 0; }
      this.vy = Math.max(-6, Math.min(6, this.vy));
      this.vp = Math.max(-4, Math.min(4, this.vp));
      this.drag = null;
      this.idleAt = performance.now() + 2600;
      this.kick();
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', end);
    c.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !this.drag) this.setHover(null); });
  }
}
