// server/app.ts
import crypto3 from "node:crypto";
import express from "express";

// shared/noviSadData.ts
var NOVI_SAD_FACULTIES = [
  {
    id: "ftn",
    name: "Fakultet tehni\u010Dkih nauka",
    shortName: "FTN",
    latitude: 45.2466,
    longitude: 19.8515,
    address: "Trg Dositeja Obradovi\u0107a 6",
    campusZone: "kampus",
    mapX: 615,
    mapY: 435,
    accentColor: "#F59E0B"
  },
  {
    id: "pmf",
    name: "Prirodno-matemati\u010Dki fakultet",
    shortName: "PMF",
    latitude: 45.2454,
    longitude: 19.8529,
    address: "Trg Dositeja Obradovi\u0107a 3",
    campusZone: "kampus",
    mapX: 785,
    mapY: 485,
    accentColor: "#38BDF8"
  },
  {
    id: "mfns",
    name: "Medicinski fakultet",
    shortName: "MFNS",
    latitude: 45.2506,
    longitude: 19.8235,
    address: "Hajduk Veljkova 3",
    campusZone: "bolnica",
    mapX: 175,
    mapY: 345,
    accentColor: "#EF4444"
  },
  {
    id: "pfns",
    name: "Pravni fakultet",
    shortName: "PFNS",
    latitude: 45.2449,
    longitude: 19.8511,
    address: "Trg Dositeja Obradovi\u0107a 1",
    campusZone: "kampus",
    mapX: 435,
    mapY: 505,
    accentColor: "#A855F7"
  },
  {
    id: "efns",
    name: "Ekonomski fakultet (NS)",
    shortName: "EFNS",
    latitude: 45.2441,
    longitude: 19.8495,
    address: "Dr Sime Milo\u0161evi\u0107a 16",
    campusZone: "kampus",
    mapX: 525,
    mapY: 615,
    accentColor: "#10B981"
  },
  {
    id: "ffns",
    name: "Filozofski fakultet",
    shortName: "FFNS",
    latitude: 45.2476,
    longitude: 19.8535,
    address: "Dr Zorana \u0110in\u0111i\u0107a 2",
    campusZone: "kampus",
    mapX: 745,
    mapY: 335,
    accentColor: "#FB923C"
  },
  {
    id: "pf",
    name: "Poljoprivredni fakultet",
    shortName: "Poljoprivredni",
    latitude: 45.2469,
    longitude: 19.8493,
    address: "Trg Dositeja Obradovi\u0107a 8",
    campusZone: "kampus",
    mapX: 490,
    mapY: 365,
    accentColor: "#84CC16"
  },
  {
    id: "tfns",
    name: "Tehnolo\u0161ki fakultet",
    shortName: "Tehnolo\u0161ki",
    latitude: 45.2435,
    longitude: 19.8519,
    address: "Bulevar cara Lazara 1",
    campusZone: "kampus",
    mapX: 695,
    mapY: 605,
    accentColor: "#14B8A6"
  },
  {
    id: "auns",
    name: "Akademija umetnosti",
    shortName: "Akademija",
    latitude: 45.2562,
    longitude: 19.8442,
    address: "\u0110ure Jak\u0161i\u0107a 7",
    campusZone: "centar",
    mapX: 540,
    mapY: 135,
    accentColor: "#EC4899"
  },
  {
    id: "fsfv",
    name: "Fakultet sporta i fizi\u010Dkog vaspitanja",
    shortName: "DIF NS",
    latitude: 45.2512,
    longitude: 19.8434,
    address: "Lov\u0107enska 16",
    campusZone: "centar",
    mapX: 375,
    mapY: 255,
    accentColor: "#F97316"
  }
];
var NOVI_SAD_DEPARTMENTS = [
  // FTN - Osnovne akademske studije
  { id: "ftn_aui", facultyId: "ftn", name: "Animacija u in\u017Eenjerstvu", shortCode: "AUI" },
  { id: "ftn_arh", facultyId: "ftn", name: "Arhitektura", shortCode: "ARH" },
  { id: "ftn_bmi", facultyId: "ftn", name: "Biomedicinsko in\u017Eenjerstvo", shortCode: "BMI" },
  { id: "ftn_cet", facultyId: "ftn", name: "\u010Ciste energetske tehnologije", shortCode: "\u010CET" },
  { id: "ftn_eet", facultyId: "ftn", name: "Energetika, elektronika i telekomunikacije", shortCode: "EET" },
  { id: "ftn_ept", facultyId: "ftn", name: "Energetika i procesna tehnika", shortCode: "EPT" },
  { id: "ftn_geo", facultyId: "ftn", name: "Geodezija i geoinformatika", shortCode: "GEO" },
  { id: "ftn_grid", facultyId: "ftn", name: "Grafi\u010Dko in\u017Eenjerstvo i dizajn", shortCode: "GRID" },
  { id: "ftn_gradj", facultyId: "ftn", name: "Gra\u0111evinarstvo", shortCode: "GRA\u0110" },
  { id: "ftn_ii", facultyId: "ftn", name: "Industrijsko in\u017Eenjerstvo", shortCode: "II" },
  { id: "ftn_ini", facultyId: "ftn", name: "Informacioni in\u017Eenjering", shortCode: "INI" },
  { id: "ftn_im", facultyId: "ftn", name: "In\u017Eenjerski menad\u017Ement", shortCode: "IM" },
  { id: "ftn_iis", facultyId: "ftn", name: "In\u017Eenjerstvo informacionih sistema", shortCode: "IIS" },
  { id: "ftn_izr", facultyId: "ftn", name: "In\u017Eenjerstvo za\u0161tite na radu", shortCode: "IZR" },
  { id: "ftn_izzs", facultyId: "ftn", name: "In\u017Eenjerstvo za\u0161tite \u017Eivotne sredine", shortCode: "IZ\u017DS" },
  { id: "ftn_mkm", facultyId: "ftn", name: "Mehanizacija i konstrukciono ma\u0161instvo", shortCode: "MKM" },
  { id: "ftn_meha", facultyId: "ftn", name: "Mehatronika", shortCode: "MEHA" },
  { id: "ftn_mir", facultyId: "ftn", name: "Merenje i regulacija", shortCode: "MIR" },
  { id: "ftn_pst", facultyId: "ftn", name: "Po\u0161tanski saobra\u0107aj i telekomunikacije", shortCode: "PST" },
  { id: "ftn_psi", facultyId: "ftn", name: "Primenjeno softversko in\u017Eenjerstvo", shortCode: "PSI" },
  { id: "ftn_pm", facultyId: "ftn", name: "Proizvodno ma\u0161instvo", shortCode: "PM" },
  { id: "ftn_ra", facultyId: "ftn", name: "Ra\u010Dunarstvo i automatika", shortCode: "RA" },
  { id: "ftn_saob", facultyId: "ftn", name: "Saobra\u0107aj i transport", shortCode: "SAOB" },
  { id: "ftn_scen", facultyId: "ftn", name: "Scenska arhitektura, tehnika i dizajn", shortCode: "SCEN" },
  { id: "ftn_siit", facultyId: "ftn", name: "Softversko in\u017Eenjerstvo i informacione tehnologije", shortCode: "SIIT" },
  { id: "ftn_tmdt", facultyId: "ftn", name: "Tehni\u010Dka mehanika i dizajn u tehnici", shortCode: "TMDT" },
  { id: "ftn_urkdp", facultyId: "ftn", name: "Upravljanje rizikom od katastrofalnih doga\u0111aja i po\u017Eara", shortCode: "URKDP" },
  // FTN - Osnovne strukovne studije
  { id: "ftn_elt", facultyId: "ftn", name: "Elektrotehnika (strukovne studije)", shortCode: "ELT" },
  { id: "ftn_sit", facultyId: "ftn", name: "Softverske i informacione tehnologije (strukovne studije)", shortCode: "SIT" },
  // PMF
  { id: "pmf_inf", facultyId: "pmf", name: "Ra\u010Dunarske nauke i informatika", shortCode: "INF" },
  { id: "pmf_mat", facultyId: "pmf", name: "Matematika", shortCode: "MAT" },
  { id: "pmf_fiz", facultyId: "pmf", name: "Fizika i astronomija", shortCode: "FIZ" },
  { id: "pmf_hem", facultyId: "pmf", name: "Hemija i biohemija", shortCode: "HEM" },
  { id: "pmf_geo", facultyId: "pmf", name: "Geografija, turizam i hotelijerstvo", shortCode: "GEO" },
  // MFNS
  { id: "mfns_med", facultyId: "mfns", name: "Integrisane studije medicine", shortCode: "MED" },
  { id: "mfns_stom", facultyId: "mfns", name: "Stomatologija", shortCode: "STOM" },
  { id: "mfns_farm", facultyId: "mfns", name: "Farmacija", shortCode: "FARM" },
  // PFNS
  { id: "pfns_opsti", facultyId: "pfns", name: "Op\u0161ti pravni smer", shortCode: "PRAVO" },
  { id: "pfns_bezb", facultyId: "pfns", name: "Unutra\u0161nji poslovi i bezbednost", shortCode: "BEZB" },
  // EFNS
  { id: "efns_pi", facultyId: "efns", name: "Poslovna informatika", shortCode: "PI" },
  { id: "efns_fin", facultyId: "efns", name: "Finansije, bankarstvo i osiguranje", shortCode: "FIN" },
  { id: "efns_mkt", facultyId: "efns", name: "Marketing i trgovina", shortCode: "MKT" },
  // FFNS
  { id: "ffns_psih", facultyId: "ffns", name: "Psihologija", shortCode: "PSIH" },
  { id: "ffns_ang", facultyId: "ffns", name: "Engleski jezik i knji\u017Eevnost", shortCode: "ANG" },
  { id: "ffns_nov", facultyId: "ffns", name: "\u017Durnalistika i komunikologija", shortCode: "\u017DUR" },
  // PF
  { id: "pf_agro", facultyId: "pf", name: "Agroekonomija", shortCode: "AGRO" },
  { id: "pf_vet", facultyId: "pf", name: "Veterinarska medicina", shortCode: "VET" },
  // TFNS
  { id: "tfns_farm", facultyId: "tfns", name: "Farmaceutsko in\u017Eenjerstvo", shortCode: "FI" },
  { id: "tfns_preh", facultyId: "tfns", name: "Prehrambeno in\u017Eenjerstvo", shortCode: "PRE" },
  // AUNS
  { id: "auns_av", facultyId: "auns", name: "Audio-vizuelni mediji i dizajn", shortCode: "AVM" },
  { id: "auns_muz", facultyId: "auns", name: "Muzi\u010Dka umetnost", shortCode: "MUZ" },
  // FSFV
  { id: "fsfv_sport", facultyId: "fsfv", name: "Fizi\u010Dko vaspitanje i sport", shortCode: "SPORT" },
  { id: "fsfv_men", facultyId: "fsfv", name: "Sportski menad\u017Ement", shortCode: "SMEN" }
];
var STUDY_YEAR_LABELS = {
  1: "1. godina",
  2: "2. godina",
  3: "3. godina",
  4: "4. godina",
  5: "Master"
};
function formatClanSubtitle(departmentName, studyYear) {
  return `${departmentName} \u2013 ${STUDY_YEAR_LABELS[studyYear]}`;
}
var MAX_BOARDS_PER_PLAYER = 1;
var BATTLE_LINEUP_DURATION_MS = 2 * 60 * 60 * 1e3;
var BATTLE_ACTIVE_DURATION_MS = 30 * 60 * 1e3;
var BATTLE_END_GRACE_MS = 5 * 1e3;
var BATTLE_MIN_START_REMAINING_MS = 20 * 1e3;
var BATTLE_ENDING_WARNING_MS = 2 * 60 * 1e3;
function calculateBattlePoints(winnerYear, loserYear) {
  const baseByLoserYear = {
    1: 100,
    2: 120,
    3: 140,
    4: 160,
    5: 180
  };
  const base = baseByLoserYear[loserYear];
  const underdogBonus = winnerYear < loserYear ? (loserYear - winnerYear) * 25 : 0;
  return base + underdogBonus;
}
var DEFAULT_GAME_STATS = {
  slagalica: { wins: 0, losses: 0, bestScore: 0, played: 0 },
  moj_broj: { wins: 0, losses: 0, bestScore: 0, played: 0 },
  spojnice: { wins: 0, losses: 0, bestScore: 0, played: 0 },
  skocko: { wins: 0, losses: 0, bestScore: 0, played: 0 },
  asocijacije: { wins: 0, losses: 0, bestScore: 0, played: 0 }
};
var DEFAULT_CREST_CONFIG = {
  shield: "classic",
  primaryColor: "#450A0A",
  secondaryColor: "#F59E0B",
  borderColor: "#FBBF24",
  pattern: "chevron",
  finish: "metallic",
  emblem: "crown"
};
var VALID_CREST_SHIELDS = /* @__PURE__ */ new Set(["classic", "hexagon", "round", "cyber"]);
var VALID_CREST_PATTERNS = /* @__PURE__ */ new Set([
  "solid",
  "vertical",
  "diagonal",
  "checker",
  "chevron",
  "cross",
  "lightning",
  "rings",
  "halves"
]);
var VALID_CREST_FINISHES = /* @__PURE__ */ new Set([
  "matte",
  "metallic",
  "carbon",
  "marble",
  "gradient",
  "brushed"
]);
var VALID_CREST_EMBLEMS = /* @__PURE__ */ new Set([
  "code",
  "atom",
  "book",
  "crown",
  "wolf",
  "owl",
  "compass",
  "bolt",
  "swords",
  "shield_star",
  "flask",
  "flame"
]);
var CREST_HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
function isValidCrestConfig(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false;
  const c = raw;
  const allowedKeys = /* @__PURE__ */ new Set([
    "shield",
    "primaryColor",
    "secondaryColor",
    "borderColor",
    "pattern",
    "finish",
    "emblem"
  ]);
  for (const key of Object.keys(c)) {
    if (!allowedKeys.has(key)) return false;
  }
  return typeof c.shield === "string" && VALID_CREST_SHIELDS.has(c.shield) && typeof c.pattern === "string" && VALID_CREST_PATTERNS.has(c.pattern) && typeof c.finish === "string" && VALID_CREST_FINISHES.has(c.finish) && typeof c.emblem === "string" && VALID_CREST_EMBLEMS.has(c.emblem) && typeof c.primaryColor === "string" && CREST_HEX_COLOR_RE.test(c.primaryColor) && typeof c.secondaryColor === "string" && CREST_HEX_COLOR_RE.test(c.secondaryColor) && typeof c.borderColor === "string" && CREST_HEX_COLOR_RE.test(c.borderColor);
}
function sanitizeCrestConfig(raw) {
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
    emblem: raw.emblem
  };
}
var belgradeDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Belgrade",
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});
function getBelgradeDateString(nowMs = Date.now()) {
  return belgradeDateFormatter.format(new Date(nowMs));
}
var PLAYOFF_TIMEZONE = "Europe/Belgrade";
var PLAYOFF_SCHEDULE = {
  lockWeekday: 5,
  // Petak (1 = Pon ... 7 = Ned)
  lockHour: 20,
  lockMinute: 0,
  qfWeekday: 6,
  // Subota
  qfHour: 18,
  qfMinute: 0,
  sfWeekday: 6,
  // Subota
  sfHour: 19,
  sfMinute: 0,
  finalWeekday: 6,
  // Subota
  finalHour: 20,
  finalMinute: 0
};
var PLAYOFF_MIN_CLAN_MEMBERS = 5;
var PLAYOFF_MAX_CLANS = 8;
var PLAYOFF_MIN_CLANS = 2;
var PLAYOFF_PRIZES = {
  winner: 100,
  runnerUp: 40,
  semifinalist: 15
};
var belgradeWallClockFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: PLAYOFF_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23"
});
function getBelgradeWallClockParts(ms) {
  const parts = belgradeWallClockFormatter.formatToParts(new Date(ms));
  const map = {};
  for (const p of parts) {
    if (p.type !== "literal") {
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
    isoWeekday
  };
}
function belgradeLocalToUtcMs(year, month, day, hour, minute, second = 0) {
  const targetUtcAsLocal = Date.UTC(year, month - 1, day, hour, minute, second);
  let guess = targetUtcAsLocal - 3600 * 1e3;
  for (let i = 0; i < 3; i++) {
    const p = getBelgradeWallClockParts(guess);
    const actualAsLocal = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const diff = targetUtcAsLocal - actualAsLocal;
    if (diff === 0) break;
    guess += diff;
  }
  return guess;
}
function addCalendarDays(year, month, day, deltaDays) {
  const d = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate()
  };
}
function formatTimeHHMM(hour, minute) {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}
function getWeeklyPlayoffSchedule(nowMs = Date.now()) {
  const p = getBelgradeWallClockParts(nowMs);
  const monday = addCalendarDays(p.year, p.month, p.day, -(p.isoWeekday - 1));
  const thursdayDate = new Date(Date.UTC(monday.year, monday.month - 1, monday.day + 3));
  const isoYear = thursdayDate.getUTCFullYear();
  const jan1 = new Date(Date.UTC(isoYear, 0, 1));
  const isoWeek = Math.ceil(((thursdayDate.getTime() - jan1.getTime()) / 864e5 + 1) / 7);
  const weekId = `${isoYear}-W${String(isoWeek).padStart(2, "0")}`;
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
    PLAYOFF_SCHEDULE.lockMinute
  );
  const qfAtMs = belgradeLocalToUtcMs(
    qfDay.year,
    qfDay.month,
    qfDay.day,
    PLAYOFF_SCHEDULE.qfHour,
    PLAYOFF_SCHEDULE.qfMinute
  );
  const sfAtMs = belgradeLocalToUtcMs(
    sfDay.year,
    sfDay.month,
    sfDay.day,
    PLAYOFF_SCHEDULE.sfHour,
    PLAYOFF_SCHEDULE.sfMinute
  );
  const finalAtMs = belgradeLocalToUtcMs(
    finDay.year,
    finDay.month,
    finDay.day,
    PLAYOFF_SCHEDULE.finalHour,
    PLAYOFF_SCHEDULE.finalMinute
  );
  const nextLockAtMs = belgradeLocalToUtcMs(
    nextLockDay.year,
    nextLockDay.month,
    nextLockDay.day,
    PLAYOFF_SCHEDULE.lockHour,
    PLAYOFF_SCHEDULE.lockMinute
  );
  const prevThursdayMs = Date.UTC(monday.year, monday.month - 1, monday.day - 4, 12, 0, 0);
  return {
    weekId,
    weekLabel: `Subotnji Faks Rat \xB7 ${weekId}`,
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
    prevWeekRefMs: prevThursdayMs
  };
}
function getPlayoffRoundWindowLabel(round) {
  if (round === "quarterfinal") {
    return `Subota ${formatTimeHHMM(PLAYOFF_SCHEDULE.qfHour, PLAYOFF_SCHEDULE.qfMinute)}`;
  }
  if (round === "semifinal") {
    return `Subota ${formatTimeHHMM(PLAYOFF_SCHEDULE.sfHour, PLAYOFF_SCHEDULE.sfMinute)}`;
  }
  return `Subota ${formatTimeHHMM(PLAYOFF_SCHEDULE.finalHour, PLAYOFF_SCHEDULE.finalMinute)}`;
}

// server/gameEngine.ts
import crypto from "node:crypto";
import zlib from "node:zlib";

// server/serbianData.ts
var SERBIAN_DICTIONARY_RAW = [
  // 8-12 slova (odlične za generisanje tabli)
  "programiranje",
  "univerzitet",
  "informacija",
  "tehnologija",
  "arhitektura",
  "elektronika",
  "matematika",
  "komunikacija",
  "organizacija",
  "disciplina",
  "laboratorija",
  "filozofija",
  "psihologija",
  "ekonomija",
  "strategija",
  "republika",
  "revolucija",
  "generacija",
  "katastrofa",
  "inspiracija",
  "temperatura",
  "kancelarija",
  "biblioteka",
  "enciklopedija",
  "astronomija",
  "biologija",
  "geografija",
  "istorija",
  "literatura",
  "metodologija",
  "predavanje",
  "stipendija",
  "diplomiranje",
  "takmi\u010Denje",
  "pobednik",
  "\u0161ampionat",
  "kapitenstvo",
  "savezni\u0161tvo",
  "prijateljstvo",
  "novosa\u0111anin",
  "petrovaradin",
  "vojvodina",
  "elektrotehnika",
  "mehatronika",
  "automatika",
  "statistika",
  "verovatno\u0107a",
  "algoritam",
  "kriptografija",
  "konstrukcija",
  "produkcija",
  "aplikacija",
  "platforma",
  "konferencija",
  "prezentacija",
  "registracija",
  "verifikacija",
  "simulacija",
  "animacija",
  "navigacija",
  "reputacija",
  "motivacija",
  "dominacija",
  "kombinacija",
  "asocijacija",
  "slagalica",
  "spojnica",
  "tastatura",
  "monitor",
  "procesor",
  "memorija",
  "terminal",
  "server",
  "kolokvijum",
  "semestar",
  "profesor",
  "asistent",
  "studentkinja",
  "bruco\u0161ijada",
  "menad\u017Ement",
  "marketing",
  "finansije",
  "bankarstvo",
  "investicija",
  "osiguranje",
  "medicina",
  "anatomija",
  "farmacija",
  "stomatologija",
  "hirurgija",
  "terapija",
  "fiziologija",
  "neurologija",
  "kardiologija",
  "imunitet",
  "dijagnoza",
  "prevencija",
  "advokatura",
  "pravosu\u0111e",
  "zakonodavac",
  "ustavnost",
  "parlament",
  "diplomatija",
  "poljoprivreda",
  "agronomija",
  "veterina",
  "ekologija",
  "botanika",
  "\u0161umarstvo",
  "pozori\u0161te",
  "kinematograf",
  "kompozicija",
  "simfonija",
  "skulptura",
  "slikarstvo",
  "atletika",
  "gimnastika",
  "ko\u0161arka",
  "odbojka",
  "rukomet",
  "vaterpolo",
  "plivanje",
  // 5-7 slova
  "student",
  "fakultet",
  "kampus",
  "liman",
  "dunav",
  "mostovi",
  "tvr\u0111ava",
  "bulevar",
  "knjiga",
  "sveska",
  "olovka",
  "tablica",
  "zadatak",
  "re\u0161enje",
  "pitanje",
  "odgovor",
  "znanje",
  "u\u010Denje",
  "nauka",
  "ispit",
  "ocena",
  "indeks",
  "diploma",
  "katedra",
  "dekanat",
  "amfiteatar",
  "\u010Ditaonica",
  "studentski",
  "domovi",
  "menza",
  "kafi\u0107",
  "ekipa",
  "timovi",
  "klanovi",
  "borba",
  "bitka",
  "pobeda",
  "poraz",
  "poeni",
  "kruna",
  "grbovi",
  "\u0161titovi",
  "ma\u010Devi",
  "vukovi",
  "sokolovi",
  "zmajevi",
  "feniks",
  "slovo",
  "re\u010Di",
  "brojevi",
  "cifra",
  "zbir",
  "razlika",
  "proizvod",
  "koli\u010Dnik",
  "simbol",
  "zvezda",
  "kocka",
  "krug",
  "kvadrat",
  "trougao",
  "linija",
  "ta\u010Dka",
  "vreme",
  "sekunda",
  "minuta",
  "satnica",
  "kalendar",
  "subota",
  "nedelja",
  "petak",
  "jutro",
  "podne",
  "ve\u010De",
  "pono\u0107",
  "svetlo",
  "senka",
  "vatra",
  "voda",
  "zemlja",
  "vazduh",
  "vetar",
  "oblak",
  "ki\u0161a",
  "sunce",
  "mesec",
  "planeta",
  "galaksija",
  "\u010Dovek",
  "ljudi",
  "narod",
  "grad",
  "selo",
  "ulica",
  "trg",
  "park",
  "reka",
  "ostrvo",
  "planina",
  "ravnica",
  "\u0161uma",
  "polje",
  "jezero",
  "more",
  "okean",
  "srce",
  "mozak",
  "ruka",
  "noga",
  "oko",
  "uho",
  "glas",
  "misao",
  "ideja",
  "snaga",
  "brzina",
  "ve\u0161tina",
  "pamet",
  "logika",
  "taktika",
  "plan",
  "cilj",
  "uspeh",
  "nagrada",
  "medalja",
  "pehar",
  "titula",
  "prvak",
  "finale",
  "turnir",
  "tabela",
  "rang",
  "lista",
  "profil",
  "avatar",
  "okvir",
  "boja",
  "\u0161ara",
  "tekst",
  "mre\u017Ea",
  "signal",
  "kodovi",
  "podaci",
  "baza",
  "sistem",
  "modul",
  "ekran",
  "zvuk",
  "muzika",
  "pesma",
  "ritam",
  "scena",
  "film",
  "gluma",
  "roman",
  "drama",
  "slika",
  "boje",
  "forma",
  "stil",
  "dizajn",
  "crte\u017E",
  "model",
  "skica",
  "karta",
  "vozilo",
  "autobus",
  "bicikl",
  "voz",
  "brod",
  "avion",
  "raketa",
  "motor",
  "hrana",
  "hleb",
  "voda",
  "kafa",
  "\u010Daj",
  "jabuka",
  "gro\u017E\u0111e",
  "med",
  "mleko",
  "zlatan",
  "srebrn",
  "\u010Deli\u010Dan",
  "brz",
  "jak",
  "mudar",
  "hrabar",
  "ta\u010Dan",
  "novi",
  "stari",
  "veliki",
  "mali",
  "dug",
  "kratak",
  "visok",
  "nizak",
  "\u010Dist",
  "jasan",
  // 3-4 slova
  "faks",
  "klan",
  "broj",
  "re\u010D",
  "grad",
  "park",
  "most",
  "keja",
  "\u0161pic",
  "krug",
  "tim",
  "me\u010D",
  "gol",
  "bod",
  "set",
  "red",
  "niz",
  "kod",
  "bit",
  "bajt",
  "\u010Dip",
  "rad",
  "mir",
  "rat",
  "sila",
  "mo\u0107",
  "\u010Dast",
  "slava",
  "trud",
  "put",
  "trag",
  "dan",
  "no\u0107",
  "san",
  "vid",
  "sluh",
  "um",
  "duh",
  "lik",
  "ime",
  "glas",
  "ton",
  "akt",
  "\u010Dlan",
  "sud",
  "prav",
  "zakon",
  "tekst",
  "znak",
  "\u0161ifra",
  "klju\u010D",
  "sto",
  "dva",
  "tri",
  "pet",
  "\u0161est",
  "osam",
  "nula",
  "plus",
  "puta",
  "lov",
  "skok",
  "trka",
  "sprint",
  "\u0161ah",
  "mat",
  "kviz",
  "igra",
  "potez",
  "sova",
  "vuk",
  "lav",
  "orao",
  "ris",
  "zmaj",
  "je\u017E",
  "konj",
  "pas",
  "ma\u010Dka",
  "list",
  "cvet",
  "plod",
  "klas",
  "\u017Eito",
  "soja",
  "kukuruz",
  "vinograd",
  "d\u017Eep",
  "d\u017Eak",
  "njiva",
  "ljulj",
  "\u0161uma",
  "\u010Delo",
  "\u0107up",
  "\u0111ak",
  "\u017Ear",
  "\u010Dove\u010Danstvo",
  "d\u017Eemper",
  "knji\u017Eara",
  "ljubav",
  "njen",
  "njega",
  "klju\u010Dar"
];
var SPOJNICE_TEST_FIXTURES = [
  {
    id: "sp_test_ns",
    title: "Novi Sad (Primer)",
    category: "Geografija i grad",
    pairs: [
      { left: "Petrovaradinska tvr\u0111ava", right: "Sat kula" },
      { left: "Trg Dositeja Obradovi\u0107a", right: "Univerzitetski kampus" },
      { left: "Najpoznatija gradska pla\u017Ea", right: "\u0160trand" },
      { left: "Most sa tri luka", right: "\u017De\u017Eeljev most" },
      { left: "Najstarije srpsko pozori\u0161te", right: "SNP" },
      { left: "Kulturna ustanova iz 1826.", right: "Matica srpska" },
      { left: "Nacionalni park ju\u017Eno od grada", right: "Fru\u0161ka gora" },
      { left: "Pe\u0161a\u010Dka ulica u centru", right: "Zmaj Jovina" }
    ]
  },
  {
    id: "sp_test_algo",
    title: "Informatika (Primer)",
    category: "Informatika",
    pairs: [
      { left: "Brzo sortiranje u proseku", right: "O(n log n)" },
      { left: "LIFO struktura podataka", right: "Stek (Stack)" },
      { left: "FIFO struktura podataka", right: "Red (Queue)" },
      { left: "Protokol za web stranice", right: "HTTPS" },
      { left: "Relaciona baza podataka", right: "PostgreSQL" },
      { left: "Tvorac jezika C", right: "Denis Ri\u010Di" },
      { left: "Prevodilac visokog koda", right: "Kompajler" },
      { left: "Binarna pretraga slo\u017Eenost", right: "O(log n)" }
    ]
  }
];
var ASOCIJACIJE_TEST_FIXTURES = [
  {
    id: "asoc_test_ns",
    title: "Srpska Atina (Primer)",
    columns: {
      A: { clues: ["Bulevar", "Kej", "Reka", "\u0160trand"], answers: ["Dunav", "reka dunav"] },
      B: { clues: ["Sat", "Tvr\u0111ava", "Tuneli", "Exit"], answers: ["Petrovaradin", "petrovaradinska tvr\u0111ava"] },
      V: { clues: ["FTN", "PMF", "Rektorat", "Studentski grad"], answers: ["Kampus", "univerzitet"] },
      G: { clues: ["Liman", "Grbavica", "Detelinara", "Podbara"], answers: ["Kvart", "naselje", "deo grada"] }
    },
    finalAnswers: ["Novi Sad"]
  },
  {
    id: "asoc_test_pc",
    title: "Digitalna ma\u0161ina (Primer)",
    columns: {
      A: { clues: ["Slova", "Enter", "Tasteri", "Mehani\u010Dka"], answers: ["Tastatura"] },
      B: { clues: ["Piksel", "Rezolucija", "Hz", "Ekran"], answers: ["Monitor", "displej"] },
      V: { clues: ["RAM", "Ke\u0161", "Bajt", "Skladi\u0161te"], answers: ["Memorija"] },
      G: { clues: ["Jezgro", "\u010Cip", "GHz", "Intel"], answers: ["Procesor", "cpu"] }
    },
    finalAnswers: ["Ra\u010Dunar", "kompjuter", "pc"]
  }
];

// server/serbianDictionaryData.ts
var SERBIAN_DICT_GZ_BASE64 = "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";

// server/gameEngine.ts
var ephemeralDevSecret = null;
function getGameHmacSecret(env = process.env) {
  const configured = env.GAME_HMAC_SECRET?.trim() ?? "";
  if (configured.length >= 16) {
    return configured;
  }
  if (env.NODE_ENV === "production") {
    throw new Error(
      "GAME_HMAC_SECRET mora biti pode\u0161en (najmanje 16 karaktera) kada je NODE_ENV=production."
    );
  }
  if (!ephemeralDevSecret) {
    ephemeralDevSecret = crypto.randomBytes(32).toString("hex");
  }
  return ephemeralDevSecret;
}
function hmacSeedDigest(input) {
  return crypto.createHmac("sha256", getGameHmacSecret()).update(input).digest();
}
function hmacSeedHex(input) {
  return hmacSeedDigest(input).toString("hex");
}
function generateOpaqueSessionId(prefix) {
  const raw = crypto.randomBytes(16).toString("hex");
  const mac = hmacSeedHex(`${prefix}:${raw}`).slice(0, 12);
  return `${prefix}_${raw}_${mac}`;
}
function tokenizeSerbianWord(raw) {
  const lower = raw.trim().toLowerCase();
  const tokens = [];
  let i = 0;
  while (i < lower.length) {
    const two = lower.slice(i, i + 2);
    if (two === "lj" || two === "nj" || two === "d\u017E") {
      tokens.push(two);
      i += 2;
    } else {
      const ch = lower[i];
      if (/[a-zčćšđž]/.test(ch)) {
        tokens.push(ch);
      } else {
        return [];
      }
      i += 1;
    }
  }
  return tokens;
}
function normalizeAsciiSerbian(raw) {
  return raw.trim().toLowerCase().replace(/č/g, "c").replace(/ć/g, "c").replace(/š/g, "s").replace(/đ/g, "dj").replace(/ž/g, "z");
}
var SERBIAN_TOKENS = [
  "a",
  "b",
  "c",
  "\u010D",
  "\u0107",
  "d",
  "d\u017E",
  "\u0111",
  "e",
  "f",
  "g",
  "h",
  "i",
  "j",
  "k",
  "l",
  "lj",
  "m",
  "n",
  "nj",
  "o",
  "p",
  "r",
  "s",
  "\u0161",
  "t",
  "u",
  "v",
  "z",
  "\u017E"
];
var TOKEN_BIT_INDEX = new Map(
  SERBIAN_TOKENS.map((t, idx) => [t, idx])
);
function computeTokensMask(tokens) {
  let mask = 0;
  for (const t of tokens) {
    const bit = TOKEN_BIT_INDEX.get(t);
    if (bit !== void 0) {
      mask |= 1 << bit;
    }
  }
  return mask >>> 0;
}
var cachedBaseDict = null;
function getBaseDict() {
  if (cachedBaseDict) return cachedBaseDict;
  const unpacked = zlib.gunzipSync(Buffer.from(SERBIAN_DICT_GZ_BASE64, "base64")).toString("utf8").split("\n");
  const combinedSet = new Set(unpacked);
  for (const w of SERBIAN_DICTIONARY_RAW) {
    const clean = w.trim().toLowerCase();
    if (clean) combinedSet.add(clean);
  }
  const words = Array.from(combinedSet);
  const masks = new Uint32Array(words.length);
  const lengths = new Uint8Array(words.length);
  const asciiSet = /* @__PURE__ */ new Set();
  for (let idx = 0; idx < words.length; idx++) {
    const word = words[idx];
    asciiSet.add(normalizeAsciiSerbian(word));
    let mask = 0;
    let len = 0;
    for (let i = 0; i < word.length; ) {
      const two = word.slice(i, i + 2);
      if (two === "lj" || two === "nj" || two === "d\u017E") {
        const bit = TOKEN_BIT_INDEX.get(two);
        if (bit !== void 0) mask |= 1 << bit;
        len++;
        i += 2;
      } else {
        const bit = TOKEN_BIT_INDEX.get(word[i]);
        if (bit !== void 0) mask |= 1 << bit;
        len++;
        i++;
      }
    }
    masks[idx] = mask >>> 0;
    lengths[idx] = len;
  }
  const anchors = Array.from(
    new Set(SERBIAN_DICTIONARY_RAW.map((w) => w.trim().toLowerCase()))
  ).map((word) => ({ word, tokens: tokenizeSerbianWord(word) })).filter((e) => e.tokens.length >= 8 && e.tokens.length <= 12);
  cachedBaseDict = {
    words,
    masks,
    lengths,
    wordSet: combinedSet,
    asciiSet,
    anchors
  };
  return cachedBaseDict;
}
function mulberry32(seedHex) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedHex.length; i++) {
    h ^= seedHex.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return function() {
    a |= 0;
    a = a + 1831565813 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function createSecretRng(purposeAndSeed) {
  return mulberry32(hmacSeedHex(purposeAndSeed));
}
function shuffleWithRng(arr, rng) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
function canFormFromRack(wordTokens, rack) {
  if (wordTokens.length === 0 || wordTokens.length > rack.length) return false;
  const counts = /* @__PURE__ */ new Map();
  for (const t of rack) {
    counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  for (const wt of wordTokens) {
    const cur = counts.get(wt) ?? 0;
    if (cur <= 0) return false;
    counts.set(wt, cur - 1);
  }
  return true;
}
var VOWELS = ["a", "e", "i", "o", "u"];
var CONSONANTS = ["r", "s", "t", "n", "k", "l", "m", "p", "v", "d", "j", "b", "g", "z", "\u010D", "\u0161", "lj", "nj"];
function generateSlagalicaSeed(seedId, extraWords) {
  const dict = getBaseDict();
  const rng = createSecretRng(`slagalica:${seedId}`);
  const anchor = dict.anchors[Math.floor(rng() * dict.anchors.length)];
  const rack = [...anchor.tokens];
  while (rack.length < 12) {
    const vowelCount = rack.filter((t) => VOWELS.includes(t)).length;
    const pool = vowelCount < 4 ? VOWELS : CONSONANTS;
    rack.push(pool[Math.floor(rng() * pool.length)]);
  }
  const letters = shuffleWithRng(rack, rng);
  const rackMask = computeTokensMask(letters);
  const invRackMask = ~rackMask;
  let bestWord = anchor.word;
  let maxTileLength = anchor.tokens.length;
  if (maxTileLength < 12) {
    for (let i = 0; i < dict.words.length; i++) {
      if (dict.lengths[i] > maxTileLength && (dict.masks[i] & invRackMask) === 0) {
        const word = dict.words[i];
        const tokens = tokenizeSerbianWord(word);
        if (tokens.length > maxTileLength && canFormFromRack(tokens, letters)) {
          maxTileLength = tokens.length;
          bestWord = word;
          if (maxTileLength === 12) break;
        }
      }
    }
  }
  if (extraWords && extraWords.length > 0 && maxTileLength < 12) {
    for (const raw of extraWords) {
      const word = raw.trim().toLowerCase();
      const tokens = tokenizeSerbianWord(word);
      if (tokens.length >= 3 && tokens.length <= 12 && tokens.length > maxTileLength && canFormFromRack(tokens, letters)) {
        maxTileLength = tokens.length;
        bestWord = word;
        if (maxTileLength === 12) break;
      }
    }
  }
  return {
    letters,
    maxTileLength,
    bestWord
  };
}
function validateSlagalicaWord(letters, submittedWord, maxTileLength, bestWord, extraWords) {
  const dict = getBaseDict();
  const clean = submittedWord.trim().toLowerCase();
  const tokens = tokenizeSerbianWord(clean);
  if (tokens.length < 3) {
    return {
      valid: false,
      points: 0,
      reason: "Re\u010D mora imati najmanje 3 slova.",
      bestWord
    };
  }
  if (!canFormFromRack(tokens, letters)) {
    return {
      valid: false,
      points: 0,
      reason: "Re\u010D koristi slova koja nisu u ponu\u0111enom nizu.",
      bestWord
    };
  }
  const normalized = normalizeAsciiSerbian(clean);
  let existsInDict = dict.wordSet.has(clean) || dict.asciiSet.has(normalized);
  if (!existsInDict && extraWords && extraWords.length > 0) {
    for (const raw of extraWords) {
      const ew = raw.trim().toLowerCase();
      if (ew === clean || normalizeAsciiSerbian(ew) === normalized) {
        existsInDict = true;
        break;
      }
    }
  }
  if (!existsInDict) {
    return {
      valid: false,
      points: 0,
      reason: "Re\u010D nije prona\u0111ena u re\u010Dniku srpskog jezika.",
      bestWord
    };
  }
  const basePoints = tokens.length * 2;
  const maxBonus = tokens.length >= maxTileLength ? 10 : 0;
  return {
    valid: true,
    points: basePoints + maxBonus,
    letterCount: tokens.length,
    maxBonus,
    bestWord
  };
}
var MEDIUM_NUMBERS = [10, 15, 20];
var LARGE_NUMBERS = [25, 50, 75, 100];
function generateMojBrojSeed(seedId) {
  const rng = createSecretRng(`moj_broj:${seedId}`);
  const singles = Array.from({ length: 4 }, () => Math.floor(rng() * 9) + 1);
  const medium = MEDIUM_NUMBERS[Math.floor(rng() * MEDIUM_NUMBERS.length)];
  const large = LARGE_NUMBERS[Math.floor(rng() * LARGE_NUMBERS.length)];
  const numbers = [...singles, medium, large];
  let target = Math.floor(rng() * 899) + 100;
  for (let attempt = 0; attempt < 25; attempt++) {
    const picked = shuffleWithRng(numbers, rng);
    const candidate = picked[5] * (picked[0] + picked[1]) + (picked[2] * picked[3] - picked[4]);
    if (candidate >= 100 && candidate <= 999) {
      target = candidate;
      break;
    }
  }
  return {
    target,
    numbers
  };
}
function tokenizeMath(expr) {
  const tokens = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch >= "0" && ch <= "9") {
      let numStr = "";
      while (i < expr.length && expr[i] >= "0" && expr[i] <= "9") {
        numStr += expr[i];
        i++;
      }
      tokens.push({ type: "num", value: Number(numStr) });
      continue;
    }
    if (ch === "+" || ch === "-" || ch === "*" || ch === "/") {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }
    if (ch === "(") {
      tokens.push({ type: "lparen" });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "rparen" });
      i++;
      continue;
    }
    throw new Error(`Nedozvoljen karakter u izrazu: "${ch}"`);
  }
  return tokens;
}
function evaluateMojBrojExpression(expression, allowedNumbers, target) {
  const trimmed = expression.trim();
  if (!trimmed) {
    return { valid: false, points: 0, reason: "Nije unet izraz." };
  }
  if (trimmed.length > 80) {
    return { valid: false, points: 0, reason: "Izraz je preduga\u010Dak." };
  }
  let tokens;
  try {
    tokens = tokenizeMath(trimmed);
  } catch (err) {
    return {
      valid: false,
      points: 0,
      reason: err instanceof Error ? err.message : "Neispravan izraz."
    };
  }
  const available = /* @__PURE__ */ new Map();
  for (const n of allowedNumbers) {
    available.set(n, (available.get(n) ?? 0) + 1);
  }
  let usedCount = 0;
  for (const tok of tokens) {
    if (tok.type === "num") {
      const rem = available.get(tok.value) ?? 0;
      if (rem <= 0) {
        return {
          valid: false,
          points: 0,
          reason: `Broj ${tok.value} nije dostupan ili je iskori\u0161\u0107en vi\u0161e puta.`
        };
      }
      available.set(tok.value, rem - 1);
      usedCount++;
    }
  }
  if (usedCount === 0) {
    return { valid: false, points: 0, reason: "Izraz mora sadr\u017Eati bar jedan ponu\u0111eni broj." };
  }
  let pos = 0;
  function peek() {
    return tokens[pos];
  }
  function consume() {
    return tokens[pos++];
  }
  function parseExpression() {
    let left = parseTerm();
    while (true) {
      const t = peek();
      if (t && t.type === "op" && (t.value === "+" || t.value === "-")) {
        consume();
        const right = parseTerm();
        left = t.value === "+" ? left + right : left - right;
        if (!Number.isSafeInteger(left)) {
          throw new Error("Me\u0111urezultat prelazi dozvoljeni opseg.");
        }
      } else {
        break;
      }
    }
    return left;
  }
  function parseTerm() {
    let left = parseFactor();
    while (true) {
      const t = peek();
      if (t && t.type === "op" && (t.value === "*" || t.value === "/")) {
        consume();
        const right = parseFactor();
        if (t.value === "*") {
          left = left * right;
        } else {
          if (right === 0) {
            throw new Error("Deljenje nulom nije dozvoljeno.");
          }
          if (left % right !== 0) {
            throw new Error("Razlomci u me\u0111urezultatima nisu dozvoljeni.");
          }
          left = left / right;
        }
        if (!Number.isSafeInteger(left)) {
          throw new Error("Me\u0111urezultat prelazi dozvoljeni opseg.");
        }
      } else {
        break;
      }
    }
    return left;
  }
  function parseFactor() {
    const t = peek();
    if (!t) throw new Error("Neo\u010Dekivan kraj izraza.");
    if (t.type === "num") {
      consume();
      return t.value;
    }
    if (t.type === "lparen") {
      consume();
      const val = parseExpression();
      const closing = peek();
      if (!closing || closing.type !== "rparen") {
        throw new Error("Nedostaje zatvorena zagrada.");
      }
      consume();
      return val;
    }
    throw new Error("Neispravna sintaksa izraza (npr. dva operatora zaredom).");
  }
  let computed;
  try {
    computed = parseExpression();
    if (pos !== tokens.length) {
      throw new Error("Vi\u0161ak karaktera u izrazu.");
    }
  } catch (err) {
    return {
      valid: false,
      points: 0,
      reason: err instanceof Error ? err.message : "Neispravan izraz."
    };
  }
  const diff = Math.abs(target - computed);
  let points = 0;
  if (diff === 0) points = 30;
  else if (diff === 1) points = 20;
  else if (diff <= 5) points = 15;
  else if (diff <= 10) points = 10;
  return {
    valid: true,
    result: computed,
    diff,
    points
  };
}
function generateSpojniceSeed(seedId, sets = SPOJNICE_TEST_FIXTURES) {
  const pool = sets.length > 0 ? sets : SPOJNICE_TEST_FIXTURES;
  const rng = createSecretRng(`spojnice:${seedId}`);
  const set = pool[Math.floor(rng() * pool.length)];
  const leftItems = set.pairs.map((p) => p.left);
  const rightItems = shuffleWithRng(
    set.pairs.map((p) => p.right),
    rng
  );
  return {
    setId: set.id,
    title: set.title,
    category: set.category,
    leftItems,
    rightItems
  };
}
function checkSpojniceStep(setId, leftText, rightText, sets = SPOJNICE_TEST_FIXTURES) {
  const set = sets.find((s) => s.id === setId) ?? SPOJNICE_TEST_FIXTURES.find((s) => s.id === setId);
  if (!set) {
    throw new Error("Nepoznata Spojnica.");
  }
  const pair = set.pairs.find((p) => p.left === leftText);
  const validRight = set.pairs.some((p) => p.right === rightText);
  return {
    validLeft: Boolean(pair),
    validRight,
    correct: Boolean(pair && validRight && pair.right === rightText)
  };
}
function gradeSpojniceMatches(setId, attempts, sets = SPOJNICE_TEST_FIXTURES) {
  const set = sets.find((s) => s.id === setId) ?? SPOJNICE_TEST_FIXTURES.find((s) => s.id === setId);
  if (!set) {
    return { points: 0, correctCount: 0, results: [], allPairs: [] };
  }
  const pairMap = new Map(set.pairs.map((p) => [p.left, p.right]));
  const seenLeft = /* @__PURE__ */ new Set();
  const results = [];
  let correctCount = 0;
  for (const att of attempts.slice(0, 8)) {
    if (seenLeft.has(att.leftText)) continue;
    seenLeft.add(att.leftText);
    const expectedRight = pairMap.get(att.leftText);
    const isCorrect = expectedRight !== void 0 && expectedRight === att.rightText;
    if (isCorrect) correctCount++;
    results.push({
      leftText: att.leftText,
      rightText: att.rightText,
      expectedRight: expectedRight ?? "",
      correct: isCorrect
    });
  }
  return {
    points: correctCount * 4,
    correctCount,
    results,
    allPairs: set.pairs
  };
}
var SKOCKO_SYMBOLS = ["skocko", "tref", "pik", "herc", "karo", "zvezda"];
function createSkockoSecret(seedId) {
  const rng = createSecretRng(`skocko:${seedId}`);
  return Array.from(
    { length: 4 },
    () => SKOCKO_SYMBOLS[Math.floor(rng() * SKOCKO_SYMBOLS.length)]
  );
}
function scoreSkockoCombination(secret, guess) {
  if (!Array.isArray(guess) || guess.length !== 4) {
    throw new Error("Kombinacija mora imati ta\u010Dno 4 simbola.");
  }
  for (const s of guess) {
    if (!SKOCKO_SYMBOLS.includes(s)) {
      throw new Error("Nepoznat simbol u kombinaciji.");
    }
  }
  let exact = 0;
  const secretRem = [...secret];
  const guessRem = [...guess];
  for (let i = 0; i < 4; i++) {
    if (guessRem[i] === secretRem[i]) {
      exact++;
      secretRem[i] = null;
      guessRem[i] = null;
    }
  }
  let misplaced = 0;
  for (let i = 0; i < 4; i++) {
    const g = guessRem[i];
    if (!g) continue;
    const foundIdx = secretRem.indexOf(g);
    if (foundIdx !== -1) {
      misplaced++;
      secretRem[foundIdx] = null;
    }
  }
  return { exact, misplaced };
}
function calculateSkockoPoints(won, attemptNumber) {
  if (!won) return 0;
  if (attemptNumber <= 2) return 30;
  if (attemptNumber === 3) return 25;
  if (attemptNumber === 4) return 20;
  if (attemptNumber === 5) return 15;
  return 10;
}
function normalizeGuess(text) {
  return normalizeAsciiSerbian(text).replace(/[^a-z0-9]/g, "");
}
function generateAsocijacijeSeed(seedId, sets = ASOCIJACIJE_TEST_FIXTURES) {
  const pool = sets.length > 0 ? sets : ASOCIJACIJE_TEST_FIXTURES;
  const rng = createSecretRng(`asocijacije:${seedId}`);
  const set = pool[Math.floor(rng() * pool.length)];
  return {
    setId: set.id,
    title: set.title,
    columnKeys: ["A", "B", "V", "G"]
  };
}
function getAsocijacijeClue(setId, col, rowIdx, sets = ASOCIJACIJE_TEST_FIXTURES) {
  const set = sets.find((s) => s.id === setId) ?? ASOCIJACIJE_TEST_FIXTURES.find((s) => s.id === setId);
  if (!set) throw new Error("Nepoznata Asocijacija.");
  if (!Number.isInteger(rowIdx) || rowIdx < 0 || rowIdx > 3) {
    throw new Error("Neva\u017Ee\u0107e polje.");
  }
  return set.columns[col].clues[rowIdx];
}
function checkAsocijacijeGuess(setId, target, guess, sets = ASOCIJACIJE_TEST_FIXTURES) {
  const set = sets.find((s) => s.id === setId) ?? ASOCIJACIJE_TEST_FIXTURES.find((s) => s.id === setId);
  if (!set) throw new Error("Nepoznata Asocijacija.");
  const norm = normalizeGuess(guess);
  if (!norm) return { correct: false };
  if (target === "FINAL") {
    const matched2 = set.finalAnswers.some((ans) => normalizeGuess(ans) === norm);
    return {
      correct: matched2,
      canonicalAnswer: matched2 ? set.finalAnswers[0] : void 0
    };
  }
  const colObj = set.columns[target];
  const matched = colObj.answers.some((ans) => normalizeGuess(ans) === norm);
  return {
    correct: matched,
    canonicalAnswer: matched ? colObj.answers[0] : void 0
  };
}
function calculateAsocijacijePoints(solvedColumns, openedCounts, finalSolved) {
  const cols = ["A", "B", "V", "G"];
  let points = 0;
  let solvedColCount = 0;
  for (const c of cols) {
    if (solvedColumns[c]) {
      solvedColCount++;
      const opened = Math.min(4, Math.max(0, Number(openedCounts[c] ?? 4)));
      points += 5 + (4 - opened);
    }
  }
  if (finalSolved) {
    const unopenedCols = 4 - solvedColCount;
    points += 10 + unopenedCols * 2;
    for (const c of cols) {
      if (!solvedColumns[c]) {
        const opened = Math.min(4, Math.max(0, Number(openedCounts[c] ?? 0)));
        points += 5 + (4 - opened);
      }
    }
  }
  return points;
}
function getAsocijacijeRevealAll(setId, sets = ASOCIJACIJE_TEST_FIXTURES) {
  const set = sets.find((s) => s.id === setId) ?? ASOCIJACIJE_TEST_FIXTURES.find((s) => s.id === setId);
  if (!set) throw new Error("Nepoznata Asocijacija.");
  return {
    A: set.columns.A.answers[0],
    B: set.columns.B.answers[0],
    V: set.columns.V.answers[0],
    G: set.columns.G.answers[0],
    FINAL: set.finalAnswers[0],
    clues: {
      A: set.columns.A.clues,
      B: set.columns.B.clues,
      V: set.columns.V.clues,
      G: set.columns.G.clues
    }
  };
}
function generateBattleBoardsSeed(battleId) {
  const rng = createSecretRng(`battle:${battleId}`);
  const allGames = ["slagalica", "moj_broj", "spojnice", "skocko", "asocijacije"];
  const assigned = shuffleWithRng(allGames, rng);
  return assigned.map((gameType, idx) => {
    const boardNumber = idx + 1;
    const seedKey = `${battleId}_b${boardNumber}`;
    return {
      boardNumber,
      gameType,
      gameSeed: { seedKey }
    };
  });
}
function computeDeterministicRivalScore(battleId, boardNumber, gameType, rivalYear) {
  const hash = hmacSeedDigest(`rival:${battleId}:${boardNumber}:${gameType}`);
  const yearBonus = Math.min(6, Math.max(1, Number(rivalYear) || 2));
  const maxMap = {
    slagalica: 26,
    moj_broj: 30,
    spojnice: 32,
    skocko: 30,
    asocijacije: 38
  };
  const maxPts = maxMap[gameType] ?? 30;
  const ratio = 0.4 + hash[0] / 255 * 0.42 + yearBonus * 0.015;
  let points = Math.round(Math.min(maxPts, maxPts * ratio));
  if (gameType === "spojnice") {
    points = Math.min(32, Math.round(points / 4) * 4);
  } else if (gameType === "moj_broj") {
    const tiers = [10, 15, 20, 30];
    points = tiers[hash[1] % tiers.length];
  } else if (gameType === "skocko") {
    const tiers = [0, 10, 15, 20, 25, 30];
    points = tiers[1 + hash[1] % (tiers.length - 1)];
  } else if (gameType === "slagalica") {
    points = Math.max(8, Math.min(28, Math.round(points / 2) * 2));
  }
  const timeMs = 18e3 + hash[2] * 140 + hash[3] % 900;
  return { points, timeMs };
}

// server/store.ts
import crypto2 from "node:crypto";
import {
  FieldValue
} from "firebase-admin/firestore";

// server/battleLogic.ts
function getBattleLineupExpiresAtMs(battle) {
  const raw = battle.lineupExpiresAt || battle.expiresAt;
  const ms = new Date(raw).getTime();
  return Number.isFinite(ms) ? ms : 0;
}
function getBattleEndsAtMs(battle) {
  const raw = battle.endsAt || battle.expiresAt;
  const ms = new Date(raw).getTime();
  return Number.isFinite(ms) ? ms : 0;
}
function buildLineupsFromBoards(boards, challengerCaptainId, defenderCaptainId) {
  const sorted = [...boards].sort((a, b) => a.boardNumber - b.boardNumber);
  const challengerLineup = [];
  const defenderLineup = [];
  const participants = /* @__PURE__ */ new Set();
  if (challengerCaptainId) participants.add(challengerCaptainId);
  if (defenderCaptainId) participants.add(defenderCaptainId);
  for (const b of sorted) {
    if (b.challengerUserId) {
      challengerLineup.push({
        boardNumber: b.boardNumber,
        uid: b.challengerUserId,
        username: b.challengerUsername
      });
      participants.add(b.challengerUserId);
    }
    if (b.defenderUserId) {
      defenderLineup.push({
        boardNumber: b.boardNumber,
        uid: b.defenderUserId,
        username: b.defenderUsername
      });
      if (!b.defenderUserId.startsWith("bot_")) {
        participants.add(b.defenderUserId);
      }
    }
  }
  return {
    challengerLineup,
    defenderLineup,
    participantUids: Array.from(participants).slice(0, 12)
  };
}
function resolveBoardOutcome(board, isRivalSimulation, privateScore) {
  if (board.status === "resolved") {
    return board;
  }
  const cPlayed = board.status === "challenger_done";
  const dPlayed = board.status === "defender_done";
  if (!cPlayed && !dPlayed) {
    return {
      ...board,
      challengerPoints: 0,
      challengerTimeMs: 0,
      defenderPoints: 0,
      defenderTimeMs: 0,
      winnerSide: "draw",
      status: "resolved"
    };
  }
  const cPts = cPlayed ? privateScore?.challengerPoints ?? board.challengerPoints : 0;
  const cTime = cPlayed ? privateScore?.challengerTimeMs ?? board.challengerTimeMs : 0;
  const dPts = dPlayed || isRivalSimulation ? privateScore?.defenderPoints ?? board.defenderPoints : 0;
  const dTime = dPlayed || isRivalSimulation ? privateScore?.defenderTimeMs ?? board.defenderTimeMs : 0;
  let winnerSide;
  if (cPts > dPts) {
    winnerSide = "challenger";
  } else if (dPts > cPts) {
    winnerSide = "defender";
  } else if (cPlayed && !dPlayed) {
    winnerSide = "challenger";
  } else if (dPlayed && !cPlayed) {
    winnerSide = "defender";
  } else if (cTime < dTime) {
    winnerSide = "challenger";
  } else if (dTime < cTime) {
    winnerSide = "defender";
  } else {
    winnerSide = "draw";
  }
  return {
    ...board,
    challengerPoints: cPts,
    challengerTimeMs: cTime,
    defenderPoints: dPts,
    defenderTimeMs: dTime,
    winnerSide,
    status: "resolved"
  };
}
function computeBattleFinalSummary(battle, resolvedBoards, challengerYear, defenderYear) {
  let challengerScore = 0;
  let defenderScore = 0;
  let challengerTotalPoints = 0;
  let defenderTotalPoints = 0;
  let challengerTotalTimeMs = 0;
  let defenderTotalTimeMs = 0;
  for (const b of resolvedBoards) {
    if (b.winnerSide === "challenger") challengerScore += 1;
    if (b.winnerSide === "defender") defenderScore += 1;
    challengerTotalPoints += b.challengerPoints ?? 0;
    defenderTotalPoints += b.defenderPoints ?? 0;
    challengerTotalTimeMs += b.challengerTimeMs ?? 0;
    defenderTotalTimeMs += b.defenderTimeMs ?? 0;
  }
  let winnerSide = "draw";
  if (challengerScore !== defenderScore) {
    winnerSide = challengerScore > defenderScore ? "challenger" : "defender";
  } else if (challengerTotalPoints !== defenderTotalPoints) {
    winnerSide = challengerTotalPoints > defenderTotalPoints ? "challenger" : "defender";
  } else if ((challengerTotalTimeMs > 0 || defenderTotalTimeMs > 0) && challengerTotalTimeMs !== defenderTotalTimeMs) {
    if (challengerTotalTimeMs > 0 && defenderTotalTimeMs > 0) {
      winnerSide = challengerTotalTimeMs < defenderTotalTimeMs ? "challenger" : "defender";
    } else {
      winnerSide = challengerTotalTimeMs > 0 ? "challenger" : "defender";
    }
  }
  if (winnerSide === "draw") {
    if (battle.isPlayoff && typeof battle.playoffChallengerSeed === "number" && typeof battle.playoffDefenderSeed === "number") {
      const challengerHigher = battle.playoffChallengerSeed <= battle.playoffDefenderSeed;
      return {
        challengerScore,
        defenderScore,
        challengerTotalPoints,
        defenderTotalPoints,
        challengerTotalTimeMs,
        defenderTotalTimeMs,
        winnerSide: challengerHigher ? "challenger" : "defender",
        status: "completed",
        winnerClanId: challengerHigher ? battle.challengerClanId : battle.defenderClanId,
        pointsAwarded: 0
      };
    }
    return {
      challengerScore,
      defenderScore,
      challengerTotalPoints,
      defenderTotalPoints,
      challengerTotalTimeMs,
      defenderTotalTimeMs,
      winnerSide: "draw",
      status: "expired",
      winnerClanId: "",
      pointsAwarded: 0
    };
  }
  const challengerWon = winnerSide === "challenger";
  const winnerYear = challengerWon ? challengerYear : defenderYear;
  const loserYear = challengerWon ? defenderYear : challengerYear;
  return {
    challengerScore,
    defenderScore,
    challengerTotalPoints,
    defenderTotalPoints,
    challengerTotalTimeMs,
    defenderTotalTimeMs,
    winnerSide,
    status: "completed",
    winnerClanId: challengerWon ? battle.challengerClanId : battle.defenderClanId,
    pointsAwarded: battle.isPlayoff ? 0 : calculateBattlePoints(winnerYear, loserYear)
  };
}
function collectResolvedBoardAwards(battle, prevBoards, resolvedBoards, skipBoardNumber) {
  const awards = [];
  for (const prev of prevBoards) {
    if (skipBoardNumber !== void 0 && prev.boardNumber === skipBoardNumber) continue;
    if (prev.status === "resolved") continue;
    const next = resolvedBoards.find((rb) => rb.boardNumber === prev.boardNumber);
    if (!next || next.status !== "resolved") continue;
    if (prev.status === "challenger_done" && prev.challengerUserId && !prev.challengerUserId.startsWith("bot_")) {
      awards.push({
        uid: prev.challengerUserId,
        clanId: battle.challengerClanId,
        gameType: prev.gameType,
        points: next.challengerPoints,
        won: next.winnerSide !== "draw" ? next.winnerSide === "challenger" : void 0
      });
    }
    if (prev.status === "defender_done" && prev.defenderUserId && !prev.defenderUserId.startsWith("bot_")) {
      awards.push({
        uid: prev.defenderUserId,
        clanId: battle.defenderClanId,
        gameType: prev.gameType,
        points: next.defenderPoints,
        won: next.winnerSide !== "draw" ? next.winnerSide === "defender" : void 0
      });
    }
  }
  return awards;
}
function computeNextUserProgress(profile, patch, nowMs) {
  const today = getBelgradeDateString(nowMs);
  const newXp = Math.max(0, (profile.xp ?? 0) + patch.addXp);
  const newLevel = Math.max(1, Math.floor(newXp / 150) + 1);
  const nextStats = { ...profile.gameStats ?? DEFAULT_GAME_STATS };
  const prev = nextStats[patch.gameType] ?? { wins: 0, losses: 0, bestScore: 0, played: 0 };
  nextStats[patch.gameType] = {
    played: prev.played + 1,
    wins: prev.wins + (patch.won ? 1 : 0),
    losses: prev.losses + (patch.won === false ? 1 : 0),
    bestScore: Math.max(prev.bestScore, patch.score)
  };
  const nextAchievements = [...profile.achievements ?? []];
  if (newLevel >= 3 && !nextAchievements.includes("Veteran Kampusa") && nextAchievements.length < 40) {
    nextAchievements.push("Veteran Kampusa");
  }
  return {
    level: newLevel,
    xp: newXp,
    lastActiveDate: today,
    gameStats: nextStats,
    achievements: nextAchievements
  };
}

// server/httpError.ts
var HttpError = class extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
};

// server/contentCache.ts
var CACHE_TTL_MS = 5 * 60 * 1e3;
function createFirestoreContentProvider(db) {
  let cached = null;
  let inflight = null;
  async function loadFresh(nowMs) {
    const snap = await db.collection("game_content").where("active", "==", true).get();
    const spojniceSets = [];
    const asocijacijeSets = [];
    const extraWords = [];
    for (const doc of snap.docs) {
      const data = doc.data();
      const type = data.type;
      if (type === "spojnice" && Array.isArray(data.pairs) && data.pairs.length === 8) {
        spojniceSets.push({
          id: String(data.id ?? doc.id),
          title: String(data.title ?? ""),
          category: String(data.category ?? ""),
          pairs: data.pairs,
          active: true
        });
      } else if (type === "asocijacije" && data.columns && Array.isArray(data.finalAnswers)) {
        asocijacijeSets.push({
          id: String(data.id ?? doc.id),
          title: String(data.title ?? ""),
          columns: data.columns,
          finalAnswers: data.finalAnswers,
          active: true
        });
      } else if (type === "slagalica_word" && typeof data.word === "string") {
        extraWords.push(data.word.trim().toLowerCase());
      }
    }
    if (process.env.NODE_ENV === "production" && (spojniceSets.length === 0 || asocijacijeSets.length === 0)) {
      throw new HttpError(503, "Sadr\u017Eaj igre trenutno nije dostupan");
    }
    const bundle = {
      spojniceSets: spojniceSets.length > 0 ? spojniceSets : SPOJNICE_TEST_FIXTURES,
      asocijacijeSets: asocijacijeSets.length > 0 ? asocijacijeSets : ASOCIJACIJE_TEST_FIXTURES,
      extraWords,
      loadedAt: nowMs
    };
    cached = bundle;
    return bundle;
  }
  return {
    async getActiveContent(nowMs = Date.now()) {
      if (cached && nowMs - cached.loadedAt < CACHE_TTL_MS) {
        return cached;
      }
      if (!inflight) {
        inflight = loadFresh(nowMs).finally(() => {
          inflight = null;
        });
      }
      return inflight;
    },
    invalidate() {
      cached = null;
    }
  };
}

// server/playoffLogic.ts
function getPlayoffBattleId(weekId, matchId) {
  return `playoff_${weekId}_${matchId}`;
}
function compareClansByRank(a, b) {
  if (b.points !== a.points) return b.points - a.points;
  if (b.wins !== a.wins) return b.wins - a.wins;
  if (a.losses !== b.losses) return a.losses - b.losses;
  return a.id.localeCompare(b.id);
}
function selectPlayoffParticipants(clans) {
  const eligible = clans.filter(
    (c) => !c.isStarterRival && (c.memberCount ?? 0) >= PLAYOFF_MIN_CLAN_MEMBERS
  );
  const facultyWinners = [];
  const knownFacultyIds = new Set(NOVI_SAD_FACULTIES.map((f) => f.id));
  for (const fac of NOVI_SAD_FACULTIES) {
    const facClans = eligible.filter((c) => c.facultyId === fac.id).sort(compareClansByRank);
    if (facClans[0]) {
      facultyWinners.push(facClans[0]);
    }
  }
  for (const c of eligible) {
    if (!knownFacultyIds.has(c.facultyId) && !facultyWinners.some((w) => w.facultyId === c.facultyId)) {
      const group = eligible.filter((x) => x.facultyId === c.facultyId).sort(compareClansByRank);
      if (group[0]) {
        facultyWinners.push(group[0]);
        knownFacultyIds.add(c.facultyId);
      }
    }
  }
  facultyWinners.sort(compareClansByRank);
  const topSeeds = facultyWinners.slice(0, PLAYOFF_MAX_CLANS);
  if (topSeeds.length < PLAYOFF_MIN_CLANS) {
    return [];
  }
  return topSeeds.map((clan, idx) => {
    const facMeta = NOVI_SAD_FACULTIES.find((f) => f.id === clan.facultyId);
    return {
      seed: idx + 1,
      clanId: clan.id,
      clanName: clan.name,
      facultyId: clan.facultyId,
      facultyShortName: facMeta?.shortName ?? clan.facultyId.toUpperCase(),
      points: clan.points,
      memberCount: clan.memberCount,
      crestConfig: clan.crestConfig ?? DEFAULT_CREST_CONFIG
    };
  });
}
function resolveHigherSeedClanId(match) {
  if (match.clanAId && !match.clanBId) return match.clanAId;
  if (match.clanBId && !match.clanAId) return match.clanBId;
  const seedA = typeof match.clanASeed === "number" ? match.clanASeed : 999;
  const seedB = typeof match.clanBSeed === "number" ? match.clanBSeed : 999;
  return seedA <= seedB ? match.clanAId : match.clanBId;
}
function getRoundScheduledIso(round, schedule) {
  if (round === "quarterfinal") return schedule.qfAtIso;
  if (round === "semifinal") return schedule.sfAtIso;
  return schedule.finalAtIso;
}
function getMatchScheduledStartMs(match, tournament) {
  const raw = match.scheduledStartAt ?? (match.round === "quarterfinal" ? tournament.qfAt : match.round === "semifinal" ? tournament.sfAt : tournament.finalAt);
  if (!raw) return 0;
  const ms = new Date(raw).getTime();
  return Number.isFinite(ms) ? ms : 0;
}
function getSideInfoFromMatch(match, clanId) {
  if (!clanId) {
    return null;
  }
  if (clanId === match.clanAId) {
    return {
      clanId: match.clanAId,
      clanName: match.clanAName,
      faculty: match.clanAFaculty,
      crest: match.clanACrest,
      seed: match.clanASeed
    };
  }
  if (clanId === match.clanBId) {
    return {
      clanId: match.clanBId,
      clanName: match.clanBName,
      faculty: match.clanBFaculty,
      crest: match.clanBCrest,
      seed: match.clanBSeed
    };
  }
  return null;
}
function propagateBracketSlots(matches) {
  const byId = new Map(matches.map((m) => [m.matchId, m]));
  const applyFeeder = (targetId, feederAId, feederBId, placeholderA, placeholderB) => {
    const target = byId.get(targetId);
    const fA = byId.get(feederAId);
    const fB = byId.get(feederBId);
    if (!target || !fA || !fB) return;
    const winA = fA.status === "completed" ? getSideInfoFromMatch(fA, fA.winnerClanId) : null;
    const winB = fB.status === "completed" ? getSideInfoFromMatch(fB, fB.winnerClanId) : null;
    if (winA) {
      target.clanAId = winA.clanId;
      target.clanAName = winA.clanName;
      target.clanAFaculty = winA.faculty;
      target.clanACrest = winA.crest;
      target.clanASeed = winA.seed;
    } else if (fA.status === "completed") {
      target.clanAId = "";
      target.clanAName = "Slobodno";
      target.clanAFaculty = "";
      target.clanACrest = void 0;
      target.clanASeed = void 0;
    } else {
      target.clanAId = "";
      target.clanAName = placeholderA;
      target.clanAFaculty = "";
      target.clanACrest = void 0;
      target.clanASeed = void 0;
    }
    if (winB) {
      target.clanBId = winB.clanId;
      target.clanBName = winB.clanName;
      target.clanBFaculty = winB.faculty;
      target.clanBCrest = winB.crest;
      target.clanBSeed = winB.seed;
    } else if (fB.status === "completed") {
      target.clanBId = "";
      target.clanBName = "Slobodno";
      target.clanBFaculty = "";
      target.clanBCrest = void 0;
      target.clanBSeed = void 0;
    } else {
      target.clanBId = "";
      target.clanBName = placeholderB;
      target.clanBFaculty = "";
      target.clanBCrest = void 0;
      target.clanBSeed = void 0;
    }
    if (fA.status === "completed" && fB.status === "completed" && target.status !== "completed") {
      if (target.clanAId && !target.clanBId) {
        target.status = "completed";
        target.winnerClanId = target.clanAId;
        target.bye = true;
      } else if (!target.clanAId && target.clanBId) {
        target.status = "completed";
        target.winnerClanId = target.clanBId;
        target.bye = true;
      } else if (!target.clanAId && !target.clanBId) {
        target.status = "completed";
        target.winnerClanId = "";
        target.bye = true;
      }
    }
  };
  applyFeeder("sf_1", "qf_1", "qf_2", "Pobednik QF 1", "Pobednik QF 2");
  applyFeeder("sf_2", "qf_3", "qf_4", "Pobednik QF 3", "Pobednik QF 4");
  applyFeeder("final_1", "sf_1", "sf_2", "Pobednik SF 1", "Pobednik SF 2");
}
function buildInitialPlayoffTournament(schedule, clans) {
  const participants = selectPlayoffParticipants(clans);
  if (participants.length < PLAYOFF_MIN_CLANS) {
    return {
      id: schedule.weekId,
      weekId: schedule.weekId,
      weekLabel: schedule.weekLabel,
      status: "not_held",
      lockAt: schedule.lockAtIso,
      qfAt: schedule.qfAtIso,
      sfAt: schedule.sfAtIso,
      finalAt: schedule.finalAtIso,
      nextLockAt: schedule.nextLockAtIso,
      notHeldReason: `Turnir ove nedelje nije odr\u017Ean (potrebna su bar ${PLAYOFF_MIN_CLANS} klana sa najmanje ${PLAYOFF_MIN_CLAN_MEMBERS} \u010Dlanova).`,
      prizesAwarded: false,
      championClanId: "",
      championClanName: "",
      championFacultyId: "",
      participants: [],
      matches: []
    };
  }
  const qfPairs = [
    [0, 7, "QF 1", 0],
    [3, 4, "QF 2", 1],
    [1, 6, "QF 3", 2],
    [2, 5, "QF 4", 3]
  ];
  const matches = qfPairs.map(([idxA, idxB, slotLabel, matchIndex]) => {
    const a = participants[idxA];
    const b = participants[idxB];
    const hasBoth = Boolean(a && b);
    const hasOnlyA = Boolean(a && !b);
    const hasNeither = !a && !b;
    return {
      matchId: `qf_${matchIndex + 1}`,
      round: "quarterfinal",
      matchIndex,
      windowLabel: getPlayoffRoundWindowLabel("quarterfinal"),
      slotLabel,
      clanAId: a?.clanId ?? "",
      clanAName: a?.clanName ?? "Slobodno",
      clanAFaculty: a?.facultyShortName ?? "",
      ...a ? { clanACrest: a.crestConfig, clanASeed: a.seed } : {},
      clanBId: b?.clanId ?? "",
      clanBName: b?.clanName ?? "Slobodno",
      clanBFaculty: b?.facultyShortName ?? "",
      ...b ? { clanBCrest: b.crestConfig, clanBSeed: b.seed } : {},
      scoreA: 0,
      scoreB: 0,
      winnerClanId: hasOnlyA ? a.clanId : "",
      status: hasBoth ? "scheduled" : "completed",
      scheduledStartAt: getRoundScheduledIso("quarterfinal", schedule),
      ...!hasBoth ? { bye: true } : {},
      ...hasNeither ? { winnerClanId: "" } : {}
    };
  });
  matches.push(
    {
      matchId: "sf_1",
      round: "semifinal",
      matchIndex: 0,
      windowLabel: getPlayoffRoundWindowLabel("semifinal"),
      slotLabel: "SF 1",
      clanAId: "",
      clanAName: "Pobednik QF 1",
      clanAFaculty: "",
      clanBId: "",
      clanBName: "Pobednik QF 2",
      clanBFaculty: "",
      scoreA: 0,
      scoreB: 0,
      winnerClanId: "",
      status: "scheduled",
      scheduledStartAt: getRoundScheduledIso("semifinal", schedule)
    },
    {
      matchId: "sf_2",
      round: "semifinal",
      matchIndex: 1,
      windowLabel: getPlayoffRoundWindowLabel("semifinal"),
      slotLabel: "SF 2",
      clanAId: "",
      clanAName: "Pobednik QF 3",
      clanAFaculty: "",
      clanBId: "",
      clanBName: "Pobednik QF 4",
      clanBFaculty: "",
      scoreA: 0,
      scoreB: 0,
      winnerClanId: "",
      status: "scheduled",
      scheduledStartAt: getRoundScheduledIso("semifinal", schedule)
    },
    {
      matchId: "final_1",
      round: "final",
      matchIndex: 0,
      windowLabel: getPlayoffRoundWindowLabel("final"),
      slotLabel: "FINALE",
      clanAId: "",
      clanAName: "Pobednik SF 1",
      clanAFaculty: "",
      clanBId: "",
      clanBName: "Pobednik SF 2",
      clanBFaculty: "",
      scoreA: 0,
      scoreB: 0,
      winnerClanId: "",
      status: "scheduled",
      scheduledStartAt: getRoundScheduledIso("final", schedule)
    }
  );
  propagateBracketSlots(matches);
  return {
    id: schedule.weekId,
    weekId: schedule.weekId,
    weekLabel: schedule.weekLabel,
    status: deriveTournamentStatus(matches, ""),
    lockAt: schedule.lockAtIso,
    qfAt: schedule.qfAtIso,
    sfAt: schedule.sfAtIso,
    finalAt: schedule.finalAtIso,
    nextLockAt: schedule.nextLockAtIso,
    prizesAwarded: false,
    championClanId: "",
    championClanName: "",
    championFacultyId: "",
    participants,
    matches
  };
}
function buildUpcomingPlayoffShell(schedule) {
  return {
    id: schedule.weekId,
    weekId: schedule.weekId,
    weekLabel: schedule.weekLabel,
    status: "upcoming",
    lockAt: schedule.lockAtIso,
    qfAt: schedule.qfAtIso,
    sfAt: schedule.sfAtIso,
    finalAt: schedule.finalAtIso,
    nextLockAt: schedule.lockAtIso,
    prizesAwarded: false,
    championClanId: "",
    championClanName: "",
    championFacultyId: "",
    participants: [],
    matches: []
  };
}
function deriveTournamentStatus(matches, championClanId) {
  if (championClanId) return "completed";
  const qfs = matches.filter((m) => m.round === "quarterfinal");
  const sfs = matches.filter((m) => m.round === "semifinal");
  const fin = matches.find((m) => m.round === "final");
  if (fin && fin.status === "completed" && fin.winnerClanId) {
    return "completed";
  }
  if (sfs.length > 0 && sfs.every((m) => m.status === "completed")) {
    return "finals";
  }
  if (qfs.length > 0 && qfs.every((m) => m.status === "completed")) {
    return "semifinals";
  }
  return "quarterfinals";
}
function buildPlayoffBattlePayload(params) {
  const { weekId, match, clanA, clanB, scheduledStartMs, createdAtMs } = params;
  const battleId = getPlayoffBattleId(weekId, match.matchId);
  const generatedBoards = generateBattleBoardsSeed(battleId);
  const lineupExpiresAt = new Date(scheduledStartMs).toISOString();
  const battle = {
    id: battleId,
    facultyId: clanA.facultyId,
    challengerClanId: clanA.id,
    defenderClanId: clanB.id,
    challengerClanName: clanA.name,
    defenderClanName: clanB.name,
    challengerSubtitle: formatClanSubtitle(clanA.departmentName, clanA.studyYear),
    defenderSubtitle: formatClanSubtitle(clanB.departmentName, clanB.studyYear),
    challengerYear: clanA.studyYear,
    defenderYear: clanB.studyYear,
    challengerCaptainId: clanA.captainId,
    defenderCaptainId: clanB.captainId,
    participantUids: Array.from(new Set([clanA.captainId, clanB.captainId].filter(Boolean))),
    challengerLineup: [],
    defenderLineup: [],
    status: "lineup",
    challengerScore: 0,
    defenderScore: 0,
    winnerClanId: "",
    pointsAwarded: 0,
    isPlayoff: true,
    playoffId: weekId,
    round: match.round,
    matchIndex: match.matchIndex ?? 0,
    ...typeof match.clanASeed === "number" ? { playoffChallengerSeed: match.clanASeed } : {},
    ...typeof match.clanBSeed === "number" ? { playoffDefenderSeed: match.clanBSeed } : {},
    isRivalSimulation: false,
    lineupExpiresAt,
    expiresAt: lineupExpiresAt,
    createdAtMs
  };
  const boards = generatedBoards.map((gb) => ({
    boardNumber: gb.boardNumber,
    gameType: gb.gameType,
    gameSeed: gb.gameSeed,
    challengerUserId: "",
    challengerUsername: "",
    defenderUserId: "",
    defenderUsername: "",
    challengerPoints: 0,
    challengerTimeMs: 0,
    defenderPoints: 0,
    defenderTimeMs: 0,
    winnerSide: "pending",
    status: "pending"
  }));
  const privateScores = generatedBoards.map((gb) => ({
    boardNumber: gb.boardNumber,
    challengerPoints: 0,
    challengerTimeMs: 0,
    defenderPoints: 0,
    defenderTimeMs: 0
  }));
  return { battle, boards, privateScores };
}
function computePlayoffPrizes(matches) {
  const fin = matches.find((m) => m.round === "final");
  if (!fin || fin.status !== "completed" || !fin.winnerClanId) {
    return { championClanId: "", runnerUpClanId: "", prizes: [] };
  }
  const championClanId = fin.winnerClanId;
  const runnerUpClanId = fin.clanAId && fin.clanBId ? championClanId === fin.clanAId ? fin.clanBId : fin.clanAId : "";
  const prizes = [
    { clanId: championClanId, pointsDelta: PLAYOFF_PRIZES.winner, role: "winner" }
  ];
  if (runnerUpClanId) {
    prizes.push({ clanId: runnerUpClanId, pointsDelta: PLAYOFF_PRIZES.runnerUp, role: "runnerUp" });
  }
  const sfs = matches.filter((m) => m.round === "semifinal");
  for (const sf of sfs) {
    if (sf.status === "completed" && !sf.bye && sf.clanAId && sf.clanBId && sf.winnerClanId) {
      const loserId = sf.winnerClanId === sf.clanAId ? sf.clanBId : sf.clanAId;
      if (loserId && loserId !== championClanId && loserId !== runnerUpClanId) {
        prizes.push({
          clanId: loserId,
          pointsDelta: PLAYOFF_PRIZES.semifinalist,
          role: "semifinalist"
        });
      }
    }
  }
  return { championClanId, runnerUpClanId, prizes };
}

// server/store.ts
function buildClaimId(uid, seedKey) {
  const safeUid = uid.replace(/[^a-zA-Z0-9_-]/g, "_");
  const safeSeed = seedKey.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `${safeUid}__${safeSeed}`.slice(0, 128);
}
function readTimestampMs(raw) {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  if (raw && typeof raw === "object" && "toMillis" in raw && typeof raw.toMillis === "function") {
    return raw.toMillis();
  }
  return 0;
}
async function readAwardTargets(db, tx, awards, preloadedCaller) {
  const byUid = /* @__PURE__ */ new Map();
  if (awards.length === 0) return byUid;
  const pending = [];
  const seen = /* @__PURE__ */ new Set();
  for (const a of awards) {
    if (seen.has(a.uid)) continue;
    seen.add(a.uid);
    if (preloadedCaller && a.uid === preloadedCaller.uid) {
      byUid.set(a.uid, preloadedCaller);
    } else {
      pending.push({ uid: a.uid, clanId: a.clanId });
    }
  }
  if (pending.length > 0) {
    const fetched = await Promise.all(
      pending.map(async ({ uid, clanId }) => {
        const uRef = db.collection("users_public").doc(uid);
        const mRef = db.collection("clans").doc(clanId).collection("members").doc(uid);
        const [uSnap, mSnap] = await Promise.all([tx.get(uRef), tx.get(mRef)]);
        return { uid, uRef, uSnap, mRef, mSnap };
      })
    );
    for (const entry of fetched) {
      byUid.set(entry.uid, entry);
    }
  }
  return byUid;
}
function writePlayerAwards(tx, awards, targets, nowMs) {
  if (awards.length === 0) return;
  const grouped = /* @__PURE__ */ new Map();
  for (const a of awards) {
    const list = grouped.get(a.uid) ?? [];
    list.push(a);
    grouped.set(a.uid, list);
  }
  for (const [uid, userAwards] of grouped.entries()) {
    const target = targets.get(uid);
    if (!target || !target.uSnap.exists) continue;
    let currentProfile = target.uSnap.data();
    let latestProg = null;
    for (const a of userAwards) {
      latestProg = computeNextUserProgress(
        currentProfile,
        {
          addXp: 25 + a.points,
          gameType: a.gameType,
          score: a.points,
          won: a.won
        },
        nowMs
      );
      currentProfile = { ...currentProfile, ...latestProg };
    }
    if (latestProg) {
      tx.update(target.uRef, {
        ...latestProg,
        updatedAt: FieldValue.serverTimestamp()
      });
      if (target.mSnap.exists) {
        tx.update(target.mRef, { level: latestProg.level });
      }
    }
  }
}
function createFirestoreStore(db) {
  const contentProvider = createFirestoreContentProvider(db);
  return {
    async getActiveContent(nowMs) {
      return contentProvider.getActiveContent(nowMs);
    },
    invalidateContentCache() {
      contentProvider.invalidate();
    },
    async joinClan({ callerUid, customClanName, customCrestConfig }) {
      const userRef = db.collection("users_public").doc(callerUid);
      return db.runTransaction(async (tx) => {
        const userSnap = await tx.get(userRef);
        if (!userSnap.exists) {
          throw new HttpError(404, "Profil studenta nije prona\u0111en.");
        }
        const user = userSnap.data();
        const dept = NOVI_SAD_DEPARTMENTS.find(
          (d) => d.id === user.departmentId && d.facultyId === user.facultyId
        );
        if (!dept) {
          throw new HttpError(400, "Neispravan smer ili fakultet u profilu.");
        }
        const expectedClanId = `${dept.id}_y${user.studyYear}`;
        if (user.clanId !== expectedClanId) {
          throw new HttpError(400, "ID klana u profilu ne odgovara smeru i godini.");
        }
        const clanRef = db.collection("clans").doc(expectedClanId);
        const memberRef = clanRef.collection("members").doc(callerUid);
        const facRef = db.collection("faculties").doc(user.facultyId);
        const [clanSnap, memberSnap, facSnap] = await Promise.all([
          tx.get(clanRef),
          tx.get(memberRef),
          tx.get(facRef)
        ]);
        if (!facSnap.exists) {
          const facMeta = NOVI_SAD_FACULTIES.find((f) => f.id === user.facultyId);
          if (facMeta) {
            const facDoc = {
              id: facMeta.id,
              name: facMeta.name,
              shortName: facMeta.shortName,
              latitude: facMeta.latitude,
              longitude: facMeta.longitude,
              address: facMeta.address,
              topClanId: "",
              topClanName: "",
              currentCrownUntil: "",
              totalPoints: 0
            };
            tx.set(facRef, facDoc);
          }
        }
        if (clanSnap.exists && memberSnap.exists) {
          const existingClan2 = clanSnap.data();
          const memberData = memberSnap.data();
          return { clan: existingClan2, role: memberData.role };
        }
        if (!clanSnap.exists) {
          const cleanName = typeof customClanName === "string" && customClanName.trim().length >= 3 ? customClanName.trim().slice(0, 48) : `${dept.shortCode} Legija`;
          const newClan = {
            id: expectedClanId,
            facultyId: user.facultyId,
            departmentId: dept.id,
            departmentName: dept.name,
            studyYear: user.studyYear,
            name: cleanName,
            crestConfig: sanitizeCrestConfig(customCrestConfig),
            points: 0,
            wins: 0,
            losses: 0,
            memberCount: 1,
            captainId: callerUid,
            isStarterRival: false
          };
          tx.set(clanRef, {
            ...newClan,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp()
          });
          tx.set(memberRef, {
            uid: callerUid,
            username: user.username,
            role: "captain",
            level: user.level ?? 1,
            avatarConfig: user.avatarConfig,
            joinedAt: FieldValue.serverTimestamp()
          });
          return { clan: newClan, role: "captain" };
        }
        const existingClan = clanSnap.data();
        const role = existingClan.captainId === callerUid ? "captain" : "member";
        const nextCount = (existingClan.memberCount ?? 0) + 1;
        tx.update(clanRef, {
          memberCount: nextCount,
          updatedAt: FieldValue.serverTimestamp()
        });
        tx.set(memberRef, {
          uid: callerUid,
          username: user.username,
          role,
          level: user.level ?? 1,
          avatarConfig: user.avatarConfig,
          joinedAt: FieldValue.serverTimestamp()
        });
        return {
          clan: { ...existingClan, memberCount: nextCount },
          role
        };
      });
    },
    async createBattle({ callerUid, defenderClanId }, nowMs) {
      const callerRef = db.collection("users_public").doc(callerUid);
      return db.runTransaction(async (tx) => {
        const callerSnap = await tx.get(callerRef);
        if (!callerSnap.exists) {
          throw new HttpError(403, "Profil studenta nije prona\u0111en.");
        }
        const caller = callerSnap.data();
        if (!caller.clanId) {
          throw new HttpError(403, "Mora\u0161 pripadati klanu da bi pokrenuo bitku.");
        }
        if (caller.clanId === defenderClanId) {
          throw new HttpError(400, "Ne mo\u017Ee\u0161 izazvati sopstveni klan.");
        }
        const challengerClanRef = db.collection("clans").doc(caller.clanId);
        const defenderClanRef = db.collection("clans").doc(defenderClanId);
        const callerMemberRef = challengerClanRef.collection("members").doc(callerUid);
        const cooldownCutoff = nowMs - 48 * 3600 * 1e3;
        const facultyBattlesQuery = db.collection("clan_battles").where("facultyId", "==", caller.facultyId).where("createdAtMs", ">=", cooldownCutoff);
        const [
          challengerClanSnap,
          defenderClanSnap,
          callerMemberSnap,
          facBattlesSnap
        ] = await Promise.all([
          tx.get(challengerClanRef),
          tx.get(defenderClanRef),
          tx.get(callerMemberRef),
          tx.get(facultyBattlesQuery)
        ]);
        if (!challengerClanSnap.exists) {
          throw new HttpError(404, "Klan izaziva\u010Da nije prona\u0111en.");
        }
        if (!defenderClanSnap.exists) {
          throw new HttpError(404, "Protivni\u010Dki klan nije prona\u0111en.");
        }
        if (!callerMemberSnap.exists) {
          throw new HttpError(403, "Nisi verifikovani \u010Dlan klana izaziva\u010Da.");
        }
        const challengerClan = challengerClanSnap.data();
        const defenderClan = defenderClanSnap.data();
        if (challengerClan.facultyId !== defenderClan.facultyId) {
          throw new HttpError(400, "Klan bitke se mogu igrati isklju\u010Divo unutar istog fakulteta.");
        }
        const todayBelgrade = getBelgradeDateString(nowMs);
        let rivalBattlesToday = 0;
        for (const docSnap of facBattlesSnap.docs) {
          const b = docSnap.data();
          if (b.status === "cancelled") continue;
          const bCreatedMs = b.createdAtMs ?? readTimestampMs(b.createdAt);
          const isSamePair = b.challengerClanId === challengerClan.id && b.defenderClanId === defenderClan.id || b.challengerClanId === defenderClan.id && b.defenderClanId === challengerClan.id;
          if (!defenderClan.isStarterRival && !b.isRivalSimulation && isSamePair && bCreatedMs > cooldownCutoff) {
            throw new HttpError(
              429,
              "Izme\u0111u ova dva klana va\u017Ei pauza od 48 sati pre novog izazova."
            );
          }
          if (defenderClan.isStarterRival && b.isRivalSimulation && b.challengerClanId === challengerClan.id && bCreatedMs > 0 && getBelgradeDateString(bCreatedMs) === todayBelgrade) {
            rivalBattlesToday++;
          }
        }
        if (defenderClan.isStarterRival && rivalBattlesToday >= 3) {
          throw new HttpError(
            429,
            "Dostignut je dnevni limit od 3 bitke protiv starter rivala za tvoj klan."
          );
        }
        const battleId = crypto2.randomUUID();
        const generatedBoards = generateBattleBoardsSeed(battleId);
        const isRivalSim = Boolean(defenderClan.isStarterRival);
        const lineupExpiresAt = new Date(nowMs + BATTLE_LINEUP_DURATION_MS).toISOString();
        const defenderLineup = isRivalSim ? Array.from({ length: 5 }, (_, idx) => ({
          boardNumber: idx + 1,
          uid: `bot_${defenderClan.id}_${idx + 1}`,
          username: `${defenderClan.name.split(" ")[0]}_${idx + 1}`
        })) : [];
        const participantSet = /* @__PURE__ */ new Set([
          callerUid,
          challengerClan.captainId,
          defenderClan.captainId
        ]);
        const battleDoc = {
          id: battleId,
          facultyId: challengerClan.facultyId,
          challengerClanId: challengerClan.id,
          defenderClanId: defenderClan.id,
          challengerClanName: challengerClan.name,
          defenderClanName: defenderClan.name,
          challengerSubtitle: formatClanSubtitle(
            challengerClan.departmentName,
            challengerClan.studyYear
          ),
          defenderSubtitle: formatClanSubtitle(defenderClan.departmentName, defenderClan.studyYear),
          challengerYear: challengerClan.studyYear,
          defenderYear: defenderClan.studyYear,
          challengerCaptainId: challengerClan.captainId,
          defenderCaptainId: defenderClan.captainId,
          participantUids: Array.from(participantSet).slice(0, 12),
          challengerLineup: [],
          defenderLineup,
          status: "lineup",
          challengerScore: 0,
          defenderScore: 0,
          winnerClanId: "",
          pointsAwarded: 0,
          isPlayoff: false,
          isRivalSimulation: isRivalSim,
          lineupExpiresAt,
          expiresAt: lineupExpiresAt,
          createdAtMs: nowMs
        };
        const battleRef = db.collection("clan_battles").doc(battleId);
        tx.set(battleRef, {
          ...battleDoc,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        });
        const boardDocs = generatedBoards.map((gb) => {
          const dSlot = defenderLineup[gb.boardNumber - 1];
          let realDefenderPoints = 0;
          let realDefenderTimeMs = 0;
          let boardStatus = "pending";
          if (isRivalSim) {
            const sim = computeDeterministicRivalScore(
              battleId,
              gb.boardNumber,
              gb.gameType,
              defenderClan.studyYear
            );
            realDefenderPoints = sim.points;
            realDefenderTimeMs = sim.timeMs;
            boardStatus = "defender_done";
          }
          const boardDoc = {
            boardNumber: gb.boardNumber,
            gameType: gb.gameType,
            gameSeed: gb.gameSeed,
            challengerUserId: "",
            challengerUsername: "",
            defenderUserId: dSlot?.uid ?? "",
            defenderUsername: dSlot?.username ?? "",
            challengerPoints: 0,
            challengerTimeMs: 0,
            defenderPoints: 0,
            defenderTimeMs: 0,
            winnerSide: "pending",
            status: boardStatus
          };
          const boardRef = battleRef.collection("boards").doc(String(gb.boardNumber));
          tx.set(boardRef, {
            ...boardDoc,
            updatedAt: FieldValue.serverTimestamp()
          });
          const privateScoreDoc = {
            boardNumber: gb.boardNumber,
            challengerPoints: 0,
            challengerTimeMs: 0,
            defenderPoints: realDefenderPoints,
            defenderTimeMs: realDefenderTimeMs
          };
          const privateScoreRef = battleRef.collection("private_scores").doc(String(gb.boardNumber));
          tx.set(privateScoreRef, {
            ...privateScoreDoc,
            updatedAt: FieldValue.serverTimestamp()
          });
          return boardDoc;
        });
        return { battle: battleDoc, boards: boardDocs };
      });
    },
    async claimBattleBoard({ battleId, boardNumber, callerUid }, nowMs) {
      if (!Number.isInteger(boardNumber) || boardNumber < 1 || boardNumber > 5) {
        throw new HttpError(400, "Neispravan broj table (1\u20135).");
      }
      const battleRef = db.collection("clan_battles").doc(battleId);
      const userRef = db.collection("users_public").doc(callerUid);
      const outcome = await db.runTransaction(async (tx) => {
        const boardRefs = [1, 2, 3, 4, 5].map(
          (n) => battleRef.collection("boards").doc(String(n))
        );
        const [battleSnap, userSnap, ...boardSnaps] = await Promise.all([
          tx.get(battleRef),
          tx.get(userRef),
          ...boardRefs.map((r) => tx.get(r))
        ]);
        if (!battleSnap.exists) {
          throw new HttpError(404, "Bitka nije prona\u0111ena.");
        }
        if (!userSnap.exists) {
          throw new HttpError(403, "Profil studenta nije prona\u0111en.");
        }
        const battle = battleSnap.data();
        const user = userSnap.data();
        const boards = boardSnaps.filter((s) => s.exists).map((s) => s.data());
        if (battle.status === "lineup" && nowMs >= getBattleLineupExpiresAtMs(battle)) {
          if (battle.isPlayoff) {
            return {
              expiredError: "Vreme za biranje tabli za ovu Playoff rundu je isteklo."
            };
          }
          tx.update(battleRef, {
            status: "cancelled",
            winnerClanId: "",
            pointsAwarded: 0,
            finalizedAt: new Date(nowMs).toISOString(),
            updatedAt: FieldValue.serverTimestamp()
          });
          return {
            expiredError: "Vreme za biranje tabli (2 sata) je isteklo. Bitka je otkazana."
          };
        }
        if (battle.status !== "lineup") {
          throw new HttpError(400, "Biranje tabli za ovu bitku vi\u0161e nije otvoreno.");
        }
        const side = user.clanId === battle.challengerClanId ? "challenger" : user.clanId === battle.defenderClanId ? "defender" : null;
        if (!side) {
          throw new HttpError(403, "Ne pripada\u0161 nijednom klanu u ovoj bitki.");
        }
        if (battle.isRivalSimulation && side === "defender") {
          throw new HttpError(403, "Ne mo\u017Ee\u0161 zauzeti tablu bot rivala.");
        }
        const memberRef = db.collection("clans").doc(user.clanId).collection("members").doc(callerUid);
        const memberSnap = await tx.get(memberRef);
        if (!memberSnap.exists) {
          throw new HttpError(403, "Nisi verifikovani \u010Dlan ovog klana.");
        }
        const memberData = memberSnap.data();
        const playerUsername = memberData.username || user.username;
        const targetIdx = boardNumber - 1;
        const targetBoard = boards.find((b) => b.boardNumber === boardNumber);
        if (!targetBoard) {
          throw new HttpError(404, "Tabla bitke nije prona\u0111ena.");
        }
        const currentSlotUid = side === "challenger" ? targetBoard.challengerUserId : targetBoard.defenderUserId;
        if (currentSlotUid) {
          throw new HttpError(409, "Ova tabla je ve\u0107 zauzeta na strani tvog klana.");
        }
        const alreadyClaimedCount = boards.filter(
          (b) => side === "challenger" ? b.challengerUserId === callerUid : b.defenderUserId === callerUid
        ).length;
        if (alreadyClaimedCount >= MAX_BOARDS_PER_PLAYER) {
          throw new HttpError(
            409,
            `Jedan igra\u010D mo\u017Ee zauzeti najvi\u0161e ${MAX_BOARDS_PER_PLAYER} tablu u bitki.`
          );
        }
        const updatedTargetBoard = {
          ...targetBoard,
          ...side === "challenger" ? { challengerUserId: callerUid, challengerUsername: playerUsername } : { defenderUserId: callerUid, defenderUsername: playerUsername }
        };
        const nextBoards = boards.map(
          (b) => b.boardNumber === boardNumber ? updatedTargetBoard : b
        );
        const { challengerLineup, defenderLineup, participantUids } = buildLineupsFromBoards(
          nextBoards,
          battle.challengerCaptainId,
          battle.defenderCaptainId
        );
        const allFilled = nextBoards.length === 5 && nextBoards.every((b) => Boolean(b.challengerUserId) && Boolean(b.defenderUserId));
        let nextStatus = battle.status;
        let startedAt = battle.startedAt;
        let endsAt = battle.endsAt;
        let expiresAt = battle.expiresAt;
        if (allFilled && !battle.isPlayoff) {
          nextStatus = "active";
          startedAt = new Date(nowMs).toISOString();
          endsAt = new Date(nowMs + BATTLE_ACTIVE_DURATION_MS).toISOString();
          expiresAt = endsAt;
        }
        tx.update(boardRefs[targetIdx], {
          ...side === "challenger" ? { challengerUserId: callerUid, challengerUsername: playerUsername } : { defenderUserId: callerUid, defenderUsername: playerUsername },
          updatedAt: FieldValue.serverTimestamp()
        });
        tx.update(battleRef, {
          challengerLineup,
          defenderLineup,
          participantUids,
          status: nextStatus,
          ...startedAt ? { startedAt } : {},
          ...endsAt ? { endsAt } : {},
          expiresAt,
          updatedAt: FieldValue.serverTimestamp()
        });
        const updatedBattle = {
          ...battle,
          challengerLineup,
          defenderLineup,
          participantUids,
          status: nextStatus,
          ...startedAt ? { startedAt } : {},
          ...endsAt ? { endsAt } : {},
          expiresAt
        };
        return { battle: updatedBattle, boards: nextBoards };
      });
      if ("expiredError" in outcome && outcome.expiredError) {
        throw new HttpError(400, outcome.expiredError);
      }
      return outcome;
    },
    async unclaimBattleBoard({ battleId, boardNumber, callerUid }, nowMs) {
      if (!Number.isInteger(boardNumber) || boardNumber < 1 || boardNumber > 5) {
        throw new HttpError(400, "Neispravan broj table (1\u20135).");
      }
      const battleRef = db.collection("clan_battles").doc(battleId);
      const userRef = db.collection("users_public").doc(callerUid);
      const outcome = await db.runTransaction(async (tx) => {
        const boardRefs = [1, 2, 3, 4, 5].map(
          (n) => battleRef.collection("boards").doc(String(n))
        );
        const [battleSnap, userSnap, ...boardSnaps] = await Promise.all([
          tx.get(battleRef),
          tx.get(userRef),
          ...boardRefs.map((r) => tx.get(r))
        ]);
        if (!battleSnap.exists) {
          throw new HttpError(404, "Bitka nije prona\u0111ena.");
        }
        if (!userSnap.exists) {
          throw new HttpError(403, "Profil studenta nije prona\u0111en.");
        }
        const battle = battleSnap.data();
        const user = userSnap.data();
        const boards = boardSnaps.filter((s) => s.exists).map((s) => s.data());
        if (battle.status === "lineup" && nowMs >= getBattleLineupExpiresAtMs(battle)) {
          if (battle.isPlayoff) {
            return {
              expiredError: "Vreme za biranje tabli za ovu Playoff rundu je isteklo."
            };
          }
          tx.update(battleRef, {
            status: "cancelled",
            winnerClanId: "",
            pointsAwarded: 0,
            finalizedAt: new Date(nowMs).toISOString(),
            updatedAt: FieldValue.serverTimestamp()
          });
          return {
            expiredError: "Vreme za biranje tabli (2 sata) je isteklo. Bitka je otkazana."
          };
        }
        if (battle.status !== "lineup") {
          throw new HttpError(400, "Odjava sa table je mogu\u0107a samo tokom faze biranja.");
        }
        const side = user.clanId === battle.challengerClanId ? "challenger" : user.clanId === battle.defenderClanId ? "defender" : null;
        if (!side) {
          throw new HttpError(403, "Ne pripada\u0161 nijednom klanu u ovoj bitki.");
        }
        const targetIdx = boardNumber - 1;
        const targetBoard = boards.find((b) => b.boardNumber === boardNumber);
        if (!targetBoard) {
          throw new HttpError(404, "Tabla bitke nije prona\u0111ena.");
        }
        const currentSlotUid = side === "challenger" ? targetBoard.challengerUserId : targetBoard.defenderUserId;
        if (currentSlotUid !== callerUid) {
          throw new HttpError(403, "Nisi zauzeo ovu tablu.");
        }
        const updatedTargetBoard = {
          ...targetBoard,
          ...side === "challenger" ? { challengerUserId: "", challengerUsername: "" } : { defenderUserId: "", defenderUsername: "" }
        };
        const nextBoards = boards.map(
          (b) => b.boardNumber === boardNumber ? updatedTargetBoard : b
        );
        const { challengerLineup, defenderLineup, participantUids } = buildLineupsFromBoards(
          nextBoards,
          battle.challengerCaptainId,
          battle.defenderCaptainId
        );
        tx.update(boardRefs[targetIdx], {
          ...side === "challenger" ? { challengerUserId: "", challengerUsername: "" } : { defenderUserId: "", defenderUsername: "" },
          updatedAt: FieldValue.serverTimestamp()
        });
        tx.update(battleRef, {
          challengerLineup,
          defenderLineup,
          participantUids,
          updatedAt: FieldValue.serverTimestamp()
        });
        return {
          battle: {
            ...battle,
            challengerLineup,
            defenderLineup,
            participantUids
          },
          boards: nextBoards
        };
      });
      if ("expiredError" in outcome && outcome.expiredError) {
        throw new HttpError(400, outcome.expiredError);
      }
      return outcome;
    },
    async finalizeBattle(battleId, nowMs) {
      const battleRef = db.collection("clan_battles").doc(battleId);
      return db.runTransaction(async (tx) => {
        const boardRefs = [1, 2, 3, 4, 5].map(
          (n) => battleRef.collection("boards").doc(String(n))
        );
        const privateScoreRefs = [1, 2, 3, 4, 5].map(
          (n) => battleRef.collection("private_scores").doc(String(n))
        );
        const [battleSnap, ...restSnaps] = await Promise.all([
          tx.get(battleRef),
          ...boardRefs.map((r) => tx.get(r)),
          ...privateScoreRefs.map((r) => tx.get(r))
        ]);
        const boardSnaps = restSnaps.slice(0, 5);
        const privateScoreSnaps = restSnaps.slice(5, 10);
        if (!battleSnap.exists) {
          throw new HttpError(404, "Bitka nije prona\u0111ena.");
        }
        const battle = battleSnap.data();
        const boards = boardSnaps.filter((s) => s.exists).map((s) => s.data());
        const privateScoreMap = /* @__PURE__ */ new Map();
        for (const s of privateScoreSnaps) {
          if (s.exists) {
            const ps = s.data();
            privateScoreMap.set(ps.boardNumber, ps);
          }
        }
        if (battle.finalizedAt || battle.status === "completed" || battle.status === "expired" || battle.status === "cancelled") {
          return { battle, boards, finalized: false };
        }
        if (battle.status === "lineup") {
          if (battle.isPlayoff || nowMs < getBattleLineupExpiresAtMs(battle)) {
            return { battle, boards, finalized: false };
          }
          const finalizedAt2 = new Date(nowMs).toISOString();
          tx.update(battleRef, {
            status: "cancelled",
            winnerClanId: "",
            pointsAwarded: 0,
            finalizedAt: finalizedAt2,
            updatedAt: FieldValue.serverTimestamp()
          });
          return {
            battle: {
              ...battle,
              status: "cancelled",
              winnerClanId: "",
              pointsAwarded: 0,
              finalizedAt: finalizedAt2
            },
            boards,
            finalized: true
          };
        }
        const allBoardsPlayed = boards.length === 5 && boards.every((b) => b.status === "resolved");
        const endsAtMs = getBattleEndsAtMs(battle);
        if (!allBoardsPlayed && nowMs < endsAtMs + BATTLE_END_GRACE_MS) {
          return { battle, boards, finalized: false };
        }
        const challengerClanRef = db.collection("clans").doc(battle.challengerClanId);
        const defenderClanRef = db.collection("clans").doc(battle.defenderClanId);
        const facultyRef = db.collection("faculties").doc(battle.facultyId);
        const [cClanSnap, dClanSnap, facSnap] = await Promise.all([
          tx.get(challengerClanRef),
          tx.get(defenderClanRef),
          tx.get(facultyRef)
        ]);
        const resolvedBoards = boards.map(
          (b) => resolveBoardOutcome(b, battle.isRivalSimulation, privateScoreMap.get(b.boardNumber))
        );
        const finalizedAwards = collectResolvedBoardAwards(battle, boards, resolvedBoards);
        const awardTargets = await readAwardTargets(db, tx, finalizedAwards);
        const cClan = cClanSnap.exists ? cClanSnap.data() : null;
        const dClan = dClanSnap.exists ? dClanSnap.data() : null;
        const summary = computeBattleFinalSummary(
          battle,
          resolvedBoards,
          cClan?.studyYear ?? battle.challengerYear,
          dClan?.studyYear ?? battle.defenderYear
        );
        const finalizedAt = new Date(nowMs).toISOString();
        for (let i = 0; i < boardSnaps.length; i++) {
          if (!boardSnaps[i].exists) continue;
          const prev = boardSnaps[i].data();
          const next = resolvedBoards.find((rb) => rb.boardNumber === prev.boardNumber);
          if (next && prev.status !== "resolved") {
            tx.update(boardRefs[i], {
              challengerPoints: next.challengerPoints,
              challengerTimeMs: next.challengerTimeMs,
              defenderPoints: next.defenderPoints,
              defenderTimeMs: next.defenderTimeMs,
              winnerSide: next.winnerSide,
              status: "resolved",
              updatedAt: FieldValue.serverTimestamp()
            });
          }
        }
        tx.update(battleRef, {
          challengerScore: summary.challengerScore,
          defenderScore: summary.defenderScore,
          challengerTotalPoints: summary.challengerTotalPoints,
          defenderTotalPoints: summary.defenderTotalPoints,
          challengerTotalTimeMs: summary.challengerTotalTimeMs,
          defenderTotalTimeMs: summary.defenderTotalTimeMs,
          winnerClanId: summary.winnerClanId,
          pointsAwarded: summary.pointsAwarded,
          status: summary.status,
          finalizedAt,
          updatedAt: FieldValue.serverTimestamp()
        });
        if (!battle.isPlayoff && summary.status === "completed" && summary.winnerSide !== "draw") {
          const challengerWon = summary.winnerSide === "challenger";
          const winnerClanRef = challengerWon ? challengerClanRef : defenderClanRef;
          const loserClanRef = challengerWon ? defenderClanRef : challengerClanRef;
          const winnerData = challengerWon ? cClan : dClan;
          const loserData = challengerWon ? dClan : cClan;
          let actualLoss = 0;
          if (winnerData) {
            tx.update(winnerClanRef, {
              points: winnerData.points + summary.pointsAwarded,
              wins: winnerData.wins + 1,
              updatedAt: FieldValue.serverTimestamp()
            });
          }
          if (loserData) {
            const newLoserPoints = Math.max(0, loserData.points - 15);
            actualLoss = loserData.points - newLoserPoints;
            tx.update(loserClanRef, {
              points: newLoserPoints,
              losses: loserData.losses + 1,
              updatedAt: FieldValue.serverTimestamp()
            });
          }
          if (facSnap.exists) {
            const facData = facSnap.data();
            const nextFacPoints = Math.max(
              0,
              (facData.totalPoints ?? 0) + summary.pointsAwarded - actualLoss
            );
            tx.update(facultyRef, { totalPoints: nextFacPoints });
          }
        }
        writePlayerAwards(tx, finalizedAwards, awardTargets, nowMs);
        return {
          battle: {
            ...battle,
            challengerScore: summary.challengerScore,
            defenderScore: summary.defenderScore,
            challengerTotalPoints: summary.challengerTotalPoints,
            defenderTotalPoints: summary.defenderTotalPoints,
            challengerTotalTimeMs: summary.challengerTotalTimeMs,
            defenderTotalTimeMs: summary.defenderTotalTimeMs,
            winnerClanId: summary.winnerClanId,
            pointsAwarded: summary.pointsAwarded,
            status: summary.status,
            finalizedAt
          },
          boards: resolvedBoards,
          finalized: true
        };
      });
    },
    async getBattleStartEligibility(battleId, boardNumber, gameType, uid, nowMs) {
      const battleRef = db.collection("clan_battles").doc(battleId);
      const boardRef = battleRef.collection("boards").doc(String(boardNumber));
      const userRef = db.collection("users_public").doc(uid);
      const [battleSnap, boardSnap, userSnap] = await Promise.all([
        battleRef.get(),
        boardRef.get(),
        userRef.get()
      ]);
      if (!battleSnap.exists) {
        throw new HttpError(404, "Bitka nije prona\u0111ena.");
      }
      if (!boardSnap.exists) {
        throw new HttpError(404, "Tabla bitke nije prona\u0111ena.");
      }
      if (!userSnap.exists) {
        throw new HttpError(403, "Profil studenta nije prona\u0111en.");
      }
      const battle = battleSnap.data();
      const board = boardSnap.data();
      const user = userSnap.data();
      if (battle.status === "lineup") {
        if (!battle.isPlayoff && nowMs >= getBattleLineupExpiresAtMs(battle)) {
          await this.finalizeBattle(battleId, nowMs);
          throw new HttpError(400, "Vreme za biranje tabli (2 sata) je isteklo. Bitka je otkazana.");
        }
        throw new HttpError(
          400,
          battle.isPlayoff ? "Playoff me\u010D jo\u0161 nije po\u010Deo (kre\u0107e u zakazano vreme runde)." : "Bitka je jo\u0161 u fazi biranja tabli."
        );
      }
      if (battle.status === "active" && nowMs >= getBattleEndsAtMs(battle)) {
        if (nowMs >= getBattleEndsAtMs(battle) + BATTLE_END_GRACE_MS) {
          await this.finalizeBattle(battleId, nowMs);
        }
        throw new HttpError(400, "Vreme za ovu bitku (30 minuta) je isteklo.");
      }
      if (battle.status !== "active") {
        throw new HttpError(400, "Bitka trenutno nije aktivna.");
      }
      const battleEndsAtMs = getBattleEndsAtMs(battle);
      if (battleEndsAtMs - nowMs < BATTLE_MIN_START_REMAINING_MS) {
        throw new HttpError(400, "Bitka se zavr\u0161ava za manje od 20 sekundi");
      }
      if (board.gameType !== gameType) {
        throw new HttpError(400, "Tip mini-igre ne odgovara izabranoj tabli.");
      }
      const isChallenger = board.challengerUserId === uid && user.clanId === battle.challengerClanId && (board.status === "pending" || board.status === "defender_done");
      const isDefender = board.defenderUserId === uid && user.clanId === battle.defenderClanId && (board.status === "pending" || board.status === "challenger_done");
      if (!isChallenger && !isDefender) {
        throw new HttpError(403, "Nisi dodeljen ovoj tabli ili je tvoja strana ve\u0107 odigrala.");
      }
      return {
        seedKey: `${battleId}_b${boardNumber}`,
        battleEndsAtMs
      };
    },
    async startSession(session, claim, nowMs) {
      if (!claim) {
        await db.collection("game_sessions").doc(session.sessionId).set(session);
        return session;
      }
      const claimRef = db.collection("game_seed_claims").doc(claim.id);
      const sessionRef = db.collection("game_sessions").doc(session.sessionId);
      return db.runTransaction(async (tx) => {
        const claimSnap = await tx.get(claimRef);
        let existingSessionSnap = null;
        if (claimSnap.exists) {
          const existingClaim = claimSnap.data();
          existingSessionSnap = await tx.get(
            db.collection("game_sessions").doc(existingClaim.sessionId)
          );
          const existingSession = existingSessionSnap.exists ? existingSessionSnap.data() : null;
          if (existingClaim.submitted || existingSession?.finished || nowMs > existingClaim.expiresAt) {
            throw new HttpError(409, "Ova runda je ve\u0107 odigrana ili je isteklo vreme.");
          }
          if (existingSession) {
            return existingSession;
          }
        }
        tx.set(claimRef, claim);
        tx.set(sessionRef, session);
        return session;
      });
    },
    async mutateSession(sessionId, uid, opts, nowMs, mutator) {
      const sessionRef = db.collection("game_sessions").doc(sessionId);
      return db.runTransaction(async (tx) => {
        const sessionSnap = await tx.get(sessionRef);
        if (!sessionSnap.exists) {
          throw new HttpError(404, "Sesija igre nije prona\u0111ena.");
        }
        const session = sessionSnap.data();
        if (session.uid !== uid) {
          throw new HttpError(403, "Nema\u0161 pristup ovoj sesiji igre.");
        }
        if (opts.requireOpen && session.finished) {
          throw new HttpError(409, "Ova partija je ve\u0107 zavr\u0161ena.");
        }
        if (opts.checkExpiry && (nowMs > session.expiresAt || typeof session.battleEndsAt === "number" && (session.startedAt >= session.battleEndsAt || nowMs >= session.battleEndsAt + BATTLE_END_GRACE_MS))) {
          throw new HttpError(400, "Vreme za ovu rundu ili bitku je isteklo.");
        }
        const claimRef = opts.markClaimSubmitted ? db.collection("game_seed_claims").doc(buildClaimId(uid, session.seedKey)) : null;
        const userRef = opts.settlePractice ? db.collection("users_public").doc(uid) : null;
        const [claimSnap, userSnap] = await Promise.all([
          claimRef ? tx.get(claimRef) : Promise.resolve(null),
          userRef ? tx.get(userRef) : Promise.resolve(null)
        ]);
        if (claimSnap && claimSnap.exists) {
          const claimData = claimSnap.data();
          if (claimData.submitted) {
            throw new HttpError(409, "Rezultat za ovu rundu je ve\u0107 predat.");
          }
        }
        const userProfile = userSnap?.exists ? userSnap.data() : null;
        const memberRef = opts.settlePractice && userProfile ? db.collection("clans").doc(userProfile.clanId).collection("members").doc(uid) : null;
        const memberSnap = memberRef ? await tx.get(memberRef) : null;
        const out = mutator(session);
        const patch = { ...out.patch ?? {} };
        const isFinishing = out.patch?.finished === true;
        if (isFinishing && opts.settlePractice && session.mode === "practice" && !session.practiceSettled && userProfile && typeof out.awardPoints === "number") {
          const xpBonus = 15 + out.awardPoints;
          const nextProg = computeNextUserProgress(
            userProfile,
            {
              addXp: xpBonus,
              gameType: session.gameType,
              score: out.awardPoints,
              won: out.awardWon ?? out.awardPoints > 0
            },
            nowMs
          );
          const userUpdates = {
            ...nextProg,
            updatedAt: FieldValue.serverTimestamp()
          };
          patch.practiceSettled = true;
          tx.update(userRef, userUpdates);
          if (memberRef && memberSnap?.exists) {
            tx.update(memberRef, { level: nextProg.level });
          }
        }
        if (Object.keys(patch).length > 0) {
          tx.update(sessionRef, patch);
        }
        if (isFinishing && claimRef && claimSnap && claimSnap.exists) {
          tx.update(claimRef, { submitted: true });
        }
        return out.result;
      });
    },
    async settleBattleBoard(battleId, boardNumber, sessionId, callerUid, nowMs) {
      const sessionRef = db.collection("game_sessions").doc(sessionId);
      const battleRef = db.collection("clan_battles").doc(battleId);
      const userRef = db.collection("users_public").doc(callerUid);
      const txOutcome = await db.runTransaction(async (tx) => {
        const boardRefs = [1, 2, 3, 4, 5].map(
          (n) => battleRef.collection("boards").doc(String(n))
        );
        const privateScoreRefs = [1, 2, 3, 4, 5].map(
          (n) => battleRef.collection("private_scores").doc(String(n))
        );
        const [sessionSnap, battleSnap, userSnap, ...restSnaps] = await Promise.all([
          tx.get(sessionRef),
          tx.get(battleRef),
          tx.get(userRef),
          ...boardRefs.map((r) => tx.get(r)),
          ...privateScoreRefs.map((r) => tx.get(r))
        ]);
        const boardSnaps = restSnaps.slice(0, 5);
        const privateScoreSnaps = restSnaps.slice(5, 10);
        if (!sessionSnap.exists) {
          throw new HttpError(404, "Sesija igre nije prona\u0111ena.");
        }
        if (!battleSnap.exists) {
          throw new HttpError(404, "Bitka nije prona\u0111ena.");
        }
        if (!userSnap.exists) {
          throw new HttpError(403, "Profil studenta nije prona\u0111en.");
        }
        const session = sessionSnap.data();
        const battle = battleSnap.data();
        const user = userSnap.data();
        if (session.uid !== callerUid) {
          throw new HttpError(403, "Sesija ne pripada prijavljenom igra\u010Du.");
        }
        if (!session.finished) {
          throw new HttpError(400, "Igra jo\u0161 nije zavr\u0161ena.");
        }
        if (session.battleSettled) {
          throw new HttpError(409, "Rezultat ove sesije je ve\u0107 upisan na tablu.");
        }
        if (session.mode !== "battle" || session.battleId !== battleId || session.boardNumber !== boardNumber) {
          throw new HttpError(400, "Sesija ne pripada ovoj tabli bitke.");
        }
        if (battle.status === "completed" || battle.status === "expired" || battle.status === "cancelled") {
          throw new HttpError(400, "Bitka je ve\u0107 zavr\u0161ena, istekla ili otkazana.");
        }
        if (battle.status === "lineup") {
          if (!battle.isPlayoff && nowMs >= getBattleLineupExpiresAtMs(battle)) {
            tx.update(battleRef, {
              status: "cancelled",
              winnerClanId: "",
              pointsAwarded: 0,
              finalizedAt: new Date(nowMs).toISOString(),
              updatedAt: FieldValue.serverTimestamp()
            });
            return {
              expiredError: "Vreme za biranje tabli (2 sata) je isteklo. Bitka je otkazana."
            };
          }
          throw new HttpError(400, "Bitka jo\u0161 nije aktivirana.");
        }
        const challengerClanRef = db.collection("clans").doc(battle.challengerClanId);
        const defenderClanRef = db.collection("clans").doc(battle.defenderClanId);
        const facultyRef = db.collection("faculties").doc(battle.facultyId);
        const memberRef = db.collection("clans").doc(user.clanId).collection("members").doc(callerUid);
        const [cClanSnap, dClanSnap, facSnap, memberSnap] = await Promise.all([
          tx.get(challengerClanRef),
          tx.get(defenderClanRef),
          tx.get(facultyRef),
          tx.get(memberRef)
        ]);
        const existingBoards = boardSnaps.filter((s) => s.exists).map((s) => s.data());
        const privateScoreMap = /* @__PURE__ */ new Map();
        for (const s of privateScoreSnaps) {
          if (s.exists) {
            const ps = s.data();
            privateScoreMap.set(ps.boardNumber, ps);
          }
        }
        const cClan = cClanSnap.exists ? cClanSnap.data() : null;
        const dClan = dClanSnap.exists ? dClanSnap.data() : null;
        const battleEndsAtMs = getBattleEndsAtMs(battle);
        if (session.startedAt >= battleEndsAtMs || nowMs >= battleEndsAtMs + BATTLE_END_GRACE_MS) {
          if (nowMs >= battleEndsAtMs + BATTLE_END_GRACE_MS && !battle.finalizedAt) {
            const resolvedBoards2 = existingBoards.map(
              (b) => resolveBoardOutcome(b, battle.isRivalSimulation, privateScoreMap.get(b.boardNumber))
            );
            const expiredAwards = collectResolvedBoardAwards(battle, existingBoards, resolvedBoards2);
            const expiredAwardTargets = await readAwardTargets(db, tx, expiredAwards, {
              uid: callerUid,
              uRef: userRef,
              uSnap: userSnap,
              mRef: memberRef,
              mSnap: memberSnap
            });
            const summary = computeBattleFinalSummary(
              battle,
              resolvedBoards2,
              cClan?.studyYear ?? battle.challengerYear,
              dClan?.studyYear ?? battle.defenderYear
            );
            const finalizedAt2 = new Date(nowMs).toISOString();
            for (let i = 0; i < boardSnaps.length; i++) {
              if (!boardSnaps[i].exists) continue;
              const prev = boardSnaps[i].data();
              const next = resolvedBoards2.find((rb) => rb.boardNumber === prev.boardNumber);
              if (next && prev.status !== "resolved") {
                tx.update(boardRefs[i], {
                  challengerPoints: next.challengerPoints,
                  challengerTimeMs: next.challengerTimeMs,
                  defenderPoints: next.defenderPoints,
                  defenderTimeMs: next.defenderTimeMs,
                  winnerSide: next.winnerSide,
                  status: "resolved",
                  updatedAt: FieldValue.serverTimestamp()
                });
              }
            }
            tx.update(battleRef, {
              challengerScore: summary.challengerScore,
              defenderScore: summary.defenderScore,
              challengerTotalPoints: summary.challengerTotalPoints,
              defenderTotalPoints: summary.defenderTotalPoints,
              challengerTotalTimeMs: summary.challengerTotalTimeMs,
              defenderTotalTimeMs: summary.defenderTotalTimeMs,
              winnerClanId: summary.winnerClanId,
              pointsAwarded: summary.pointsAwarded,
              status: summary.status,
              finalizedAt: finalizedAt2,
              updatedAt: FieldValue.serverTimestamp()
            });
            if (!battle.isPlayoff && summary.status === "completed" && summary.winnerSide !== "draw") {
              const challengerWon = summary.winnerSide === "challenger";
              const winnerClanRef = challengerWon ? challengerClanRef : defenderClanRef;
              const loserClanRef = challengerWon ? defenderClanRef : challengerClanRef;
              const winnerData = challengerWon ? cClan : dClan;
              const loserData = challengerWon ? dClan : cClan;
              let actualLoss = 0;
              if (winnerData) {
                tx.update(winnerClanRef, {
                  points: winnerData.points + summary.pointsAwarded,
                  wins: winnerData.wins + 1,
                  updatedAt: FieldValue.serverTimestamp()
                });
              }
              if (loserData) {
                const newLoserPoints = Math.max(0, loserData.points - 15);
                actualLoss = loserData.points - newLoserPoints;
                tx.update(loserClanRef, {
                  points: newLoserPoints,
                  losses: loserData.losses + 1,
                  updatedAt: FieldValue.serverTimestamp()
                });
              }
              if (facSnap.exists) {
                const facData = facSnap.data();
                const nextFacPoints = Math.max(
                  0,
                  (facData.totalPoints ?? 0) + summary.pointsAwarded - actualLoss
                );
                tx.update(facultyRef, { totalPoints: nextFacPoints });
              }
            }
            writePlayerAwards(tx, expiredAwards, expiredAwardTargets, nowMs);
          }
          return { expiredError: "Vreme za ovu bitku (30 minuta) je isteklo." };
        }
        const targetIdx = boardNumber - 1;
        const targetBoardSnap = boardSnaps[targetIdx];
        if (!targetBoardSnap?.exists) {
          throw new HttpError(404, "Tabla bitke nije prona\u0111ena.");
        }
        const targetBoard = targetBoardSnap.data();
        if (targetBoard.gameType !== session.gameType) {
          throw new HttpError(400, "Tip igre sesije ne odgovara ovoj tabli.");
        }
        if (targetBoard.status === "resolved") {
          throw new HttpError(409, "Ova tabla je ve\u0107 re\u0161ena.");
        }
        let side;
        if (targetBoard.challengerUserId === callerUid && user.clanId === battle.challengerClanId) {
          if (targetBoard.status === "challenger_done") {
            throw new HttpError(409, "Izaziva\u010D je ve\u0107 odigrao ovu tablu.");
          }
          side = "challenger";
        } else if (targetBoard.defenderUserId === callerUid && user.clanId === battle.defenderClanId) {
          if (targetBoard.status === "defender_done") {
            throw new HttpError(409, "Branilac je ve\u0107 odigrao ovu tablu.");
          }
          side = "defender";
        } else {
          throw new HttpError(403, "Nisi u\u010Desnik ove table.");
        }
        const points = session.finalPoints;
        const timeMs = session.finalTimeMs;
        const existingPrivate = privateScoreMap.get(boardNumber);
        const prevChallengerPts = existingPrivate?.challengerPoints ?? targetBoard.challengerPoints;
        const prevChallengerTime = existingPrivate?.challengerTimeMs ?? targetBoard.challengerTimeMs;
        const prevDefenderPts = existingPrivate?.defenderPoints ?? targetBoard.defenderPoints;
        const prevDefenderTime = existingPrivate?.defenderTimeMs ?? targetBoard.defenderTimeMs;
        const realChallengerPts = side === "challenger" ? points : prevChallengerPts;
        const realChallengerTime = side === "challenger" ? timeMs : prevChallengerTime;
        const realDefenderPts = side === "defender" ? points : prevDefenderPts;
        const realDefenderTime = side === "defender" ? timeMs : prevDefenderTime;
        const bothDone = side === "challenger" && (targetBoard.status === "defender_done" || battle.isRivalSimulation) || side === "defender" && targetBoard.status === "challenger_done";
        let winnerSide = "pending";
        let nextBoardStatus = side === "challenger" ? "challenger_done" : "defender_done";
        if (bothDone) {
          nextBoardStatus = "resolved";
          if (realChallengerPts > realDefenderPts) {
            winnerSide = "challenger";
          } else if (realDefenderPts > realChallengerPts) {
            winnerSide = "defender";
          } else if (realChallengerTime < realDefenderTime) {
            winnerSide = "challenger";
          } else if (realDefenderTime < realChallengerTime) {
            winnerSide = "defender";
          } else {
            winnerSide = "draw";
          }
        }
        const nextPrivateScore = {
          boardNumber,
          challengerPoints: realChallengerPts,
          challengerTimeMs: realChallengerTime,
          defenderPoints: realDefenderPts,
          defenderTimeMs: realDefenderTime
        };
        privateScoreMap.set(boardNumber, nextPrivateScore);
        const publicChallengerPts = bothDone ? realChallengerPts : 0;
        const publicChallengerTime = bothDone ? realChallengerTime : 0;
        const publicDefenderPts = bothDone ? realDefenderPts : 0;
        const publicDefenderTime = bothDone ? realDefenderTime : 0;
        const updatedBoard = {
          ...targetBoard,
          challengerPoints: publicChallengerPts,
          challengerTimeMs: publicChallengerTime,
          defenderPoints: publicDefenderPts,
          defenderTimeMs: publicDefenderTime,
          winnerSide,
          status: nextBoardStatus
        };
        const mergedBoards = existingBoards.map(
          (b) => b.boardNumber === boardNumber ? updatedBoard : b
        );
        let cScore = 0;
        let dScore = 0;
        for (const b of mergedBoards) {
          if (b.winnerSide === "challenger") cScore++;
          if (b.winnerSide === "defender") dScore++;
        }
        const allBoardsPlayed = mergedBoards.length === 5 && mergedBoards.every((b) => b.status === "resolved");
        const shouldCompleteNow = (cScore >= 3 || dScore >= 3 || allBoardsPlayed) && !battle.finalizedAt;
        const resolvedBoards = shouldCompleteNow ? mergedBoards.map(
          (b) => resolveBoardOutcome(b, battle.isRivalSimulation, privateScoreMap.get(b.boardNumber))
        ) : null;
        const wonBoard = nextBoardStatus === "resolved" && winnerSide !== "draw" ? winnerSide === side : void 0;
        const boardAwards = [];
        if (bothDone) {
          boardAwards.push({
            uid: callerUid,
            clanId: user.clanId,
            gameType: targetBoard.gameType,
            points,
            won: wonBoard
          });
          const otherSide = side === "challenger" ? "defender" : "challenger";
          const otherUid = otherSide === "challenger" ? targetBoard.challengerUserId : targetBoard.defenderUserId;
          const otherClanId = otherSide === "challenger" ? battle.challengerClanId : battle.defenderClanId;
          const otherPts = otherSide === "challenger" ? realChallengerPts : realDefenderPts;
          if (otherUid && !otherUid.startsWith("bot_") && otherUid !== callerUid) {
            boardAwards.push({
              uid: otherUid,
              clanId: otherClanId,
              gameType: targetBoard.gameType,
              points: otherPts,
              won: winnerSide !== "draw" ? winnerSide === otherSide : void 0
            });
          }
        }
        if (resolvedBoards) {
          boardAwards.push(
            ...collectResolvedBoardAwards(battle, existingBoards, resolvedBoards, boardNumber)
          );
        }
        const awardTargets = await readAwardTargets(db, tx, boardAwards, {
          uid: callerUid,
          uRef: userRef,
          uSnap: userSnap,
          mRef: memberRef,
          mSnap: memberSnap
        });
        let battleStatus = battle.status;
        let winnerClanId = battle.winnerClanId;
        let pointsAwarded = battle.pointsAwarded;
        let finalizedAt = battle.finalizedAt;
        tx.set(privateScoreRefs[targetIdx], {
          ...nextPrivateScore,
          updatedAt: FieldValue.serverTimestamp()
        });
        tx.update(boardRefs[targetIdx], {
          challengerPoints: publicChallengerPts,
          challengerTimeMs: publicChallengerTime,
          defenderPoints: publicDefenderPts,
          defenderTimeMs: publicDefenderTime,
          winnerSide,
          status: nextBoardStatus,
          updatedAt: FieldValue.serverTimestamp()
        });
        if (shouldCompleteNow && resolvedBoards) {
          for (let i = 0; i < boardSnaps.length; i++) {
            const bNum = i + 1;
            if (bNum === boardNumber || !boardSnaps[i]?.exists) continue;
            const prev = boardSnaps[i].data();
            const next = resolvedBoards.find((rb) => rb.boardNumber === prev.boardNumber);
            if (next && prev.status !== "resolved") {
              tx.update(boardRefs[i], {
                challengerPoints: next.challengerPoints,
                challengerTimeMs: next.challengerTimeMs,
                defenderPoints: next.defenderPoints,
                defenderTimeMs: next.defenderTimeMs,
                winnerSide: next.winnerSide,
                status: "resolved",
                updatedAt: FieldValue.serverTimestamp()
              });
            }
          }
          const summary = computeBattleFinalSummary(
            battle,
            resolvedBoards,
            cClan?.studyYear ?? battle.challengerYear,
            dClan?.studyYear ?? battle.defenderYear
          );
          battleStatus = summary.status;
          winnerClanId = summary.winnerClanId;
          pointsAwarded = summary.pointsAwarded;
          finalizedAt = new Date(nowMs).toISOString();
          tx.update(battleRef, {
            challengerScore: summary.challengerScore,
            defenderScore: summary.defenderScore,
            challengerTotalPoints: summary.challengerTotalPoints,
            defenderTotalPoints: summary.defenderTotalPoints,
            challengerTotalTimeMs: summary.challengerTotalTimeMs,
            defenderTotalTimeMs: summary.defenderTotalTimeMs,
            winnerClanId,
            pointsAwarded,
            status: battleStatus,
            finalizedAt,
            updatedAt: FieldValue.serverTimestamp()
          });
          if (!battle.isPlayoff && summary.status === "completed" && summary.winnerSide !== "draw") {
            const challengerWon = summary.winnerSide === "challenger";
            const winnerClanRef = challengerWon ? challengerClanRef : defenderClanRef;
            const loserClanRef = challengerWon ? defenderClanRef : challengerClanRef;
            const winnerData = challengerWon ? cClan : dClan;
            const loserData = challengerWon ? dClan : cClan;
            let actualLoss = 0;
            if (winnerData) {
              tx.update(winnerClanRef, {
                points: winnerData.points + pointsAwarded,
                wins: winnerData.wins + 1,
                updatedAt: FieldValue.serverTimestamp()
              });
            }
            if (loserData) {
              const newLoserPoints = Math.max(0, loserData.points - 15);
              actualLoss = loserData.points - newLoserPoints;
              tx.update(loserClanRef, {
                points: newLoserPoints,
                losses: loserData.losses + 1,
                updatedAt: FieldValue.serverTimestamp()
              });
            }
            if (facSnap.exists) {
              const facData = facSnap.data();
              const nextFacPoints = Math.max(
                0,
                (facData.totalPoints ?? 0) + pointsAwarded - actualLoss
              );
              tx.update(facultyRef, {
                totalPoints: nextFacPoints
              });
            }
          }
        } else {
          tx.update(battleRef, {
            challengerScore: cScore,
            defenderScore: dScore,
            updatedAt: FieldValue.serverTimestamp()
          });
        }
        tx.update(sessionRef, { battleSettled: true });
        writePlayerAwards(tx, boardAwards, awardTargets, nowMs);
        return {
          battle: {
            ...battle,
            challengerScore: cScore,
            defenderScore: dScore,
            winnerClanId,
            pointsAwarded,
            status: battleStatus,
            ...finalizedAt ? { finalizedAt } : {}
          },
          board: updatedBoard,
          wonBoard,
          points,
          timeMs
        };
      });
      if ("expiredError" in txOutcome && txOutcome.expiredError) {
        throw new HttpError(400, txOutcome.expiredError);
      }
      return txOutcome;
    },
    async syncCurrentPlayoff(nowMs) {
      const thisWeek = getWeeklyPlayoffSchedule(nowMs);
      const prevWeek = getWeeklyPlayoffSchedule(thisWeek.prevWeekRefMs);
      const syncWeekInTx = async (schedule, allowCreate) => {
        const tournamentRef = db.collection("playoff_tournaments").doc(schedule.weekId);
        const matchIds = ["qf_1", "qf_2", "qf_3", "qf_4", "sf_1", "sf_2", "final_1"];
        const battleRefs = matchIds.map(
          (mId) => db.collection("clan_battles").doc(getPlayoffBattleId(schedule.weekId, mId))
        );
        return db.runTransaction(async (tx) => {
          const [tournamentSnap, clansSnap, facultiesSnap, ...battleSnaps] = await Promise.all([
            tx.get(tournamentRef),
            tx.get(db.collection("clans").orderBy("points", "desc").limit(250)),
            tx.get(db.collection("faculties").limit(20)),
            ...battleRefs.map((ref) => tx.get(ref))
          ]);
          if (!tournamentSnap.exists && !allowCreate) {
            return null;
          }
          const existingTournament = tournamentSnap.exists ? tournamentSnap.data() : null;
          if (existingTournament && (existingTournament.status === "not_held" || existingTournament.status === "completed" && existingTournament.prizesAwarded)) {
            return existingTournament;
          }
          const clansMap = /* @__PURE__ */ new Map();
          const clanList = [];
          for (const d of clansSnap.docs) {
            const c = d.data();
            clansMap.set(c.id, c);
            clanList.push(c);
          }
          const facultiesMap = /* @__PURE__ */ new Map();
          for (const d of facultiesSnap.docs) {
            const f = d.data();
            facultiesMap.set(f.id, f);
          }
          const battlesMap = /* @__PURE__ */ new Map();
          const activeBattleIds = [];
          for (let i = 0; i < matchIds.length; i++) {
            const bSnap = battleSnaps[i];
            if (bSnap?.exists) {
              const b = bSnap.data();
              battlesMap.set(b.id, b);
              if (b.status === "lineup" || b.status === "active") {
                activeBattleIds.push(b.id);
              }
            }
          }
          const boardsByBattle = /* @__PURE__ */ new Map();
          const privateByBattle = /* @__PURE__ */ new Map();
          if (activeBattleIds.length > 0) {
            const boardReads = await Promise.all(
              activeBattleIds.map(async (bId) => {
                const bRef = db.collection("clan_battles").doc(bId);
                const boardRefs = [1, 2, 3, 4, 5].map((n) => bRef.collection("boards").doc(String(n)));
                const privRefs = [1, 2, 3, 4, 5].map(
                  (n) => bRef.collection("private_scores").doc(String(n))
                );
                const snaps = await Promise.all([
                  ...boardRefs.map((r) => tx.get(r)),
                  ...privRefs.map((r) => tx.get(r))
                ]);
                return { bId, boardSnaps: snaps.slice(0, 5), privSnaps: snaps.slice(5, 10) };
              })
            );
            for (const entry of boardReads) {
              boardsByBattle.set(
                entry.bId,
                entry.boardSnaps.filter((s) => s.exists).map((s) => s.data())
              );
              const pMap = /* @__PURE__ */ new Map();
              for (const ps of entry.privSnaps) {
                if (ps.exists) {
                  const pData = ps.data();
                  pMap.set(pData.boardNumber, pData);
                }
              }
              privateByBattle.set(entry.bId, pMap);
            }
          }
          const allPendingAwards = [];
          for (const bId of activeBattleIds) {
            const b = battlesMap.get(bId);
            if (!b || b.status !== "active") continue;
            const bBoards = boardsByBattle.get(bId) ?? [];
            const pMap = privateByBattle.get(bId);
            const allResolved = bBoards.length === 5 && bBoards.every((bd) => bd.status === "resolved");
            const endsAtMs = getBattleEndsAtMs(b);
            if (allResolved || nowMs >= endsAtMs + BATTLE_END_GRACE_MS) {
              const resolved = bBoards.map(
                (bd) => resolveBoardOutcome(bd, b.isRivalSimulation, pMap?.get(bd.boardNumber))
              );
              allPendingAwards.push(...collectResolvedBoardAwards(b, bBoards, resolved));
            }
          }
          const awardTargets = await readAwardTargets(db, tx, allPendingAwards);
          const tournament = existingTournament ? {
            ...existingTournament,
            matches: existingTournament.matches.map((m) => ({ ...m }))
          } : buildInitialPlayoffTournament(schedule, clanList);
          if (tournament.status === "not_held") {
            tx.set(tournamentRef, {
              ...tournament,
              updatedAt: FieldValue.serverTimestamp()
            });
            return tournament;
          }
          const newBattlesToCreate = [];
          const updatedBattles = /* @__PURE__ */ new Map();
          const updatedBoards = [];
          const roundAwardsToWrite = [];
          for (const round of ["quarterfinal", "semifinal", "final"]) {
            propagateBracketSlots(tournament.matches);
            const roundStartMs = round === "quarterfinal" ? schedule.qfAtMs : round === "semifinal" ? schedule.sfAtMs : schedule.finalAtMs;
            for (const m of tournament.matches) {
              if (m.round !== round) continue;
              if (m.status === "completed") continue;
              if (!m.clanAId || !m.clanBId) continue;
              const bId = m.battleId || getPlayoffBattleId(schedule.weekId, m.matchId);
              m.battleId = bId;
              m.scheduledStartAt = m.scheduledStartAt || new Date(roundStartMs).toISOString();
              let battle = battlesMap.get(bId);
              if (!battle) {
                const clanA = clansMap.get(m.clanAId);
                const clanB = clansMap.get(m.clanBId);
                if (!clanA || !clanB) continue;
                const payload = buildPlayoffBattlePayload({
                  weekId: schedule.weekId,
                  match: m,
                  clanA,
                  clanB,
                  scheduledStartMs: roundStartMs,
                  createdAtMs: nowMs
                });
                battle = payload.battle;
                battlesMap.set(bId, battle);
                boardsByBattle.set(bId, payload.boards);
                const pMap2 = /* @__PURE__ */ new Map();
                for (const ps of payload.privateScores) pMap2.set(ps.boardNumber, ps);
                privateByBattle.set(bId, pMap2);
                newBattlesToCreate.push(payload);
              }
              const boards = boardsByBattle.get(bId) ?? [];
              const pMap = privateByBattle.get(bId);
              if (battle.status === "lineup") {
                m.status = "lineup";
                const schedMs = getMatchScheduledStartMs(m, tournament) || roundStartMs;
                if (nowMs >= schedMs) {
                  const cReady = boards.length === 5 && boards.every((bd) => Boolean(bd.challengerUserId));
                  const dReady = boards.length === 5 && boards.every((bd) => Boolean(bd.defenderUserId));
                  if (cReady && dReady) {
                    const startedAt = new Date(schedMs).toISOString();
                    const endsAt = new Date(schedMs + BATTLE_ACTIVE_DURATION_MS).toISOString();
                    battle = {
                      ...battle,
                      status: "active",
                      startedAt,
                      endsAt,
                      expiresAt: endsAt
                    };
                    battlesMap.set(bId, battle);
                    updatedBattles.set(bId, {
                      status: "active",
                      startedAt,
                      endsAt,
                      expiresAt: endsAt,
                      updatedAt: FieldValue.serverTimestamp()
                    });
                    m.status = "live";
                    m.endsAt = endsAt;
                  } else {
                    let winnerClanId = "";
                    let forfeitReason = "";
                    if (cReady && !dReady) {
                      winnerClanId = m.clanAId;
                      forfeitReason = `${m.clanBName} nije popunio svih 5 tabli do po\u010Detka runde.`;
                    } else if (!cReady && dReady) {
                      winnerClanId = m.clanBId;
                      forfeitReason = `${m.clanAName} nije popunio svih 5 tabli do po\u010Detka runde.`;
                    } else {
                      winnerClanId = resolveHigherSeedClanId(m);
                      forfeitReason = "Nijedan klan nije popunio svih 5 tabli do po\u010Detka runde \u2014 prolazi bolje rangirani klan.";
                    }
                    const finalizedAt = new Date(nowMs).toISOString();
                    battle = {
                      ...battle,
                      status: "completed",
                      winnerClanId,
                      pointsAwarded: 0,
                      finalizedAt,
                      forfeit: true,
                      forfeitReason
                    };
                    battlesMap.set(bId, battle);
                    updatedBattles.set(bId, {
                      status: "completed",
                      winnerClanId,
                      pointsAwarded: 0,
                      finalizedAt,
                      forfeit: true,
                      forfeitReason,
                      updatedAt: FieldValue.serverTimestamp()
                    });
                    m.status = "completed";
                    m.winnerClanId = winnerClanId;
                    m.forfeit = true;
                    m.forfeitReason = forfeitReason;
                    m.scoreA = 0;
                    m.scoreB = 0;
                  }
                }
              }
              if (battle.status === "active") {
                m.status = "live";
                m.endsAt = battle.endsAt;
                m.scoreA = battle.challengerScore;
                m.scoreB = battle.defenderScore;
                const allResolved = boards.length === 5 && boards.every((bd) => bd.status === "resolved");
                const endsAtMs = getBattleEndsAtMs(battle);
                if (allResolved || nowMs >= endsAtMs + BATTLE_END_GRACE_MS) {
                  const resolvedBoards = boards.map(
                    (bd) => resolveBoardOutcome(bd, battle.isRivalSimulation, pMap?.get(bd.boardNumber))
                  );
                  roundAwardsToWrite.push(
                    ...collectResolvedBoardAwards(battle, boards, resolvedBoards)
                  );
                  const cClan = clansMap.get(battle.challengerClanId);
                  const dClan = clansMap.get(battle.defenderClanId);
                  const summary = computeBattleFinalSummary(
                    battle,
                    resolvedBoards,
                    cClan?.studyYear ?? battle.challengerYear,
                    dClan?.studyYear ?? battle.defenderYear
                  );
                  const isRawDraw = summary.challengerScore === summary.defenderScore && summary.challengerTotalPoints === summary.defenderTotalPoints && summary.challengerTotalTimeMs === summary.defenderTotalTimeMs;
                  const winnerClanId = summary.winnerClanId || resolveHigherSeedClanId(m);
                  const finalizedAt = new Date(nowMs).toISOString();
                  const tiebreakReason = isRawDraw ? "Nere\u0161eno posle 30 min \u2014 prolazi bolje rangirani klan." : void 0;
                  for (let i = 0; i < boards.length; i++) {
                    const prev = boards[i];
                    const next = resolvedBoards.find((rb) => rb.boardNumber === prev.boardNumber);
                    if (next && prev.status !== "resolved") {
                      updatedBoards.push({ battleId: bId, board: next });
                    }
                  }
                  battle = {
                    ...battle,
                    challengerScore: summary.challengerScore,
                    defenderScore: summary.defenderScore,
                    challengerTotalPoints: summary.challengerTotalPoints,
                    defenderTotalPoints: summary.defenderTotalPoints,
                    challengerTotalTimeMs: summary.challengerTotalTimeMs,
                    defenderTotalTimeMs: summary.defenderTotalTimeMs,
                    winnerClanId,
                    pointsAwarded: 0,
                    status: "completed",
                    finalizedAt,
                    ...tiebreakReason ? { tiebreakReason } : {}
                  };
                  battlesMap.set(bId, battle);
                  updatedBattles.set(bId, {
                    ...updatedBattles.get(bId) ?? {},
                    challengerScore: summary.challengerScore,
                    defenderScore: summary.defenderScore,
                    challengerTotalPoints: summary.challengerTotalPoints,
                    defenderTotalPoints: summary.defenderTotalPoints,
                    challengerTotalTimeMs: summary.challengerTotalTimeMs,
                    defenderTotalTimeMs: summary.defenderTotalTimeMs,
                    winnerClanId,
                    pointsAwarded: 0,
                    status: "completed",
                    finalizedAt,
                    ...tiebreakReason ? { tiebreakReason } : {},
                    updatedAt: FieldValue.serverTimestamp()
                  });
                  m.status = "completed";
                  m.scoreA = summary.challengerScore;
                  m.scoreB = summary.defenderScore;
                  m.winnerClanId = winnerClanId;
                  if (isRawDraw) m.tiebreakHigherSeed = true;
                }
              } else if (battle.status === "completed" || battle.status === "expired") {
                const winnerClanId = battle.winnerClanId || resolveHigherSeedClanId(m);
                const wasDraw = battle.status === "expired" || !battle.winnerClanId;
                if (wasDraw) {
                  updatedBattles.set(bId, {
                    status: "completed",
                    winnerClanId,
                    tiebreakReason: "Nere\u0161eno posle 30 min \u2014 prolazi bolje rangirani klan.",
                    updatedAt: FieldValue.serverTimestamp()
                  });
                  m.tiebreakHigherSeed = true;
                }
                m.status = "completed";
                m.scoreA = battle.challengerScore;
                m.scoreB = battle.defenderScore;
                m.winnerClanId = winnerClanId;
                if (battle.forfeit) {
                  m.forfeit = true;
                  m.forfeitReason = battle.forfeitReason;
                }
              }
            }
            propagateBracketSlots(tournament.matches);
          }
          const fin = tournament.matches.find((m) => m.round === "final");
          if (fin && fin.status === "completed" && fin.winnerClanId) {
            tournament.championClanId = fin.winnerClanId;
            const champIsA = fin.clanAId === fin.winnerClanId;
            const champClan = clansMap.get(fin.winnerClanId);
            tournament.championClanName = champClan?.name ?? (champIsA ? fin.clanAName : fin.clanBName);
            const champFacultyId = champClan?.facultyId ?? NOVI_SAD_FACULTIES.find(
              (f) => f.shortName.toLowerCase() === (champIsA ? fin.clanAFaculty : fin.clanBFaculty).toLowerCase()
            )?.id ?? "";
            tournament.championFacultyId = champFacultyId;
            tournament.championCrest = champClan?.crestConfig ?? (champIsA ? fin.clanACrest : fin.clanBCrest);
            const { runnerUpClanId, prizes } = computePlayoffPrizes(tournament.matches);
            if (runnerUpClanId) {
              const runnerClan = clansMap.get(runnerUpClanId);
              tournament.runnerUpClanId = runnerUpClanId;
              tournament.runnerUpClanName = runnerClan?.name ?? (fin.clanAId === runnerUpClanId ? fin.clanAName : fin.clanBName);
            }
            if (!tournament.prizesAwarded) {
              const facultyDeltas = /* @__PURE__ */ new Map();
              for (const prize of prizes) {
                const clan = clansMap.get(prize.clanId);
                if (!clan) continue;
                const nextPoints = clan.points + prize.pointsDelta;
                tx.update(db.collection("clans").doc(clan.id), {
                  points: nextPoints,
                  updatedAt: FieldValue.serverTimestamp()
                });
                facultyDeltas.set(
                  clan.facultyId,
                  (facultyDeltas.get(clan.facultyId) ?? 0) + prize.pointsDelta
                );
              }
              const touchedFaculties = new Set(facultyDeltas.keys());
              if (champFacultyId) touchedFaculties.add(champFacultyId);
              for (const facId of touchedFaculties) {
                const facData = facultiesMap.get(facId);
                const delta = facultyDeltas.get(facId) ?? 0;
                if (facData) {
                  const facUpdates = {
                    totalPoints: (facData.totalPoints ?? 0) + delta
                  };
                  if (facId === champFacultyId) {
                    facUpdates.topClanId = tournament.championClanId;
                    facUpdates.topClanName = tournament.championClanName;
                    facUpdates.currentCrownUntil = schedule.nextLockAtIso;
                  }
                  tx.update(db.collection("faculties").doc(facId), facUpdates);
                } else {
                  const facMeta = NOVI_SAD_FACULTIES.find((f) => f.id === facId);
                  if (!facMeta) continue;
                  tx.set(db.collection("faculties").doc(facId), {
                    id: facMeta.id,
                    name: facMeta.name,
                    shortName: facMeta.shortName,
                    latitude: facMeta.latitude,
                    longitude: facMeta.longitude,
                    address: facMeta.address,
                    totalPoints: delta,
                    ...facId === champFacultyId ? {
                      topClanId: tournament.championClanId,
                      topClanName: tournament.championClanName,
                      currentCrownUntil: schedule.nextLockAtIso
                    } : {}
                  });
                }
              }
              tournament.prizesAwarded = true;
            }
          }
          tournament.status = deriveTournamentStatus(
            tournament.matches,
            tournament.championClanId
          );
          const newlyCreatedIds = /* @__PURE__ */ new Set();
          for (const item of newBattlesToCreate) {
            newlyCreatedIds.add(item.battle.id);
            const patch = updatedBattles.get(item.battle.id);
            const mergedBattle = patch ? { ...item.battle, ...patch } : item.battle;
            const bRef = db.collection("clan_battles").doc(item.battle.id);
            tx.set(bRef, {
              ...mergedBattle,
              createdAt: FieldValue.serverTimestamp(),
              updatedAt: FieldValue.serverTimestamp()
            });
            for (const bd of item.boards) {
              tx.set(bRef.collection("boards").doc(String(bd.boardNumber)), {
                ...bd,
                updatedAt: FieldValue.serverTimestamp()
              });
            }
            for (const ps of item.privateScores) {
              tx.set(bRef.collection("private_scores").doc(String(ps.boardNumber)), {
                ...ps,
                updatedAt: FieldValue.serverTimestamp()
              });
            }
          }
          for (const [bId, patch] of updatedBattles.entries()) {
            if (newlyCreatedIds.has(bId)) continue;
            tx.update(db.collection("clan_battles").doc(bId), patch);
          }
          for (const { battleId: bId, board } of updatedBoards) {
            tx.update(db.collection("clan_battles").doc(bId).collection("boards").doc(String(board.boardNumber)), {
              challengerPoints: board.challengerPoints,
              challengerTimeMs: board.challengerTimeMs,
              defenderPoints: board.defenderPoints,
              defenderTimeMs: board.defenderTimeMs,
              winnerSide: board.winnerSide,
              status: "resolved",
              updatedAt: FieldValue.serverTimestamp()
            });
          }
          writePlayerAwards(tx, roundAwardsToWrite, awardTargets, nowMs);
          const cleanTournament = JSON.parse(JSON.stringify(tournament));
          tx.set(tournamentRef, {
            ...cleanTournament,
            updatedAt: FieldValue.serverTimestamp()
          });
          return cleanTournament;
        });
      };
      if (nowMs >= thisWeek.lockAtMs) {
        const synced = await syncWeekInTx(thisWeek, true);
        return synced ?? buildUpcomingPlayoffShell(thisWeek);
      }
      const prevSynced = await syncWeekInTx(prevWeek, false);
      if (prevSynced && prevSynced.status === "completed") {
        return {
          ...prevSynced,
          nextWeekId: thisWeek.weekId,
          nextLockAt: thisWeek.lockAtIso
        };
      }
      return buildUpcomingPlayoffShell(thisWeek);
    }
  };
}

// server/app.ts
var ROUND_GRACE_MS = 5e3;
var ASOCIJACIJE_MAX_WRONG = 3;
function createRateLimiter(opts) {
  const buckets = /* @__PURE__ */ new Map();
  return (req, res, next) => {
    const key = req.uid || req.ip || "anonymous";
    const current = opts.now();
    const existing = buckets.get(key);
    if (!existing || current >= existing.resetAt) {
      if (buckets.size > 1e4) {
        for (const [k, v] of buckets) {
          if (current >= v.resetAt) buckets.delete(k);
        }
        if (buckets.size > 1e4) buckets.clear();
      }
      buckets.set(key, { count: 1, resetAt: current + opts.windowMs });
      next();
      return;
    }
    if (existing.count >= opts.maxRequests) {
      const retrySec = Math.max(1, Math.ceil((existing.resetAt - current) / 1e3));
      res.setHeader("Retry-After", String(retrySec));
      res.status(429).json({
        error: "Previ\u0161e zahteva ka serveru igre. Sa\u010Dekaj trenutak pa poku\u0161aj ponovo."
      });
      return;
    }
    existing.count += 1;
    next();
  };
}
function sendError(res, err, fallback) {
  if (err instanceof HttpError) {
    if (err.status >= 500) {
      console.error("Server HttpError:", err);
      res.status(err.status).json({
        error: err.status === 503 ? err.message : "Do\u0161lo je do gre\u0161ke na serveru. Poku\u0161aj ponovo."
      });
      return;
    }
    res.status(err.status).json({ error: err.message });
    return;
  }
  const msg = err instanceof Error ? err.message : fallback;
  res.status(400).json({ error: msg || fallback });
}
function computeEffectiveRoundDurationMs(baseDurationMs, battleEndsAtMs, nowMs) {
  if (battleEndsAtMs === void 0) {
    return baseDurationMs;
  }
  const remainingBattleMs = Math.max(1e3, battleEndsAtMs - nowMs);
  const cappedWholeSecMs = Math.floor(remainingBattleMs / 1e3) * 1e3;
  return Math.min(baseDurationMs, Math.max(1e3, cappedWholeSecMs));
}
function clampRemainingSec(session, graceMs, nowMs, fallbackSec) {
  const realEnd = session.expiresAt - graceMs;
  const rem = Math.ceil((realEnd - nowMs) / 1e3);
  if (typeof session.battleEndsAt === "number") {
    const battleRem = Math.floor((session.battleEndsAt - nowMs) / 1e3);
    return Math.max(1, Math.min(fallbackSec, rem, battleRem));
  }
  return Math.max(1, Math.min(fallbackSec, rem));
}
function computeElapsedMs(startedAt, durationMs, nowMs) {
  return Math.min(durationMs, Math.max(250, nowMs - startedAt));
}
function createApiApp(options) {
  const now = options.now ?? (() => Date.now());
  const app = express();
  app.use(express.json({ limit: "100kb" }));
  const requireAuth = async (req, res, next) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      res.status(401).json({ error: "Potrebna je prijava za pristup igri." });
      return;
    }
    const token = authHeader.slice("Bearer ".length).trim();
    try {
      const decoded = await options.auth.verifyIdToken(token);
      req.uid = decoded.uid;
      req.userEmail = decoded.email;
      req.isAdmin = decoded.admin === true;
      next();
    } catch {
      res.status(401).json({ error: "Neva\u017Ee\u0107a ili istekla sesija." });
    }
  };
  const gameRateLimit = createRateLimiter({
    windowMs: options.gameRateLimitWindowMs ?? 6e4,
    maxRequests: options.gameRateLimitMax ?? 60,
    now
  });
  app.use("/api/game", requireAuth, gameRateLimit);
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });
  app.get("/api/catalog", (_req, res) => {
    res.json({
      faculties: NOVI_SAD_FACULTIES,
      departments: NOVI_SAD_DEPARTMENTS
    });
  });
  async function resolveStartContext(body, gameType, uid, nowMs) {
    if (body?.battleId !== void 0 && body?.battleId !== null && body?.battleId !== "") {
      const battleId = typeof body.battleId === "string" ? body.battleId.trim() : "";
      const boardNumber = Number(body.boardNumber);
      if (!battleId || battleId.length > 128 || !Number.isInteger(boardNumber) || boardNumber < 1 || boardNumber > 5) {
        throw new HttpError(400, "Neispravan ID bitke ili broj table.");
      }
      const { seedKey: seedKey2, battleEndsAtMs } = await options.store.getBattleStartEligibility(
        battleId,
        boardNumber,
        gameType,
        uid,
        nowMs
      );
      return {
        mode: "battle",
        battleId,
        boardNumber,
        battleEndsAtMs,
        seedKey: seedKey2,
        generatorSeed: seedKey2
      };
    }
    const seedKey = `practice_${gameType}_${crypto3.randomUUID()}`;
    return {
      mode: "practice",
      seedKey,
      generatorSeed: seedKey
    };
  }
  app.post("/api/clan/join", requireAuth, async (req, res) => {
    const customClanName = typeof req.body?.customClanName === "string" ? req.body.customClanName : void 0;
    const customCrestConfig = req.body?.customCrestConfig && typeof req.body.customCrestConfig === "object" ? req.body.customCrestConfig : void 0;
    try {
      const result = await options.store.joinClan(
        {
          callerUid: req.uid,
          customClanName,
          customCrestConfig
        },
        now()
      );
      res.json(result);
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri u\u010Dlanjenju u klan.");
    }
  });
  app.post("/api/battle/create", requireAuth, async (req, res) => {
    const defenderClanId = typeof req.body?.defenderClanId === "string" ? req.body.defenderClanId.trim() : "";
    if (!defenderClanId) {
      res.status(400).json({ error: "Nedostaje ID protivni\u010Dkog klana." });
      return;
    }
    try {
      const created = await options.store.createBattle(
        {
          callerUid: req.uid,
          defenderClanId
        },
        now()
      );
      res.json(created);
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri kreiranju 5v5 bitke.");
    }
  });
  app.post("/api/battle/claim-board", requireAuth, async (req, res) => {
    const battleId = typeof req.body?.battleId === "string" ? req.body.battleId.trim() : "";
    const boardNumber = Number(req.body?.boardNumber);
    if (!battleId || battleId.length > 128 || !Number.isInteger(boardNumber) || boardNumber < 1 || boardNumber > 5) {
      res.status(400).json({ error: "Neispravan ID bitke ili broj table (1\u20135)." });
      return;
    }
    try {
      const result = await options.store.claimBattleBoard(
        { battleId, boardNumber, callerUid: req.uid },
        now()
      );
      res.json(result);
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri zauzimanju table.");
    }
  });
  app.post("/api/battle/unclaim-board", requireAuth, async (req, res) => {
    const battleId = typeof req.body?.battleId === "string" ? req.body.battleId.trim() : "";
    const boardNumber = Number(req.body?.boardNumber);
    if (!battleId || battleId.length > 128 || !Number.isInteger(boardNumber) || boardNumber < 1 || boardNumber > 5) {
      res.status(400).json({ error: "Neispravan ID bitke ili broj table (1\u20135)." });
      return;
    }
    try {
      const result = await options.store.unclaimBattleBoard(
        { battleId, boardNumber, callerUid: req.uid },
        now()
      );
      res.json(result);
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri odjavi sa table.");
    }
  });
  app.post("/api/battle/finalize", requireAuth, async (req, res) => {
    const battleId = typeof req.body?.battleId === "string" ? req.body.battleId.trim() : "";
    if (!battleId || battleId.length > 128) {
      res.status(400).json({ error: "Nedostaje ID bitke." });
      return;
    }
    try {
      const result = await options.store.finalizeBattle(battleId, now());
      res.json(result);
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri finalizaciji bitke.");
    }
  });
  app.post("/api/battle/submit-board", requireAuth, async (req, res) => {
    const battleId = typeof req.body?.battleId === "string" ? req.body.battleId.trim() : "";
    const boardNumber = Number(req.body?.boardNumber);
    const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : "";
    if (!battleId || !Number.isInteger(boardNumber) || boardNumber < 1 || boardNumber > 5 || !sessionId) {
      res.status(400).json({ error: "Neispravni podaci za upis rezultata table." });
      return;
    }
    try {
      const result = await options.store.settleBattleBoard(
        battleId,
        boardNumber,
        sessionId,
        req.uid,
        now()
      );
      res.json(result);
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri upisu rezultata table.");
    }
  });
  const playoffRateLimit = createRateLimiter({
    windowMs: 6e4,
    maxRequests: 30,
    now
  });
  app.get("/api/playoff/current", playoffRateLimit, async (_req, res) => {
    try {
      const tournament = await options.store.syncCurrentPlayoff(now());
      res.json({ tournament });
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri u\u010Ditavanju Playoff turnira.");
    }
  });
  app.post("/api/playoff/current", playoffRateLimit, async (_req, res) => {
    try {
      const tournament = await options.store.syncCurrentPlayoff(now());
      res.json({ tournament });
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri sinhronizaciji Playoff turnira.");
    }
  });
  app.post("/api/playoff/ensure", requireAuth, async (_req, res) => {
    try {
      const tournament = await options.store.syncCurrentPlayoff(now());
      res.json({ tournament });
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri u\u010Ditavanju Playoff turnira.");
    }
  });
  app.post("/api/playoff/advance", requireAuth, async (req, res) => {
    if (!req.isAdmin) {
      res.status(403).json({
        error: "Samo administrator sa admin claim-om mo\u017Ee pokrenuti slede\u0107u Playoff rundu."
      });
      return;
    }
    try {
      const tournament = await options.store.syncCurrentPlayoff(now());
      res.json({ tournament });
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri osve\u017Eavanju Playoff runde.");
    }
  });
  app.post("/api/game/slagalica/start", async (req, res) => {
    try {
      const nowMs = now();
      const [ctx, content] = await Promise.all([
        resolveStartContext(req.body ?? {}, "slagalica", req.uid, nowMs),
        options.store.getActiveContent(nowMs)
      ]);
      const seed = generateSlagalicaSeed(ctx.generatorSeed, content.extraWords);
      const durationMs = computeEffectiveRoundDurationMs(6e4, ctx.battleEndsAtMs, nowMs);
      const sessionId = generateOpaqueSessionId("slag");
      const sessionDoc = {
        sessionId,
        uid: req.uid,
        mode: ctx.mode,
        gameType: "slagalica",
        seedKey: ctx.seedKey,
        ...ctx.battleId ? {
          battleId: ctx.battleId,
          boardNumber: ctx.boardNumber,
          ...ctx.battleEndsAtMs !== void 0 ? { battleEndsAt: ctx.battleEndsAtMs } : {}
        } : {},
        startedAt: nowMs,
        expiresAt: nowMs + durationMs + ROUND_GRACE_MS,
        durationMs,
        finished: false,
        finalPoints: 0,
        finalTimeMs: 0,
        won: false,
        practiceSettled: false,
        battleSettled: false,
        letters: seed.letters,
        maxTileLength: seed.maxTileLength,
        bestWord: seed.bestWord
      };
      const claim = {
        id: buildClaimId(req.uid, ctx.seedKey),
        uid: req.uid,
        seedKey: ctx.seedKey,
        sessionId,
        startedAt: sessionDoc.startedAt,
        expiresAt: sessionDoc.expiresAt,
        submitted: false
      };
      const active = await options.store.startSession(sessionDoc, claim, nowMs);
      res.json({
        sessionId: active.sessionId,
        letters: active.letters,
        maxTileLength: active.maxTileLength,
        durationSec: clampRemainingSec(active, ROUND_GRACE_MS, nowMs, 60)
      });
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri pokretanju Slagalice.");
    }
  });
  app.post("/api/game/slagalica/submit", async (req, res) => {
    const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : "";
    const word = typeof req.body?.word === "string" ? req.body.word : "";
    if (!sessionId) {
      res.status(400).json({ error: "Nedostaje sessionId." });
      return;
    }
    try {
      const nowMs = now();
      const content = await options.store.getActiveContent(nowMs);
      const payload = await options.store.mutateSession(
        sessionId,
        req.uid,
        { requireOpen: true, checkExpiry: true, markClaimSubmitted: true, settlePractice: true },
        nowMs,
        (session) => {
          if (session.gameType !== "slagalica") {
            throw new HttpError(400, "Neva\u017Ee\u0107a sesija za Slagalicu.");
          }
          const result = validateSlagalicaWord(
            session.letters ?? [],
            word,
            session.maxTileLength ?? 0,
            session.bestWord ?? "",
            content.extraWords
          );
          const timeMs = computeElapsedMs(session.startedAt, session.durationMs, nowMs);
          return {
            patch: {
              finished: true,
              finalPoints: result.points,
              finalTimeMs: timeMs,
              won: result.valid && result.points > 0
            },
            awardPoints: result.points,
            awardWon: result.valid && result.points > 0,
            result: {
              ...result,
              timeMs,
              sessionId: session.sessionId
            }
          };
        }
      );
      res.json(payload);
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri proveri re\u010Di.");
    }
  });
  app.post("/api/game/moj-broj/start", async (req, res) => {
    try {
      const nowMs = now();
      const ctx = await resolveStartContext(req.body ?? {}, "moj_broj", req.uid, nowMs);
      const seed = generateMojBrojSeed(ctx.generatorSeed);
      const durationMs = computeEffectiveRoundDurationMs(6e4, ctx.battleEndsAtMs, nowMs);
      const sessionId = generateOpaqueSessionId("mb");
      const sessionDoc = {
        sessionId,
        uid: req.uid,
        mode: ctx.mode,
        gameType: "moj_broj",
        seedKey: ctx.seedKey,
        ...ctx.battleId ? {
          battleId: ctx.battleId,
          boardNumber: ctx.boardNumber,
          ...ctx.battleEndsAtMs !== void 0 ? { battleEndsAt: ctx.battleEndsAtMs } : {}
        } : {},
        startedAt: nowMs,
        expiresAt: nowMs + durationMs + ROUND_GRACE_MS,
        durationMs,
        finished: false,
        finalPoints: 0,
        finalTimeMs: 0,
        won: false,
        practiceSettled: false,
        battleSettled: false,
        target: seed.target,
        numbers: seed.numbers
      };
      const claim = {
        id: buildClaimId(req.uid, ctx.seedKey),
        uid: req.uid,
        seedKey: ctx.seedKey,
        sessionId,
        startedAt: sessionDoc.startedAt,
        expiresAt: sessionDoc.expiresAt,
        submitted: false
      };
      const active = await options.store.startSession(sessionDoc, claim, nowMs);
      res.json({
        sessionId: active.sessionId,
        target: active.target,
        numbers: active.numbers,
        durationSec: clampRemainingSec(active, ROUND_GRACE_MS, nowMs, 60)
      });
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri pokretanju igre Moj broj.");
    }
  });
  app.post("/api/game/moj-broj/submit", async (req, res) => {
    const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : "";
    const expression = typeof req.body?.expression === "string" ? req.body.expression : "";
    if (!sessionId) {
      res.status(400).json({ error: "Nedostaje sessionId." });
      return;
    }
    try {
      const nowMs = now();
      const payload = await options.store.mutateSession(
        sessionId,
        req.uid,
        { requireOpen: true, checkExpiry: true, markClaimSubmitted: true, settlePractice: true },
        nowMs,
        (session) => {
          if (session.gameType !== "moj_broj") {
            throw new HttpError(400, "Neva\u017Ee\u0107a sesija za Moj broj.");
          }
          const result = evaluateMojBrojExpression(
            expression,
            session.numbers ?? [],
            session.target ?? 0
          );
          const timeMs = computeElapsedMs(session.startedAt, session.durationMs, nowMs);
          return {
            patch: {
              finished: true,
              finalPoints: result.points,
              finalTimeMs: timeMs,
              won: result.points > 0
            },
            awardPoints: result.points,
            awardWon: result.points > 0,
            result: {
              ...result,
              target: session.target,
              timeMs,
              sessionId: session.sessionId
            }
          };
        }
      );
      res.json(payload);
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri proveri izraza.");
    }
  });
  app.post("/api/game/spojnice/start", async (req, res) => {
    try {
      const nowMs = now();
      const [ctx, content] = await Promise.all([
        resolveStartContext(req.body ?? {}, "spojnice", req.uid, nowMs),
        options.store.getActiveContent(nowMs)
      ]);
      const seed = generateSpojniceSeed(ctx.generatorSeed, content.spojniceSets);
      const durationMs = computeEffectiveRoundDurationMs(6e4, ctx.battleEndsAtMs, nowMs);
      const sessionId = generateOpaqueSessionId("spoj");
      const sessionDoc = {
        sessionId,
        uid: req.uid,
        mode: ctx.mode,
        gameType: "spojnice",
        seedKey: ctx.seedKey,
        ...ctx.battleId ? {
          battleId: ctx.battleId,
          boardNumber: ctx.boardNumber,
          ...ctx.battleEndsAtMs !== void 0 ? { battleEndsAt: ctx.battleEndsAtMs } : {}
        } : {},
        startedAt: nowMs,
        expiresAt: nowMs + durationMs + ROUND_GRACE_MS,
        durationMs,
        finished: false,
        finalPoints: 0,
        finalTimeMs: 0,
        won: false,
        practiceSettled: false,
        battleSettled: false,
        setId: seed.setId,
        title: seed.title,
        category: seed.category,
        leftItems: seed.leftItems,
        rightItems: seed.rightItems,
        attempts: [],
        usedRight: [],
        correctCount: 0
      };
      const claim = {
        id: buildClaimId(req.uid, ctx.seedKey),
        uid: req.uid,
        seedKey: ctx.seedKey,
        sessionId,
        startedAt: sessionDoc.startedAt,
        expiresAt: sessionDoc.expiresAt,
        submitted: false
      };
      const active = await options.store.startSession(sessionDoc, claim, nowMs);
      res.json({
        sessionId: active.sessionId,
        title: active.title,
        category: active.category,
        leftItems: active.leftItems,
        rightItems: active.rightItems,
        durationSec: clampRemainingSec(active, ROUND_GRACE_MS, nowMs, 60)
      });
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri pokretanju Spojnica.");
    }
  });
  app.post("/api/game/spojnice/step", async (req, res) => {
    const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : "";
    const leftText = typeof req.body?.leftText === "string" ? req.body.leftText : "";
    const rightText = typeof req.body?.rightText === "string" ? req.body.rightText : "";
    if (!sessionId || !leftText || !rightText) {
      res.status(400).json({ error: "Neispravan par za proveru." });
      return;
    }
    try {
      const nowMs = now();
      const content = await options.store.getActiveContent(nowMs);
      const payload = await options.store.mutateSession(
        sessionId,
        req.uid,
        { requireOpen: true, checkExpiry: true },
        nowMs,
        (session) => {
          if (session.gameType !== "spojnice" || !session.setId) {
            throw new HttpError(400, "Neva\u017Ee\u0107a sesija za Spojnice.");
          }
          const prevAttempts = session.attempts ?? [];
          const prevUsedRight = session.usedRight ?? [];
          if (prevAttempts.some((a) => a.leftText === leftText)) {
            throw new HttpError(400, "Ovaj levi pojam je ve\u0107 poku\u0161an.");
          }
          if (prevUsedRight.includes(rightText)) {
            throw new HttpError(400, "Ovaj desni pojam je ve\u0107 iskori\u0161\u0107en.");
          }
          const stepCheck = checkSpojniceStep(
            session.setId,
            leftText,
            rightText,
            content.spojniceSets
          );
          if (!stepCheck.validLeft || !stepCheck.validRight) {
            throw new HttpError(400, "Pojam ne pripada ovoj rundi.");
          }
          const nextAttempts = [
            ...prevAttempts,
            { leftText, rightText, correct: stepCheck.correct }
          ];
          const nextUsedRight = stepCheck.correct ? [...prevUsedRight, rightText] : prevUsedRight;
          const nextCorrectCount = (session.correctCount ?? 0) + (stepCheck.correct ? 1 : 0);
          return {
            patch: {
              attempts: nextAttempts,
              usedRight: nextUsedRight,
              correctCount: nextCorrectCount
            },
            result: { correct: stepCheck.correct }
          };
        }
      );
      res.json(payload);
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri proveri para.");
    }
  });
  app.post("/api/game/spojnice/finish", async (req, res) => {
    const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : "";
    if (!sessionId) {
      res.status(400).json({ error: "Nedostaje sessionId." });
      return;
    }
    try {
      const nowMs = now();
      const content = await options.store.getActiveContent(nowMs);
      const payload = await options.store.mutateSession(
        sessionId,
        req.uid,
        { requireOpen: true, checkExpiry: true, markClaimSubmitted: true, settlePractice: true },
        nowMs,
        (session) => {
          if (session.gameType !== "spojnice" || !session.setId) {
            throw new HttpError(400, "Neva\u017Ee\u0107a sesija za Spojnice.");
          }
          const graded = gradeSpojniceMatches(
            session.setId,
            session.attempts ?? [],
            content.spojniceSets
          );
          const timeMs = computeElapsedMs(session.startedAt, session.durationMs, nowMs);
          return {
            patch: {
              finished: true,
              finalPoints: graded.points,
              finalTimeMs: timeMs,
              won: graded.points > 0
            },
            awardPoints: graded.points,
            awardWon: graded.points > 0,
            result: {
              points: graded.points,
              correctCount: graded.correctCount,
              results: graded.results,
              allPairs: graded.allPairs,
              timeMs,
              sessionId: session.sessionId
            }
          };
        }
      );
      res.json(payload);
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri zavr\u0161etku Spojnica.");
    }
  });
  app.post("/api/game/skocko/start", async (req, res) => {
    try {
      const nowMs = now();
      const ctx = await resolveStartContext(req.body ?? {}, "skocko", req.uid, nowMs);
      const durationMs = computeEffectiveRoundDurationMs(75e3, ctx.battleEndsAtMs, nowMs);
      const sessionId = generateOpaqueSessionId("sk");
      const secret = createSkockoSecret(ctx.generatorSeed);
      const sessionDoc = {
        sessionId,
        uid: req.uid,
        mode: ctx.mode,
        gameType: "skocko",
        seedKey: ctx.seedKey,
        ...ctx.battleId ? {
          battleId: ctx.battleId,
          boardNumber: ctx.boardNumber,
          ...ctx.battleEndsAtMs !== void 0 ? { battleEndsAt: ctx.battleEndsAtMs } : {}
        } : {},
        startedAt: nowMs,
        expiresAt: nowMs + durationMs + ROUND_GRACE_MS,
        durationMs,
        finished: false,
        finalPoints: 0,
        finalTimeMs: 0,
        won: false,
        practiceSettled: false,
        battleSettled: false,
        secret,
        attemptsUsed: 0,
        guesses: []
      };
      const claim = {
        id: buildClaimId(req.uid, ctx.seedKey),
        uid: req.uid,
        seedKey: ctx.seedKey,
        sessionId,
        startedAt: sessionDoc.startedAt,
        expiresAt: sessionDoc.expiresAt,
        submitted: false
      };
      const active = await options.store.startSession(sessionDoc, claim, nowMs);
      res.json({
        sessionId: active.sessionId,
        symbols: [...SKOCKO_SYMBOLS],
        attemptsUsed: active.attemptsUsed ?? 0,
        durationSec: clampRemainingSec(active, ROUND_GRACE_MS, nowMs, 75)
      });
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri pokretanju Sko\u010Dka.");
    }
  });
  app.post("/api/game/skocko/guess", async (req, res) => {
    const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : "";
    const guess = req.body?.guess;
    if (!sessionId || !Array.isArray(guess)) {
      res.status(400).json({ error: "Neispravan poku\u0161aj za Sko\u010Dka." });
      return;
    }
    try {
      const nowMs = now();
      const payload = await options.store.mutateSession(
        sessionId,
        req.uid,
        { requireOpen: true, checkExpiry: true, markClaimSubmitted: true, settlePractice: true },
        nowMs,
        (session) => {
          if (session.gameType !== "skocko" || !session.secret) {
            throw new HttpError(400, "Neva\u017Ee\u0107a sesija za Sko\u010Dka.");
          }
          const used = session.attemptsUsed ?? 0;
          if (used >= 6) {
            throw new HttpError(400, "Iskori\u0161\u0107eno je svih 6 poku\u0161aja.");
          }
          const attemptNumber = used + 1;
          const { exact, misplaced } = scoreSkockoCombination(session.secret, guess);
          const won = exact === 4;
          const finished = won || attemptNumber >= 6;
          const points = calculateSkockoPoints(won, attemptNumber);
          const timeMs = computeElapsedMs(session.startedAt, session.durationMs, nowMs);
          const nextGuesses = [...session.guesses ?? [], { guess, exact, misplaced }];
          const patch = {
            attemptsUsed: attemptNumber,
            guesses: nextGuesses,
            ...finished ? {
              finished: true,
              finalPoints: points,
              finalTimeMs: timeMs,
              won
            } : {}
          };
          return {
            patch,
            awardPoints: finished ? points : void 0,
            awardWon: won,
            result: {
              exact,
              misplaced,
              attemptNumber,
              won,
              finished,
              points,
              timeMs,
              sessionId: session.sessionId,
              ...finished ? { solution: session.secret } : {}
            }
          };
        }
      );
      res.json(payload);
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri proveri kombinacije.");
    }
  });
  app.post("/api/game/skocko/finish", async (req, res) => {
    const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : "";
    if (!sessionId) {
      res.status(400).json({ error: "Nedostaje sessionId." });
      return;
    }
    try {
      const nowMs = now();
      const payload = await options.store.mutateSession(
        sessionId,
        req.uid,
        { requireOpen: true, checkExpiry: true, markClaimSubmitted: true, settlePractice: true },
        nowMs,
        (session) => {
          if (session.gameType !== "skocko" || !session.secret) {
            throw new HttpError(400, "Neva\u017Ee\u0107a sesija za Sko\u010Dka.");
          }
          const timeMs = computeElapsedMs(session.startedAt, session.durationMs, nowMs);
          return {
            patch: {
              finished: true,
              finalPoints: 0,
              finalTimeMs: timeMs,
              won: false
            },
            awardPoints: 0,
            awardWon: false,
            result: {
              points: 0,
              timeMs,
              won: false,
              finished: true,
              solution: session.secret,
              sessionId: session.sessionId
            }
          };
        }
      );
      res.json(payload);
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri zavr\u0161etku Sko\u010Dka.");
    }
  });
  app.post("/api/game/asocijacije/start", async (req, res) => {
    try {
      const nowMs = now();
      const [ctx, content] = await Promise.all([
        resolveStartContext(req.body ?? {}, "asocijacije", req.uid, nowMs),
        options.store.getActiveContent(nowMs)
      ]);
      const seed = generateAsocijacijeSeed(ctx.generatorSeed, content.asocijacijeSets);
      const durationMs = computeEffectiveRoundDurationMs(9e4, ctx.battleEndsAtMs, nowMs);
      const sessionId = generateOpaqueSessionId("asoc");
      const initialWrong = {
        A: 0,
        B: 0,
        V: 0,
        G: 0,
        FINAL: 0
      };
      const sessionDoc = {
        sessionId,
        uid: req.uid,
        mode: ctx.mode,
        gameType: "asocijacije",
        seedKey: ctx.seedKey,
        ...ctx.battleId ? {
          battleId: ctx.battleId,
          boardNumber: ctx.boardNumber,
          ...ctx.battleEndsAtMs !== void 0 ? { battleEndsAt: ctx.battleEndsAtMs } : {}
        } : {},
        startedAt: nowMs,
        expiresAt: nowMs + durationMs + ROUND_GRACE_MS,
        durationMs,
        finished: false,
        finalPoints: 0,
        finalTimeMs: 0,
        won: false,
        practiceSettled: false,
        battleSettled: false,
        setId: seed.setId,
        title: seed.title,
        openedClues: { A: [], B: [], V: [], G: [] },
        solvedColumns: { A: false, B: false, V: false, G: false },
        wrongGuesses: initialWrong,
        finalSolved: false
      };
      const claim = {
        id: buildClaimId(req.uid, ctx.seedKey),
        uid: req.uid,
        seedKey: ctx.seedKey,
        sessionId,
        startedAt: sessionDoc.startedAt,
        expiresAt: sessionDoc.expiresAt,
        submitted: false
      };
      const active = await options.store.startSession(sessionDoc, claim, nowMs);
      res.json({
        sessionId: active.sessionId,
        title: active.title,
        columnKeys: ["A", "B", "V", "G"],
        maxWrongAttempts: ASOCIJACIJE_MAX_WRONG,
        wrongGuesses: active.wrongGuesses ?? initialWrong,
        durationSec: clampRemainingSec(active, ROUND_GRACE_MS, nowMs, 90)
      });
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri pokretanju Asocijacija.");
    }
  });
  app.post("/api/game/asocijacije/clue", async (req, res) => {
    const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : "";
    const col = req.body?.col;
    const rowIdx = req.body?.rowIdx;
    if (!sessionId || !["A", "B", "V", "G"].includes(col) || typeof rowIdx !== "number" || !Number.isInteger(rowIdx) || rowIdx < 0 || rowIdx > 3) {
      res.status(400).json({ error: "Neispravan zahtev za polje." });
      return;
    }
    const typedCol = col;
    try {
      const nowMs = now();
      const content = await options.store.getActiveContent(nowMs);
      const payload = await options.store.mutateSession(
        sessionId,
        req.uid,
        { requireOpen: true, checkExpiry: true },
        nowMs,
        (session) => {
          if (session.gameType !== "asocijacije" || !session.setId) {
            throw new HttpError(400, "Neva\u017Ee\u0107a sesija za Asocijacije.");
          }
          if (session.finalSolved) {
            throw new HttpError(400, "Kona\u010Dno re\u0161enje je ve\u0107 pogo\u0111eno.");
          }
          if (session.solvedColumns?.[typedCol]) {
            throw new HttpError(400, "Ova kolona je ve\u0107 re\u0161ena.");
          }
          const clue = getAsocijacijeClue(
            session.setId,
            typedCol,
            rowIdx,
            content.asocijacijeSets
          );
          const opened = session.openedClues ?? { A: [], B: [], V: [], G: [] };
          const colList = opened[typedCol] ?? [];
          const nextOpened = colList.includes(rowIdx) ? opened : { ...opened, [typedCol]: [...colList, rowIdx] };
          return {
            patch: { openedClues: nextOpened },
            result: { col: typedCol, rowIdx, clue }
          };
        }
      );
      res.json(payload);
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri otvaranju polja.");
    }
  });
  app.post("/api/game/asocijacije/guess", async (req, res) => {
    const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : "";
    const target = req.body?.target;
    const guess = req.body?.guess;
    if (!sessionId || !["A", "B", "V", "G", "FINAL"].includes(target) || typeof guess !== "string") {
      res.status(400).json({ error: "Neispravan poku\u0161aj." });
      return;
    }
    const typedTarget = target;
    try {
      const nowMs = now();
      const content = await options.store.getActiveContent(nowMs);
      const payload = await options.store.mutateSession(
        sessionId,
        req.uid,
        { requireOpen: true, checkExpiry: true },
        nowMs,
        (session) => {
          if (session.gameType !== "asocijacije" || !session.setId) {
            throw new HttpError(400, "Neva\u017Ee\u0107a sesija za Asocijacije.");
          }
          if (session.finalSolved) {
            throw new HttpError(400, "Kona\u010Dno re\u0161enje je ve\u0107 pogo\u0111eno.");
          }
          if (typedTarget !== "FINAL" && session.solvedColumns?.[typedTarget]) {
            throw new HttpError(400, "Ova kolona je ve\u0107 re\u0161ena.");
          }
          const currentWrongMap = {
            A: session.wrongGuesses?.A ?? 0,
            B: session.wrongGuesses?.B ?? 0,
            V: session.wrongGuesses?.V ?? 0,
            G: session.wrongGuesses?.G ?? 0,
            FINAL: session.wrongGuesses?.FINAL ?? 0
          };
          if (currentWrongMap[typedTarget] >= ASOCIJACIJE_MAX_WRONG) {
            throw new HttpError(
              400,
              `Dostignut je maksimum od ${ASOCIJACIJE_MAX_WRONG} pogre\u0161na poku\u0161aja za ovaj cilj.`
            );
          }
          const check = checkAsocijacijeGuess(
            session.setId,
            typedTarget,
            guess,
            content.asocijacijeSets
          );
          if (!check.correct) {
            const nextWrongCount = currentWrongMap[typedTarget] + 1;
            const nextWrongMap = { ...currentWrongMap, [typedTarget]: nextWrongCount };
            const remainingAttempts2 = Math.max(0, ASOCIJACIJE_MAX_WRONG - nextWrongCount);
            return {
              patch: { wrongGuesses: nextWrongMap },
              result: {
                correct: false,
                remainingAttempts: remainingAttempts2,
                locked: remainingAttempts2 === 0,
                wrongGuesses: nextWrongMap
              }
            };
          }
          const remainingAttempts = Math.max(
            0,
            ASOCIJACIJE_MAX_WRONG - currentWrongMap[typedTarget]
          );
          if (typedTarget === "FINAL") {
            return {
              patch: { finalSolved: true },
              result: {
                correct: true,
                canonicalAnswer: check.canonicalAnswer,
                remainingAttempts,
                locked: false,
                wrongGuesses: currentWrongMap
              }
            };
          }
          const prevSolved = session.solvedColumns ?? { A: false, B: false, V: false, G: false };
          return {
            patch: {
              solvedColumns: { ...prevSolved, [typedTarget]: true }
            },
            result: {
              correct: true,
              canonicalAnswer: check.canonicalAnswer,
              remainingAttempts,
              locked: false,
              wrongGuesses: currentWrongMap
            }
          };
        }
      );
      res.json(payload);
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri proveri odgovora.");
    }
  });
  app.post("/api/game/asocijacije/finish", async (req, res) => {
    const sessionId = typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : "";
    if (!sessionId) {
      res.status(400).json({ error: "Nedostaje sessionId." });
      return;
    }
    try {
      const nowMs = now();
      const content = await options.store.getActiveContent(nowMs);
      const payload = await options.store.mutateSession(
        sessionId,
        req.uid,
        { requireOpen: true, checkExpiry: true, markClaimSubmitted: true, settlePractice: true },
        nowMs,
        (session) => {
          if (session.gameType !== "asocijacije" || !session.setId) {
            throw new HttpError(400, "Neva\u017Ee\u0107a sesija za Asocijacije.");
          }
          const solvedColumns = session.solvedColumns ?? {
            A: false,
            B: false,
            V: false,
            G: false
          };
          const opened = session.openedClues ?? { A: [], B: [], V: [], G: [] };
          const openedCounts = {
            A: opened.A?.length ?? 0,
            B: opened.B?.length ?? 0,
            V: opened.V?.length ?? 0,
            G: opened.G?.length ?? 0
          };
          const finalSolved = Boolean(session.finalSolved);
          const points = calculateAsocijacijePoints(solvedColumns, openedCounts, finalSolved);
          const timeMs = computeElapsedMs(session.startedAt, session.durationMs, nowMs);
          const fullSolution = getAsocijacijeRevealAll(session.setId, content.asocijacijeSets);
          return {
            patch: {
              finished: true,
              finalPoints: points,
              finalTimeMs: timeMs,
              won: finalSolved
            },
            awardPoints: points,
            awardWon: finalSolved || points > 0,
            result: {
              points,
              timeMs,
              fullSolution,
              sessionId: session.sessionId
            }
          };
        }
      );
      res.json(payload);
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri zavr\u0161etku Asocijacija.");
    }
  });
  app.use(
    (err, _req, res, _next) => {
      const status = typeof err === "object" && err !== null && "status" in err && typeof err.status === "number" ? err.status : 500;
      if (status >= 500) {
        console.error("Unhandled server error:", err);
        res.status(status).json({ error: "Do\u0161lo je do gre\u0161ke na serveru. Poku\u0161aj ponovo." });
        return;
      }
      const message = err instanceof Error && err.message ? err.message : "Neo\u010Dekivana gre\u0161ka na serveru.";
      res.status(status).json({ error: message });
    }
  );
  return app;
}

// server/firebaseAdminCore.ts
import {
  applicationDefault,
  cert,
  getApp,
  getApps,
  initializeApp
} from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

// firebase-applet-config.json
var firebase_applet_config_default = {
  projectId: "fakswars-ns",
  appId: "1:809980780235:web:4fad0d610eeca40314454e",
  apiKey: "AIzaSyCNTmpnpfQr5cvJtYCDcfoPy7bSUkCjZ0g",
  authDomain: "fakswars-ns.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-f75ba19a-7826-496e-af38-45db07d72fa2",
  storageBucket: "fakswars-ns.firebasestorage.app",
  messagingSenderId: "809980780235",
  measurementId: "",
  oAuthClientId: "",
  recaptchaSiteKey: ""
};

// server/firebaseAdminCore.ts
var EXPECTED_PROJECT_ID = "fakswars-ns";
if (firebase_applet_config_default.projectId !== EXPECTED_PROJECT_ID) {
  throw new Error(
    `O\u010Dekivani Firebase projectId u firebase-applet-config.json je "${EXPECTED_PROJECT_ID}", a prona\u0111en je "${firebase_applet_config_default.projectId}".`
  );
}
function parseServiceAccountJson(rawInput) {
  let candidate = rawInput.trim();
  if (candidate.startsWith('"') && candidate.endsWith('"') || candidate.startsWith("'") && candidate.endsWith("'")) {
    const inner = candidate.slice(1, -1).trim();
    if (inner.startsWith("{") || inner.startsWith('{\\"')) {
      candidate = inner;
    }
  }
  if (candidate.startsWith("{") === false && candidate.includes("eyJ")) {
    try {
      const decoded = Buffer.from(candidate, "base64").toString("utf8").trim();
      if (decoded.startsWith("{")) {
        candidate = decoded;
      }
    } catch {
    }
  }
  const attempts = [candidate];
  if (candidate.includes('\\"')) {
    attempts.push(candidate.replace(/\\"/g, '"'));
  }
  attempts.push(candidate.replace(/\r\n/g, "\\n").replace(/\n/g, "\\n"));
  for (const attempt of attempts) {
    try {
      const parsed = JSON.parse(attempt);
      if (typeof parsed === "string") {
        const nested = JSON.parse(parsed);
        if (nested && typeof nested === "object") return nested;
      }
      if (parsed && typeof parsed === "object") {
        return parsed;
      }
    } catch {
    }
  }
  throw new Error(
    "FIREBASE_SERVICE_ACCOUNT nije validan JSON. Kopiraj ceo sadr\u017Eaj .json klju\u010Da od { do }."
  );
}
function resolveAdminCredential(env = process.env) {
  const rawJson = env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (rawJson) {
    const parsed = parseServiceAccountJson(rawJson);
    const keyProjectId = parsed.project_id ?? parsed.projectId;
    if (keyProjectId && keyProjectId !== EXPECTED_PROJECT_ID) {
      throw new Error(
        `FIREBASE_SERVICE_ACCOUNT pripada projektu "${keyProjectId}", a o\u010Dekuje se "${EXPECTED_PROJECT_ID}".`
      );
    }
    const clientEmail = (parsed.client_email ?? parsed.clientEmail ?? "").trim();
    const privateKey = (parsed.private_key ?? parsed.privateKey ?? "").replace(/\\n/g, "\n");
    if (!clientEmail || !privateKey) {
      throw new Error(
        "FIREBASE_SERVICE_ACCOUNT nema polja client_email ili private_key. Proveri da li je kopiran ceo JSON klju\u010D."
      );
    }
    const account = {
      projectId: EXPECTED_PROJECT_ID,
      clientEmail,
      privateKey
    };
    return cert(account);
  }
  if (env.VERCEL === "1") {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT nije pode\u0161en u Vercel Environment Variables (ili je potreban Redeploy nakon dodavanja)."
    );
  }
  return applicationDefault();
}
function initFirebaseAdmin(env = process.env) {
  const adminApp = getApps().length ? getApp() : initializeApp({
    credential: resolveAdminCredential(env),
    projectId: EXPECTED_PROJECT_ID
  });
  const adminAuth = getAuth(adminApp);
  const dbId = firebase_applet_config_default.firestoreDatabaseId;
  const adminDb = dbId && dbId !== "(default)" ? getFirestore(adminApp, dbId) : getFirestore(adminApp);
  return { adminApp, adminAuth, adminDb };
}

// server/vercelHandler.ts
var cachedApp = null;
function normalizeVercelApiUrl(rawUrl) {
  const url = new URL(rawUrl || "/api", "http://localhost");
  const vercelPath = url.searchParams.get("__vercel_path");
  if (vercelPath !== null) {
    url.searchParams.delete("__vercel_path");
    const cleanSubpath = vercelPath.replace(/^\/+/, "");
    const qs = url.searchParams.toString();
    return `/api/${cleanSubpath}${qs ? `?${qs}` : ""}`;
  }
  return rawUrl || "/api";
}
function sendNodeJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}
function getApp2() {
  if (cachedApp) return cachedApp;
  getGameHmacSecret();
  const { adminAuth, adminDb } = initFirebaseAdmin();
  cachedApp = createApiApp({
    auth: {
      async verifyIdToken(token) {
        const decoded = await adminAuth.verifyIdToken(token);
        return {
          uid: decoded.uid,
          email: decoded.email,
          admin: decoded.admin === true
        };
      }
    },
    store: createFirestoreStore(adminDb)
  });
  return cachedApp;
}
function buildHealthSnapshot() {
  let ok = true;
  try {
    getGameHmacSecret();
  } catch (err) {
    ok = false;
    console.error("Health check HMAC error:", err);
  }
  try {
    initFirebaseAdmin();
  } catch (err) {
    ok = false;
    console.error("Health check Firebase Admin error:", err);
  }
  return { ok };
}
function handler(req, res) {
  try {
    req.url = normalizeVercelApiUrl(req.url || "/api");
    if (req.method === "GET" && req.url.split("?")[0] === "/api/health") {
      const health = buildHealthSnapshot();
      sendNodeJson(res, health.ok ? 200 : 500, health);
      return;
    }
    if (req.body !== void 0 && !req._body) {
      if (typeof req.body === "string" && req.headers["content-type"]?.includes("application/json")) {
        try {
          req.body = JSON.parse(req.body);
        } catch {
        }
      }
      if (typeof req.body === "object" && req.body !== null) {
        req._body = true;
      }
    }
    const app = getApp2();
    return app(req, res);
  } catch (err) {
    console.error("Vercel handler 500 error:", err);
    sendNodeJson(res, 500, { error: "Do\u0161lo je do gre\u0161ke na serveru. Poku\u0161aj ponovo." });
  }
}
export {
  handler as default,
  normalizeVercelApiUrl
};
