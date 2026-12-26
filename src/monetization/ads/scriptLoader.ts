const loaded = new Map<string, Promise<void>>();

export function loadExternalScript(src: string, id: string): Promise<void> {
  if (typeof document === 'undefined') {
    return Promise.reject(new Error('No document'));
  }
  const existing = loaded.get(id);
  if (existing) return existing;

  const already = document.getElementById(id) as HTMLScriptElement | null;
  if (already) {
    const done = Promise.resolve();
    loaded.set(id, done);
    return done;
  }

  const promise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.id = id;
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
  loaded.set(id, promise);
  return promise;
}

export function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}
