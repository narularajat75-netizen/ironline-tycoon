/**
 * Zero-dependency UI string dictionary for Ironline Tycoon: Rail Empire.
 * Supports Day-1 global locales: en, es, pt-BR, de, fr, ja, hi.
 */

export type LocaleCode = 'en' | 'es' | 'pt-BR' | 'de' | 'fr' | 'ja' | 'hi';

export interface LocaleDictionary {
  // Top HUD & Canvas
  hud_nominal: string;
  hud_live: string;
  hud_boost: string;
  hud_daily: string;
  hud_tap_boost: string;
  hud_overdrive: string;
  hud_tap_hint: string;

  // Navigation Tabs
  tab_tracks: string;
  tab_factories: string;
  tab_managers: string;
  tab_contracts: string;
  tab_prestige: string;
  tab_shop: string;

  // Bulk & Context Headers
  bulk_max: string;
  ctx_managers: string;
  ctx_contracts: string;
  ctx_prestige: string;

  // Common Actions
  act_build: string;
  act_open: string;
  act_hire: string;
  act_rank_up: string;
  act_claim: string;
  act_restore: string;
  act_owned: string;
  act_active: string;

  // Modal Titles
  modal_offline_title: string;
  modal_daily_title: string;
  modal_ipo_title: string;
  modal_settings_title: string;

  // Player-Love-First Pledge & Shop Headers
  pledge_title: string;
  pledge_body: string;
  shop_vip: string;
  shop_no_ads: string;
  shop_starter: string;
  shop_ads_header: string;
  shop_gems_header: string;
  shop_watch_ad: string;
  shop_instant_claim: string;
}

export type LocaleKey = keyof LocaleDictionary;

export const SUPPORTED_LOCALES: readonly LocaleCode[] = [
  'en',
  'es',
  'pt-BR',
  'de',
  'fr',
  'ja',
  'hi',
] as const;

export const LOCALES: Record<LocaleCode, LocaleDictionary> = {
  en: {
    hud_nominal: 'All Lines Nominal',
    hud_live: 'LIVE',
    hud_boost: 'BOOST',
    hud_daily: 'Daily',
    hud_tap_boost: 'Tap Boost',
    hud_overdrive: 'OVERDRIVE',
    hud_tap_hint: 'Tap rails to boost!',
    tab_tracks: 'Tracks',
    tab_factories: 'Factory',
    tab_managers: 'Crew',
    tab_contracts: 'Goals',
    tab_prestige: 'IPO',
    tab_shop: 'Shop',
    bulk_max: 'MAX',
    ctx_managers: '12 Rail Managers',
    ctx_contracts: 'Active Contracts',
    ctx_prestige: 'Rail Baron IPO',
    act_build: 'BUILD',
    act_open: 'OPEN',
    act_hire: 'HIRE',
    act_rank_up: 'RANK UP',
    act_claim: 'CLAIM',
    act_restore: 'RESTORE',
    act_owned: 'OWNED',
    act_active: 'ACTIVE',
    modal_offline_title: 'Welcome Back!',
    modal_daily_title: '7-Day Streak',
    modal_ipo_title: 'Confirm IPO',
    modal_settings_title: 'Settings',
    pledge_title: 'Player-Love-First Guarantee',
    pledge_body: 'Zero forced pop-up or banner ads. All 4 regions & IPO prestige are 100% playable free.',
    shop_vip: 'VIP Rail Baron',
    shop_no_ads: 'No Ads Pass',
    shop_starter: 'Starter Express',
    shop_ads_header: 'Optional Rewarded Videos',
    shop_gems_header: 'Gem Packs',
    shop_watch_ad: 'WATCH AD',
    shop_instant_claim: 'INSTANT CLAIM',
  },
  es: {
    hud_nominal: 'Líneas Operativas',
    hud_live: 'VIVO',
    hud_boost: 'TURBO',
    hud_daily: 'Diario',
    hud_tap_boost: 'Impulso',
    hud_overdrive: 'SOBREMARCHA',
    hud_tap_hint: '¡Toca las vías para acelerar!',
    tab_tracks: 'Vías',
    tab_factories: 'Fábrica',
    tab_managers: 'Equipo',
    tab_contracts: 'Metas',
    tab_prestige: 'OPI',
    tab_shop: 'Tienda',
    bulk_max: 'MÁX',
    ctx_managers: '12 Jefes de Estación',
    ctx_contracts: 'Contratos Activos',
    ctx_prestige: 'OPI de Magnate',
    act_build: 'OBRA',
    act_open: 'ABRIR',
    act_hire: 'FICHAR',
    act_rank_up: 'SUBIR',
    act_claim: 'COBRAR',
    act_restore: 'RESTAURAR',
    act_owned: 'ADQUIRIDO',
    act_active: 'ACTIVO',
    modal_offline_title: '¡Bienvenido!',
    modal_daily_title: 'Racha de 7 Días',
    modal_ipo_title: 'Confirmar OPI',
    modal_settings_title: 'Ajustes',
    pledge_title: 'Promesa Jugador Primero',
    pledge_body: 'Cero anuncios forzados ni banners. Las 4 regiones y la OPI son 100% gratis.',
    shop_vip: 'Magnate VIP',
    shop_no_ads: 'Pase Sin Anuncios',
    shop_starter: 'Expreso Inicial',
    shop_ads_header: 'Videos Opcionales con Premio',
    shop_gems_header: 'Paquetes de Gemas',
    shop_watch_ad: 'VER VIDEO',
    shop_instant_claim: 'RECLAMO YA',
  },
  'pt-BR': {
    hud_nominal: 'Linhas Normais',
    hud_live: 'ATIVO',
    hud_boost: 'TURBO',
    hud_daily: 'Diário',
    hud_tap_boost: 'Acelerar',
    hud_overdrive: 'SOBRECARGA',
    hud_tap_hint: 'Toque nos trilhos p/ acelerar!',
    tab_tracks: 'Trilhos',
    tab_factories: 'Fábrica',
    tab_managers: 'Equipe',
    tab_contracts: 'Metas',
    tab_prestige: 'IPO',
    tab_shop: 'Loja',
    bulk_max: 'MÁX',
    ctx_managers: '12 Gerentes Ferroviários',
    ctx_contracts: 'Contratos Ativos',
    ctx_prestige: 'IPO do Barão',
    act_build: 'CRIAR',
    act_open: 'ABRIR',
    act_hire: 'CONTRATAR',
    act_rank_up: 'EVOLUIR',
    act_claim: 'RESGATAR',
    act_restore: 'RESTAURAR',
    act_owned: 'OBTIDO',
    act_active: 'ATIVO',
    modal_offline_title: 'Bem-vindo!',
    modal_daily_title: 'Série de 7 Dias',
    modal_ipo_title: 'Confirmar IPO',
    modal_settings_title: 'Ajustes',
    pledge_title: 'Garantia Jogador em 1º',
    pledge_body: 'Zero anúncios forçados ou banners. As 4 regiões e o IPO são 100% grátis.',
    shop_vip: 'Barão VIP',
    shop_no_ads: 'Passe Sem Anúncios',
    shop_starter: 'Expresso Inicial',
    shop_ads_header: 'Vídeos Opcionais c/ Bônus',
    shop_gems_header: 'Pacotes de Gemas',
    shop_watch_ad: 'VER VÍDEO',
    shop_instant_claim: 'RESGATE JÁ',
  },
  de: {
    hud_nominal: 'Alle Linien Klar',
    hud_live: 'LIVE',
    hud_boost: 'BOOST',
    hud_daily: 'Bonus',
    hud_tap_boost: 'Antrieb',
    hud_overdrive: 'ÜBERTRIEB',
    hud_tap_hint: 'Gleise tippen für Boost!',
    tab_tracks: 'Gleise',
    tab_factories: 'Werk',
    tab_managers: 'Team',
    tab_contracts: 'Ziele',
    tab_prestige: 'IPO',
    tab_shop: 'Shop',
    bulk_max: 'MAX',
    ctx_managers: '12 Bahn-Manager',
    ctx_contracts: 'Aktive Verträge',
    ctx_prestige: 'Bahn-Baron IPO',
    act_build: 'BAUEN',
    act_open: 'ÖFFNEN',
    act_hire: 'HEUERN',
    act_rank_up: 'RANG +',
    act_claim: 'HOLEN',
    act_restore: 'LADEN',
    act_owned: 'BESITZ',
    act_active: 'AKTIV',
    modal_offline_title: 'Willkommen zurück!',
    modal_daily_title: '7-Tage-Serie',
    modal_ipo_title: 'IPO bestätigen',
    modal_settings_title: 'Optionen',
    pledge_title: 'Spieler-Zuerst-Garantie',
    pledge_body: 'Keine Zwangs- oder Bannerwerbung. Alle 4 Regionen & IPO sind 100% gratis.',
    shop_vip: 'VIP-Bahnbaron',
    shop_no_ads: 'Werbefrei-Pass',
    shop_starter: 'Starter-Express',
    shop_ads_header: 'Optionale Belohnungs-Videos',
    shop_gems_header: 'Edelstein-Pakete',
    shop_watch_ad: 'ANSEHEN',
    shop_instant_claim: 'SOFORT HOLEN',
  },
  fr: {
    hud_nominal: 'Lignes Nominales',
    hud_live: 'DIRECT',
    hud_boost: 'BOOST',
    hud_daily: 'Jour',
    hud_tap_boost: 'Accélérer',
    hud_overdrive: 'SURRÉGIME',
    hud_tap_hint: 'Touchez les rails !',
    tab_tracks: 'Voies',
    tab_factories: 'Usine',
    tab_managers: 'Équipe',
    tab_contracts: 'Défis',
    tab_prestige: 'IPO',
    tab_shop: 'Boutique',
    bulk_max: 'MAX',
    ctx_managers: '12 Chefs de Gare',
    ctx_contracts: 'Contrats Actifs',
    ctx_prestige: 'IPO du Baron',
    act_build: 'BÂTIR',
    act_open: 'OUVRIR',
    act_hire: 'RECRUTER',
    act_rank_up: 'AMÉLIORER',
    act_claim: 'PRENDRE',
    act_restore: 'RESTAURER',
    act_owned: 'ACQUIS',
    act_active: 'ACTIF',
    modal_offline_title: 'Bon retour !',
    modal_daily_title: 'Série 7 Jours',
    modal_ipo_title: 'Confirmer l’IPO',
    modal_settings_title: 'Réglages',
    pledge_title: 'Garantie Joueur d’Abord',
    pledge_body: 'Zéro pub forcée ni bannière. Les 4 régions et l’IPO sont 100% gratuits.',
    shop_vip: 'Baron VIP',
    shop_no_ads: 'Pass Sans Pub',
    shop_starter: 'Express Départ',
    shop_ads_header: 'Vidéos Bonus Optionnelles',
    shop_gems_header: 'Packs de Gemmes',
    shop_watch_ad: 'VOIR VIDÉO',
    shop_instant_claim: 'OBTENIR',
  },
  ja: {
    hud_nominal: '全路線 正常運行',
    hud_live: '運行中',
    hud_boost: '加速',
    hud_daily: '報酬',
    hud_tap_boost: 'タップ加速',
    hud_overdrive: '爆走モード',
    hud_tap_hint: '線路をタップして加速！',
    tab_tracks: '路線',
    tab_factories: '工場',
    tab_managers: '社員',
    tab_contracts: '目標',
    tab_prestige: 'IPO',
    tab_shop: '売店',
    bulk_max: '最大',
    ctx_managers: '12人の鉄道幹部',
    ctx_contracts: '進行中の契約',
    ctx_prestige: '鉄道王 IPO上場',
    act_build: '開通',
    act_open: '開業',
    act_hire: '雇用',
    act_rank_up: '昇進',
    act_claim: '受取',
    act_restore: '復元',
    act_owned: '購入済',
    act_active: '有効',
    modal_offline_title: 'おかえりなさい！',
    modal_daily_title: '7日間連続ボーナス',
    modal_ipo_title: 'IPO上場を確認',
    modal_settings_title: '設定',
    pledge_title: 'プレイヤー第一宣言',
    pledge_body: '強制広告・バナーはゼロ。全4地域とIPO転生まで完全無料で遊べます。',
    shop_vip: 'VIP鉄道王パス',
    shop_no_ads: '広告なしパス',
    shop_starter: 'スターター特急',
    shop_ads_header: '任意のリワード動画',
    shop_gems_header: 'ジェムパック',
    shop_watch_ad: '動画視聴',
    shop_instant_claim: '即時受取',
  },
  hi: {
    hud_nominal: 'सभी लाइनें सामान्य',
    hud_live: 'लाइव',
    hud_boost: 'बूस्ट',
    hud_daily: 'दैनिक',
    hud_tap_boost: 'टैप बूस्ट',
    hud_overdrive: 'ओवरड्राइव',
    hud_tap_hint: 'बूस्ट के लिए पटरी टैप करें!',
    tab_tracks: 'पटरी',
    tab_factories: 'फैक्ट्री',
    tab_managers: 'टीम',
    tab_contracts: 'लक्ष्य',
    tab_prestige: 'IPO',
    tab_shop: 'शॉप',
    bulk_max: 'मैक्स',
    ctx_managers: '12 रेल मैनेजर',
    ctx_contracts: 'सक्रिय कॉन्ट्रैक्ट',
    ctx_prestige: 'रेल बैरन IPO',
    act_build: 'बनाएं',
    act_open: 'खोलें',
    act_hire: 'भर्ती',
    act_rank_up: 'बढ़ाएं',
    act_claim: 'पाएं',
    act_restore: 'रीस्टोर',
    act_owned: 'खरीदा',
    act_active: 'सक्रिय',
    modal_offline_title: 'वापसी पर स्वागत!',
    modal_daily_title: '7-दिन स्ट्रीक',
    modal_ipo_title: 'IPO की पुष्टि',
    modal_settings_title: 'सेटिंग्स',
    pledge_title: 'प्लेयर-फर्स्ट गारंटी',
    pledge_body: 'कोई ज़बरदस्ती पॉप-अप या बैनर विज्ञापन नहीं। सभी 4 क्षेत्र व IPO 100% मुफ्त।',
    shop_vip: 'VIP रेल बैरन',
    shop_no_ads: 'नो-ऐड्स पास',
    shop_starter: 'स्टार्टर एक्सप्रेस',
    shop_ads_header: 'वैकल्पिक इनामी वीडियो',
    shop_gems_header: 'जेम पैक',
    shop_watch_ad: 'वीडियो देखें',
    shop_instant_claim: 'तुरंत लें',
  },
};

function matchLocaleTag(tag: string): LocaleCode | null {
  const norm = tag.trim().toLowerCase().replace('_', '-');
  if (!norm) return null;
  if (norm === 'pt-br' || norm.startsWith('pt')) return 'pt-BR';
  const base = norm.split('-')[0];
  switch (base) {
    case 'en':
    case 'es':
    case 'de':
    case 'fr':
    case 'ja':
    case 'hi':
      return base;
    default:
      return null;
  }
}

/**
 * Detects the best supported Day-1 locale from an explicit tag or browser navigator.
 * Always falls back safely to `'en'` (including in headless/SSR environments).
 */
export function detectLocale(preferred?: string): LocaleCode {
  if (preferred) {
    const matched = matchLocaleTag(preferred);
    if (matched) return matched;
  }
  if (typeof navigator !== 'undefined') {
    const candidates =
      Array.isArray(navigator.languages) && navigator.languages.length > 0
        ? navigator.languages
        : navigator.language
          ? [navigator.language]
          : [];
    for (const tag of candidates) {
      const matched = matchLocaleTag(tag);
      if (matched) return matched;
    }
  }
  return 'en';
}

/**
 * Returns a localized UI string with English fallback safety.
 */
export function t(key: LocaleKey, locale: LocaleCode = 'en'): string {
  const dict = LOCALES[locale] ?? LOCALES.en;
  return dict[key] ?? LOCALES.en[key];
}
