import type { AsocijacijaColumnData, AsocijacijaSetData, SpojniceSetData } from '../shared/types.ts';

export type SpojniceSet = SpojniceSetData;
export type AsocijacijaColumn = AsocijacijaColumnData;
export type AsocijacijaSet = AsocijacijaSetData;

// Osnovni fond srpskih reči za Slagalicu (dodatne reči se čuvaju u Firestore game_content)
export const SERBIAN_DICTIONARY_RAW: string[] = [
  // 8-12 slova (odlične za generisanje tabli)
  'programiranje', 'univerzitet', 'informacija', 'tehnologija', 'arhitektura', 'elektronika',
  'matematika', 'komunikacija', 'organizacija', 'disciplina', 'laboratorija', 'filozofija',
  'psihologija', 'ekonomija', 'strategija', 'republika', 'revolucija', 'generacija',
  'katastrofa', 'inspiracija', 'temperatura', 'kancelarija', 'biblioteka', 'enciklopedija',
  'astronomija', 'biologija', 'geografija', 'istorija', 'literatura', 'metodologija',
  'predavanje', 'stipendija', 'diplomiranje', 'takmičenje', 'pobednik', 'šampionat',
  'kapitenstvo', 'savezništvo', 'prijateljstvo', 'novosađanin', 'petrovaradin', 'vojvodina',
  'elektrotehnika', 'mehatronika', 'automatika', 'statistika', 'verovatnoća', 'algoritam',
  'kriptografija', 'konstrukcija', 'produkcija', 'aplikacija', 'platforma', 'konferencija',
  'prezentacija', 'registracija', 'verifikacija', 'simulacija', 'animacija', 'navigacija',
  'reputacija', 'motivacija', 'dominacija', 'kombinacija', 'asocijacija', 'slagalica',
  'spojnica', 'tastatura', 'monitor', 'procesor', 'memorija', 'terminal', 'server',
  'kolokvijum', 'semestar', 'profesor', 'asistent', 'studentkinja', 'brucošijada',
  'menadžment', 'marketing', 'finansije', 'bankarstvo', 'investicija', 'osiguranje',
  'medicina', 'anatomija', 'farmacija', 'stomatologija', 'hirurgija', 'terapija',
  'fiziologija', 'neurologija', 'kardiologija', 'imunitet', 'dijagnoza', 'prevencija',
  'advokatura', 'pravosuđe', 'zakonodavac', 'ustavnost', 'parlament', 'diplomatija',
  'poljoprivreda', 'agronomija', 'veterina', 'ekologija', 'botanika', 'šumarstvo',
  'pozorište', 'kinematograf', 'kompozicija', 'simfonija', 'skulptura', 'slikarstvo',
  'atletika', 'gimnastika', 'košarka', 'odbojka', 'rukomet', 'vaterpolo', 'plivanje',
  // 5-7 slova
  'student', 'fakultet', 'kampus', 'liman', 'dunav', 'mostovi', 'tvrđava', 'bulevar',
  'knjiga', 'sveska', 'olovka', 'tablica', 'zadatak', 'rešenje', 'pitanje', 'odgovor',
  'znanje', 'učenje', 'nauka', 'ispit', 'ocena', 'indeks', 'diploma', 'katedra',
  'dekanat', 'amfiteatar', 'čitaonica', 'studentski', 'domovi', 'menza', 'kafić',
  'ekipa', 'timovi', 'klanovi', 'borba', 'bitka', 'pobeda', 'poraz', 'poeni',
  'kruna', 'grbovi', 'štitovi', 'mačevi', 'vukovi', 'sokolovi', 'zmajevi', 'feniks',
  'slovo', 'reči', 'brojevi', 'cifra', 'zbir', 'razlika', 'proizvod', 'količnik',
  'simbol', 'zvezda', 'kocka', 'krug', 'kvadrat', 'trougao', 'linija', 'tačka',
  'vreme', 'sekunda', 'minuta', 'satnica', 'kalendar', 'subota', 'nedelja', 'petak',
  'jutro', 'podne', 'veče', 'ponoć', 'svetlo', 'senka', 'vatra', 'voda', 'zemlja',
  'vazduh', 'vetar', 'oblak', 'kiša', 'sunce', 'mesec', 'planeta', 'galaksija',
  'čovek', 'ljudi', 'narod', 'grad', 'selo', 'ulica', 'trg', 'park', 'reka',
  'ostrvo', 'planina', 'ravnica', 'šuma', 'polje', 'jezero', 'more', 'okean',
  'srce', 'mozak', 'ruka', 'noga', 'oko', 'uho', 'glas', 'misao', 'ideja',
  'snaga', 'brzina', 'veština', 'pamet', 'logika', 'taktika', 'plan', 'cilj',
  'uspeh', 'nagrada', 'medalja', 'pehar', 'titula', 'prvak', 'finale', 'turnir',
  'tabela', 'rang', 'lista', 'profil', 'avatar', 'okvir', 'boja', 'šara', 'tekst',
  'mreža', 'signal', 'kodovi', 'podaci', 'baza', 'sistem', 'modul', 'ekran',
  'zvuk', 'muzika', 'pesma', 'ritam', 'scena', 'film', 'gluma', 'roman', 'drama',
  'slika', 'boje', 'forma', 'stil', 'dizajn', 'crtež', 'model', 'skica', 'karta',
  'vozilo', 'autobus', 'bicikl', 'voz', 'brod', 'avion', 'raketa', 'motor',
  'hrana', 'hleb', 'voda', 'kafa', 'čaj', 'jabuka', 'grožđe', 'med', 'mleko',
  'zlatan', 'srebrn', 'čeličan', 'brz', 'jak', 'mudar', 'hrabar', 'tačan', 'novi',
  'stari', 'veliki', 'mali', 'dug', 'kratak', 'visok', 'nizak', 'čist', 'jasan',
  // 3-4 slova
  'faks', 'klan', 'broj', 'reč', 'grad', 'park', 'most', 'keja', 'špic', 'krug',
  'tim', 'meč', 'gol', 'bod', 'set', 'red', 'niz', 'kod', 'bit', 'bajt', 'čip',
  'rad', 'mir', 'rat', 'sila', 'moć', 'čast', 'slava', 'trud', 'put', 'trag',
  'dan', 'noć', 'san', 'vid', 'sluh', 'um', 'duh', 'lik', 'ime', 'glas', 'ton',
  'akt', 'član', 'sud', 'prav', 'zakon', 'tekst', 'znak', 'šifra', 'ključ',
  'sto', 'dva', 'tri', 'pet', 'šest', 'osam', 'nula', 'plus', 'puta',
  'lov', 'skok', 'trka', 'sprint', 'šah', 'mat', 'kviz', 'igra', 'potez',
  'sova', 'vuk', 'lav', 'orao', 'ris', 'zmaj', 'jež', 'konj', 'pas', 'mačka',
  'list', 'cvet', 'plod', 'klas', 'žito', 'soja', 'kukuruz', 'vinograd',
  'džep', 'džak', 'njiva', 'ljulj', 'šuma', 'čelo', 'ćup', 'đak', 'žar',
  'čovečanstvo', 'džemper', 'knjižara', 'ljubav', 'njen', 'njega', 'ključar',
];

// Minimalni test primeri — produkcijski setovi se učitavaju isključivo sa servera iz Firestore kolekcije `game_content`.
export const SPOJNICE_TEST_FIXTURES: SpojniceSet[] = [
  {
    id: 'sp_test_ns',
    title: 'Novi Sad (Primer)',
    category: 'Geografija i grad',
    pairs: [
      { left: 'Petrovaradinska tvrđava', right: 'Sat kula' },
      { left: 'Trg Dositeja Obradovića', right: 'Univerzitetski kampus' },
      { left: 'Najpoznatija gradska plaža', right: 'Štrand' },
      { left: 'Most sa tri luka', right: 'Žeželjev most' },
      { left: 'Najstarije srpsko pozorište', right: 'SNP' },
      { left: 'Kulturna ustanova iz 1826.', right: 'Matica srpska' },
      { left: 'Nacionalni park južno od grada', right: 'Fruška gora' },
      { left: 'Pešačka ulica u centru', right: 'Zmaj Jovina' },
    ],
  },
  {
    id: 'sp_test_algo',
    title: 'Informatika (Primer)',
    category: 'Informatika',
    pairs: [
      { left: 'Brzo sortiranje u proseku', right: 'O(n log n)' },
      { left: 'LIFO struktura podataka', right: 'Stek (Stack)' },
      { left: 'FIFO struktura podataka', right: 'Red (Queue)' },
      { left: 'Protokol za web stranice', right: 'HTTPS' },
      { left: 'Relaciona baza podataka', right: 'PostgreSQL' },
      { left: 'Tvorac jezika C', right: 'Denis Riči' },
      { left: 'Prevodilac visokog koda', right: 'Kompajler' },
      { left: 'Binarna pretraga složenost', right: 'O(log n)' },
    ],
  },
];

export const ASOCIJACIJE_TEST_FIXTURES: AsocijacijaSet[] = [
  {
    id: 'asoc_test_ns',
    title: 'Srpska Atina (Primer)',
    columns: {
      A: { clues: ['Bulevar', 'Kej', 'Reka', 'Štrand'], answers: ['Dunav', 'reka dunav'] },
      B: { clues: ['Sat', 'Tvrđava', 'Tuneli', 'Exit'], answers: ['Petrovaradin', 'petrovaradinska tvrđava'] },
      V: { clues: ['FTN', 'PMF', 'Rektorat', 'Studentski grad'], answers: ['Kampus', 'univerzitet'] },
      G: { clues: ['Liman', 'Grbavica', 'Detelinara', 'Podbara'], answers: ['Kvart', 'naselje', 'deo grada'] },
    },
    finalAnswers: ['Novi Sad'],
  },
  {
    id: 'asoc_test_pc',
    title: 'Digitalna mašina (Primer)',
    columns: {
      A: { clues: ['Slova', 'Enter', 'Tasteri', 'Mehanička'], answers: ['Tastatura'] },
      B: { clues: ['Piksel', 'Rezolucija', 'Hz', 'Ekran'], answers: ['Monitor', 'displej'] },
      V: { clues: ['RAM', 'Keš', 'Bajt', 'Skladište'], answers: ['Memorija'] },
      G: { clues: ['Jezgro', 'Čip', 'GHz', 'Intel'], answers: ['Procesor', 'cpu'] },
    },
    finalAnswers: ['Računar', 'kompjuter', 'pc'],
  },
];

export const SPOJNICE_SETS = SPOJNICE_TEST_FIXTURES;
export const ASOCIJACIJE_SETS = ASOCIJACIJE_TEST_FIXTURES;
