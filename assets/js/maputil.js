// Shared bits for both map renderers.
export const C = {
  ocean: '#071317', land: '#1b2b2e', land2: '#1f3033', wood: '#1d302d', grass: '#20312e', sand: '#2e2f28', ice: '#2a383e',
  urban: '#233437', bldg: '#2a3c3f', river: '#0f2a31', border: '#b3a487',
  motorway: '#8f7d60', primary: '#6f6858', secondary: '#525249', minor: '#3a403e', rail: '#4a4f4c',
  label: '#ece3d0', label2: '#b6ae9c', water: '#5e8a92', halo: '#071317', route: '#ff4b37',
};

export function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.onload = res; s.onerror = () => rej(new Error('script ' + src));
    document.head.append(s);
  });
}

export function loadCSS(href) {
  if (document.querySelector(`link[href="${href}"]`)) return;
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.append(l);
}

// Natural Earth land + country borders (offline, ships with the site)
let worldP = null;
export function loadWorld() {
  worldP ??= (async () => {
    if (!window.topojson) await loadScript('assets/vendor/topojson-client.min.js');
    const topo = await (await fetch('assets/geo/countries-50m.json')).json();
    const tj = window.topojson;
    return {
      land: tj.feature(topo, topo.objects.land),
      borders: tj.mesh(topo, topo.objects.countries, (a, b) => a !== b),
    };
  })().catch((e) => { worldP = null; throw e; });
  return worldP;
}

export function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

// gentle curved path through the stops (quadratic arcs between neighbours), [lon, lat] pairs
export function curve(pts) {
  if (pts.length < 2) return pts;
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, dx = x1 - x0, dy = y1 - y0;
    const bend = 0.16 * (i % 2 ? -1 : 1);
    const qx = mx - dy * bend, qy = my + dx * bend;
    const N = 28;
    for (let k = i ? 1 : 0; k <= N; k++) {
      const t = k / N, u = 1 - t;
      out.push([u * u * x0 + 2 * u * t * qx + t * t * x1, u * u * y0 + 2 * u * t * qy + t * t * y1]);
    }
  }
  return out;
}

// [[west, south], [east, north]]
export function boundsOf(points) {
  if (!points.length) return null;
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [lon, lat] of points) { w = Math.min(w, lon); e = Math.max(e, lon); s = Math.min(s, lat); n = Math.max(n, lat); }
  return [[w, s], [e, n]];
}
