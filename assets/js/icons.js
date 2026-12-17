// Inline SVG icons (stroke = currentColor)
const s = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;

export const icon = {
  back: s('<path d="M15 5l-7 7 7 7"/>'),
  next: s('<path d="M9 5l7 7-7 7"/>'),
  close: s('<path d="M6 6l12 12M18 6L6 18"/>'),
  arrowR: s('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  arrowL: s('<path d="M19 12H5M11 6l-6 6 6 6"/>'),
  route: s('<circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M8 18h7.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H16"/>'),
  cal: s('<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
  pin: s('<path d="M12 21s-6.5-6.1-6.5-11.2A6.5 6.5 0 0 1 12 3.3a6.5 6.5 0 0 1 6.5 6.5C18.5 14.9 12 21 12 21z"/><circle cx="12" cy="9.8" r="2.4"/>'),
  photo: s('<rect x="3.5" y="5" width="17" height="14" rx="3"/><circle cx="9" cy="10" r="1.7"/><path d="M20.5 15.5l-4.5-4.5-8.5 8"/>'),
  stops: s('<circle cx="6" cy="6" r="2.2"/><circle cx="18" cy="12" r="2.2"/><circle cx="7" cy="19" r="2.2"/><path d="M8 7l8 4M16 13.5l-7 4.5"/>'),
  km: s('<path d="M4 17c3-6 6 2 9-4s5-3 7-6"/><circle cx="4" cy="17" r="1.6"/><circle cx="20" cy="7" r="1.6"/>'),
  lock: s('<rect x="5" y="10.5" width="14" height="10" rx="2.6"/><path d="M8.2 10.5V7.8a3.8 3.8 0 0 1 7.6 0v2.7"/>'),
  unlock: s('<rect x="5" y="10.5" width="14" height="10" rx="2.6"/><path d="M8.2 10.5V7.8a3.8 3.8 0 0 1 7.3-1.5"/>'),
  link: s('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  check: s('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  nfc: s('<path d="M6 8.5a5 5 0 0 1 0 7M9.5 6a9 9 0 0 1 0 12M13 3.5a13 13 0 0 1 0 17"/>'),
  globe: s('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.6 3.6 5.4 3.6 8.5s-1 5.9-3.6 8.5c-2.6-2.6-3.6-5.4-3.6-8.5s1-5.9 3.6-8.5z"/>'),
  expand: s('<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>'),
};

// Solid map pin (teardrop) used as brand mark
export const pinSolid = `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 4C19.3 4 9 14 9 26.4 9 42.6 28.2 60.3 30.4 62.3a2.4 2.4 0 0 0 3.2 0C35.8 60.3 55 42.6 55 26.4 55 14 44.7 4 32 4z" fill="currentColor"/><circle cx="32" cy="26" r="8.5" fill="#0a1416"/></svg>`;
