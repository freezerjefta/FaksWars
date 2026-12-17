import type {
  AvatarConfig,
  CrestConfig,
  DepartmentInfo,
  FacultyInfo,
  GameStatsMap,
  MiniGameType,
  StudyYear,
} from './types.ts';

export const NOVI_SAD_FACULTIES: FacultyInfo[] = [
  {
    id: 'ftn',
    name: 'Fakultet tehničkih nauka',
    shortName: 'FTN',
    latitude: 45.2466,
    longitude: 19.8515,
    address: 'Trg Dositeja Obradovića 6',
    campusZone: 'kampus',
    mapX: 615,
    mapY: 435,
    accentColor: '#F59E0B',
  },
  {
    id: 'pmf',
    name: 'Prirodno-matematički fakultet',
    shortName: 'PMF',
    latitude: 45.2454,
    longitude: 19.8529,
    address: 'Trg Dositeja Obradovića 3',
    campusZone: 'kampus',
    mapX: 785,
    mapY: 485,
    accentColor: '#38BDF8',
  },
  {
    id: 'mfns',
    name: 'Medicinski fakultet',
    shortName: 'MFNS',
    latitude: 45.2506,
    longitude: 19.8235,
    address: 'Hajduk Veljkova 3',
    campusZone: 'bolnica',
    mapX: 175,
    mapY: 345,
    accentColor: '#EF4444',
  },
  {
    id: 'pfns',
    name: 'Pravni fakultet',
    shortName: 'PFNS',
    latitude: 45.2449,
    longitude: 19.8511,
    address: 'Trg Dositeja Obradovića 1',
    campusZone: 'kampus',
    mapX: 435,
    mapY: 505,
    accentColor: '#A855F7',
  },
  {
    id: 'efns',
    name: 'Ekonomski fakultet (NS)',
    shortName: 'EFNS',
    latitude: 45.2441,
    longitude: 19.8495,
    address: 'Dr Sime Miloševića 16',
    campusZone: 'kampus',
    mapX: 525,
    mapY: 615,
    accentColor: '#10B981',
  },
  {
    id: 'ffns',
    name: 'Filozofski fakultet',
    shortName: 'FFNS',
    latitude: 45.2476,
    longitude: 19.8535,
    address: 'Dr Zorana Đinđića 2',
    campusZone: 'kampus',
    mapX: 745,
    mapY: 335,
    accentColor: '#FB923C',
  },
  {
    id: 'pf',
    name: 'Poljoprivredni fakultet',
    shortName: 'Poljoprivredni',
    latitude: 45.2469,
    longitude: 19.8493,
    address: 'Trg Dositeja Obradovića 8',
    campusZone: 'kampus',
    mapX: 490,
    mapY: 365,
    accentColor: '#84CC16',
  },
  {
    id: 'tfns',
    name: 'Tehnološki fakultet',
    shortName: 'Tehnološki',
    latitude: 45.2435,
    longitude: 19.8519,
    address: 'Bulevar cara Lazara 1',
    campusZone: 'kampus',
    mapX: 695,
    mapY: 605,
    accentColor: '#14B8A6',
  },
  {
    id: 'auns',
    name: 'Akademija umetnosti',
    shortName: 'Akademija',
    latitude: 45.2562,
    longitude: 19.8442,
    address: 'Đure Jakšića 7',
    campusZone: 'centar',
    mapX: 540,
    mapY: 135,
    accentColor: '#EC4899',
  },
  {
    id: 'fsfv',
    name: 'Fakultet sporta i fizičkog vaspitanja',
    shortName: 'DIF NS',
    latitude: 45.2512,
    longitude: 19.8434,
    address: 'Lovćenska 16',
    campusZone: 'centar',
    mapX: 375,
    mapY: 255,
    accentColor: '#F97316',
  },
];

export const NOVI_SAD_DEPARTMENTS: DepartmentInfo[] = [
  // FTN - Osnovne akademske studije
  { id: 'ftn_aui', facultyId: 'ftn', name: 'Animacija u inženjerstvu', shortCode: 'AUI' },
  { id: 'ftn_arh', facultyId: 'ftn', name: 'Arhitektura', shortCode: 'ARH' },
  { id: 'ftn_bmi', facultyId: 'ftn', name: 'Biomedicinsko inženjerstvo', shortCode: 'BMI' },
  { id: 'ftn_cet', facultyId: 'ftn', name: 'Čiste energetske tehnologije', shortCode: 'ČET' },
  { id: 'ftn_eet', facultyId: 'ftn', name: 'Energetika, elektronika i telekomunikacije', shortCode: 'EET' },
  { id: 'ftn_ept', facultyId: 'ftn', name: 'Energetika i procesna tehnika', shortCode: 'EPT' },
  { id: 'ftn_geo', facultyId: 'ftn', name: 'Geodezija i geoinformatika', shortCode: 'GEO' },
  { id: 'ftn_grid', facultyId: 'ftn', name: 'Grafičko inženjerstvo i dizajn', shortCode: 'GRID' },
  { id: 'ftn_gradj', facultyId: 'ftn', name: 'Građevinarstvo', shortCode: 'GRAĐ' },
  { id: 'ftn_ii', facultyId: 'ftn', name: 'Industrijsko inženjerstvo', shortCode: 'II' },
  { id: 'ftn_ini', facultyId: 'ftn', name: 'Informacioni inženjering', shortCode: 'INI' },
  { id: 'ftn_im', facultyId: 'ftn', name: 'Inženjerski menadžment', shortCode: 'IM' },
  { id: 'ftn_iis', facultyId: 'ftn', name: 'Inženjerstvo informacionih sistema', shortCode: 'IIS' },
  { id: 'ftn_izr', facultyId: 'ftn', name: 'Inženjerstvo zaštite na radu', shortCode: 'IZR' },
  { id: 'ftn_izzs', facultyId: 'ftn', name: 'Inženjerstvo zaštite životne sredine', shortCode: 'IZŽS' },
  { id: 'ftn_mkm', facultyId: 'ftn', name: 'Mehanizacija i konstrukciono mašinstvo', shortCode: 'MKM' },
  { id: 'ftn_meha', facultyId: 'ftn', name: 'Mehatronika', shortCode: 'MEHA' },
  { id: 'ftn_mir', facultyId: 'ftn', name: 'Merenje i regulacija', shortCode: 'MIR' },
  { id: 'ftn_pst', facultyId: 'ftn', name: 'Poštanski saobraćaj i telekomunikacije', shortCode: 'PST' },
  { id: 'ftn_psi', facultyId: 'ftn', name: 'Primenjeno softversko inženjerstvo', shortCode: 'PSI' },
  { id: 'ftn_pm', facultyId: 'ftn', name: 'Proizvodno mašinstvo', shortCode: 'PM' },
  { id: 'ftn_ra', facultyId: 'ftn', name: 'Računarstvo i automatika', shortCode: 'RA' },
  { id: 'ftn_saob', facultyId: 'ftn', name: 'Saobraćaj i transport', shortCode: 'SAOB' },
  { id: 'ftn_scen', facultyId: 'ftn', name: 'Scenska arhitektura, tehnika i dizajn', shortCode: 'SCEN' },
  { id: 'ftn_siit', facultyId: 'ftn', name: 'Softversko inženjerstvo i informacione tehnologije', shortCode: 'SIIT' },
  { id: 'ftn_tmdt', facultyId: 'ftn', name: 'Tehnička mehanika i dizajn u tehnici', shortCode: 'TMDT' },
  { id: 'ftn_urkdp', facultyId: 'ftn', name: 'Upravljanje rizikom od katastrofalnih događaja i požara', shortCode: 'URKDP' },
  // FTN - Osnovne strukovne studije
  { id: 'ftn_elt', facultyId: 'ftn', name: 'Elektrotehnika (strukovne studije)', shortCode: 'ELT' },
  { id: 'ftn_sit', facultyId: 'ftn', name: 'Softverske i informacione tehnologije (strukovne studije)', shortCode: 'SIT' },
  // PMF
  { id: 'pmf_inf', facultyId: 'pmf', name: 'Računarske nauke i informatika', shortCode: 'INF' },
  { id: 'pmf_mat', facultyId: 'pmf', name: 'Matematika', shortCode: 'MAT' },
  { id: 'pmf_fiz', facultyId: 'pmf', name: 'Fizika i astronomija', shortCode: 'FIZ' },
  { id: 'pmf_hem', facultyId: 'pmf', name: 'Hemija i biohemija', shortCode: 'HEM' },
  { id: 'pmf_geo', facultyId: 'pmf', name: 'Geografija, turizam i hotelijerstvo', shortCode: 'GEO' },
  // MFNS
  { id: 'mfns_med', facultyId: 'mfns', name: 'Integrisane studije medicine', shortCode: 'MED' },
  { id: 'mfns_stom', facultyId: 'mfns', name: 'Stomatologija', shortCode: 'STOM' },
  { id: 'mfns_farm', facultyId: 'mfns', name: 'Farmacija', shortCode: 'FARM' },
  // PFNS
  { id: 'pfns_opsti', facultyId: 'pfns', name: 'Opšti pravni smer', shortCode: 'PRAVO' },
  { id: 'pfns_bezb', facultyId: 'pfns', name: 'Unutrašnji poslovi i bezbednost', shortCode: 'BEZB' },
  // EFNS
  { id: 'efns_pi', facultyId: 'efns', name: 'Poslovna informatika', shortCode: 'PI' },
  { id: 'efns_fin', facultyId: 'efns', name: 'Finansije, bankarstvo i osiguranje', shortCode: 'FIN' },
  { id: 'efns_mkt', facultyId: 'efns', name: 'Marketing i trgovina', shortCode: 'MKT' },
  // FFNS
  { id: 'ffns_psih', facultyId: 'ffns', name: 'Psihologija', shortCode: 'PSIH' },
  { id: 'ffns_ang', facultyId: 'ffns', name: 'Engleski jezik i književnost', shortCode: 'ANG' },
  { id: 'ffns_nov', facultyId: 'ffns', name: 'Žurnalistika i komunikologija', shortCode: 'ŽUR' },
  // PF
  { id: 'pf_agro', facultyId: 'pf', name: 'Agroekonomija', shortCode: 'AGRO' },
  { id: 'pf_vet', facultyId: 'pf', name: 'Veterinarska medicina', shortCode: 'VET' },
  // TFNS
  { id: 'tfns_farm', facultyId: 'tfns', name: 'Farmaceutsko inženjerstvo', shortCode: 'FI' },
  { id: 'tfns_preh', facultyId: 'tfns', name: 'Prehrambeno inženjerstvo', shortCode: 'PRE' },
  // AUNS
  { id: 'auns_av', facultyId: 'auns', name: 'Audio-vizuelni mediji i dizajn', shortCode: 'AVM' },
  { id: 'auns_muz', facultyId: 'auns', name: 'Muzička umetnost', shortCode: 'MUZ' },
  // FSFV
  { id: 'fsfv_sport', facultyId: 'fsfv', name: 'Fizičko vaspitanje i sport', shortCode: 'SPORT' },
  { id: 'fsfv_men', facultyId: 'fsfv', name: 'Sportski menadžment', shortCode: 'SMEN' },
];

export const STUDY_YEAR_LABELS: Record<StudyYear, string> = {
  1: '1. godina',
  2: '2. godina',
  3: '3. godina',
  4: '4. godina',
  5: 'Master',
};

export function formatClanSubtitle(departmentName: string, studyYear: StudyYear): string {
  return `${departmentName} – ${STUDY_YEAR_LABELS[studyYear]}`;
}

export function getDeterministicClanId(departmentId: string, studyYear: StudyYear): string {
  return `${departmentId}_y${studyYear}`;
}

export const MAX_BOARDS_PER_PLAYER = 1;
export const BATTLE_LINEUP_DURATION_MS = 2 * 60 * 60 * 1000; // 2 sata
export const BATTLE_ACTIVE_DURATION_MS = 30 * 60 * 1000; // 30 minuta
export const BATTLE_END_GRACE_MS = 5 * 1000; // 5 sekundi tolerancije na kraju bitke
export const BATTLE_MIN_START_REMAINING_MS = 20 * 1000; // 20 sekundi
export const BATTLE_ENDING_WARNING_MS = 2 * 60 * 1000; // 2 minuta
export const FRIENDLY_DUEL_INVITE_TTL_MS = 24 * 60 * 60 * 1000; // 24 sata
export const FRIENDLY_DUEL_MAX_PENDING_SENT = 5;

export function getCanonicalPairId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('_');
}

export function calculateBattlePoints(winnerYear: StudyYear, loserYear: StudyYear): number {
  const baseByLoserYear: Record<StudyYear, number> = {
    1: 100,
    2: 120,
    3: 140,
    4: 160,
    5: 180,
  };
  const base = baseByLoserYear[loserYear];
  const underdogBonus = winnerYear < loserYear ? (loserYear - winnerYear) * 25 : 0;
  return base + underdogBonus;
}

export const MINI_GAME_META: Record<
  MiniGameType,
  { title: string; subtitle: string; durationSec: number; maxPoints: number }
> = {
  slagalica: {
    title: 'Slagalica',
    subtitle: 'Najduža reč od 12 ponuđenih slova',
    durationSec: 60,
    maxPoints: 34,
  },
  moj_broj: {
    title: 'Moj broj',
    subtitle: 'Matematički izraz do ciljnog trocifrenog broja',
    durationSec: 60,
    maxPoints: 30,
  },
  spojnice: {
    title: 'Spojnice',
    subtitle: 'Poveži 8 parova pojmova bez greške',
    durationSec: 60,
    maxPoints: 32,
  },
  skocko: {
    title: 'Skočko',
    subtitle: 'Otkrij skrivenu kombinaciju 4 simbola u 6 redova',
    durationSec: 75,
    maxPoints: 30,
  },
  asocijacije: {
    title: 'Asocijacije',
    subtitle: 'Otvori polja u 4 kolone i pogodi konačno rešenje',
    durationSec: 90,
    maxPoints: 44,
  },
};

export const AVATAR_GALLERY = [
  {
    id: 'coder_wolf',
    name: 'Vuk sa Limana',
    unlockLevel: 1,
    imageUrl: '/src/assets/images/avatar_coder_wolf_1797104099024.jpg',
  },
  {
    id: 'owl_scholar',
    name: 'Sova Rektorata',
    unlockLevel: 1,
    imageUrl: '/src/assets/images/avatar_owl_scholar_1797104100021.jpg',
  },
  {
    id: 'phoenix_med',
    name: 'Feniks Kampusa',
    unlockLevel: 2,
    imageUrl: '/src/assets/images/avatar_phoenix_med_1797104098890.jpg',
  },
  {
    id: 'knight_fort',
    name: 'Vitez Tvrđave',
    unlockLevel: 3,
    imageUrl: '/src/assets/images/avatar_knight_fort_1797104099650.jpg',
  },
] as const;

export const AVATAR_FRAMES = [
  { id: 'iron', name: 'Kovani obruč', unlockLevel: 1, ringClass: 'ring-[#7C5D3E]' },
  { id: 'amber_steel', name: 'Bronza kampusa', unlockLevel: 2, ringClass: 'ring-[#B47B2B]' },
  { id: 'emerald_circuit', name: 'Lovorov venac', unlockLevel: 4, ringClass: 'ring-[#3E6B48]' },
  { id: 'royal_gold', name: 'Kraljevsko zlato', unlockLevel: 6, ringClass: 'ring-[#D99B26]' },
  { id: 'champion_crown', name: 'Šampion Faks Rata', unlockLevel: 1, ringClass: 'ring-[#9E2A2B] shadow-[0_0_16px_rgba(158,42,43,0.4)]' },
] as const;

export const AVATAR_BACKGROUNDS = [
  { id: 'obsidian', name: 'Tamno mastilo', className: 'bg-[#2A1D12]' },
  { id: 'danube_night', name: 'Dunavska plava', className: 'bg-gradient-to-br from-[#2B494E] via-[#3B666C] to-[#233D42]' },
  { id: 'crimson_forge', name: 'Kraljevski vosak', className: 'bg-gradient-to-br from-[#521717] via-[#7C2323] to-[#3B1010]' },
  { id: 'campus_emerald', name: 'Šumska hronika', className: 'bg-gradient-to-br from-[#243E2B] via-[#34583D] to-[#1D3022]' },
] as const;

export const DEFAULT_AVATAR_CONFIG: AvatarConfig = {
  avatarId: 'coder_wolf',
  frameId: 'iron',
  bgId: 'obsidian',
  badges: ['Brucoš Arene'],
};

export const DEFAULT_GAME_STATS: GameStatsMap = {
  slagalica: { wins: 0, losses: 0, bestScore: 0, played: 0 },
  moj_broj: { wins: 0, losses: 0, bestScore: 0, played: 0 },
  spojnice: { wins: 0, losses: 0, bestScore: 0, played: 0 },
  skocko: { wins: 0, losses: 0, bestScore: 0, played: 0 },
  asocijacije: { wins: 0, losses: 0, bestScore: 0, played: 0 },
};

export const DEFAULT_CREST_CONFIG: CrestConfig = {
  shield: 'classic',
  primaryColor: '#450A0A',
  secondaryColor: '#F59E0B',
  borderColor: '#FBBF24',
  pattern: 'chevron',
  finish: 'metallic',
  emblem: 'crown',
};

const VALID_CREST_SHIELDS: ReadonlySet<string> = new Set(['classic', 'hexagon', 'round', 'cyber']);
const VALID_CREST_PATTERNS: ReadonlySet<string> = new Set([
  'solid',
  'vertical',
  'diagonal',
  'checker',
  'chevron',
  'cross',
  'lightning',
  'rings',
  'halves',
]);
const VALID_CREST_FINISHES: ReadonlySet<string> = new Set([
  'matte',
  'metallic',
  'carbon',
  'marble',
  'gradient',
  'brushed',
]);
const VALID_CREST_EMBLEMS: ReadonlySet<string> = new Set([
  'code',
  'atom',
  'book',
  'crown',
  'wolf',
  'owl',
  'compass',
  'bolt',
  'swords',
  'shield_star',
  'flask',
  'flame',
]);
const CREST_HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidCrestConfig(raw: unknown): raw is CrestConfig {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const c = raw as Record<string, unknown>;
  const allowedKeys = new Set([
    'shield',
    'primaryColor',
    'secondaryColor',
    'borderColor',
    'pattern',
    'finish',
    'emblem',
  ]);
  for (const key of Object.keys(c)) {
    if (!allowedKeys.has(key)) return false;
  }
  return (
    typeof c.shield === 'string' &&
    VALID_CREST_SHIELDS.has(c.shield) &&
    typeof c.pattern === 'string' &&
    VALID_CREST_PATTERNS.has(c.pattern) &&
    typeof c.finish === 'string' &&
    VALID_CREST_FINISHES.has(c.finish) &&
    typeof c.emblem === 'string' &&
    VALID_CREST_EMBLEMS.has(c.emblem) &&
    typeof c.primaryColor === 'string' &&
    CREST_HEX_COLOR_RE.test(c.primaryColor) &&
    typeof c.secondaryColor === 'string' &&
    CREST_HEX_COLOR_RE.test(c.secondaryColor) &&
    typeof c.borderColor === 'string' &&
    CREST_HEX_COLOR_RE.test(c.borderColor)
  );
}

export function sanitizeCrestConfig(raw: unknown): CrestConfig {
  if (!isValidCrestConfig(raw)) {
    return { ...DEFAULT_CREST_CONFIG };
  }
  return {
    shield: raw.shield,
    primaryColor: raw.primaryColor,
    secondaryColor: raw.secondaryColor,
    borderColor: raw.borderColor,
    pattern: raw.pattern,
    finish: raw.finish,
    emblem: raw.emblem,
  };
}

export function sanitizeAvatarConfig(cfg: AvatarConfig): AvatarConfig {
  const badges = Array.isArray(cfg.badges)
    ? cfg.badges.filter((b): b is string => typeof b === 'string').slice(0, 10)
    : [];
  const validCustomUrl =
    typeof cfg.customDataUrl === 'string' &&
    cfg.customDataUrl.startsWith('data:image/') &&
    cfg.customDataUrl.length < 60000
      ? cfg.customDataUrl
      : undefined;

  return {
    avatarId: cfg.avatarId || DEFAULT_AVATAR_CONFIG.avatarId,
    frameId: cfg.frameId || DEFAULT_AVATAR_CONFIG.frameId,
    bgId: cfg.bgId || DEFAULT_AVATAR_CONFIG.bgId,
    badges,
    ...(validCustomUrl ? { customDataUrl: validCustomUrl } : {}),
  };
}


const belgradeDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Belgrade',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function getBelgradeDateString(nowMs: number = Date.now()): string {
  return belgradeDateFormatter.format(new Date(nowMs));
}

export const PLAYOFF_TIMEZONE = 'Europe/Belgrade';

export const PLAYOFF_SCHEDULE = {
  lockWeekday: 5, // Petak (1 = Pon ... 7 = Ned)
  lockHour: 20,
  lockMinute: 0,
  qfWeekday: 6, // Subota
  qfHour: 18,
  qfMinute: 0,
  sfWeekday: 6, // Subota
  sfHour: 19,
  sfMinute: 0,
  finalWeekday: 6, // Subota
  finalHour: 20,
  finalMinute: 0,
} as const;

export const PLAYOFF_MIN_CLAN_MEMBERS = 5;
export const PLAYOFF_MAX_CLANS = 8;
export const PLAYOFF_MIN_CLANS = 2;
export const PLAYOFF_MIN_LINEUP_MS = 10 * 60 * 1000; // 10 minuta minimalno za biranje tabli

export const PLAYOFF_PRIZES = {
  winner: 100,
  runnerUp: 40,
  semifinalist: 15,
} as const;

const belgradeWallClockFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: PLAYOFF_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export interface BelgradeWallClockParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  isoWeekday: number; // 1 = Monday .. 7 = Sunday
}

export function getBelgradeWallClockParts(ms: number): BelgradeWallClockParts {
  const parts = belgradeWallClockFormatter.formatToParts(new Date(ms));
  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== 'literal') {
      map[p.type] = Number(p.value);
    }
  }
  const year = map.year;
  const month = map.month;
  const day = map.day;
  const utcDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const isoWeekday = utcDay === 0 ? 7 : utcDay;
  return {
    year,
    month,
    day,
    hour: map.hour ?? 0,
    minute: map.minute ?? 0,
    second: map.second ?? 0,
    isoWeekday,
  };
}

export function belgradeLocalToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number = 0,
): number {
  const targetUtcAsLocal = Date.UTC(year, month - 1, day, hour, minute, second);
  let guess = targetUtcAsLocal - 3600 * 1000;
  for (let i = 0; i < 3; i++) {
    const p = getBelgradeWallClockParts(guess);
    const actualAsLocal = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const diff = targetUtcAsLocal - actualAsLocal;
    if (diff === 0) break;
    guess += diff;
  }
  return guess;
}

function addCalendarDays(year: number, month: number, day: number, deltaDays: number) {
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

function formatTimeHHMM(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export interface WeeklyPlayoffSchedule {
  weekId: string;
  weekLabel: string;
  lockAtMs: number;
  lockAtIso: string;
  qfAtMs: number;
  qfAtIso: string;
  sfAtMs: number;
  sfAtIso: string;
  finalAtMs: number;
  finalAtIso: string;
  nextLockAtMs: number;
  nextLockAtIso: string;
  prevWeekRefMs: number;
}

export function getWeeklyPlayoffSchedule(nowMs: number = Date.now()): WeeklyPlayoffSchedule {
  const p = getBelgradeWallClockParts(nowMs);
  const monday = addCalendarDays(p.year, p.month, p.day, -(p.isoWeekday - 1));

  // ISO-8601 week number: Thursday of the same week determines ISO year & week
  const thursdayDate = new Date(Date.UTC(monday.year, monday.month - 1, monday.day + 3));
  const isoYear = thursdayDate.getUTCFullYear();
  const jan1 = new Date(Date.UTC(isoYear, 0, 1));
  const isoWeek = Math.ceil(((thursdayDate.getTime() - jan1.getTime()) / 86_400_000 + 1) / 7);
  const weekId = `${isoYear}-W${String(isoWeek).padStart(2, '0')}`;

  const lockDay = addCalendarDays(monday.year, monday.month, monday.day, PLAYOFF_SCHEDULE.lockWeekday - 1);
  const qfDay = addCalendarDays(monday.year, monday.month, monday.day, PLAYOFF_SCHEDULE.qfWeekday - 1);
  const sfDay = addCalendarDays(monday.year, monday.month, monday.day, PLAYOFF_SCHEDULE.sfWeekday - 1);
  const finDay = addCalendarDays(monday.year, monday.month, monday.day, PLAYOFF_SCHEDULE.finalWeekday - 1);
  const nextLockDay = addCalendarDays(lockDay.year, lockDay.month, lockDay.day, 7);

  const lockAtMs = belgradeLocalToUtcMs(
    lockDay.year,
    lockDay.month,
    lockDay.day,
    PLAYOFF_SCHEDULE.lockHour,
    PLAYOFF_SCHEDULE.lockMinute,
  );
  const qfAtMs = belgradeLocalToUtcMs(
    qfDay.year,
    qfDay.month,
    qfDay.day,
    PLAYOFF_SCHEDULE.qfHour,
    PLAYOFF_SCHEDULE.qfMinute,
  );
  const sfAtMs = belgradeLocalToUtcMs(
    sfDay.year,
    sfDay.month,
    sfDay.day,
    PLAYOFF_SCHEDULE.sfHour,
    PLAYOFF_SCHEDULE.sfMinute,
  );
  const finalAtMs = belgradeLocalToUtcMs(
    finDay.year,
    finDay.month,
    finDay.day,
    PLAYOFF_SCHEDULE.finalHour,
    PLAYOFF_SCHEDULE.finalMinute,
  );
  const nextLockAtMs = belgradeLocalToUtcMs(
    nextLockDay.year,
    nextLockDay.month,
    nextLockDay.day,
    PLAYOFF_SCHEDULE.lockHour,
    PLAYOFF_SCHEDULE.lockMinute,
  );

  const prevThursdayMs = Date.UTC(monday.year, monday.month - 1, monday.day - 4, 12, 0, 0);

  return {
    weekId,
    weekLabel: `Subotnji Faks Rat · ${weekId}`,
    lockAtMs,
    lockAtIso: new Date(lockAtMs).toISOString(),
    qfAtMs,
    qfAtIso: new Date(qfAtMs).toISOString(),
    sfAtMs,
    sfAtIso: new Date(sfAtMs).toISOString(),
    finalAtMs,
    finalAtIso: new Date(finalAtMs).toISOString(),
    nextLockAtMs,
    nextLockAtIso: new Date(nextLockAtMs).toISOString(),
    prevWeekRefMs: prevThursdayMs,
  };
}

export function getPlayoffRoundWindowLabel(round: 'quarterfinal' | 'semifinal' | 'final'): string {
  if (round === 'quarterfinal') {
    return `Subota ${formatTimeHHMM(PLAYOFF_SCHEDULE.qfHour, PLAYOFF_SCHEDULE.qfMinute)}`;
  }
  if (round === 'semifinal') {
    return `Subota ${formatTimeHHMM(PLAYOFF_SCHEDULE.sfHour, PLAYOFF_SCHEDULE.sfMinute)}`;
  }
  return `Subota ${formatTimeHHMM(PLAYOFF_SCHEDULE.finalHour, PLAYOFF_SCHEDULE.finalMinute)}`;
}

const SERBIAN_WEEKDAY_LABELS: Record<number, string> = {
  1: 'Ponedeljak',
  2: 'Utorak',
  3: 'Sreda',
  4: 'Četvrtak',
  5: 'Petak',
  6: 'Subota',
  7: 'Nedelja',
};

export function formatPlayoffTimeLabel(ms: number): string {
  const p = getBelgradeWallClockParts(ms);
  const day = SERBIAN_WEEKDAY_LABELS[p.isoWeekday] ?? 'Subota';
  return `${day} ${formatTimeHHMM(p.hour, p.minute)}`;
}
