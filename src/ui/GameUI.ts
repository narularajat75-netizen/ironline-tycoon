/**
 * GameUI — One-Handed Portrait (9:16) Tactile DOM UI Controller
 * Wires GameEngine, AudioEngine, Haptics, BillingService, and AdRevenueManager.
 * Throttles card list renders to avoid layout thrash while keeping KPI counters instant.
 */

import type {
  ActiveEvent,
  BulkMode,
  RegionId,
  TabId,
} from '../core/types.ts';
import {
  DAILY_REWARDS,
  MANAGERS,
  REGION_MAP,
  REGIONS,
} from '../data/gameData.ts';
import {
  calcFactoryBonusPct,
  calcOfflineExtraCapHours,
  calcPrestigeMultiplier,
  calcRegionModifiers,
  calcTrackIncomePerTrip,
  calcTrackSpeed,
  calcTrainsForLevel,
  formatMoney,
} from '../economy/math.ts';
import { GameEngine, type EngineSnapshot } from '../game/GameEngine.ts';
import {
  PRODUCT_CATALOG,
  REWARDED_AD_PLACEMENTS,
  type ProductDef,
  type RewardedAdPlacementId,
} from '../monetization/catalog.ts';
import { BillingService } from '../monetization/BillingService.ts';
import { haptics } from '../audio/Haptics.ts';
import { audioEngine } from '../audio/AudioEngine.ts';
import { ICONS, locoIcon } from './icons.ts';
import type { AdPortalId } from '../monetization/ads/types.ts';
import { portalHidesIap, portalRequiresBreakAds } from '../monetization/ads/portalDetect.ts';

type ModalId = 'none' | 'offline' | 'daily' | 'ipo' | 'settings';
type CoachStep = 'tap' | 'upgrade' | 'done';

const COACH_KEY = 'ironline_coach_v1';

const ROLE_LABELS: Record<string, string> = {
  auto_dispatch: 'AUTO',
  speed_boost: 'SPEED',
  cargo_value: 'VALUE',
  upgrade_discount: 'DISC',
  offline_cap: 'OFFLINE',
  surge_chance: 'SURGE',
};

const TAB_DEFS: readonly { id: TabId; icon: string; label: string }[] = [
  { id: 'tracks', icon: ICONS.tracks, label: 'Tracks' },
  { id: 'factories', icon: ICONS.factory, label: 'Factory' },
  { id: 'managers', icon: ICONS.crew, label: 'Crew' },
  { id: 'contracts', icon: ICONS.goals, label: 'Goals' },
  { id: 'prestige', icon: ICONS.ipo, label: 'IPO' },
  { id: 'shop', icon: ICONS.shop, label: 'Shop' },
];

const BULK_MODES: readonly BulkMode[] = [1, 10, 100, 'MAX'];

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}:${String(rem).padStart(2, '0')}`;
  return `${rem}s`;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface GameUICallbacks {
  onAdCompleted?: (placementId: RewardedAdPlacementId, instantClaim: boolean) => void;
  onAdCanceled?: (placementId: RewardedAdPlacementId) => void;
  onAdOffered?: (placementId: RewardedAdPlacementId) => void;
  onAdTapped?: (placementId: RewardedAdPlacementId) => void;
  getAdRevenueSummary?: () => { impressions: number; estRevenueUsd: number; arpdauUsd: number };
  portal?: AdPortalId;
  requestMidgame?: () => Promise<void>;
  onGameplayBreak?: (paused: boolean) => void;
  onPortalPlay?: () => Promise<void>;
}

export class GameUI {
  private readonly root: HTMLElement;
  private readonly engine: GameEngine;
  private readonly billing: BillingService;
  private readonly callbacks: GameUICallbacks;

  private activeTab: TabId = 'tracks';
  private activeModal: ModalId = 'none';
  private lastDeckRenderMs = 0;
  private lastCashBounceMs = 0;
  private lastCashSeen = 0;
  private displayedCash = 0;
  private busyAction = false;
  private coachStep: CoachStep = 'done';
  private readonly portal: AdPortalId;
  private unsubscribe: (() => void) | null = null;
  private resizeObserver: ResizeObserver | null = null;

  // Cached DOM refs for fast zero-thrash KPI updates
  private shellEl!: HTMLElement;
  private canvasEl!: HTMLCanvasElement;
  private cashPillEl!: HTMLElement;
  private cashValueEl!: HTMLElement;
  private cpsValueEl!: HTMLElement;
  private gemValueEl!: HTMLElement;
  private sfxBtnEl!: HTMLButtonElement;
  private fpsBtnEl!: HTMLButtonElement;
  private eventBannerEl!: HTMLElement;
  private eventLabelEl!: HTMLElement;
  private eventTimerEl!: HTMLElement;
  private overdriveLabelEl!: HTMLElement;
  private overdriveFillEl!: HTMLElement;
  private regionStripEl!: HTMLElement;
  private overdrivePillEl!: HTMLButtonElement;
  private dailyBadgeBtnEl!: HTMLButtonElement;
  private offlineBannerEl!: HTMLButtonElement;
  private tapHintEl!: HTMLElement;
  private coachEl!: HTMLElement;
  private splashEl!: HTMLElement;
  private pauseEl!: HTMLElement;
  private bulkBarEl!: HTMLElement;
  private cardsScrollEl!: HTMLElement;
  private tabBarEl!: HTMLElement;
  private modalBackdropEl!: HTMLElement;
  private modalCardEl!: HTMLElement;
  private toastStackEl!: HTMLElement;

  private tapHintDismissed = false;

  constructor(
    root: HTMLElement,
    engine: GameEngine,
    billing: BillingService,
    callbacks: GameUICallbacks = {},
  ) {
    this.root = root;
    this.engine = engine;
    this.billing = billing;
    this.callbacks = callbacks;
    this.portal = callbacks.portal ?? billing.adPortal;
    this.coachStep = this.readCoachStep();

    this.buildShell();
    this.bindEvents();
    this.engine.mountCanvas(this.canvasEl);
    this.updateHudCashTarget();

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.engine.resize();
        this.updateHudCashTarget();
      });
      this.resizeObserver.observe(this.shellEl);
    }

    this.unsubscribe = this.engine.subscribe((snap) => this.onSnapshot(snap));

    // Surface offline earnings modal gracefully on return (never spam empty cold start)
    const pending = this.engine.getPendingOffline();
    if (pending && pending.earned > 0 && pending.elapsedSec >= 60) {
      this.openModal('offline');
    } else if (this.engine.canClaimDailyToday() && this.coachStep === 'done') {
      this.dailyBadgeBtnEl.classList.add('has-dot');
    }

    this.syncCoach();
    if (portalRequiresBreakAds(this.portal)) {
      this.splashEl.classList.remove('hidden');
    }
  }

  public setPauseOverlay(visible: boolean, reason: 'ad' | 'resume_gate' = 'ad'): void {
    this.pauseEl.classList.toggle('hidden', !visible);
    this.pauseEl.dataset.reason = reason;
    const label = this.pauseEl.querySelector('.pause-copy');
    if (label) {
      label.textContent =
        reason === 'resume_gate' ? 'Tap to continue dispatching' : 'Ad break — railway paused';
    }
  }

  public destroy(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
  }

  public showToast(
    message: string,
    variant: 'info' | 'success' | 'warning' | 'error' = 'info',
  ): void {
    const el = document.createElement('div');
    el.className = `toast toast-${variant}`;
    el.textContent = message;
    this.toastStackEl.appendChild(el);
    window.setTimeout(() => {
      el.remove();
    }, 2800);
  }

  private buildShell(): void {
    this.root.innerHTML = `
      <div class="app-shell">
        <header class="top-hud">
          <div class="hud-kpis">
            <div class="hud-cash-pill" id="hud-cash-pill" aria-label="Cash balance">
              <div class="cash-row">
                <span class="cash-coin-dot" aria-hidden="true">${ICONS.coin}</span>
                <span class="cash-value num" id="hud-cash-value">$0</span>
              </div>
              <span class="cps-value num" id="hud-cps-value">$0/s</span>
            </div>
            <div class="hud-gem-pill" aria-label="Gems balance">
              <span class="gem-icon" aria-hidden="true">${ICONS.gem}</span>
              <span class="gem-value num" id="hud-gem-value">0</span>
            </div>
          </div>
          <div class="hud-actions">
            <button type="button" class="hud-icon-btn" id="btn-sfx" aria-label="Toggle sound effects" title="SFX">${ICONS.sound}</button>
            <button type="button" class="hud-icon-btn" id="btn-settings" aria-label="Settings" title="Settings">${ICONS.settings}</button>
          </div>
        </header>

        <section class="event-ribbon" aria-live="polite">
          <div class="event-banner event-idle" id="event-banner">
            <span class="event-label" id="event-label">All Lines Nominal</span>
            <span class="event-timer num" id="event-timer">LIVE</span>
          </div>
          <div class="overdrive-meter">
            <span class="overdrive-meter-label" id="overdrive-label">BOOST</span>
            <div class="overdrive-track">
              <div class="overdrive-fill" id="overdrive-fill" style="transform: scaleX(0)"></div>
            </div>
          </div>
        </section>

        <nav class="region-strip" id="region-strip" aria-label="Rail regions"></nav>

        <main class="viewport-wrap" id="viewport-wrap">
          <canvas class="game-canvas" id="game-canvas"></canvas>
          <button type="button" class="daily-badge-btn" id="btn-daily" aria-label="Daily rewards">
            ${ICONS.gift} <span>Daily</span>
            <span class="tab-dot hidden" id="daily-dot"></span>
          </button>
          <button type="button" class="offline-banner hidden" id="offline-banner"></button>
          <div class="tap-boost-hint" id="tap-hint">Tap rails to boost</div>
          <button type="button" class="overdrive-pill" id="overdrive-pill">
            ${ICONS.bolt} <span>Tap Boost</span>
          </button>
          <div class="coach-card hidden" id="coach-card" role="status">
            <div class="coach-kicker">Stationmaster tip</div>
            <div class="coach-title" id="coach-title">Tap the rails</div>
            <div class="coach-body" id="coach-body">Every tap sparks Overdrive and sends trains faster.</div>
          </div>
        </main>

        <section class="deck">
          <div class="bulk-bar" id="bulk-bar">
            <span class="bulk-label" id="deck-context-label">Track Upgrades</span>
            <div class="bulk-group" role="group" aria-label="Bulk upgrade quantity">
              ${BULK_MODES.map(
                (m) => `<button type="button" class="bulk-btn num" data-bulk="${m}">${m === 'MAX' ? 'MAX' : `x${m}`}</button>`,
              ).join('')}
            </div>
          </div>
          <div class="cards-scroll" id="cards-scroll"></div>
        </section>

        <nav class="tab-bar" id="tab-bar" aria-label="Main navigation">
          ${TAB_DEFS.map(
            (t) => `
            <button type="button" class="tab-btn${t.id === this.activeTab ? ' active' : ''}" data-tab="${t.id}">
              <span class="tab-icon" aria-hidden="true">${t.icon}</span>
              <span class="tab-label">${t.label}</span>
              <span class="tab-dot hidden" data-tab-dot="${t.id}"></span>
            </button>`,
          ).join('')}
        </nav>

        <div class="modal-backdrop" id="modal-backdrop" role="dialog" aria-modal="true">
          <div class="modal-card" id="modal-card"></div>
        </div>

        <div class="toast-stack" id="toast-stack" aria-live="polite"></div>

        <div class="portal-splash hidden" id="portal-splash">
          <div class="portal-splash-card">
            <div class="portal-kicker">Ironline Tycoon</div>
            <div class="portal-title">Rail Empire</div>
            <p>Dispatch steam, diesel, electric, and maglev lines. Optional videos boost profit — never required.</p>
            <button type="button" class="buy-btn buy-brass portal-play" id="btn-portal-play">
              <span>Play</span>
            </button>
          </div>
        </div>

        <button type="button" class="pause-overlay hidden" id="pause-overlay">
          <span class="pause-copy">Ad break — railway paused</span>
        </button>
      </div>
    `;

    this.shellEl = this.root.querySelector('.app-shell') as HTMLElement;
    this.canvasEl = this.root.querySelector('#game-canvas') as HTMLCanvasElement;
    this.cashPillEl = this.root.querySelector('#hud-cash-pill') as HTMLElement;
    this.cashValueEl = this.root.querySelector('#hud-cash-value') as HTMLElement;
    this.cpsValueEl = this.root.querySelector('#hud-cps-value') as HTMLElement;
    this.gemValueEl = this.root.querySelector('#hud-gem-value') as HTMLElement;
    this.sfxBtnEl = this.root.querySelector('#btn-sfx') as HTMLButtonElement;
    this.fpsBtnEl = this.root.querySelector('#btn-settings') as HTMLButtonElement;
    this.eventBannerEl = this.root.querySelector('#event-banner') as HTMLElement;
    this.eventLabelEl = this.root.querySelector('#event-label') as HTMLElement;
    this.eventTimerEl = this.root.querySelector('#event-timer') as HTMLElement;
    this.overdriveLabelEl = this.root.querySelector('#overdrive-label') as HTMLElement;
    this.overdriveFillEl = this.root.querySelector('#overdrive-fill') as HTMLElement;
    this.regionStripEl = this.root.querySelector('#region-strip') as HTMLElement;
    this.overdrivePillEl = this.root.querySelector('#overdrive-pill') as HTMLButtonElement;
    this.dailyBadgeBtnEl = this.root.querySelector('#btn-daily') as HTMLButtonElement;
    this.offlineBannerEl = this.root.querySelector('#offline-banner') as HTMLButtonElement;
    this.tapHintEl = this.root.querySelector('#tap-hint') as HTMLElement;
    this.coachEl = this.root.querySelector('#coach-card') as HTMLElement;
    this.splashEl = this.root.querySelector('#portal-splash') as HTMLElement;
    this.pauseEl = this.root.querySelector('#pause-overlay') as HTMLElement;
    this.bulkBarEl = this.root.querySelector('#bulk-bar') as HTMLElement;
    this.cardsScrollEl = this.root.querySelector('#cards-scroll') as HTMLElement;
    this.tabBarEl = this.root.querySelector('#tab-bar') as HTMLElement;
    this.modalBackdropEl = this.root.querySelector('#modal-backdrop') as HTMLElement;
    this.modalCardEl = this.root.querySelector('#modal-card') as HTMLElement;
    this.toastStackEl = this.root.querySelector('#toast-stack') as HTMLElement;
  }

  private bindEvents(): void {
    // Unlock procedural Web Audio on very first pointer gesture
    const unlockAudio = () => {
      audioEngine.unlock();
      window.removeEventListener('pointerdown', unlockAudio);
    };
    window.addEventListener('pointerdown', unlockAudio, { passive: true });

    // Interactive Canvas tap-to-boost
    this.canvasEl.addEventListener('pointerdown', (e: PointerEvent) => {
      audioEngine.unlock();
      this.engine.handleCanvasTap(e.clientX, e.clientY);
      if (!this.tapHintDismissed) {
        this.tapHintDismissed = true;
        this.tapHintEl.classList.add('hidden');
      }
      this.advanceCoach('tap');
    });

    // Overdrive pill tap (triggers boost directly from thumb edge!)
    this.overdrivePillEl.addEventListener('click', () => {
      audioEngine.unlock();
      const rect = this.canvasEl.getBoundingClientRect();
      this.engine.handleCanvasTap(rect.left + rect.width * 0.5, rect.top + rect.height * 0.65);
      if (!this.tapHintDismissed) {
        this.tapHintDismissed = true;
        this.tapHintEl.classList.add('hidden');
      }
    });

    this.sfxBtnEl.addEventListener('click', () => {
      const s = this.engine.getState().settings;
      this.engine.updateSettings({ sfxEnabled: !s.sfxEnabled });
      haptics.light();
      this.renderHudControls();
      this.showToast(!s.sfxEnabled ? 'SFX enabled' : 'SFX muted', 'info');
    });

    this.fpsBtnEl.addEventListener('click', () => {
      haptics.light();
      this.openModal('settings');
    });

    this.dailyBadgeBtnEl.addEventListener('click', () => {
      haptics.light();
      this.openModal('daily');
    });

    this.offlineBannerEl.addEventListener('click', () => {
      haptics.light();
      this.openModal('offline');
    });

    // Region switcher & unlock delegation
    this.regionStripEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-region]');
      if (!btn) return;
      const regionId = btn.dataset.region as RegionId;
      const state = this.engine.getState();
      if (state.unlockedRegions.includes(regionId)) {
        this.engine.setActiveRegion(regionId);
        haptics.light();
        this.renderRegions();
        this.renderDeck(true);
      } else {
        const res = this.engine.unlockRegion(regionId);
        if (res.ok) {
          haptics.success();
          this.showToast(`Unlocked ${REGION_MAP[regionId].name}!`, 'success');
          this.renderRegions();
          this.renderDeck(true);
        } else {
          haptics.light();
          this.showToast(`Need ${formatMoney(REGION_MAP[regionId].unlockCost)} to unlock ${REGION_MAP[regionId].name}`, 'warning');
        }
      }
    });

    // Bulk toggle delegation
    this.bulkBarEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-bulk]');
      if (!btn) return;
      const raw = btn.dataset.bulk!;
      const mode: BulkMode = raw === 'MAX' ? 'MAX' : (Number(raw) as BulkMode);
      this.engine.setBulkMode(mode);
      haptics.light();
      this.renderBulkBar();
      this.renderDeck(true);
    });

    // Tab navigation delegation
    this.tabBarEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-tab]');
      if (!btn) return;
      const tab = btn.dataset.tab as TabId;
      this.activeTab = tab;
      haptics.light();
      this.renderTabs();
      this.renderBulkBar();
      this.renderDeck(true);
      this.cardsScrollEl.scrollTop = 0;
    });

    // Card deck action delegation
    this.cardsScrollEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-action]');
      if (!btn || btn.disabled) return;
      const action = btn.dataset.action!;
      const id = btn.dataset.id ?? '';
      this.handleDeckAction(action, id, btn);
    });

    // Modal backdrop & buttons delegation
    this.modalBackdropEl.addEventListener('click', (e) => {
      if (e.target === this.modalBackdropEl) {
        this.closeModal();
        return;
      }
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-modal-action]');
      if (!btn || btn.disabled) return;
      this.handleModalAction(btn.dataset.modalAction!, btn.dataset.id ?? '');
    });

    window.addEventListener('resize', () => {
      this.engine.resize();
      this.updateHudCashTarget();
    });

    this.splashEl.querySelector('#btn-portal-play')?.addEventListener('click', () => {
      void this.handlePortalPlay();
    });

    this.pauseEl.addEventListener('click', () => {
      this.callbacks.onGameplayBreak?.(false);
    });
  }

  private async handlePortalPlay(): Promise<void> {
    audioEngine.unlock();
    this.splashEl.classList.add('hidden');
    await this.callbacks.onPortalPlay?.();
  }

  private updateHudCashTarget(): void {
    const shellRect = this.canvasEl.getBoundingClientRect();
    const cashRect = this.cashPillEl.getBoundingClientRect();
    if (shellRect.width <= 0 || cashRect.width <= 0) return;
    const x = cashRect.left + cashRect.width * 0.32 - shellRect.left;
    const y = Math.max(-48, cashRect.top + cashRect.height * 0.5 - shellRect.top);
    this.engine.setHudCashTarget(x, y);
  }

  private onSnapshot(snap: EngineSnapshot): void {
    // Instant KPI updates (cached text nodes only — zero DOM reconstruction!)
    this.displayedCash = this.tickToward(this.displayedCash, snap.cash);
    this.cashValueEl.textContent = formatMoney(this.displayedCash);
    this.cpsValueEl.textContent = `${formatMoney(snap.cashPerSec)}/s`;
    this.gemValueEl.textContent = Math.floor(snap.gems).toLocaleString();

    const now = performance.now();
    if (snap.cash > this.lastCashSeen * 1.005 + 1 && now - this.lastCashBounceMs > 260) {
      this.lastCashBounceMs = now;
      this.cashPillEl.classList.remove('cash-bounce');
      void this.cashPillEl.offsetWidth;
      this.cashPillEl.classList.add('cash-bounce');
    }
    this.lastCashSeen = snap.cash;

    this.renderHudControls();
    this.renderEventRibbon(snap.activeEvent, snap.activeBoostSec);
    this.renderOverdrive(snap.overdrive.meter, snap.overdrive.active, snap.overdrive.remainingSec);
    this.renderBadges(snap);

    // Throttle scrollable deck DOM refresh (~5 Hz) to protect locked 60–120 FPS
    if (now - this.lastDeckRenderMs >= 200) {
      this.renderRegions();
      this.renderDeck(false);
    }
  }

  private renderHudControls(): void {
    const s = this.engine.getState().settings;
    this.sfxBtnEl.innerHTML = s.sfxEnabled ? ICONS.sound : ICONS.mute;
    this.sfxBtnEl.classList.toggle('is-muted', !s.sfxEnabled);
    this.fpsBtnEl.innerHTML = ICONS.settings;
    this.fpsBtnEl.classList.remove('is-good', 'is-warn', 'fps-badge');
  }

  private renderEventRibbon(ev: ActiveEvent | null, boostSec: number): void {
    this.eventBannerEl.className = 'event-banner';
    if (ev && ev.type !== 'none') {
      if (ev.type === 'surge') {
        this.eventBannerEl.classList.add('event-surge');
        this.eventLabelEl.textContent = `🔥 ${ev.label} (${ev.incomeMultiplier.toFixed(1)}×)`;
      } else if (ev.type === 'dip') {
        this.eventBannerEl.classList.add('event-dip');
        const disc = Math.round(ev.upgradeDiscount * 100);
        this.eventLabelEl.textContent = `📉 ${ev.label} (-${disc}% Upgrades!)`;
      } else {
        this.eventBannerEl.classList.add('event-express');
        this.eventLabelEl.textContent = `✨ ${ev.label} (${ev.incomeMultiplier.toFixed(1)}×)`;
      }
      this.eventTimerEl.textContent = formatDuration(ev.remainingSec);
    } else if (boostSec > 0) {
      this.eventBannerEl.classList.add('event-surge');
      this.eventLabelEl.textContent = '⚡ 2× Profit Boost Active';
      this.eventTimerEl.textContent = formatDuration(boostSec);
    } else {
      this.eventBannerEl.classList.add('event-idle');
      this.eventLabelEl.textContent = 'All Lines Nominal';
      this.eventTimerEl.textContent = 'LIVE';
    }
  }

  private renderOverdrive(meter: number, active: boolean, remSec: number): void {
    const pct = active ? 1 : Math.min(1, Math.max(0, meter / 100));
    this.overdriveFillEl.style.transform = `scaleX(${pct.toFixed(3)})`;
    this.overdriveLabelEl.textContent = active ? `OVR ${Math.ceil(remSec)}s` : `${Math.round(meter)}%`;

    this.overdrivePillEl.classList.toggle('is-active', active);
    this.overdrivePillEl.classList.toggle('is-ready', !active && meter >= 75);
    this.overdrivePillEl.innerHTML = active
      ? `${ICONS.bolt} <span>OVERDRIVE ${Math.ceil(remSec)}s</span>`
      : `${ICONS.bolt} <span>Tap Boost</span>`;
  }

  private renderBadges(snap: EngineSnapshot): void {
    const dailyDot = this.dailyBadgeBtnEl.querySelector('#daily-dot') as HTMLElement | null;
    dailyDot?.classList.toggle('hidden', !snap.canClaimDailyToday);

    const hasOffline = Boolean(snap.pendingOffline && snap.pendingOffline.earned > 0);
    this.offlineBannerEl.classList.toggle('hidden', !hasOffline);
    if (hasOffline && snap.pendingOffline) {
      this.offlineBannerEl.textContent = `💰 Offline +${formatMoney(snap.pendingOffline.earned)}`;
    }

    const contractsReady = this.engine.getContractViews().some((c) => c.ready);
    const goalsDot = this.tabBarEl.querySelector('[data-tab-dot="contracts"]');
    goalsDot?.classList.toggle('hidden', !contractsReady);

    const ipoDot = this.tabBarEl.querySelector('[data-tab-dot="prestige"]');
    ipoDot?.classList.toggle('hidden', snap.pendingIpoShares <= 0);
  }

  private renderRegions(): void {
    const state = this.engine.getState();
    this.regionStripEl.innerHTML = REGIONS.map((r) => {
      const unlocked = state.unlockedRegions.includes(r.id);
      const active = state.activeRegionId === r.id;
      const canUnlock = !unlocked && state.cash >= r.unlockCost;
      return `
        <button
          type="button"
          class="region-pill${active ? ' active' : ''}${unlocked ? '' : ' locked'}${canUnlock ? ' affordable' : ''}"
          data-region="${r.id}"
          data-region-id="${r.id}"
        >
          <span class="region-name">${r.name.split(' ')[0]}</span>
          ${unlocked ? '' : `<span class="region-lock num">${ICONS.lock}${formatMoney(r.unlockCost)}</span>`}
        </button>
      `;
    }).join('');
  }

  private renderBulkBar(): void {
    const mode = this.engine.getBulkMode();
    const showBulk = this.activeTab === 'tracks' || this.activeTab === 'factories';
    const ctxLabel = this.root.querySelector('#deck-context-label');
    if (ctxLabel) {
      const titles: Record<TabId, string> = {
        tracks: `${REGION_MAP[this.engine.getState().activeRegionId].name} • Lines`,
        factories: `${REGION_MAP[this.engine.getState().activeRegionId].name} • Factories`,
        managers: '12 Rail Managers',
        contracts: 'Active Contracts',
        prestige: 'Rail Baron IPO',
        shop: 'Station Shop',
      };
      ctxLabel.textContent = titles[this.activeTab];
    }
    const group = this.bulkBarEl.querySelector('.bulk-group') as HTMLElement | null;
    if (group) {
      group.classList.toggle('hidden', !showBulk);
      group.querySelectorAll<HTMLButtonElement>('[data-bulk]').forEach((b) => {
        const val = b.dataset.bulk === 'MAX' ? 'MAX' : Number(b.dataset.bulk);
        b.classList.toggle('active', val === mode);
      });
    }
  }

  private renderTabs(): void {
    this.tabBarEl.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === this.activeTab);
    });
  }

  private renderDeck(force: boolean): void {
    if (!force && this.activeModal !== 'none') return;
    this.lastDeckRenderMs = performance.now();
    this.renderBulkBar();

    switch (this.activeTab) {
      case 'tracks':
        this.cardsScrollEl.innerHTML = this.renderTracksTab();
        break;
      case 'factories':
        this.cardsScrollEl.innerHTML = this.renderFactoriesTab();
        break;
      case 'managers':
        this.cardsScrollEl.innerHTML = this.renderManagersTab();
        break;
      case 'contracts':
        this.cardsScrollEl.innerHTML = this.renderContractsTab();
        break;
      case 'prestige':
        this.cardsScrollEl.innerHTML = this.renderPrestigeTab();
        break;
      case 'shop':
        this.cardsScrollEl.innerHTML = this.renderShopTab();
        break;
    }
  }

  private renderTracksTab(): string {
    const state = this.engine.getState();
    const region = REGION_MAP[state.activeRegionId];
    const ev = this.engine.getActiveEvent();
    const mods = calcRegionModifiers(region, MANAGERS, state, ev);
    const factoryBonus = calcFactoryBonusPct(region.factories, state);
    const evMult = ev ? ev.incomeMultiplier : 1;
    const boostMult = state.activeBoostSec > 0 ? 2 : 1;
    const overdriveActive = this.engine.getOverdrive().active;

    return region.tracks
      .map((t) => {
        const ts = state.tracks[t.id] ?? {
          level: 1,
          unlocked: false,
          trainCount: 1,
          dispatchCooldown: 0,
          autoDispatch: false,
        };

        if (!ts.unlocked) {
          const canBuy = state.cash >= t.unlockCost;
          return `
            <div class="upgrade-card locked${canBuy ? ' affordable' : ''}">
              <div class="card-icon">${locoIcon(t.locoClass)}</div>
              <div class="card-body">
                <div class="card-header">
                  <span class="card-title">${escapeHtml(t.name)}</span>
                  <span class="card-level">LOCKED</span>
                </div>
                <div class="card-stats">
                  <span class="card-income">${escapeHtml(t.locoName)}</span>
                  <span>New Rail Line</span>
                </div>
              </div>
              <button
                type="button"
                class="buy-btn ${canBuy ? 'buy-emerald' : 'buy-disabled'}"
                data-action="unlock_track"
                data-id="${t.id}"
              >
                <span class="num">${formatMoney(t.unlockCost)}</span>
                <span class="buy-qty">BUILD</span>
              </button>
            </div>
          `;
        }

        const quote = this.engine.getTrackQuote(t.id);
        const trainsNow = calcTrainsForLevel(ts.level);
        const curCps =
          calcTrackIncomePerTrip(
            t.baseIncomePerTrip,
            ts.level,
            trainsNow,
            region.baseIncomeMultiplier,
            factoryBonus,
            mods.managerValuePct,
            state.prestigeShares,
            evMult,
            boostMult,
            state.entitlements.vipActive,
          ) * calcTrackSpeed(t.baseSpeed, ts.level, mods.managerSpeedPct, overdriveActive);

        const nextLevel = ts.level + Math.max(1, quote.count);
        const trainsNext = calcTrainsForLevel(nextLevel);
        const nextCps =
          calcTrackIncomePerTrip(
            t.baseIncomePerTrip,
            nextLevel,
            trainsNext,
            region.baseIncomeMultiplier,
            factoryBonus,
            mods.managerValuePct,
            state.prestigeShares,
            evMult,
            boostMult,
            state.entitlements.vipActive,
          ) * calcTrackSpeed(t.baseSpeed, nextLevel, mods.managerSpeedPct, overdriveActive);
        const deltaCps = Math.max(0, nextCps - curCps);

        const nextMilestone = [5, 10, 20, 25, 35, 50, 75, 100, 150, 200].find((m) => m > ts.level) ?? ts.level + 50;
        const pct = Math.min(100, (ts.level / nextMilestone) * 100);

        return `
          <div class="upgrade-card${quote.affordable ? ' affordable' : ''}">
            <div class="card-icon" title="Tap Dispatch">${locoIcon(t.locoClass)}</div>
            <div class="card-body">
              <div class="card-header">
                <span class="card-title">${escapeHtml(t.name)}</span>
                <span class="card-level num">Lv ${ts.level}</span>
              </div>
              <div class="card-stats">
                <span class="card-income num">${formatMoney(curCps)}/s</span>
                <span class="num">🚆${trainsNow}${ts.autoDispatch ? ' · AUTO' : ''}</span>
              </div>
              <div class="progress-bar">
                <div class="progress-fill" style="transform: scaleX(${(pct / 100).toFixed(3)})"></div>
              </div>
              <div class="progress-label num">
                <span>+${formatMoney(deltaCps)}/s</span>
                <span>Next ${trainsNext > trainsNow ? `🚆+${trainsNext - trainsNow}` : `Lv ${nextMilestone}`}</span>
              </div>
            </div>
            <button
              type="button"
              class="buy-btn ${quote.affordable ? 'buy-emerald' : 'buy-disabled'}"
              data-action="upgrade_track"
              data-id="${t.id}"
            >
              <span class="num">${formatMoney(quote.totalCost)}</span>
              <span class="buy-qty num">UP +${Math.max(1, quote.count)}</span>
            </button>
          </div>
        `;
      })
      .join('');
  }

  private renderFactoriesTab(): string {
    const state = this.engine.getState();
    const region = REGION_MAP[state.activeRegionId];

    return region.factories
      .map((f) => {
        const fs = state.factories[f.id] ?? { level: 0, unlocked: false };
        if (!fs.unlocked) {
          const canBuy = state.cash >= f.unlockCost;
          return `
            <div class="upgrade-card locked${canBuy ? ' affordable' : ''}">
              <div class="card-icon">${ICONS.factory}</div>
              <div class="card-body">
                <div class="card-header">
                  <span class="card-title">${escapeHtml(f.name)}</span>
                  <span class="card-level">LOCKED</span>
                </div>
                <div class="card-stats">
                  <span class="card-income">+${Math.round(f.baseBonusPct * 100)}%/lv ${escapeHtml(f.cargoType)}</span>
                </div>
              </div>
              <button
                type="button"
                class="buy-btn ${canBuy ? 'buy-brass' : 'buy-disabled'}"
                data-action="unlock_factory"
                data-id="${f.id}"
              >
                <span class="num">${formatMoney(f.unlockCost)}</span>
                <span class="buy-qty">OPEN</span>
              </button>
            </div>
          `;
        }

        const quote = this.engine.getFactoryQuote(f.id);
        const totalBonus = Math.round(fs.level * f.baseBonusPct * 100);
        const addBonus = Math.round(Math.max(1, quote.count) * f.baseBonusPct * 100);

        return `
          <div class="upgrade-card${quote.affordable ? ' affordable' : ''}">
            <div class="card-icon">${ICONS.factory}</div>
            <div class="card-body">
              <div class="card-header">
                <span class="card-title">${escapeHtml(f.name)}</span>
                <span class="card-level num">Lv ${fs.level}</span>
              </div>
              <div class="card-stats">
                <span class="card-income num">+${totalBonus}% ${escapeHtml(f.cargoType)}</span>
                <span class="num">+${addBonus}% next</span>
              </div>
            </div>
            <button
              type="button"
              class="buy-btn ${quote.affordable ? 'buy-brass' : 'buy-disabled'}"
              data-action="upgrade_factory"
              data-id="${f.id}"
            >
              <span class="num">${formatMoney(quote.totalCost)}</span>
              <span class="buy-qty num">UP +${Math.max(1, quote.count)}</span>
            </button>
          </div>
        `;
      })
      .join('');
  }

  private renderManagersTab(): string {
    const state = this.engine.getState();
    return MANAGERS.map((m) => {
      const rank = state.managers[m.id] ?? 0;
      const maxed = rank >= m.maxRank;
      const cost = this.engine.getManagerCost(m.id);
      const canBuy = !maxed && state.cash >= cost;
      const regionLabel = m.regionId === 'global' ? 'GLOBAL' : REGION_MAP[m.regionId].name.split(' ')[0].toUpperCase();
      const bonusStr =
        m.role === 'auto_dispatch'
          ? 'Auto-dispatches trains'
          : m.role === 'offline_cap'
            ? `+${Number((Math.max(1, rank) * m.bonusPerRank).toFixed(1))}h offline cap`
            : `+${Math.round(Math.max(1, rank) * m.bonusPerRank * 100)}% ${ROLE_LABELS[m.role]}`;

      return `
        <div class="manager-card${rank > 0 ? ' hired' : ''}${maxed ? ' maxed' : ''}${canBuy ? ' affordable' : ''}">
          <div class="manager-avatar" style="background: ${m.avatarColor}">${m.initials}</div>
          <div class="card-body">
            <div class="card-header">
              <span class="card-title">${escapeHtml(m.name)}</span>
              <span class="manager-role-chip">${regionLabel} · ${ROLE_LABELS[m.role]}</span>
            </div>
            <div class="card-stats">
              <span class="card-income">${escapeHtml(m.title)}</span>
              <span class="num">${bonusStr}</span>
            </div>
            <div class="progress-label num">
              <span>${rank === 0 ? 'Unassigned' : `Rank ${rank}/${m.maxRank}`}</span>
            </div>
          </div>
          <button
            type="button"
            class="buy-btn ${maxed ? 'buy-disabled' : canBuy ? 'buy-emerald' : 'buy-disabled'}"
            data-action="hire_manager"
            data-id="${m.id}"
            ${maxed ? 'disabled' : ''}
          >
            <span class="num">${maxed ? 'MAX' : formatMoney(cost)}</span>
            <span class="buy-qty">${maxed ? 'DONE' : rank === 0 ? 'HIRE' : 'RANK UP'}</span>
          </button>
        </div>
      `;
    }).join('');
  }

  private renderContractsTab(): string {
    const views = this.engine.getContractViews();
    const dailyReady = this.engine.canClaimDailyToday();

    const streakBanner = `
      <div class="shop-card ad-card" style="margin-bottom:8px">
        <div class="shop-info">
          <div class="shop-title">7-Day Daily Streak</div>
          <div class="shop-desc">Day ${this.engine.getState().dailyStreak.currentDay}/7 · Free gems, cash &amp; 2× boost</div>
        </div>
        <button type="button" class="buy-btn ${dailyReady ? 'buy-brass' : 'buy-cyan'}" data-action="open_daily">
          <span>${dailyReady ? 'CLAIM' : 'VIEW'}</span>
        </button>
      </div>
    `;

    return (
      streakBanner +
      views
        .map((c) => {
          const pct = Math.min(100, (c.progress / Math.max(1, c.target)) * 100);
          return `
            <div class="contract-card${c.ready ? ' claimable' : ''}">
              <div class="card-body">
                <div class="card-header">
                  <span class="card-title">${escapeHtml(c.title)}</span>
                  <span class="card-level num">T${c.tier}</span>
                </div>
                <div class="card-stats">
                  <span>${escapeHtml(c.description)}</span>
                </div>
                <div class="progress-bar">
                  <div class="progress-fill" style="transform: scaleX(${(pct / 100).toFixed(3)})"></div>
                </div>
                <div class="contract-rewards">
                  <span class="reward-chip is-gold num">💰 ${formatMoney(c.rewardCash)}</span>
                  <span class="reward-chip is-gem num">${ICONS.gem} ${c.rewardGems}</span>
                  <span class="num" style="margin-left:auto;color:var(--ink-muted);font-size:11px">
                    ${c.metric === 'earnings' ? `${formatMoney(c.progress)} / ${formatMoney(c.target)}` : `${Math.floor(c.progress).toLocaleString()} / ${Math.floor(c.target).toLocaleString()}`}
                  </span>
                </div>
              </div>
              <button
                type="button"
                class="buy-btn ${c.ready ? 'buy-emerald' : 'buy-disabled'}"
                data-action="claim_contract"
                data-id="${c.id}"
                ${c.ready ? '' : 'disabled'}
              >
                <span>${c.ready ? 'CLAIM' : `${Math.floor(pct)}%`}</span>
              </button>
            </div>
          `;
        })
        .join('')
    );
  }

  private renderPrestigeTab(): string {
    const state = this.engine.getState();
    const pending = this.engine.getPendingIpoShares();
    const curMult = calcPrestigeMultiplier(state.prestigeShares);
    const nextMult = calcPrestigeMultiplier(state.prestigeShares + pending);

    return `
      <div class="prestige-panel">
        <div class="prestige-hero">
          <div class="prestige-title">Rail Baron IPO</div>
          <div class="prestige-subtitle">
            Go public to cash in your run for permanent IPO Shares. Gems, VIP status,
            and Daily Streak stay yours forever!
          </div>
          <div class="prestige-stats">
            <div class="prestige-stat">
              <div class="stat-label">Current Shares</div>
              <div class="stat-value num">${state.prestigeShares.toLocaleString()}</div>
            </div>
            <div class="prestige-stat">
              <div class="stat-label">Current Boost</div>
              <div class="stat-value num">${curMult.toFixed(1)}×</div>
            </div>
            <div class="prestige-stat">
              <div class="stat-label">Run Earnings</div>
              <div class="stat-value num">${formatMoney(state.runCash)}</div>
            </div>
            <div class="prestige-stat">
              <div class="stat-label">Pending Shares</div>
              <div class="stat-value num" style="color:#4ade80">+${pending.toLocaleString()}</div>
            </div>
          </div>
          <button
            type="button"
            class="buy-btn prestige-cta ${pending > 0 ? 'buy-brass' : 'buy-disabled'}"
            data-action="open_ipo"
            ${pending > 0 ? '' : 'disabled'}
          >
            ${
              pending > 0
                ? `Launch IPO → ${nextMult.toFixed(1)}× Permanent Boost`
                : 'Earn $1.00M This Run to Unlock IPO'
            }
          </button>
        </div>
      </div>
    `;
  }

  private renderShopTab(): string {
    const state = this.engine.getState();
    const hasNoAds = state.entitlements.noAds;
    const isVip = state.entitlements.vipActive;
    const hasStarter = state.entitlements.starterPackOwned;

    const vipDef = PRODUCT_CATALOG.find((p) => p.id === 'vip_rail_baron_monthly')!;
    const noAdsDef = PRODUCT_CATALOG.find((p) => p.id === 'no_ads_pass')!;
    const starterDef = PRODUCT_CATALOG.find((p) => p.id === 'starter_express')!;
    const gemPacks = PRODUCT_CATALOG.filter((p) => p.type === 'consumable');

    const adCards = REWARDED_AD_PLACEMENTS.filter((a) => a.id !== 'double_offline')
      .map((ad) => {
        const avail = this.billing.getRewardedAdAvailability(ad.id);
        const instant = hasNoAds && ad.instantWithNoAds;
        const label = instant
          ? 'INSTANT CLAIM'
          : avail.cooldownRemainingSec > 0
            ? `${avail.cooldownRemainingSec}s`
            : avail.remainingDailyViews === 0
              ? 'LIMIT HIT'
              : 'WATCH AD';
        return `
          <div class="shop-card ad-card">
            <div class="shop-info">
              <div class="shop-badge is-cyan">${instant ? 'NO-ADS PERK' : 'OPTIONAL AD'}</div>
              <div class="shop-title">${escapeHtml(ad.title)}</div>
              <div class="shop-desc">${escapeHtml(ad.description)}${avail.remainingDailyViews !== null ? ` · ${avail.remainingDailyViews}/${ad.dailyCap} left` : ''}</div>
            </div>
            <button
              type="button"
              class="buy-btn ${avail.available ? 'buy-cyan' : 'buy-disabled'}"
              data-action="watch_ad"
              data-id="${ad.id}"
              ${avail.available ? '' : 'disabled'}
            >
              <span>${label === 'WATCH AD' ? `${ICONS.video} WATCH` : label}</span>
            </button>
          </div>
        `;
      })
      .join('');

    const hideIap = portalHidesIap(this.portal);
    const sandboxNotice = `
      <div class="shop-card pledge-card">
        <div class="shop-info">
          <div class="shop-badge is-popular">${escapeHtml(this.billing.statusBadge)}</div>
          <div class="shop-title">Play free, boost if you want</div>
          <div class="shop-desc">
            Optional rewarded videos only. Regions and IPO stay fully playable without watching.
          </div>
        </div>
        ${
          hideIap
            ? ''
            : `<button type="button" class="buy-btn buy-cyan" data-action="restore_purchases">
          <span>RESTORE</span>
        </button>`
        }
      </div>
    `;

    const gemGrid = `
      <div class="shop-grid">
        ${gemPacks
          .map(
            (g: ProductDef) => `
          <div class="shop-card${g.id === 'gems_medium' ? ' popular' : ''}">
            <div class="shop-info">
              ${g.id === 'gems_medium' ? '<div class="shop-badge is-popular">BEST VALUE</div>' : ''}
              <div class="shop-title">💎 ${(g.grant.gems ?? 0).toLocaleString()} Gems</div>
              <div class="shop-desc">${escapeHtml(g.tagline)}</div>
            </div>
            <button type="button" class="buy-btn buy-emerald" data-action="buy_product" data-id="${g.id}">
              <span class="price-value num">$${g.referencePriceUsd.toFixed(2)}</span>
            </button>
          </div>
        `,
          )
          .join('')}
      </div>
    `;

    const iapBlock = hideIap
      ? ''
      : `
      <div class="vip-card">
        <div class="shop-badge is-vip">VIP RAIL BARON</div>
        <div class="shop-title">${escapeHtml(vipDef.displayName)} ${isVip ? '✓ ACTIVE' : ''}</div>
        <div class="vip-perks">
          <div class="vip-perk">24h Offline Cap (vs 8h)</div>
          <div class="vip-perk">2× Permanent Revenue</div>
          <div class="vip-perk">40 Daily Bonus Gems</div>
          <div class="vip-perk">+100 Welcome Gems</div>
        </div>
        <button
          type="button"
          class="buy-btn ${isVip ? 'buy-disabled' : 'buy-brass'}"
          data-action="buy_product"
          data-id="${vipDef.id}"
          ${isVip ? 'disabled' : ''}
        >
          <span>${isVip ? 'ACTIVE' : `$${vipDef.referencePriceUsd.toFixed(2)} / mo`}</span>
        </button>
        <div class="shop-desc" style="font-size:10px;opacity:0.82;text-align:center">
          Auto-renews monthly at store price unless canceled 24h before period end. Manage anytime in Store settings.
        </div>
      </div>

      <div class="shop-card featured${noAdsDef && hasNoAds ? ' owned' : ''}">
        <div class="shop-info">
          <div class="shop-badge is-emerald">MOST LOVED</div>
          <div class="shop-title">${escapeHtml(noAdsDef.displayName)}</div>
          <div class="shop-desc">${escapeHtml(noAdsDef.tagline)}</div>
        </div>
        <button
          type="button"
          class="buy-btn ${hasNoAds ? 'buy-disabled' : 'buy-emerald'}"
          data-action="buy_product"
          data-id="${noAdsDef.id}"
          ${hasNoAds ? 'disabled' : ''}
        >
          <span>${hasNoAds ? 'OWNED' : `$${noAdsDef.referencePriceUsd.toFixed(2)}`}</span>
        </button>
      </div>

      <div class="shop-card${hasStarter ? ' owned' : ''}">
        <div class="shop-info">
          <div class="shop-badge is-popular">ONE-TIME</div>
          <div class="shop-title">${escapeHtml(starterDef.displayName)}</div>
          <div class="shop-desc">${escapeHtml(starterDef.tagline)}</div>
        </div>
        <button
          type="button"
          class="buy-btn ${hasStarter ? 'buy-disabled' : 'buy-brass'}"
          data-action="buy_product"
          data-id="${starterDef.id}"
          ${hasStarter ? 'disabled' : ''}
        >
          <span>${hasStarter ? 'OWNED' : `$${starterDef.referencePriceUsd.toFixed(2)}`}</span>
        </button>
      </div>
      <div class="bulk-label" style="margin:8px 2px 2px">Gem Packs</div>
      ${gemGrid}
    `;

    return `
      ${sandboxNotice}
      ${iapBlock}
      <div class="bulk-label" style="margin:6px 2px 2px">Optional rewarded videos</div>
      ${adCards}
    `;
  }

  private async handleDeckAction(
    action: string,
    id: string,
    btn: HTMLButtonElement,
  ): Promise<void> {
    audioEngine.unlock();

    if (action === 'open_daily') {
      this.openModal('daily');
      return;
    }
    if (action === 'open_ipo') {
      this.openModal('ipo');
      return;
    }

    if (action === 'unlock_track') {
      const res = this.engine.unlockTrack(id);
      if (res.ok) {
        haptics.success();
        this.flashCard(btn);
        this.showToast('New rail line built!', 'success');
      } else {
        this.showToast('Not enough cash yet', 'warning');
      }
      this.renderDeck(true);
      return;
    }

    if (action === 'upgrade_track') {
      const res = this.engine.upgradeTrack(id);
      if (res.ok) {
        haptics.light();
        this.flashCard(btn);
        this.advanceCoach('upgrade');
      }
      this.renderDeck(true);
      return;
    }

    if (action === 'unlock_factory') {
      const res = this.engine.unlockFactory(id);
      if (res.ok) {
        haptics.success();
        this.flashCard(btn);
        this.showToast('Factory opened!', 'success');
      }
      this.renderDeck(true);
      return;
    }

    if (action === 'upgrade_factory') {
      const res = this.engine.upgradeFactory(id);
      if (res.ok) {
        haptics.light();
        this.flashCard(btn);
      }
      this.renderDeck(true);
      return;
    }

    if (action === 'hire_manager') {
      const res = this.engine.hireOrUpgradeManager(id);
      if (res.ok) {
        haptics.success();
        this.flashCard(btn);
        this.showToast('Manager assigned!', 'success');
      }
      this.renderDeck(true);
      return;
    }

    if (action === 'claim_contract') {
      const res = this.engine.claimContract(id);
      if (res.ok) {
        haptics.success();
        this.showToast(`Claimed +${formatMoney(res.rewardCash)} & 💎${res.rewardGems}!`, 'success');
      }
      this.renderDeck(true);
      return;
    }

    if (action === 'buy_product' && !this.busyAction) {
      this.busyAction = true;
      try {
        const res = await this.billing.purchase(id as ProductDef['id'], this.engine.getState().playerId);
        if (res.status === 'purchased') {
          this.engine.applyPurchaseResult(id, res.validationResponse?.grantedGems);
          if (res.validationResponse?.grantedBoostSeconds) {
            this.engine.activateBoostMinutes(res.validationResponse.grantedBoostSeconds / 60);
          }
          haptics.success();
          audioEngine.playFanfare();
          this.showToast(res.message, 'success');
        } else {
          this.showToast(res.message, 'warning');
        }
      } finally {
        this.busyAction = false;
        this.renderDeck(true);
      }
      return;
    }

    if (action === 'watch_ad' && !this.busyAction) {
      const placementId = id as RewardedAdPlacementId;
      this.callbacks.onAdOffered?.(placementId);
      this.callbacks.onAdTapped?.(placementId);
      this.busyAction = true;
      const original = btn.innerHTML;
      btn.disabled = true;
      try {
        const res = await this.billing.showRewardedAd(
          placementId,
          this.engine.getState().playerId,
          {
            hasNoAdsPass: this.engine.getState().entitlements.noAds,
            onProgress: (pct) => {
              btn.innerHTML = `<span>${Math.round(pct * 100)}%</span>`;
            },
          },
        );
        if (res.status === 'rewarded' || res.status === 'bypassed_no_ads') {
          const instant = res.status === 'bypassed_no_ads';
          this.callbacks.onAdCompleted?.(placementId, instant);
          if (placementId === 'boost_2x_4h') {
            this.engine.activateBoostMinutes(240);
            this.showToast('+4h 2× Profit Boost activated!', 'success');
          } else if (placementId === 'instant_surge') {
            this.engine.triggerEvent('surge', 180);
            this.showToast('🔥 3× Cargo Surge launched for 3 min!', 'success');
          } else if (placementId === 'free_gems_ad') {
            this.engine.applyPurchaseResult('gems_small', 15);
            this.showToast('+15 Free Gems earned!', 'success');
          }
          haptics.success();
          audioEngine.playFanfare();
        } else {
          this.callbacks.onAdCanceled?.(placementId);
          this.showToast(res.message, 'warning');
        }
      } finally {
        this.busyAction = false;
        btn.innerHTML = original;
        this.renderDeck(true);
      }
      return;
    }

    if (action === 'restore_purchases' && !this.busyAction) {
      this.busyAction = true;
      try {
        const res = await this.billing.restorePurchases(this.engine.getState().playerId);
        const merged = this.billing.mergeEntitlementsIntoSave(this.engine.getState(), res.entitlements);
        this.engine.getState().entitlements = merged;
        this.engine.forceSyncNow();
        this.showToast(res.message, 'info');
      } finally {
        this.busyAction = false;
        this.renderDeck(true);
      }
    }
  }

  private flashCard(btn: HTMLElement): void {
    const card = btn.closest('.upgrade-card, .manager-card, .contract-card');
    if (!card) return;
    card.classList.remove('purchase-flash');
    void (card as HTMLElement).offsetWidth;
    card.classList.add('purchase-flash');
  }

  private openModal(modal: ModalId): void {
    this.activeModal = modal;
    this.modalCardEl.innerHTML = this.buildModalHtml(modal);
    this.modalBackdropEl.classList.add('open');
  }

  private closeModal(): void {
    this.activeModal = 'none';
    this.modalBackdropEl.classList.remove('open');
    this.renderDeck(true);
  }

  private buildModalHtml(modal: ModalId): string {
    const state = this.engine.getState();

    if (modal === 'offline') {
      const pending = this.engine.getPendingOffline();
      if (!pending) return '';
      const extraHours = calcOfflineExtraCapHours(MANAGERS, state);
      const freeCapH = 8 + extraHours;
      const vipCapH = 24 + extraHours;
      const hasNoAds = state.entitlements.noAds;
      return `
        <div class="modal-header">
          <div class="modal-title">Welcome Back</div>
          <button type="button" class="modal-close" data-modal-action="close" aria-label="Close">×</button>
        </div>
        <div class="modal-body">
          <p style="margin:0;color:var(--ink-muted)">Your trains kept hauling while away for <strong class="num">${formatDuration(pending.elapsedSec)}</strong>.</p>
          <div class="modal-hero-amount num">+${formatMoney(pending.earned)}</div>
          <div class="offline-compare">
            <div class="offline-tier${!state.entitlements.vipActive ? ' is-vip' : ''}">
              <div class="stat-label">Free Cap</div>
              <div class="stat-value num">${freeCapH}h</div>
            </div>
            <div class="offline-tier${state.entitlements.vipActive ? ' is-vip' : ''}">
              <div class="stat-label">VIP Cap</div>
              <div class="stat-value num">${vipCapH}h</div>
            </div>
          </div>
          <div class="modal-actions">
            <button type="button" class="buy-btn buy-cyan" data-modal-action="offline_double">
              <span>${hasNoAds ? 'CLAIM 2× INSTANT' : `${ICONS.video} WATCH · 2×`}</span>
            </button>
            <button type="button" class="buy-btn buy-emerald" data-modal-action="offline_collect">
              <span>Collect ${formatMoney(pending.earned)}</span>
            </button>
          </div>
        </div>
      `;
    }

    if (modal === 'daily') {
      const canClaim = this.engine.canClaimDailyToday();
      const curDay = state.dailyStreak.currentDay;
      return `
        <div class="modal-header">
          <div class="modal-title">7-Day Login Streak</div>
          <button type="button" class="modal-close" data-modal-action="close" aria-label="Close">×</button>
        </div>
        <div class="modal-body">
          <div class="streak-grid">
            ${DAILY_REWARDS.map((r) => {
              const claimed = state.dailyStreak.claimedDays.includes(r.day);
              const isToday = r.day === curDay && canClaim;
              return `
                <div class="streak-cell${claimed ? ' is-claimed' : ''}${isToday ? ' is-today' : ''}">
                  <div class="streak-day">Day ${r.day}</div>
                  <div class="streak-gems num">${r.gems} gems</div>
                  <div class="num" style="font-size:10px;color:var(--ink-muted)">${r.boostMinutes ? `2× ${r.boostMinutes}m` : `${r.cashSeconds}s`}</div>
                </div>
              `;
            }).join('')}
          </div>
          <div class="modal-actions">
            <button
              type="button"
              class="buy-btn ${canClaim ? 'buy-brass' : 'buy-disabled'}"
              data-modal-action="claim_daily"
              data-id="${curDay}"
              ${canClaim ? '' : 'disabled'}
            >
              <span>${canClaim ? `Claim Day ${curDay} Reward!` : 'Come back tomorrow!'}</span>
            </button>
          </div>
        </div>
      `;
    }

    if (modal === 'ipo') {
      const pending = this.engine.getPendingIpoShares();
      const nextMult = calcPrestigeMultiplier(state.prestigeShares + pending);
      return `
        <div class="modal-header">
          <div class="modal-title">Confirm IPO Launch</div>
          <button type="button" class="modal-close" data-modal-action="close" aria-label="Close">×</button>
        </div>
        <div class="modal-body">
          <div class="modal-hero-amount num">+${pending.toLocaleString()} Shares</div>
          <p style="margin:0;color:var(--ink-muted);text-align:center">
            New permanent profit boost: <strong class="num" style="color:#4ade80">${nextMult.toFixed(1)}×</strong>.<br/>
            Resets tracks, factories &amp; run cash (you start with $100 bonus). Gems, VIP &amp; Daily Streak are safe!
          </p>
          <div class="modal-actions">
            <button type="button" class="buy-btn buy-brass" data-modal-action="confirm_ipo">
              <span>🚀 Launch IPO Now</span>
            </button>
            <button type="button" class="buy-btn buy-disabled" data-modal-action="close">
              <span>Keep Growing</span>
            </button>
          </div>
        </div>
      `;
    }

    const s = state.settings;
    const t = this.engine.getTelemetry();
    const revStats = this.callbacks.getAdRevenueSummary?.();
    return `
      <div class="modal-header">
        <div class="modal-title">⚙️ Settings &amp; Telemetry</div>
        <button type="button" class="modal-close" data-modal-action="close" aria-label="Close">×</button>
      </div>
      <div class="modal-body">
        <div class="settings-list">
          <div class="settings-row">
            <span class="settings-row-label">Sound Effects</span>
            <button type="button" class="toggle-pill${s.sfxEnabled ? ' is-on' : ''}" data-modal-action="toggle_sfx">${s.sfxEnabled ? 'ON' : 'OFF'}</button>
          </div>
          <div class="settings-row">
            <span class="settings-row-label">Ambient Rail Music</span>
            <button type="button" class="toggle-pill${s.musicEnabled ? ' is-on' : ''}" data-modal-action="toggle_music">${s.musicEnabled ? 'ON' : 'OFF'}</button>
          </div>
          <div class="settings-row">
            <span class="settings-row-label">Haptic Feedback</span>
            <button type="button" class="toggle-pill${s.hapticsEnabled ? ' is-on' : ''}" data-modal-action="toggle_haptics">${s.hapticsEnabled ? 'ON' : 'OFF'}</button>
          </div>
          <div class="settings-row">
            <span class="settings-row-label">Battery Saver Mode</span>
            <button type="button" class="toggle-pill${s.lowPowerMode ? ' is-on' : ''}" data-modal-action="toggle_lowpower">${s.lowPowerMode ? 'ON' : 'OFF'}</button>
          </div>
        </div>
        <div class="prestige-stats" style="margin-top:10px">
          <div class="prestige-stat">
            <div class="stat-label">FPS / Frame</div>
            <div class="stat-value num">${Math.round(t.fps)} / ${t.frameMs.toFixed(1)}ms</div>
          </div>
          <div class="prestige-stat">
            <div class="stat-label">Trains / VFX</div>
            <div class="stat-value num">${t.activeTrains} / ${t.activeParticles}</div>
          </div>
          <div class="prestige-stat">
            <div class="stat-label">Cold Start</div>
            <div class="stat-value num">${Math.round(t.coldStartMs)}ms</div>
          </div>
          <div class="prestige-stat">
            <div class="stat-label">Est. Ad Rev</div>
            <div class="stat-value num">${revStats ? `$${revStats.estRevenueUsd.toFixed(4)}` : '$0.0000'}</div>
          </div>
        </div>
        <div class="modal-actions">
          <button type="button" class="buy-btn buy-cyan" data-modal-action="save_now">
            <span>💾 Save Local Snapshot</span>
          </button>
          <button type="button" class="buy-btn buy-disabled" data-modal-action="hard_reset">
            <span>Reset Local Progress</span>
          </button>
        </div>
      </div>
    `;
  }

  private async handleModalAction(action: string, id: string): Promise<void> {
    if (action === 'close') {
      this.closeModal();
      return;
    }

    if (action === 'offline_collect') {
      const res = this.engine.claimOfflineEarnings(false);
      if (res.ok) {
        haptics.success();
        audioEngine.playFanfare();
        this.showToast(`Collected +${formatMoney(res.payout)}!`, 'success');
      }
      this.closeModal();
      return;
    }

    if (action === 'offline_double' && !this.busyAction) {
      this.busyAction = true;
      this.callbacks.onAdOffered?.('double_offline');
      this.callbacks.onAdTapped?.('double_offline');
      try {
        const adRes = await this.billing.showRewardedAd(
          'double_offline',
          this.engine.getState().playerId,
          { hasNoAdsPass: this.engine.getState().entitlements.noAds },
        );
        if (adRes.status === 'rewarded' || adRes.status === 'bypassed_no_ads') {
          this.callbacks.onAdCompleted?.('double_offline', adRes.status === 'bypassed_no_ads');
          const res = this.engine.claimOfflineEarnings(true);
          haptics.success();
          audioEngine.playFanfare();
          this.showToast(`2× Offline Payout: +${formatMoney(res.payout)}!`, 'success');
          this.closeModal();
        } else {
          this.callbacks.onAdCanceled?.('double_offline');
          this.showToast(adRes.message, 'warning');
        }
      } finally {
        this.busyAction = false;
      }
      return;
    }

    if (action === 'claim_daily') {
      const res = this.engine.claimDailyReward(Number(id));
      if (res.ok) {
        haptics.success();
        this.showToast(`Claimed Day ${id} reward!`, 'success');
      }
      this.closeModal();
      return;
    }

    if (action === 'confirm_ipo') {
      const res = this.engine.triggerIpoPrestige();
      if (res.ok) {
        haptics.success();
        this.showToast(`IPO Complete! +${res.sharesEarned} permanent shares!`, 'success');
        await this.callbacks.requestMidgame?.();
      }
      this.closeModal();
      return;
    }

    if (action === 'toggle_sfx') {
      const s = this.engine.getState().settings;
      this.engine.updateSettings({ sfxEnabled: !s.sfxEnabled });
      this.openModal('settings');
      return;
    }
    if (action === 'toggle_music') {
      audioEngine.unlock();
      const s = this.engine.getState().settings;
      this.engine.updateSettings({ musicEnabled: !s.musicEnabled });
      this.openModal('settings');
      return;
    }
    if (action === 'toggle_haptics') {
      const s = this.engine.getState().settings;
      this.engine.updateSettings({ hapticsEnabled: !s.hapticsEnabled });
      this.openModal('settings');
      return;
    }
    if (action === 'toggle_lowpower') {
      const s = this.engine.getState().settings;
      this.engine.updateSettings({ lowPowerMode: !s.lowPowerMode });
      this.openModal('settings');
      return;
    }
    if (action === 'save_now') {
      this.engine.forceSyncNow();
      this.showToast('Saved locally!', 'success');
      return;
    }
    if (action === 'hard_reset') {
      this.engine.hardReset();
      this.showToast('Fresh rail empire started!', 'info');
      this.closeModal();
    }
  }

  private tickToward(current: number, target: number): number {
    if (!Number.isFinite(current)) return target;
    const delta = target - current;
    if (Math.abs(delta) < 0.5) return target;
    return current + delta * 0.38;
  }

  private readCoachStep(): CoachStep {
    try {
      const raw = localStorage.getItem(COACH_KEY);
      if (raw === 'done' || raw === 'upgrade' || raw === 'tap') return raw;
    } catch {
      /* private mode */
    }
    return this.engine.getState().stats.totalTaps > 0 ? 'upgrade' : 'tap';
  }

  private persistCoach(): void {
    try {
      localStorage.setItem(COACH_KEY, this.coachStep);
    } catch {
      /* ignore */
    }
  }

  private advanceCoach(from: 'tap' | 'upgrade'): void {
    if (from === 'tap' && this.coachStep === 'tap') {
      this.coachStep = 'upgrade';
      this.persistCoach();
      this.syncCoach();
    } else if (from === 'upgrade' && this.coachStep !== 'done') {
      this.coachStep = 'done';
      this.persistCoach();
      this.syncCoach();
    }
  }

  private syncCoach(): void {
    if (this.coachStep === 'done') {
      this.coachEl.classList.add('hidden');
      this.tapHintEl.classList.toggle('hidden', this.tapHintDismissed);
      return;
    }
    this.coachEl.classList.remove('hidden');
    this.tapHintEl.classList.add('hidden');
    const title = this.coachEl.querySelector('#coach-title');
    const body = this.coachEl.querySelector('#coach-body');
    if (this.coachStep === 'tap') {
      if (title) title.textContent = 'Tap the rails';
      if (body) body.textContent = 'Boost the first train. Coins fly into your cash pill.';
    } else {
      if (title) title.textContent = 'Upgrade Pinecrest Local';
      if (body) body.textContent = 'Spend cash on the glowing card to earn more every trip.';
      this.cardsScrollEl.querySelector('.upgrade-card')?.classList.add('coach-target');
    }
  }
}
