/** Original portrait marks for the six story characters. */

export type SpeakerId = 'clara' | 'barnaby' | 'bruno' | 'priya' | 'dot' | 'otto';

const PORTRAITS: Record<SpeakerId, string> = {
  clara: `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="#1f2a4a"/><circle cx="32" cy="36" r="16" fill="#8d5a3c"/><path d="M16 30c2-14 30-16 32 0-6-8-26-8-32 0z" fill="#2a1a14"/><path d="M18 28c8-10 22-10 28 0" fill="none" stroke="#c23b3b" stroke-width="4"/><circle cx="26" cy="36" r="2" fill="#1f2a4a"/><circle cx="38" cy="36" r="2" fill="#1f2a4a"/><path d="M27 43c3 3 7 3 10 0" fill="none" stroke="#5a2e22" stroke-width="1.6"/><rect x="18" y="48" width="28" height="12" rx="4" fill="#243656"/></svg>`,
  barnaby: `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="#5b2d6e"/><circle cx="32" cy="38" r="15" fill="#f0c7a4"/><ellipse cx="32" cy="18" rx="14" ry="6" fill="#2b2a33"/><rect x="24" y="10" width="16" height="10" rx="2" fill="#2b2a33"/><path d="M22 40c4 3 16 3 20 0" stroke="#6b3a2a" stroke-width="2" fill="none"/><circle cx="26" cy="36" r="1.8" fill="#2b2a33"/><circle cx="38" cy="36" r="1.8" fill="#2b2a33"/><path d="M20 50h24v10H20z" fill="#7a3d8c"/></svg>`,
  bruno: `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="#8a3b24"/><circle cx="32" cy="34" r="16" fill="#c9845a"/><path d="M18 30c4-12 24-12 28 0v4H18z" fill="#2b2a33"/><path d="M20 28h24" stroke="#c23b3b" stroke-width="4"/><circle cx="26" cy="36" r="2" fill="#2b2a33"/><circle cx="38" cy="36" r="2" fill="#2b2a33"/><path d="M24 44c5 4 11 4 16 0" stroke="#5a2e22" stroke-width="1.6" fill="none"/><rect x="16" y="48" width="32" height="12" rx="3" fill="#3d4a3a"/></svg>`,
  priya: `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="#1aa8a4"/><circle cx="32" cy="36" r="15" fill="#b97852"/><path d="M18 32c2-14 26-14 28 2-8-6-20-6-28-2z" fill="#1c232b"/><rect x="22" y="34" width="8" height="5" rx="1" fill="none" stroke="#e0a93b" stroke-width="1.4"/><rect x="34" y="34" width="8" height="5" rx="1" fill="none" stroke="#e0a93b" stroke-width="1.4"/><path d="M30 36.5h4" stroke="#e0a93b" stroke-width="1.4"/><path d="M27 44c3 2 7 2 10 0" stroke="#5a2e22" stroke-width="1.5" fill="none"/><rect x="18" y="49" width="28" height="11" rx="3" fill="#1f6f6c"/></svg>`,
  dot: `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="#b3261e"/><circle cx="32" cy="36" r="15" fill="#f3d2b5"/><path d="M18 30c3-12 25-12 28 1-7-5-21-5-28-1z" fill="#d9d3c7"/><rect x="22" y="16" width="20" height="8" rx="3" fill="#b3261e"/><circle cx="26" cy="36" r="1.8" fill="#2b2a33"/><circle cx="38" cy="36" r="1.8" fill="#2b2a33"/><path d="M26 43c4 3 8 3 12 0" stroke="#b3261e" stroke-width="1.8" fill="none"/><rect x="18" y="49" width="28" height="11" rx="3" fill="#8e1f1a"/></svg>`,
  otto: `<svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="32" fill="#3e5c73"/><circle cx="32" cy="38" r="15" fill="#f0d2b4"/><path d="M16 28c6-16 26-16 32 0-4-4-8-2-10-6-4 6-10 4-12 8-4-4-8-2-10-2z" fill="#f4f1ea"/><circle cx="26" cy="36" r="4" fill="none" stroke="#2b2a33" stroke-width="1.5"/><circle cx="38" cy="36" r="4" fill="#7fb6d6" stroke="#2b2a33" stroke-width="1.5"/><path d="M27 45c3 2 7 2 10 0" stroke="#5a2e22" stroke-width="1.5" fill="none"/><rect x="18" y="50" width="28" height="10" rx="3" fill="#f4f1ea"/></svg>`,
};

export function portraitSvg(speaker: string): string {
  return PORTRAITS[(speaker as SpeakerId)] ?? PORTRAITS.clara;
}

export function speakerName(speaker: string): string {
  const names: Record<string, string> = {
    clara: 'Clara Vance',
    barnaby: 'Barnaby Quill',
    bruno: 'Bruno Castell',
    priya: 'Priya Raman',
    dot: 'Dot Bellweather',
    otto: 'Professor Otto Lindqvist',
  };
  return names[speaker] ?? 'Clara Vance';
}
