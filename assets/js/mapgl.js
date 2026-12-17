// Detailed map: MapLibre GL + OpenFreeMap vector tiles, own dark style.
// Falls back to offline Natural Earth outlines when the tile server can't be reached.
import { C, loadScript, loadCSS, loadWorld } from './maputil.js';

const EMPTY = { type: 'FeatureCollection', features: [] };
const NAME = ['coalesce', ['get', 'name:de'], ['get', 'name_de'], ['get', 'name:latin'], ['get', 'name']];
const lineGeom = ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false];
const cls = (...v) => ['match', ['get', 'class'], v, true, false];
const OFM = 'https://tiles.openfreemap.org';
const hidden = 'rgba(255,75,55,0)';

export function mapStyle() {
  const road = (id, classes, color, minzoom, w0, w1) => ({
    id, type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom,
    filter: ['all', lineGeom, cls(...classes), ['!=', ['get', 'brunnel'], 'tunnel']],
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], minzoom, w0, 18, w1] },
  });
  const label = (id, classes, minzoom, maxzoom, size, color, font = 'Noto Sans Regular') => ({
    id, type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom, maxzoom,
    filter: cls(...classes),
    layout: { 'text-field': NAME, 'text-font': [font], 'text-size': size, 'text-max-width': 8, 'text-padding': 4 },
    paint: { 'text-color': color, 'text-halo-color': C.halo, 'text-halo-width': 1.4, 'text-halo-blur': 0.5 },
  });
  return {
    version: 8,
    glyphs: `${OFM}/fonts/{fontstack}/{range}.pbf`,
    sources: {
      omt: { type: 'vector', url: `${OFM}/planet` },
      relief: { type: 'raster', tiles: [`${OFM}/natural_earth/ne2sr/{z}/{x}/{y}.png`], tileSize: 256, maxzoom: 6, attribution: 'Natural Earth' },
      fbLand: { type: 'geojson', data: EMPTY, attribution: 'Natural Earth' },
      fbBorders: { type: 'geojson', data: EMPTY },
      route: { type: 'geojson', data: EMPTY, lineMetrics: true },
      stops: { type: 'geojson', data: EMPTY },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': C.ocean } },
      { id: 'fb-land', type: 'fill', source: 'fbLand', paint: { 'fill-color': C.land, 'fill-antialias': true } },
      { id: 'relief', type: 'raster', source: 'relief', paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 0, 0.5, 6, 0.36, 9, 0], 'raster-saturation': -1, 'raster-brightness-max': 0.42, 'raster-contrast': 0.18, 'raster-fade-duration': 0 } },
      { id: 'wood', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: cls('wood', 'forest'), paint: { 'fill-color': C.wood, 'fill-opacity': 0.7 } },
      { id: 'grass', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: cls('grass', 'farmland', 'wetland'), paint: { 'fill-color': C.grass, 'fill-opacity': 0.5 } },
      { id: 'sandice', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: cls('sand', 'ice', 'rock'), paint: { 'fill-color': ['match', ['get', 'class'], 'ice', C.ice, C.sand], 'fill-opacity': 0.75 } },
      { id: 'urban', type: 'fill', source: 'omt', 'source-layer': 'landuse', minzoom: 8, filter: cls('residential', 'suburb', 'neighbourhood', 'commercial', 'industrial'), paint: { 'fill-color': C.urban, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 8, 0.4, 13, 0.85] } },
      { id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': C.grass, 'fill-opacity': 0.45 } },
      { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', filter: ['!=', ['get', 'brunnel'], 'tunnel'], paint: { 'fill-color': C.ocean } },
      { id: 'waterway', type: 'line', source: 'omt', 'source-layer': 'waterway', minzoom: 6, filter: lineGeom, paint: { 'line-color': C.river, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.5, 14, 2.6] } },
      { id: 'building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 13, paint: { 'fill-color': C.bldg, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 15, 0.9] } },
      { id: 'border-state', type: 'line', source: 'omt', 'source-layer': 'boundary', minzoom: 4, filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': C.border, 'line-opacity': 0.16, 'line-width': 0.8, 'line-dasharray': [3, 2] } },
      { id: 'border-country', type: 'line', source: 'omt', 'source-layer': 'boundary', filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': C.border, 'line-opacity': 0.42, 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 0.6, 8, 1.4] } },
      { id: 'fb-borders', type: 'line', source: 'fbBorders', paint: { 'line-color': C.border, 'line-opacity': 0.32, 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 0.5, 8, 1.2] } },
      road('road-minor', ['minor', 'service', 'track'], C.minor, 12, 0.4, 7),
      road('road-secondary', ['secondary', 'tertiary'], C.secondary, 8, 0.4, 10),
      road('road-primary', ['primary', 'trunk'], C.primary, 6, 0.5, 12),
      road('road-motorway', ['motorway'], C.motorway, 5, 0.6, 14),
      { id: 'rail', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 10, filter: ['all', lineGeom, cls('rail')], paint: { 'line-color': C.rail, 'line-width': 1, 'line-dasharray': [3, 3] } },
      { id: 'water-name', type: 'symbol', source: 'omt', 'source-layer': 'water_name', minzoom: 3, filter: ['match', ['geometry-type'], ['Point', 'MultiPoint'], true, false], layout: { 'text-field': NAME, 'text-font': ['Noto Sans Italic'], 'text-size': 12, 'text-max-width': 7 }, paint: { 'text-color': C.water, 'text-halo-color': C.halo, 'text-halo-width': 1 } },
      label('place-village', ['village', 'hamlet', 'suburb'], 11, 24, 11.5, C.label2),
      label('place-town', ['town'], 8, 24, ['interpolate', ['linear'], ['zoom'], 8, 11.5, 14, 15], C.label2),
      label('place-city', ['city'], 4, 24, ['interpolate', ['linear'], ['zoom'], 4, 11.5, 12, 18], C.label, 'Noto Sans Bold'),
      label('place-country', ['country'], 2, 7, 13, C.label2, 'Noto Sans Bold'),
      { id: 'route-glow', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 8, 12, 16], 'line-blur': 8, 'line-gradient': ['step', ['line-progress'], 'rgba(255,75,55,0.5)', 1.01, hidden] } },
      { id: 'route-line', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 3, 2.4, 12, 4], 'line-gradient': ['step', ['line-progress'], C.route, 1.01, hidden] } },
      { id: 'stop-halo', type: 'circle', source: 'stops', paint: { 'circle-radius': 22, 'circle-color': C.route, 'circle-opacity': 0.12, 'circle-blur': 0.6 } },
    ],
  };
}

export class GLMap {
  constructor(container) {
    this.el = container;
    this.tilesOK = false;
    this.fallbackLoaded = false;
  }

  async init() {
    loadCSS('assets/vendor/maplibre-gl.css');
    if (!window.maplibregl) await loadScript('assets/vendor/maplibre-gl.js');
    const ml = window.maplibregl;
    const map = new ml.Map({
      container: this.el, style: mapStyle(), center: [10, 50], zoom: 2,
      attributionControl: false, maxPitch: 60, fadeDuration: 180, pitchWithRotate: false, touchPitch: false,
      dragRotate: false, renderWorldCopies: true,
    });
    this.map = map;
    map.touchZoomRotate.disableRotation();
    map.addControl(new ml.AttributionControl({ compact: true }), 'top-right');
    // start with the credits folded into the small (i) button so they never cover a marker
    const fold = () => this.el.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
    map.once('idle', fold);
    setTimeout(fold, 900);
    map.on('error', (e) => {
      const msg = String(e?.error?.url || e?.error?.message || '');
      if (!this.tilesOK && (e.sourceId === 'omt' || e.sourceId === 'relief' || msg.includes('openfreemap'))) this.loadFallback();
    });
    map.on('sourcedata', (e) => { if (!this.tilesOK && e.sourceId === 'omt' && e.tile) this.markTiles(); });
    // the style is inline: sources can be used as soon as it is parsed, tiles may still be loading
    if (!map.isStyleLoaded()) await new Promise((r) => map.once('style.load', r));
    setTimeout(() => { if (!this.tilesOK) this.loadFallback(); }, 2500);
    return this;
  }

  markTiles() {
    this.tilesOK = true;
    this.map.setPaintProperty('bg', 'background-color', C.land);
    this.map.setLayoutProperty('fb-land', 'visibility', 'none');
    this.map.setLayoutProperty('fb-borders', 'visibility', 'none');
  }

  async loadFallback() {
    if (this.fallbackLoaded) return;
    this.fallbackLoaded = true;
    try {
      const w = await loadWorld();
      this.map.getSource('fbLand').setData(w.land);
      this.map.getSource('fbBorders').setData(w.borders);
    } catch { this.fallbackLoaded = false; }
  }

  resize() { this.map.resize(); }

  setRoute(coords) {
    this.map.getSource('route').setData(coords.length > 1 ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } } : EMPTY);
  }

  setStops(points) {
    this.map.getSource('stops').setData({ type: 'FeatureCollection', features: points.map((p) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: p } })) });
  }

  addMarker(el, lngLat) {
    return new window.maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat(lngLat).addTo(this.map);
  }

  routeProgress(p) {
    const v = Math.max(0.0001, p);
    this.map.setPaintProperty('route-line', 'line-gradient', ['step', ['line-progress'], C.route, v, hidden]);
    this.map.setPaintProperty('route-glow', 'line-gradient', ['step', ['line-progress'], 'rgba(255,75,55,0.5)', v, hidden]);
  }

  fitZoom(bounds, padding) { return this.map.cameraForBounds(bounds, { padding })?.zoom ?? 6; }
  jumpTo(o) { this.map.jumpTo(o); }
  flyTo(o) { this.map.flyTo({ ...o, essential: true }); }
  fitTo(bounds, { padding, duration, maxZoom = 10 }) {
    this.map.fitBounds(bounds, { padding, pitch: 0, bearing: 0, maxZoom, duration, essential: true });
  }
}
