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
var belgradeDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Belgrade",
  year: "numeric",
  month: "2-digit",
  day: "2-digit"
});
function getBelgradeDateString(nowMs = Date.now()) {
  return belgradeDateFormatter.format(new Date(nowMs));
}

// server/gameEngine.ts
import crypto from "node:crypto";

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
function buildDictionaryIndex(extraWords = []) {
  const combined = Array.from(
    new Set([...SERBIAN_DICTIONARY_RAW, ...extraWords].map((w) => w.trim().toLowerCase()))
  );
  const entries = combined.map((word) => ({
    word,
    tokens: tokenizeSerbianWord(word),
    ascii: normalizeAsciiSerbian(word)
  })).filter((e) => e.tokens.length >= 3 && e.tokens.length <= 12);
  const wordSet = new Set(entries.map((e) => e.word));
  const asciiMap = /* @__PURE__ */ new Map();
  for (const entry of entries) {
    if (!asciiMap.has(entry.ascii)) {
      asciiMap.set(entry.ascii, entry.word);
    }
  }
  return { entries, wordSet, asciiMap };
}
var BASE_DICT = buildDictionaryIndex();
function getDictIndex(extraWords) {
  if (!extraWords || extraWords.length === 0) return BASE_DICT;
  return buildDictionaryIndex(extraWords);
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
  const dict = getDictIndex(extraWords);
  const rng = createSecretRng(`slagalica:${seedId}`);
  const longWords = dict.entries.filter((e) => e.tokens.length >= 8 && e.tokens.length <= 12);
  const anchor = longWords[Math.floor(rng() * longWords.length)];
  const rack = [...anchor.tokens];
  while (rack.length < 12) {
    const vowelCount = rack.filter((t) => VOWELS.includes(t)).length;
    const pool = vowelCount < 4 ? VOWELS : CONSONANTS;
    rack.push(pool[Math.floor(rng() * pool.length)]);
  }
  const letters = shuffleWithRng(rack, rng);
  let bestWord = anchor.word;
  let maxTileLength = anchor.tokens.length;
  for (const entry of dict.entries) {
    if (entry.tokens.length > maxTileLength && canFormFromRack(entry.tokens, letters)) {
      maxTileLength = entry.tokens.length;
      bestWord = entry.word;
    }
  }
  return {
    letters,
    maxTileLength,
    bestWord
  };
}
function validateSlagalicaWord(letters, submittedWord, maxTileLength, bestWord, extraWords) {
  const dict = getDictIndex(extraWords);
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
  const existsInDict = dict.wordSet.has(clean) || dict.asciiMap.has(normalized);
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
import { FieldValue } from "firebase-admin/firestore";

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
            crestConfig: customCrestConfig ?? DEFAULT_CREST_CONFIG,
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
    async createBattle({ callerUid, defenderClanId, challengerLineup }, nowMs) {
      if (!Array.isArray(challengerLineup) || challengerLineup.length !== 5) {
        throw new HttpError(400, "Postava izaziva\u010Da mora imati ta\u010Dno 5 tabli.");
      }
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
        const uniqueLineupUids = Array.from(new Set(challengerLineup.map((s) => s.uid)));
        const lineupMemberRefs = uniqueLineupUids.map(
          (uid) => challengerClanRef.collection("members").doc(uid)
        );
        const facultyBattlesQuery = db.collection("clan_battles").where("facultyId", "==", caller.facultyId);
        const [
          challengerClanSnap,
          defenderClanSnap,
          callerMemberSnap,
          facBattlesSnap,
          ...lineupMemberSnaps
        ] = await Promise.all([
          tx.get(challengerClanRef),
          tx.get(defenderClanRef),
          tx.get(callerMemberRef),
          tx.get(facultyBattlesQuery),
          ...lineupMemberRefs.map((r) => tx.get(r))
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
        const memberByUid = /* @__PURE__ */ new Map();
        for (const snap of lineupMemberSnaps) {
          if (snap.exists) {
            const data = snap.data();
            memberByUid.set(data.uid, data);
          }
        }
        const verifiedChallengerLineup = challengerLineup.map((slot, idx) => {
          const member = memberByUid.get(slot.uid);
          if (!member) {
            throw new HttpError(400, `Igra\u010D ${slot.username || slot.uid} nije \u010Dlan tvog klana.`);
          }
          return {
            boardNumber: idx + 1,
            uid: member.uid,
            username: member.username
          };
        });
        const cooldownCutoff = nowMs - 48 * 3600 * 1e3;
        const todayBelgrade = getBelgradeDateString(nowMs);
        let rivalBattlesToday = 0;
        for (const docSnap of facBattlesSnap.docs) {
          const b = docSnap.data();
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
        const defenderLineup = isRivalSim ? Array.from({ length: 5 }, (_, idx) => ({
          boardNumber: idx + 1,
          uid: `bot_${defenderClan.id}_${idx + 1}`,
          username: `${defenderClan.name.split(" ")[0]}_${idx + 1}`
        })) : [];
        const participantSet = /* @__PURE__ */ new Set([
          callerUid,
          challengerClan.captainId,
          defenderClan.captainId,
          ...verifiedChallengerLineup.map((s) => s.uid)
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
          challengerLineup: verifiedChallengerLineup,
          defenderLineup,
          status: isRivalSim ? "active" : "pending_accept",
          challengerScore: 0,
          defenderScore: 0,
          winnerClanId: "",
          pointsAwarded: 0,
          isPlayoff: false,
          isRivalSimulation: isRivalSim,
          expiresAt: new Date(nowMs + 24 * 3600 * 1e3).toISOString(),
          createdAtMs: nowMs
        };
        const battleRef = db.collection("clan_battles").doc(battleId);
        tx.set(battleRef, {
          ...battleDoc,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        });
        const boardDocs = generatedBoards.map((gb) => {
          const cSlot = verifiedChallengerLineup[gb.boardNumber - 1];
          const dSlot = defenderLineup[gb.boardNumber - 1];
          let defenderPoints = 0;
          let defenderTimeMs = 0;
          let boardStatus = "pending";
          if (isRivalSim) {
            const sim = computeDeterministicRivalScore(
              battleId,
              gb.boardNumber,
              gb.gameType,
              defenderClan.studyYear
            );
            defenderPoints = sim.points;
            defenderTimeMs = sim.timeMs;
            boardStatus = "defender_done";
          }
          const boardDoc = {
            boardNumber: gb.boardNumber,
            gameType: gb.gameType,
            gameSeed: gb.gameSeed,
            challengerUserId: cSlot.uid,
            challengerUsername: cSlot.username,
            defenderUserId: dSlot?.uid ?? `tbd_${gb.boardNumber}`,
            defenderUsername: dSlot?.username ?? "\u010Ceka se postava",
            challengerPoints: 0,
            challengerTimeMs: 0,
            defenderPoints,
            defenderTimeMs,
            winnerSide: "pending",
            status: boardStatus
          };
          const boardRef = battleRef.collection("boards").doc(String(gb.boardNumber));
          tx.set(boardRef, {
            ...boardDoc,
            updatedAt: FieldValue.serverTimestamp()
          });
          return boardDoc;
        });
        return { battle: battleDoc, boards: boardDocs };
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
      if (battle.status !== "active") {
        throw new HttpError(400, "Bitka trenutno nije aktivna.");
      }
      if (new Date(battle.expiresAt).getTime() <= nowMs) {
        throw new HttpError(400, "Vreme za ovu bitku je isteklo.");
      }
      if (board.gameType !== gameType) {
        throw new HttpError(400, "Tip mini-igre ne odgovara izabranoj tabli.");
      }
      const isChallenger = board.challengerUserId === uid && user.clanId === battle.challengerClanId && (board.status === "pending" || board.status === "defender_done");
      const isDefender = board.defenderUserId === uid && user.clanId === battle.defenderClanId && (board.status === "pending" || board.status === "challenger_done");
      if (!isChallenger && !isDefender) {
        throw new HttpError(403, "Nisi dodeljen ovoj tabli ili je tvoja strana ve\u0107 odigrala.");
      }
      return { seedKey: `${battleId}_b${boardNumber}` };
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
        if (opts.checkExpiry && nowMs > session.expiresAt) {
          throw new HttpError(400, "Vreme za ovu rundu je isteklo.");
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
    async simulateRivalBoards(battleId, callerUid, _nowMs) {
      const battleRef = db.collection("clan_battles").doc(battleId);
      return db.runTransaction(async (tx) => {
        const battleSnap = await tx.get(battleRef);
        if (!battleSnap.exists) {
          throw new HttpError(404, "Bitka nije prona\u0111ena.");
        }
        const battle = battleSnap.data();
        if (!battle.isRivalSimulation) {
          throw new HttpError(400, "Ova bitka nije simulacija rivala.");
        }
        if (battle.challengerCaptainId !== callerUid && !battle.participantUids.includes(callerUid)) {
          throw new HttpError(403, "Nema\u0161 dozvolu za pokretanje ove bitke.");
        }
        const defenderClanRef = db.collection("clans").doc(battle.defenderClanId);
        const boardRefs = [1, 2, 3, 4, 5].map(
          (n) => battleRef.collection("boards").doc(String(n))
        );
        const [defenderClanSnap, ...boardSnaps] = await Promise.all([
          tx.get(defenderClanRef),
          ...boardRefs.map((r) => tx.get(r))
        ]);
        if (!defenderClanSnap.exists) {
          throw new HttpError(404, "Protivni\u010Dki klan nije prona\u0111en.");
        }
        const defenderClan = defenderClanSnap.data();
        if (!defenderClan.isStarterRival) {
          throw new HttpError(400, "Samo starter rivali mogu biti simulirani.");
        }
        const updatedBoards = [];
        for (let i = 0; i < boardSnaps.length; i++) {
          const bSnap = boardSnaps[i];
          if (!bSnap.exists) continue;
          const board = bSnap.data();
          if (board.status !== "pending") continue;
          const sim = computeDeterministicRivalScore(
            battleId,
            board.boardNumber,
            board.gameType,
            defenderClan.studyYear
          );
          tx.update(boardRefs[i], {
            defenderPoints: sim.points,
            defenderTimeMs: sim.timeMs,
            status: "defender_done",
            updatedAt: FieldValue.serverTimestamp()
          });
          updatedBoards.push(board.boardNumber);
        }
        return { updatedBoards };
      });
    },
    async acceptBattle(battleId, callerUid, defenderLineup, _nowMs) {
      if (!Array.isArray(defenderLineup) || defenderLineup.length !== 5) {
        throw new HttpError(400, "Postava mora imati ta\u010Dno 5 tabli.");
      }
      const battleRef = db.collection("clan_battles").doc(battleId);
      const callerRef = db.collection("users_public").doc(callerUid);
      return db.runTransaction(async (tx) => {
        const [battleSnap, callerSnap] = await Promise.all([
          tx.get(battleRef),
          tx.get(callerRef)
        ]);
        if (!battleSnap.exists) throw new HttpError(404, "Bitka nije prona\u0111ena.");
        if (!callerSnap.exists) throw new HttpError(403, "Profil nije prona\u0111en.");
        const battle = battleSnap.data();
        const caller = callerSnap.data();
        if (battle.status !== "pending_accept") {
          throw new HttpError(400, "Izazov je ve\u0107 prihva\u0107en ili zavr\u0161en.");
        }
        if (caller.clanId !== battle.defenderClanId) {
          throw new HttpError(403, "Samo \u010Dlan branila\u010Dkog klana mo\u017Ee prihvatiti izazov.");
        }
        const boardRefs = [1, 2, 3, 4, 5].map(
          (n) => battleRef.collection("boards").doc(String(n))
        );
        const memberRefs = defenderLineup.map(
          (slot) => db.collection("clans").doc(battle.defenderClanId).collection("members").doc(slot.uid)
        );
        const [boardSnaps, memberSnaps] = await Promise.all([
          Promise.all(boardRefs.map((r) => tx.get(r))),
          Promise.all(memberRefs.map((r) => tx.get(r)))
        ]);
        const verifiedLineup = defenderLineup.map((slot, idx) => {
          const mSnap = memberSnaps[idx];
          if (!mSnap.exists) {
            throw new HttpError(400, `Igra\u010D ${slot.username} nije \u010Dlan branila\u010Dkog klana.`);
          }
          const mData = mSnap.data();
          return {
            boardNumber: idx + 1,
            uid: mData.uid,
            username: mData.username
          };
        });
        const mergedParticipants = Array.from(
          /* @__PURE__ */ new Set([...battle.participantUids, ...verifiedLineup.map((s) => s.uid)])
        ).slice(0, 12);
        tx.update(battleRef, {
          defenderLineup: verifiedLineup,
          participantUids: mergedParticipants,
          status: "active",
          updatedAt: FieldValue.serverTimestamp()
        });
        for (let i = 0; i < boardSnaps.length; i++) {
          if (!boardSnaps[i].exists) continue;
          const slot = verifiedLineup[i];
          tx.update(boardRefs[i], {
            defenderUserId: slot.uid,
            defenderUsername: slot.username,
            updatedAt: FieldValue.serverTimestamp()
          });
        }
        return {
          ...battle,
          defenderLineup: verifiedLineup,
          participantUids: mergedParticipants,
          status: "active"
        };
      });
    },
    async settleBattleBoard(battleId, boardNumber, sessionId, callerUid, nowMs) {
      const sessionRef = db.collection("game_sessions").doc(sessionId);
      const battleRef = db.collection("clan_battles").doc(battleId);
      const userRef = db.collection("users_public").doc(callerUid);
      return db.runTransaction(async (tx) => {
        const boardRefs = [1, 2, 3, 4, 5].map(
          (n) => battleRef.collection("boards").doc(String(n))
        );
        const [sessionSnap, battleSnap, userSnap, ...boardSnaps] = await Promise.all([
          tx.get(sessionRef),
          tx.get(battleRef),
          tx.get(userRef),
          ...boardRefs.map((r) => tx.get(r))
        ]);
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
        if (battle.status === "completed" || battle.status === "expired") {
          throw new HttpError(400, "Bitka je ve\u0107 zavr\u0161ena ili istekla.");
        }
        if (battle.status !== "active") {
          throw new HttpError(400, "Bitka jo\u0161 nije aktivirana.");
        }
        if (new Date(battle.expiresAt).getTime() <= nowMs) {
          throw new HttpError(400, "Rok bitke je istekao.");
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
        const points = session.finalPoints;
        const timeMs = session.finalTimeMs;
        const nextChallengerPts = side === "challenger" ? points : targetBoard.challengerPoints;
        const nextChallengerTime = side === "challenger" ? timeMs : targetBoard.challengerTimeMs;
        const nextDefenderPts = side === "defender" ? points : targetBoard.defenderPoints;
        const nextDefenderTime = side === "defender" ? timeMs : targetBoard.defenderTimeMs;
        const bothDone = side === "challenger" && (targetBoard.status === "defender_done" || battle.isRivalSimulation) || side === "defender" && targetBoard.status === "challenger_done";
        let winnerSide = "pending";
        let nextBoardStatus = side === "challenger" ? "challenger_done" : "defender_done";
        if (bothDone) {
          nextBoardStatus = "resolved";
          if (nextChallengerPts > nextDefenderPts) {
            winnerSide = "challenger";
          } else if (nextDefenderPts > nextChallengerPts) {
            winnerSide = "defender";
          } else {
            winnerSide = nextChallengerTime <= nextDefenderTime ? "challenger" : "defender";
          }
        }
        const updatedBoard = {
          ...targetBoard,
          challengerPoints: nextChallengerPts,
          challengerTimeMs: nextChallengerTime,
          defenderPoints: nextDefenderPts,
          defenderTimeMs: nextDefenderTime,
          winnerSide,
          status: nextBoardStatus
        };
        let cScore = 0;
        let dScore = 0;
        for (let i = 0; i < boardSnaps.length; i++) {
          const b = i === targetIdx ? updatedBoard : boardSnaps[i].data();
          if (b.winnerSide === "challenger") cScore++;
          if (b.winnerSide === "defender") dScore++;
        }
        let battleStatus = battle.status;
        let winnerClanId = battle.winnerClanId;
        let pointsAwarded = battle.pointsAwarded;
        tx.update(boardRefs[targetIdx], {
          challengerPoints: nextChallengerPts,
          challengerTimeMs: nextChallengerTime,
          defenderPoints: nextDefenderPts,
          defenderTimeMs: nextDefenderTime,
          winnerSide,
          status: nextBoardStatus,
          updatedAt: FieldValue.serverTimestamp()
        });
        if (cScore >= 3 || dScore >= 3) {
          battleStatus = "completed";
          const challengerWon = cScore >= 3;
          winnerClanId = challengerWon ? battle.challengerClanId : battle.defenderClanId;
          const cClan = cClanSnap.exists ? cClanSnap.data() : null;
          const dClan = dClanSnap.exists ? dClanSnap.data() : null;
          const winnerYear = challengerWon ? cClan?.studyYear ?? battle.challengerYear : dClan?.studyYear ?? battle.defenderYear;
          const loserYear = challengerWon ? dClan?.studyYear ?? battle.defenderYear : cClan?.studyYear ?? battle.challengerYear;
          pointsAwarded = calculateBattlePoints(winnerYear, loserYear);
          tx.update(battleRef, {
            challengerScore: cScore,
            defenderScore: dScore,
            winnerClanId,
            pointsAwarded,
            status: "completed",
            updatedAt: FieldValue.serverTimestamp()
          });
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
            const nextFacPoints = Math.max(0, (facData.totalPoints ?? 0) + pointsAwarded - actualLoss);
            tx.update(facultyRef, {
              totalPoints: nextFacPoints
            });
          }
        } else {
          tx.update(battleRef, {
            challengerScore: cScore,
            defenderScore: dScore,
            updatedAt: FieldValue.serverTimestamp()
          });
        }
        const wonBoard = nextBoardStatus === "resolved" ? winnerSide === side : void 0;
        const nextProg = computeNextUserProgress(
          user,
          {
            addXp: 25 + points,
            gameType: targetBoard.gameType,
            score: points,
            won: wonBoard
          },
          nowMs
        );
        tx.update(sessionRef, { battleSettled: true });
        tx.update(userRef, {
          ...nextProg,
          updatedAt: FieldValue.serverTimestamp()
        });
        if (memberSnap.exists) {
          tx.update(memberRef, { level: nextProg.level });
        }
        return {
          battle: {
            ...battle,
            challengerScore: cScore,
            defenderScore: dScore,
            winnerClanId,
            pointsAwarded,
            status: battleStatus
          },
          board: updatedBoard,
          wonBoard,
          points,
          timeMs
        };
      });
    },
    async ensurePlayoffTournament() {
      const tournamentId = "faks_rat_current";
      const ref = db.collection("playoff_tournaments").doc(tournamentId);
      const snap = await ref.get();
      if (snap.exists) {
        return snap.data();
      }
      const clansSnap = await db.collection("clans").orderBy("points", "desc").limit(120).get();
      const clans = clansSnap.docs.map((d) => d.data()).filter((c) => !c.isStarterRival);
      const topByFaculty = [];
      for (const fac of NOVI_SAD_FACULTIES) {
        const facClans = clans.filter((c) => c.facultyId === fac.id).sort((a, b) => b.points - a.points);
        if (facClans[0]) topByFaculty.push(facClans[0]);
      }
      topByFaculty.sort((a, b) => b.points - a.points);
      const seeds = topByFaculty.slice(0, 8);
      const qfPairs = [
        [0, 7, "QF 1"],
        [3, 4, "QF 2"],
        [1, 6, "QF 3"],
        [2, 5, "QF 4"]
      ];
      const matches = qfPairs.map(([iA, iB, label], idx) => {
        const a = seeds[iA];
        const b = seeds[iB];
        return {
          matchId: `qf_${idx + 1}`,
          round: "quarterfinal",
          windowLabel: "Subota 12:00 \u2013 14:30",
          slotLabel: label,
          clanAId: a?.id ?? `seed_${iA}`,
          clanAName: a?.name ?? "TBD",
          clanAFaculty: a?.facultyId?.toUpperCase() ?? "NS",
          clanBId: b?.id ?? `seed_${iB}`,
          clanBName: b?.name ?? "TBD",
          clanBFaculty: b?.facultyId?.toUpperCase() ?? "NS",
          scoreA: 0,
          scoreB: 0,
          winnerClanId: "",
          status: "scheduled"
        };
      });
      matches.push(
        {
          matchId: "sf_1",
          round: "semifinal",
          windowLabel: "Subota 15:30 \u2013 18:00",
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
          status: "scheduled"
        },
        {
          matchId: "sf_2",
          round: "semifinal",
          windowLabel: "Subota 15:30 \u2013 18:00",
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
          status: "scheduled"
        },
        {
          matchId: "final_1",
          round: "final",
          windowLabel: "Subota 19:30 \u2013 22:00",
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
          status: "scheduled"
        }
      );
      const initial = {
        id: tournamentId,
        weekLabel: "Subotnji Faks Rat \u2014 Sezona Novi Sad",
        status: "quarterfinals",
        championClanId: "",
        championClanName: "",
        championFacultyId: "",
        matches
      };
      await ref.set({ ...initial, updatedAt: FieldValue.serverTimestamp() });
      return initial;
    },
    async advancePlayoff(nowMs) {
      const tournamentId = "faks_rat_current";
      const ref = db.collection("playoff_tournaments").doc(tournamentId);
      const clansSnap = await db.collection("clans").orderBy("points", "desc").limit(120).get();
      const clans = clansSnap.docs.map((d) => d.data());
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) {
          throw new HttpError(404, "Playoff turnir nije prona\u0111en.");
        }
        const tournament = snap.data();
        if (tournament.status === "completed") {
          throw new HttpError(400, "Playoff turnir je ve\u0107 zavr\u0161en.");
        }
        const nextMatches = tournament.matches.map((m) => ({ ...m }));
        let nextStatus = tournament.status;
        let championClanId = tournament.championClanId;
        let championClanName = tournament.championClanName;
        let championFacultyId = tournament.championFacultyId;
        const pickWinner = (m) => {
          const cA = clans.find((c) => c.id === m.clanAId);
          const cB = clans.find((c) => c.id === m.clanBId);
          const wA = (cA?.points ?? 300) + Math.random() * 140;
          const wB = (cB?.points ?? 300) + Math.random() * 140;
          const aWins = wA >= wB;
          m.scoreA = aWins ? 3 : Math.random() > 0.5 ? 2 : 1;
          m.scoreB = aWins ? Math.random() > 0.5 ? 2 : 1 : 3;
          m.winnerClanId = aWins ? m.clanAId : m.clanBId;
          m.status = "completed";
          return aWins ? { id: m.clanAId, name: m.clanAName, fac: m.clanAFaculty } : { id: m.clanBId, name: m.clanBName, fac: m.clanBFaculty };
        };
        const qfs = nextMatches.filter((m) => m.round === "quarterfinal");
        const sfs = nextMatches.filter((m) => m.round === "semifinal");
        const fin = nextMatches.find((m) => m.round === "final");
        if (qfs.some((m) => m.status !== "completed")) {
          const winners = qfs.map(
            (m) => m.status === "completed" ? {
              id: m.winnerClanId,
              name: m.winnerClanId === m.clanAId ? m.clanAName : m.clanBName,
              fac: m.winnerClanId === m.clanAId ? m.clanAFaculty : m.clanBFaculty
            } : pickWinner(m)
          );
          if (sfs[0]) {
            sfs[0].clanAId = winners[0].id;
            sfs[0].clanAName = winners[0].name;
            sfs[0].clanAFaculty = winners[0].fac;
            sfs[0].clanBId = winners[1].id;
            sfs[0].clanBName = winners[1].name;
            sfs[0].clanBFaculty = winners[1].fac;
            sfs[0].status = "live";
          }
          if (sfs[1]) {
            sfs[1].clanAId = winners[2].id;
            sfs[1].clanAName = winners[2].name;
            sfs[1].clanAFaculty = winners[2].fac;
            sfs[1].clanBId = winners[3].id;
            sfs[1].clanBName = winners[3].name;
            sfs[1].clanBFaculty = winners[3].fac;
            sfs[1].status = "live";
          }
          nextStatus = "semifinals";
        } else if (sfs.some((m) => m.status !== "completed")) {
          const winners = sfs.map(
            (m) => m.status === "completed" ? {
              id: m.winnerClanId,
              name: m.winnerClanId === m.clanAId ? m.clanAName : m.clanBName,
              fac: m.winnerClanId === m.clanAId ? m.clanAFaculty : m.clanBFaculty
            } : pickWinner(m)
          );
          if (fin) {
            fin.clanAId = winners[0].id;
            fin.clanAName = winners[0].name;
            fin.clanAFaculty = winners[0].fac;
            fin.clanBId = winners[1].id;
            fin.clanBName = winners[1].name;
            fin.clanBFaculty = winners[1].fac;
            fin.status = "live";
          }
          nextStatus = "finals";
        } else if (fin && fin.status !== "completed") {
          const champ = pickWinner(fin);
          championClanId = champ.id;
          championClanName = champ.name;
          championFacultyId = champ.fac.toLowerCase();
          nextStatus = "completed";
          const facMatch = NOVI_SAD_FACULTIES.find(
            (f) => f.id === championFacultyId || f.shortName.toLowerCase() === champ.fac.toLowerCase()
          );
          if (facMatch) {
            championFacultyId = facMatch.id;
            const facRef = db.collection("faculties").doc(facMatch.id);
            const facSnap = await tx.get(facRef);
            if (facSnap.exists) {
              tx.update(facRef, {
                topClanId: champ.id,
                topClanName: champ.name,
                currentCrownUntil: new Date(nowMs + 7 * 864e5).toISOString()
              });
            }
          }
        }
        const updated = {
          ...tournament,
          status: nextStatus,
          championClanId,
          championClanName,
          championFacultyId,
          matches: nextMatches
        };
        tx.update(ref, {
          status: nextStatus,
          championClanId,
          championClanName,
          championFacultyId,
          matches: nextMatches,
          updatedAt: FieldValue.serverTimestamp()
        });
        return updated;
      });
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
    res.status(err.status).json({ error: err.message });
    return;
  }
  const msg = err instanceof Error ? err.message : fallback;
  res.status(400).json({ error: msg || fallback });
}
function clampRemainingSec(expiresAt, graceMs, nowMs, fallbackSec) {
  const realEnd = expiresAt - graceMs;
  const rem = Math.ceil((realEnd - nowMs) / 1e3);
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
      const { seedKey: seedKey2 } = await options.store.getBattleStartEligibility(
        battleId,
        boardNumber,
        gameType,
        uid,
        nowMs
      );
      return { mode: "battle", battleId, boardNumber, seedKey: seedKey2, generatorSeed: seedKey2 };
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
    const challengerLineup = req.body?.challengerLineup;
    if (!defenderClanId || !Array.isArray(challengerLineup) || challengerLineup.length !== 5) {
      res.status(400).json({ error: "Nedostaje protivni\u010Dki klan ili neispravna postava od 5 tabli." });
      return;
    }
    try {
      const created = await options.store.createBattle(
        {
          callerUid: req.uid,
          defenderClanId,
          challengerLineup
        },
        now()
      );
      res.json(created);
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri kreiranju 5v5 bitke.");
    }
  });
  app.post("/api/battle/simulate-rival-board", requireAuth, async (req, res) => {
    const battleId = typeof req.body?.battleId === "string" ? req.body.battleId.trim() : "";
    if (!battleId) {
      res.status(400).json({ error: "Nedostaje ID bitke." });
      return;
    }
    try {
      const result = await options.store.simulateRivalBoards(battleId, req.uid, now());
      res.json(result);
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri simulaciji rivalskih tabli.");
    }
  });
  app.post("/api/battle/accept", requireAuth, async (req, res) => {
    const battleId = typeof req.body?.battleId === "string" ? req.body.battleId.trim() : "";
    const defenderLineup = req.body?.defenderLineup;
    if (!battleId || !Array.isArray(defenderLineup) || defenderLineup.length !== 5) {
      res.status(400).json({ error: "Nedostaje ID bitke ili neispravna postava." });
      return;
    }
    try {
      const battle = await options.store.acceptBattle(battleId, req.uid, defenderLineup, now());
      res.json({ ok: true, battle });
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri prihvatanju izazova.");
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
  app.post("/api/playoff/ensure", requireAuth, async (_req, res) => {
    try {
      const tournament = await options.store.ensurePlayoffTournament();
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
      const tournament = await options.store.advancePlayoff(now());
      res.json({ tournament });
    } catch (err) {
      sendError(res, err, "Gre\u0161ka pri odigravanju Playoff runde.");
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
      const durationMs = 6e4;
      const sessionId = generateOpaqueSessionId("slag");
      const sessionDoc = {
        sessionId,
        uid: req.uid,
        mode: ctx.mode,
        gameType: "slagalica",
        seedKey: ctx.seedKey,
        ...ctx.battleId ? { battleId: ctx.battleId, boardNumber: ctx.boardNumber } : {},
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
        durationSec: clampRemainingSec(active.expiresAt, ROUND_GRACE_MS, nowMs, 60)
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
      const durationMs = 6e4;
      const sessionId = generateOpaqueSessionId("mb");
      const sessionDoc = {
        sessionId,
        uid: req.uid,
        mode: ctx.mode,
        gameType: "moj_broj",
        seedKey: ctx.seedKey,
        ...ctx.battleId ? { battleId: ctx.battleId, boardNumber: ctx.boardNumber } : {},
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
        durationSec: clampRemainingSec(active.expiresAt, ROUND_GRACE_MS, nowMs, 60)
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
      const durationMs = 6e4;
      const sessionId = generateOpaqueSessionId("spoj");
      const sessionDoc = {
        sessionId,
        uid: req.uid,
        mode: ctx.mode,
        gameType: "spojnice",
        seedKey: ctx.seedKey,
        ...ctx.battleId ? { battleId: ctx.battleId, boardNumber: ctx.boardNumber } : {},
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
        durationSec: clampRemainingSec(active.expiresAt, ROUND_GRACE_MS, nowMs, 60)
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
      const durationMs = 75e3;
      const sessionId = generateOpaqueSessionId("sk");
      const secret = createSkockoSecret(ctx.generatorSeed);
      const sessionDoc = {
        sessionId,
        uid: req.uid,
        mode: ctx.mode,
        gameType: "skocko",
        seedKey: ctx.seedKey,
        ...ctx.battleId ? { battleId: ctx.battleId, boardNumber: ctx.boardNumber } : {},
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
        durationSec: clampRemainingSec(active.expiresAt, ROUND_GRACE_MS, nowMs, 75)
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
      const durationMs = 9e4;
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
        ...ctx.battleId ? { battleId: ctx.battleId, boardNumber: ctx.boardNumber } : {},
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
        durationSec: clampRemainingSec(active.expiresAt, ROUND_GRACE_MS, nowMs, 90)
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
  let hmacError = null;
  let firebaseError = null;
  try {
    getGameHmacSecret();
  } catch (err) {
    hmacError = err instanceof Error ? err.message : "HMAC error";
  }
  try {
    initFirebaseAdmin();
  } catch (err) {
    firebaseError = err instanceof Error ? err.message : "Firebase Admin error";
  }
  return {
    ok: !hmacError && !firebaseError,
    vercel: process.env.VERCEL === "1",
    hasHmacSecret: Boolean(process.env.GAME_HMAC_SECRET?.trim()),
    hasServiceAccount: Boolean(process.env.FIREBASE_SERVICE_ACCOUNT?.trim()),
    hmacError,
    firebaseError
  };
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
    const message = err instanceof Error ? err.message : "Gre\u0161ka pri inicijalizaciji servera.";
    sendNodeJson(res, 500, { error: message });
  }
}
export {
  handler as default,
  normalizeVercelApiUrl
};
