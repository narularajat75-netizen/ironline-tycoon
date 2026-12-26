export function isDebugMode(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    if (params.get('debug') === '1') return true;
    return window.localStorage.getItem('ironline_debug') === '1';
  } catch {
    return false;
  }
}
