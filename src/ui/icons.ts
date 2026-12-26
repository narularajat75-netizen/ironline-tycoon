/** Inline SVG icons — crisp on every DPR, no emoji fallback mismatch. */

function svg(body: string, view = '0 0 24 24'): string {
  return `<svg class="ico" viewBox="${view}" aria-hidden="true" focusable="false">${body}</svg>`;
}

export const ICONS = {
  coin: svg(
    '<circle cx="12" cy="12" r="9" fill="#f5b83d" stroke="#9e5a08" stroke-width="1.4"/><circle cx="12" cy="12" r="5.2" fill="none" stroke="#ffe08a" stroke-width="1.3"/><path d="M12 8.2v7.6M10 10.2h3.1a1.5 1.5 0 0 1 0 3H10" fill="none" stroke="#7a4306" stroke-width="1.3" stroke-linecap="round"/>',
  ),
  gem: svg(
    '<path d="M12 3.2 20 9.1 12 20.8 4 9.1 12 3.2Z" fill="#38bdf8" stroke="#075985" stroke-width="1.2"/><path d="M12 3.2 15.6 9.1H8.4L12 3.2Z" fill="#bae6fd"/>',
  ),
  settings: svg(
    '<circle cx="12" cy="12" r="3.1" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 3.4v2.2M12 18.4v2.2M3.4 12h2.2M18.4 12h2.2M5.8 5.8l1.6 1.6M16.6 16.6l1.6 1.6M18.2 5.8l-1.6 1.6M7.4 16.6l-1.6 1.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  ),
  mute: svg(
    '<path d="M4.5 9.2h3.1L12 5.8v12.4L7.6 14.8H4.5V9.2Z" fill="currentColor"/><path d="m15.2 9.2 4.4 5.6M19.6 9.2l-4.4 5.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  ),
  sound: svg(
    '<path d="M4.5 9.2h3.1L12 5.8v12.4L7.6 14.8H4.5V9.2Z" fill="currentColor"/><path d="M15.2 9.1a3.6 3.6 0 0 1 0 5.8M17.4 7a6.2 6.2 0 0 1 0 10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  ),
  gift: svg(
    '<rect x="4" y="10" width="16" height="10" rx="1.6" fill="#f5b83d"/><rect x="3.2" y="7.2" width="17.6" height="3.4" rx="1" fill="#ffe08a"/><path d="M12 7.2v12.8" stroke="#9e5a08" stroke-width="1.4"/><path d="M12 7.2c-2.4-3.4-6-1.4-4.2.8 1 .9 2.7.6 4.2-.8Zm0 0c2.4-3.4 6-1.4 4.2.8-1 .9-2.7.6-4.2-.8Z" fill="#ef4444"/>',
  ),
  bolt: svg(
    '<path d="M13.2 2.8 6.4 13.1h4.3L9.6 21.2l8.2-11.4h-4.5L13.2 2.8Z" fill="#ffe08a" stroke="#9e5a08" stroke-width="1"/>',
  ),
  tracks: svg(
    '<path d="M5 19.5 9.2 4.5M19 19.5 14.8 4.5M7.4 10.2h9.2M6.4 14.8h11.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  ),
  factory: svg(
    '<path d="M3.8 20.2V10.4l5.2 3.1V10.4l5.2 3.1V8.2h6v12H3.8Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M16.4 8.2V4.8h2.4v3.4" fill="none" stroke="currentColor" stroke-width="1.7"/>',
  ),
  crew: svg(
    '<circle cx="12" cy="8" r="3.1" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M5.4 19.2c.8-3.3 3.2-5 6.6-5s5.8 1.7 6.6 5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  ),
  goals: svg(
    '<rect x="5" y="3.8" width="14" height="16.4" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8.2 9h7.6M8.2 12.4h7.6M8.2 15.8h4.6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  ),
  ipo: svg(
    '<path d="M4.2 16.8 9 11.4l3.4 3.2 7.4-8.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M14.6 6.4h5.2v5.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  ),
  shop: svg(
    '<path d="M4.4 9.2 6 4.8h12l1.6 4.4v1.6a2.4 2.4 0 0 1-4.8 0 2.4 2.4 0 0 1-4.8 0 2.4 2.4 0 0 1-4.8 0V9.2Z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M6.2 12.6V19.2h11.6v-6.6" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  ),
  steam: svg(
    '<rect x="3.2" y="11.2" width="13.4" height="5.4" rx="1.2" fill="#148a4a"/><rect x="6.2" y="7.2" width="5.2" height="4.4" rx="0.8" fill="#e0b03a"/><circle cx="7.2" cy="17.6" r="1.8" fill="#e0b03a"/><circle cx="13.4" cy="17.6" r="1.8" fill="#e0b03a"/><path d="M16.6 13.2h3.4l1.4 2.2h-4.8" fill="#d32222"/>',
  ),
  diesel: svg(
    '<rect x="3" y="9.4" width="18" height="6.2" rx="1.4" fill="#7c1e2c"/><rect x="5" y="7.2" width="6.4" height="3" rx="0.6" fill="#f4e6c4"/><circle cx="7.4" cy="17.2" r="1.7" fill="#e0b03a"/><circle cx="16.4" cy="17.2" r="1.7" fill="#e0b03a"/>',
  ),
  electric: svg(
    '<rect x="3.2" y="9.6" width="17.6" height="5.8" rx="2.4" fill="#f6f3ec"/><rect x="3.2" y="13.2" width="17.6" height="1.6" fill="#1aa8a4"/><rect x="5.4" y="11" width="4.2" height="2.4" rx="0.5" fill="#1a2834"/><circle cx="7.6" cy="17.1" r="1.6" fill="#1aa8a4"/><circle cx="16.4" cy="17.1" r="1.6" fill="#1aa8a4"/>',
  ),
  maglev: svg(
    '<rect x="2.8" y="10.2" width="18.4" height="5.2" rx="2.6" fill="#f6f3ec"/><path d="M4 16.8h16" stroke="#1aa8a4" stroke-width="1.6" stroke-linecap="round"/><circle cx="12" cy="12.8" r="1.3" fill="#1a2834"/>',
  ),
  lock: svg(
    '<rect x="6" y="10.4" width="12" height="9" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8.4 10.4V8.2a3.6 3.6 0 0 1 7.2 0v2.2" fill="none" stroke="currentColor" stroke-width="1.7"/>',
  ),
  video: svg(
    '<rect x="3.4" y="6.4" width="12.4" height="11.2" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="m15.8 10.2 4.6-2.4v8.4l-4.6-2.4v-3.6Z" fill="currentColor"/>',
  ),
} as const;

export function locoIcon(loco: 'steam' | 'diesel' | 'electric' | 'maglev'): string {
  return ICONS[loco];
}
