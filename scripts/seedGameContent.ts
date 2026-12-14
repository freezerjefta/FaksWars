import 'dotenv/config';
import { FieldValue } from 'firebase-admin/firestore';
import type { AsocijacijaSetData, SpojniceSetData } from '../shared/types.ts';

const SEED_SPOJNICE_SETS: SpojniceSetData[] = [
  {
    id: 'sp_novi_sad',
    title: 'Novi Sad i okolina',
    category: 'Geografija i grad',
    pairs: [
      { left: 'Petrovaradinska tvrđava', right: 'Sat kula' },
      { left: 'Trg Dositeja Obradovića', right: 'Univerzitetski kampus' },
      { left: 'Najpoznatija gradska plaža', right: 'Štrand' },
      { left: 'Most srušen 1999. sa tri luka', right: 'Žeželjev most' },
      { left: 'Najstarije srpsko pozorište', right: 'SNP' },
      { left: 'Kulturna ustanova iz 1826.', right: 'Matica srpska' },
      { left: 'Nacionalni park južno od grada', right: 'Fruška gora' },
      { left: 'Pešačka ulica u strogom centru', right: 'Zmaj Jovina' },
    ],
  },
  {
    id: 'sp_pisci',
    title: 'Domaća i svetska književnost',
    category: 'Književnost',
    pairs: [
      { left: 'Ivo Andrić', right: 'Na Drini ćuprija' },
      { left: 'Miloš Crnjanski', right: 'Seobe' },
      { left: 'Meša Selimović', right: 'Derviš i smrt' },
      { left: 'Borislav Pekić', right: 'Besnilo' },
      { left: 'Danilo Kiš', right: 'Enciklopedija mrtvih' },
      { left: 'Branko Ćopić', right: 'Orlovi rano lete' },
      { left: 'Fjodor Dostojevski', right: 'Zločin i kazna' },
      { left: 'Mihail Bulgakov', right: 'Majstor i Margarita' },
    ],
  },
  {
    id: 'sp_informatika',
    title: 'Računarstvo i algoritmi',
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
  {
    id: 'sp_hemija',
    title: 'Hemijski elementi i simboli',
    category: 'Prirodne nauke',
    pairs: [
      { left: 'Zlato', right: 'Au' },
      { left: 'Srebro', right: 'Ag' },
      { left: 'Gvožđe', right: 'Fe' },
      { left: 'Natrijum', right: 'Na' },
      { left: 'Kalijum', right: 'K' },
      { left: 'Živa', right: 'Hg' },
      { left: 'Bakar', right: 'Cu' },
      { left: 'Volfram', right: 'W' },
    ],
  },
  {
    id: 'sp_fizika',
    title: 'Fizičke veličine i SI jedinice',
    category: 'Fizika',
    pairs: [
      { left: 'Sila', right: 'Njutn (N)' },
      { left: 'Snaga', right: 'Vat (W)' },
      { left: 'Energija i rad', right: 'Džul (J)' },
      { left: 'Električni napon', right: 'Volt (V)' },
      { left: 'Električni otpor', right: 'Om (Ω)' },
      { left: 'Frekvencija', right: 'Herc (Hz)' },
      { left: 'Pritisak', right: 'Paskal (Pa)' },
      { left: 'Magnetna indukcija', right: 'Tesla (T)' },
    ],
  },
  {
    id: 'sp_glavni_gradovi',
    title: 'Države i glavni gradovi',
    category: 'Geografija',
    pairs: [
      { left: 'Švajcarska', right: 'Bern' },
      { left: 'Australija', right: 'Kanbera' },
      { left: 'Kanada', right: 'Otava' },
      { left: 'Turska', right: 'Ankara' },
      { left: 'Brazil', right: 'Brazilija' },
      { left: 'Portugalija', right: 'Lisabon' },
      { left: 'Norveška', right: 'Oslo' },
      { left: 'Japan', right: 'Tokio' },
    ],
  },
  {
    id: 'sp_medicina',
    title: 'Anatomija i medicina',
    category: 'Medicina',
    pairs: [
      { left: 'Najduža kost u telu', right: 'Femur' },
      { left: 'Organ koji luči insulin', right: 'Pankreas' },
      { left: 'Crvena krvna zrnca', right: 'Eritrociti' },
      { left: 'Bela krvna zrnca', right: 'Leukociti' },
      { left: 'Najveća arterija u telu', right: 'Aorta' },
      { left: 'Ćelije za zgrušavanje krvi', right: 'Trombociti' },
      { left: 'Opna koja obavija pluća', right: 'Pleura' },
      { left: 'Vitamin iz sunčeve svetlosti', right: 'Vitamin D' },
    ],
  },
  {
    id: 'sp_film',
    title: 'Kultni domaći i strani filmovi',
    category: 'Film i kultura',
    pairs: [
      { left: 'Ko to tamo peva', right: 'Slobodan Šijan' },
      { left: 'Maratonci trče počasni krug', right: 'Bora Todorović' },
      { left: 'Lepa sela lepo gore', right: 'Srđan Dragojević' },
      { left: 'Balkanski špijun', right: 'Ilija Čvorović' },
      { left: 'Kum (The Godfather)', right: 'Frensis Ford Kopola' },
      { left: 'Inception', right: 'Kristofer Nolan' },
      { left: 'Parazit (Parasite)', right: 'Bong Džun-ho' },
      { left: 'Petparačke priče', right: 'Kventin Tarantino' },
    ],
  },
  {
    id: 'sp_naucnici',
    title: 'Veliki naučnici i izumi',
    category: 'Istorija nauke',
    pairs: [
      { left: 'Nikola Tesla', right: 'Naizmenična struja' },
      { left: 'Mihajlo Pupin', right: 'Induktivni kalemovi' },
      { left: 'Milutin Milanković', right: 'Teorija ledenih doba' },
      { left: 'Mileva Marić Ajnštajn', right: 'Studirala na Politehnici u Cirihu' },
      { left: 'Marija Kiri', right: 'Radijum i polonijum' },
      { left: 'Alan Tjuring', right: 'Enigma i računarstvo' },
      { left: 'Ada Lavlejs', right: 'Prvi računarski program' },
      { left: 'Tim Berners-Li', right: 'World Wide Web' },
    ],
  },
  {
    id: 'sp_studentski_zivot',
    title: 'Studentski život u Novom Sadu',
    category: 'Kampus',
    pairs: [
      { left: 'Velika studentska menza', right: 'Bulevar cara Lazara' },
      { left: 'Dom kod Spensa', right: 'Veljko Vlahović' },
      { left: 'Najstarija knjižica studenta', right: 'Indeks' },
      { left: 'Provera znanja pre ispita', right: 'Kolokvijum' },
      { left: 'Prva godina studija', right: 'Brucoš' },
      { left: 'Krajnji bodovi za budžet', right: '48 ESPB' },
      { left: 'Zgrada uprave Univerziteta', right: 'Rektorat' },
      { left: 'Gradsko šetalište pored reke', right: 'Kej žrtava racije' },
    ],
  },
];

const SEED_ASOCIJACIJE_SETS: AsocijacijaSetData[] = [
  {
    id: 'asoc_novi_sad',
    title: 'Srpska Atina',
    columns: {
      A: { clues: ['Bulevar', 'Kej', 'Reka', 'Štrand'], answers: ['Dunav', 'reka dunav'] },
      B: { clues: ['Sat', 'Tvrđava', 'Tuneli', 'Exit'], answers: ['Petrovaradin', 'petrovaradinska tvrđava'] },
      V: { clues: ['FTN', 'PMF', 'Rektorat', 'Studentski grad'], answers: ['Kampus', 'univerzitet'] },
      G: { clues: ['Liman', 'Grbavica', 'Detelinara', 'Podbara'], answers: ['Kvart', 'naselje', 'deo grada'] },
    },
    finalAnswers: ['Novi Sad'],
  },
  {
    id: 'asoc_racunar',
    title: 'Digitalna mašina',
    columns: {
      A: { clues: ['Slova', 'Enter', 'Tasteri', 'Mehanička'], answers: ['Tastatura'] },
      B: { clues: ['Piksel', 'Rezolucija', 'Hz', 'Ekran'], answers: ['Monitor', 'displej'] },
      V: { clues: ['RAM', 'Keš', 'Bajt', 'Skladište'], answers: ['Memorija'] },
      G: { clues: ['Jezgro', 'Čip', 'GHz', 'Intel'], answers: ['Procesor', 'cpu'] },
    },
    finalAnswers: ['Računar', 'kompjuter', 'pc'],
  },
  {
    id: 'asoc_vreme',
    title: 'Tik-tak',
    columns: {
      A: { clues: ['Proleće', 'Leto', 'Jesen', 'Zima'], answers: ['Godišnje doba', 'sezona', 'doba'] },
      B: { clues: ['Ponedeljak', 'Petak', 'Subota', 'Nedelja'], answers: ['Dan', 'dani', 'sedmica', 'nedelja'] },
      V: { clues: ['Kazaljka', 'Brojčanik', 'Štoperica', 'Budilnik'], answers: ['Sat', 'časovnik'] },
      G: { clues: ['Januar', 'Mesec', 'Godina', 'Datum'], answers: ['Kalendar'] },
    },
    finalAnswers: ['Vreme'],
  },
  {
    id: 'asoc_ispit',
    title: 'Studentska muka',
    columns: {
      A: { clues: ['Šest', 'Deset', 'Prosek', 'Upis'], answers: ['Ocena'] },
      B: { clues: ['Januar', 'Jun', 'Septembar', 'Oktobar'], answers: ['Ispitni rok', 'rok'] },
      V: { clues: ['Knjižica', 'Potpis', 'Pečat', 'Slika'], answers: ['Indeks'] },
      G: { clues: ['Katedra', 'Amfiteatar', 'Asistent', 'Predavanje'], answers: ['Profesor', 'fakultet'] },
    },
    finalAnswers: ['Ispit'],
  },
  {
    id: 'asoc_svemir',
    title: 'Beskraj iznad nas',
    columns: {
      A: { clues: ['Mars', 'Venera', 'Jupiter', 'Zemlja'], answers: ['Planeta', 'planete'] },
      B: { clues: ['Toplota', 'Svetlost', 'Središte', 'Sjaj'], answers: ['Sunce', 'zvezda'] },
      V: { clues: ['Pomračenje', 'Plima', 'Satelit', 'Apolo'], answers: ['Mesec'] },
      G: { clues: ['Mlečni put', 'Andromeda', 'Spirala', 'Milijarde zvezda'], answers: ['Galaksija'] },
    },
    finalAnswers: ['Svemir', 'kosmos'],
  },
  {
    id: 'asoc_kralj',
    title: 'Šah i presto',
    columns: {
      A: { clues: ['Zlato', 'Dragulji', 'Glava', 'Vladar'], answers: ['Kruna'] },
      B: { clues: ['64 polja', 'Skakač', 'Top', 'Mat'], answers: ['Šah'] },
      V: { clues: ['Rukavica', 'Dvorac', 'Presto', 'Kraljica'], answers: ['Dvor', 'monarhija', 'kraljevstvo'] },
      G: { clues: ['Kraljević', 'Marko', 'Vuk', 'Nemanjić'], answers: ['Princ', 'vitez', 'car'] },
    },
    finalAnswers: ['Kralj'],
  },
  {
    id: 'asoc_voda',
    title: 'Tečnost života',
    columns: {
      A: { clues: ['Oblak', 'Kiša', 'Kap', 'Pljusak'], answers: ['Padavina', 'padavine', 'nevreme'] },
      B: { clues: ['Sava', 'Morava', 'Tisa', 'Korito'], answers: ['Reka'] },
      V: { clues: ['Talas', 'Plaža', 'So', 'Jadran'], answers: ['More'] },
      G: { clues: ['Kocka', 'Zima', 'Sneg', 'Hladnoća'], answers: ['Led'] },
    },
    finalAnswers: ['Voda'],
  },
  {
    id: 'asoc_tesla',
    title: 'Gospodar munja',
    columns: {
      A: { clues: ['Grom', 'Bljesak', 'Oluja', 'Nebo'], answers: ['Munja'] },
      B: { clues: ['Volti', 'Amperi', 'Utičnica', 'Kabl'], answers: ['Struja', 'elektricitet'] },
      V: { clues: ['Smiljan', 'Lika', '1856', 'Njujork'], answers: ['Muzej', 'život', 'biografija'] },
      G: { clues: ['Kalem', 'Transformator', 'Motor', 'Patent'], answers: ['Izum', 'pronalazak'] },
    },
    finalAnswers: ['Nikola Tesla', 'Tesla'],
  },
  {
    id: 'asoc_muzika',
    title: 'Harmonija tonova',
    columns: {
      A: { clues: ['Do', 'Re', 'Mi', 'Violin ključ'], answers: ['Nota', 'note'] },
      B: { clues: ['Žice', 'Trzalica', 'Akustična', 'Rok'], answers: ['Gitara'] },
      V: { clues: ['Dirigent', 'Violine', 'Filharmonija', 'Koncert'], answers: ['Orkestar'] },
      G: { clues: ['Refren', 'Strofa', 'Tekst', 'Mikrofon'], answers: ['Pesma'] },
    },
    finalAnswers: ['Muzika'],
  },
  {
    id: 'asoc_pobeda',
    title: 'Put do trona',
    columns: {
      A: { clues: ['Zlato', 'Srebro', 'Bronza', 'Olimpijada'], answers: ['Medalja'] },
      B: { clues: ['Prvo mesto', 'Lider', 'Trofej', 'Kralj'], answers: ['Šampion', 'prvak'] },
      V: { clues: ['Bodovi', 'Gol', 'Tabela', 'Semafor'], answers: ['Rezultat'] },
      G: { clues: ['Aplauz', 'Radost', 'Podijum', 'Slavlje'], answers: ['Trijumf', 'uspeh'] },
    },
    finalAnswers: ['Pobeda'],
  },
];

async function main() {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT && !process.env.GOOGLE_CLOUD_QUOTA_PROJECT) {
    process.env.GOOGLE_CLOUD_QUOTA_PROJECT = 'fakswars-ns';
  }
  const { adminDb } = await import('../server/firebaseAdmin.ts');

  const batch = adminDb.batch();
  let count = 0;

  for (const s of SEED_SPOJNICE_SETS) {
    const ref = adminDb.collection('game_content').doc(s.id);
    batch.set(
      ref,
      {
        id: s.id,
        type: 'spojnice',
        title: s.title,
        category: s.category,
        pairs: s.pairs,
        active: true,
        createdAt: FieldValue.serverTimestamp(),
        createdBy: 'seed_script',
      },
      { merge: true },
    );
    count++;
  }

  for (const a of SEED_ASOCIJACIJE_SETS) {
    const ref = adminDb.collection('game_content').doc(a.id);
    batch.set(
      ref,
      {
        id: a.id,
        type: 'asocijacije',
        title: a.title,
        columns: a.columns,
        finalAnswers: a.finalAnswers,
        active: true,
        createdAt: FieldValue.serverTimestamp(),
        createdBy: 'seed_script',
      },
      { merge: true },
    );
    count++;
  }

  await batch.commit();
  console.log(`Seeded ${count} game_content documents (${SEED_SPOJNICE_SETS.length} spojnice + ${SEED_ASOCIJACIJE_SETS.length} asocijacije) into Firestore.`);
}

main().catch((err) => {
  console.error('Failed to seed game_content:', err);
  process.exit(1);
});
