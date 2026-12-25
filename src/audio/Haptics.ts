/**
 * Safe Mobile Haptics Bridge for Ironline Tycoon: Rail Empire
 * Zero-dependency Capacitor Haptics plugin wrapper with `navigator.vibrate` fallback.
 * Throttled per pattern so 100+ simultaneous train deliveries never lock the motor.
 */

export type HapticStyle = 'light' | 'medium' | 'heavy' | 'success' | 'coin';

interface CapacitorHapticsPlugin {
  impact?: (options: { style: 'LIGHT' | 'MEDIUM' | 'HEAVY' }) => Promise<void> | void;
  notification?: (options: { type: 'SUCCESS' | 'WARNING' | 'ERROR' }) => Promise<void> | void;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  isPluginAvailable?: (name: string) => boolean;
  Plugins?: {
    Haptics?: CapacitorHapticsPlugin;
  };
}

const COOLDOWNS_MS: Record<HapticStyle, number> = {
  light: 28,
  medium: 45,
  heavy: 80,
  success: 120,
  coin: 70,
};

const VIBRATE_PATTERNS: Record<HapticStyle, number | number[]> = {
  light: 10,
  medium: 20,
  heavy: 36,
  success: [14, 42, 24],
  coin: 8,
};

const IMPACT_MAP: Record<Exclude<HapticStyle, 'success'>, 'LIGHT' | 'MEDIUM' | 'HEAVY'> = {
  light: 'LIGHT',
  medium: 'MEDIUM',
  heavy: 'HEAVY',
  coin: 'LIGHT',
};

function getNativeHapticsPlugin(): CapacitorHapticsPlugin | null {
  const cap = (globalThis as { Capacitor?: CapacitorGlobal }).Capacitor;
  if (!cap?.Plugins?.Haptics) return null;
  if (typeof cap.isNativePlatform === 'function' && !cap.isNativePlatform()) {
    return null;
  }
  if (typeof cap.isPluginAvailable === 'function' && !cap.isPluginAvailable('Haptics')) {
    return null;
  }
  return cap.Plugins.Haptics;
}

function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

export class HapticsController {
  private enabled = true;
  private lastFired: Record<HapticStyle, number> = {
    light: -Infinity,
    medium: -Infinity,
    heavy: -Infinity,
    success: -Infinity,
    coin: -Infinity,
  };

  setEnabled(enabled: boolean): void {
    this.enabled = Boolean(enabled);
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  light(): void {
    this.dispatch('light');
  }

  medium(): void {
    this.dispatch('medium');
  }

  heavy(): void {
    this.dispatch('heavy');
  }

  success(): void {
    this.dispatch('success');
  }

  coin(): void {
    this.dispatch('coin');
  }

  trigger(style: HapticStyle): void {
    this.dispatch(style);
  }

  private dispatch(style: HapticStyle): void {
    if (!this.enabled) return;

    const now = nowMs();
    if (now - this.lastFired[style] < COOLDOWNS_MS[style]) {
      return;
    }
    this.lastFired[style] = now;

    const native = getNativeHapticsPlugin();
    if (native) {
      try {
        const result =
          style === 'success'
            ? native.notification?.({ type: 'SUCCESS' })
            : native.impact?.({ style: IMPACT_MAP[style] });

        if (result && typeof (result as Promise<void>).catch === 'function') {
          void (result as Promise<void>).catch(() => {
            this.vibrateFallback(style);
          });
        }
        return;
      } catch {
        // Fall through to Web Vibration API.
      }
    }

    this.vibrateFallback(style);
  }

  private vibrateFallback(style: HapticStyle): void {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
      return;
    }
    try {
      navigator.vibrate(VIBRATE_PATTERNS[style]);
    } catch {
      // Browsers may block vibrate before user gesture or on unsupported devices.
    }
  }
}

export const haptics = new HapticsController();
export default haptics;
