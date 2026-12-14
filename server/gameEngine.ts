import crypto from 'node:crypto';
import zlib from 'node:zlib';
import type { MiniGameType, StudyYear } from '../shared/types.ts';
import {
  ASOCIJACIJE_TEST_FIXTURES,
  type AsocijacijaSet,
  SERBIAN_DICTIONARY_RAW,
  SPOJNICE_TEST_FIXTURES,
  type SpojniceSet,
} from './serbianData.ts';
import { SERBIAN_DICT_GZ_BASE64 } from './serbianDictionaryData.ts';

let ephemeralDevSecret: string | null = null;

export function getGameHmacSecret(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.GAME_HMAC_SECRET?.trim() ?? '';
  if (configured.length >= 16) {
    return configured;
  }
  if (env.NODE_ENV === 'production') {
    throw new Error(
      'GAME_HMAC_SECRET mora biti podešen (najmanje 16 karaktera) kada je NODE_ENV=production.',
    );
  }
  if (!ephemeralDevSecret) {
    ephemeralDevSecret = crypto.randomBytes(32).toString('hex');
  }
  return ephemeralDevSecret;
}

export function hmacSeedDigest(input: string): Buffer {
  return crypto.createHmac('sha256', getGameHmacSecret()).update(input).digest();
}

export function hmacSeedHex(input: string): string {
  return hmacSeedDigest(input).toString('hex');
}

export function generateOpaqueSessionId(prefix: string): string {
  const raw = crypto.randomBytes(16).toString('hex');
  const mac = hmacSeedHex(`${prefix}:${raw}`).slice(0, 12);
  return `${prefix}_${raw}_${mac}`;
}

// ---------------------------------------------------------------------------
// Serbian Latin Tokenization (supports digraphs lj, nj, dž + č, ć, š, đ, ž)
// ---------------------------------------------------------------------------
export function tokenizeSerbianWord(raw: string): string[] {
  const lower = raw.trim().toLowerCase();
  const tokens: string[] = [];
  let i = 0;
  while (i < lower.length) {
    const two = lower.slice(i, i + 2);
    if (two === 'lj' || two === 'nj' || two === 'dž') {
      tokens.push(two);
      i += 2;
    } else {
      const ch = lower[i];
      if (/[a-zčćšđž]/.test(ch)) {
        tokens.push(ch);
      } else {
        return []; // Invalid character
      }
      i += 1;
    }
  }
  return tokens;
}

export function normalizeAsciiSerbian(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/č/g, 'c')
    .replace(/ć/g, 'c')
    .replace(/š/g, 's')
    .replace(/đ/g, 'dj')
    .replace(/ž/g, 'z');
}

const SERBIAN_TOKENS = [
  'a', 'b', 'c', 'č', 'ć', 'd', 'dž', 'đ', 'e', 'f',
  'g', 'h', 'i', 'j', 'k', 'l', 'lj', 'm', 'n', 'nj',
  'o', 'p', 'r', 's', 'š', 't', 'u', 'v', 'z', 'ž',
] as const;

const TOKEN_BIT_INDEX = new Map<string, number>(
  SERBIAN_TOKENS.map((t, idx) => [t, idx]),
);

function computeTokensMask(tokens: string[]): number {
  let mask = 0;
  for (const t of tokens) {
    const bit = TOKEN_BIT_INDEX.get(t);
    if (bit !== undefined) {
      mask |= 1 << bit;
    }
  }
  return mask >>> 0;
}

interface BaseDictIndex {
  words: string[];
  masks: Uint32Array;
  lengths: Uint8Array;
  wordSet: Set<string>;
  asciiSet: Set<string>;
  anchors: Array<{ word: string; tokens: string[] }>;
}

let cachedBaseDict: BaseDictIndex | null = null;

function getBaseDict(): BaseDictIndex {
  if (cachedBaseDict) return cachedBaseDict;

  const unpacked = zlib
    .gunzipSync(Buffer.from(SERBIAN_DICT_GZ_BASE64, 'base64'))
    .toString('utf8')
    .split('\n');

  const combinedSet = new Set<string>(unpacked);
  for (const w of SERBIAN_DICTIONARY_RAW) {
    const clean = w.trim().toLowerCase();
    if (clean) combinedSet.add(clean);
  }

  const words = Array.from(combinedSet);
  const masks = new Uint32Array(words.length);
  const lengths = new Uint8Array(words.length);
  const asciiSet = new Set<string>();

  for (let idx = 0; idx < words.length; idx++) {
    const word = words[idx];
    asciiSet.add(normalizeAsciiSerbian(word));
    let mask = 0;
    let len = 0;
    for (let i = 0; i < word.length; ) {
      const two = word.slice(i, i + 2);
      if (two === 'lj' || two === 'nj' || two === 'dž') {
        const bit = TOKEN_BIT_INDEX.get(two);
        if (bit !== undefined) mask |= 1 << bit;
        len++;
        i += 2;
      } else {
        const bit = TOKEN_BIT_INDEX.get(word[i]);
        if (bit !== undefined) mask |= 1 << bit;
        len++;
        i++;
      }
    }
    masks[idx] = mask >>> 0;
    lengths[idx] = len;
  }

  const anchors = Array.from(
    new Set(SERBIAN_DICTIONARY_RAW.map((w) => w.trim().toLowerCase())),
  )
    .map((word) => ({ word, tokens: tokenizeSerbianWord(word) }))
    .filter((e) => e.tokens.length >= 8 && e.tokens.length <= 12);

  cachedBaseDict = {
    words,
    masks,
    lengths,
    wordSet: combinedSet,
    asciiSet,
    anchors,
  };
  return cachedBaseDict;
}

// Deterministic PRNG seeded by secret HMAC-SHA256 hex
function mulberry32(seedHex: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedHex.length; i++) {
    h ^= seedHex.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createSecretRng(purposeAndSeed: string): () => number {
  return mulberry32(hmacSeedHex(purposeAndSeed));
}

function shuffleWithRng<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function canFormFromRack(wordTokens: string[], rack: string[]): boolean {
  if (wordTokens.length === 0 || wordTokens.length > rack.length) return false;
  const counts = new Map<string, number>();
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

// ---------------------------------------------------------------------------
// 1. SLAGALICA (Najduža reč)
// ---------------------------------------------------------------------------
const VOWELS = ['a', 'e', 'i', 'o', 'u'];
const CONSONANTS = ['r', 's', 't', 'n', 'k', 'l', 'm', 'p', 'v', 'd', 'j', 'b', 'g', 'z', 'č', 'š', 'lj', 'nj'];

export function generateSlagalicaSeed(seedId: string, extraWords?: string[]) {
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
      if (
        tokens.length >= 3 &&
        tokens.length <= 12 &&
        tokens.length > maxTileLength &&
        canFormFromRack(tokens, letters)
      ) {
        maxTileLength = tokens.length;
        bestWord = word;
        if (maxTileLength === 12) break;
      }
    }
  }

  return {
    letters,
    maxTileLength,
    bestWord,
  };
}

export function validateSlagalicaWord(
  letters: string[],
  submittedWord: string,
  maxTileLength: number,
  bestWord: string,
  extraWords?: string[],
) {
  const dict = getBaseDict();
  const clean = submittedWord.trim().toLowerCase();
  const tokens = tokenizeSerbianWord(clean);

  if (tokens.length < 3) {
    return {
      valid: false,
      points: 0,
      reason: 'Reč mora imati najmanje 3 slova.',
      bestWord,
    };
  }

  if (!canFormFromRack(tokens, letters)) {
    return {
      valid: false,
      points: 0,
      reason: 'Reč koristi slova koja nisu u ponuđenom nizu.',
      bestWord,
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
      reason: 'Reč nije pronađena u rečniku srpskog jezika.',
      bestWord,
    };
  }

  const basePoints = tokens.length * 2;
  const maxBonus = tokens.length >= maxTileLength ? 10 : 0;
  return {
    valid: true,
    points: basePoints + maxBonus,
    letterCount: tokens.length,
    maxBonus,
    bestWord,
  };
}

// ---------------------------------------------------------------------------
// 2. MOJ BROJ (Safe Math Parser — NO eval())
// ---------------------------------------------------------------------------
const MEDIUM_NUMBERS = [10, 15, 20];
const LARGE_NUMBERS = [25, 50, 75, 100];

export function generateMojBrojSeed(seedId: string) {
  const rng = createSecretRng(`moj_broj:${seedId}`);
  const singles = Array.from({ length: 4 }, () => Math.floor(rng() * 9) + 1);
  const medium = MEDIUM_NUMBERS[Math.floor(rng() * MEDIUM_NUMBERS.length)];
  const large = LARGE_NUMBERS[Math.floor(rng() * LARGE_NUMBERS.length)];
  const numbers = [...singles, medium, large];

  let target = Math.floor(rng() * 899) + 100;
  for (let attempt = 0; attempt < 25; attempt++) {
    const picked = shuffleWithRng(numbers, rng);
    const candidate =
      picked[5] * (picked[0] + picked[1]) + (picked[2] * picked[3] - picked[4]);
    if (candidate >= 100 && candidate <= 999) {
      target = candidate;
      break;
    }
  }

  return {
    target,
    numbers,
  };
}

type Token =
  | { type: 'num'; value: number }
  | { type: 'op'; value: '+' | '-' | '*' | '/' }
  | { type: 'lparen' }
  | { type: 'rparen' };

function tokenizeMath(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch >= '0' && ch <= '9') {
      let numStr = '';
      while (i < expr.length && expr[i] >= '0' && expr[i] <= '9') {
        numStr += expr[i];
        i++;
      }
      tokens.push({ type: 'num', value: Number(numStr) });
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }
    throw new Error(`Nedozvoljen karakter u izrazu: "${ch}"`);
  }
  return tokens;
}

export function evaluateMojBrojExpression(
  expression: string,
  allowedNumbers: number[],
  target: number,
): {
  valid: boolean;
  result?: number;
  diff?: number;
  points: number;
  reason?: string;
} {
  const trimmed = expression.trim();
  if (!trimmed) {
    return { valid: false, points: 0, reason: 'Nije unet izraz.' };
  }
  if (trimmed.length > 80) {
    return { valid: false, points: 0, reason: 'Izraz je predugačak.' };
  }

  let tokens: Token[];
  try {
    tokens = tokenizeMath(trimmed);
  } catch (err) {
    return {
      valid: false,
      points: 0,
      reason: err instanceof Error ? err.message : 'Neispravan izraz.',
    };
  }

  const available = new Map<number, number>();
  for (const n of allowedNumbers) {
    available.set(n, (available.get(n) ?? 0) + 1);
  }
  let usedCount = 0;
  for (const tok of tokens) {
    if (tok.type === 'num') {
      const rem = available.get(tok.value) ?? 0;
      if (rem <= 0) {
        return {
          valid: false,
          points: 0,
          reason: `Broj ${tok.value} nije dostupan ili je iskorišćen više puta.`,
        };
      }
      available.set(tok.value, rem - 1);
      usedCount++;
    }
  }
  if (usedCount === 0) {
    return { valid: false, points: 0, reason: 'Izraz mora sadržati bar jedan ponuđeni broj.' };
  }

  let pos = 0;
  function peek(): Token | undefined {
    return tokens[pos];
  }
  function consume(): Token {
    return tokens[pos++];
  }

  function parseExpression(): number {
    let left = parseTerm();
    while (true) {
      const t = peek();
      if (t && t.type === 'op' && (t.value === '+' || t.value === '-')) {
        consume();
        const right = parseTerm();
        left = t.value === '+' ? left + right : left - right;
        if (!Number.isSafeInteger(left)) {
          throw new Error('Međurezultat prelazi dozvoljeni opseg.');
        }
      } else {
        break;
      }
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseFactor();
    while (true) {
      const t = peek();
      if (t && t.type === 'op' && (t.value === '*' || t.value === '/')) {
        consume();
        const right = parseFactor();
        if (t.value === '*') {
          left = left * right;
        } else {
          if (right === 0) {
            throw new Error('Deljenje nulom nije dozvoljeno.');
          }
          if (left % right !== 0) {
            throw new Error('Razlomci u međurezultatima nisu dozvoljeni.');
          }
          left = left / right;
        }
        if (!Number.isSafeInteger(left)) {
          throw new Error('Međurezultat prelazi dozvoljeni opseg.');
        }
      } else {
        break;
      }
    }
    return left;
  }

  function parseFactor(): number {
    const t = peek();
    if (!t) throw new Error('Neočekivan kraj izraza.');
    if (t.type === 'num') {
      consume();
      return t.value;
    }
    if (t.type === 'lparen') {
      consume();
      const val = parseExpression();
      const closing = peek();
      if (!closing || closing.type !== 'rparen') {
        throw new Error('Nedostaje zatvorena zagrada.');
      }
      consume();
      return val;
    }
    throw new Error('Neispravna sintaksa izraza (npr. dva operatora zaredom).');
  }

  let computed: number;
  try {
    computed = parseExpression();
    if (pos !== tokens.length) {
      throw new Error('Višak karaktera u izrazu.');
    }
  } catch (err) {
    return {
      valid: false,
      points: 0,
      reason: err instanceof Error ? err.message : 'Neispravan izraz.',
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
    points,
  };
}

// ---------------------------------------------------------------------------
// 3. SPOJNICE
// ---------------------------------------------------------------------------
export function generateSpojniceSeed(
  seedId: string,
  sets: SpojniceSet[] = SPOJNICE_TEST_FIXTURES,
) {
  const pool = sets.length > 0 ? sets : SPOJNICE_TEST_FIXTURES;
  const rng = createSecretRng(`spojnice:${seedId}`);
  const set = pool[Math.floor(rng() * pool.length)];
  const leftItems = set.pairs.map((p) => p.left);
  const rightItems = shuffleWithRng(
    set.pairs.map((p) => p.right),
    rng,
  );
  return {
    setId: set.id,
    title: set.title,
    category: set.category,
    leftItems,
    rightItems,
  };
}

export function checkSpojniceStep(
  setId: string,
  leftText: string,
  rightText: string,
  sets: SpojniceSet[] = SPOJNICE_TEST_FIXTURES,
): {
  validLeft: boolean;
  validRight: boolean;
  correct: boolean;
} {
  const set = sets.find((s) => s.id === setId) ?? SPOJNICE_TEST_FIXTURES.find((s) => s.id === setId);
  if (!set) {
    throw new Error('Nepoznata Spojnica.');
  }
  const pair = set.pairs.find((p) => p.left === leftText);
  const validRight = set.pairs.some((p) => p.right === rightText);
  return {
    validLeft: Boolean(pair),
    validRight,
    correct: Boolean(pair && validRight && pair.right === rightText),
  };
}

export function gradeSpojniceMatches(
  setId: string,
  attempts: Array<{ leftText: string; rightText: string }>,
  sets: SpojniceSet[] = SPOJNICE_TEST_FIXTURES,
) {
  const set = sets.find((s) => s.id === setId) ?? SPOJNICE_TEST_FIXTURES.find((s) => s.id === setId);
  if (!set) {
    return { points: 0, correctCount: 0, results: [], allPairs: [] };
  }
  const pairMap = new Map(set.pairs.map((p) => [p.left, p.right]));
  const seenLeft = new Set<string>();
  const results = [];
  let correctCount = 0;

  for (const att of attempts.slice(0, 8)) {
    if (seenLeft.has(att.leftText)) continue;
    seenLeft.add(att.leftText);
    const expectedRight = pairMap.get(att.leftText);
    const isCorrect = expectedRight !== undefined && expectedRight === att.rightText;
    if (isCorrect) correctCount++;
    results.push({
      leftText: att.leftText,
      rightText: att.rightText,
      expectedRight: expectedRight ?? '',
      correct: isCorrect,
    });
  }

  return {
    points: correctCount * 4,
    correctCount,
    results,
    allPairs: set.pairs,
  };
}

// ---------------------------------------------------------------------------
// 4. SKOČKO (Server-held secret & attempt state — never sent to client)
// ---------------------------------------------------------------------------
export const SKOCKO_SYMBOLS = ['skocko', 'tref', 'pik', 'herc', 'karo', 'zvezda'] as const;
export type SkockoSymbol = (typeof SKOCKO_SYMBOLS)[number];

export function createSkockoSecret(seedId: string): SkockoSymbol[] {
  const rng = createSecretRng(`skocko:${seedId}`);
  return Array.from(
    { length: 4 },
    () => SKOCKO_SYMBOLS[Math.floor(rng() * SKOCKO_SYMBOLS.length)],
  );
}

export function scoreSkockoCombination(
  secret: SkockoSymbol[],
  guess: SkockoSymbol[],
): { exact: number; misplaced: number } {
  if (!Array.isArray(guess) || guess.length !== 4) {
    throw new Error('Kombinacija mora imati tačno 4 simbola.');
  }
  for (const s of guess) {
    if (!SKOCKO_SYMBOLS.includes(s)) {
      throw new Error('Nepoznat simbol u kombinaciji.');
    }
  }

  let exact = 0;
  const secretRem: (SkockoSymbol | null)[] = [...secret];
  const guessRem: (SkockoSymbol | null)[] = [...guess];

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

export function calculateSkockoPoints(won: boolean, attemptNumber: number): number {
  if (!won) return 0;
  if (attemptNumber <= 2) return 30;
  if (attemptNumber === 3) return 25;
  if (attemptNumber === 4) return 20;
  if (attemptNumber === 5) return 15;
  return 10;
}

// ---------------------------------------------------------------------------
// 5. ASOCIJACIJE
// ---------------------------------------------------------------------------
function normalizeGuess(text: string): string {
  return normalizeAsciiSerbian(text).replace(/[^a-z0-9]/g, '');
}

export function generateAsocijacijeSeed(
  seedId: string,
  sets: AsocijacijaSet[] = ASOCIJACIJE_TEST_FIXTURES,
) {
  const pool = sets.length > 0 ? sets : ASOCIJACIJE_TEST_FIXTURES;
  const rng = createSecretRng(`asocijacije:${seedId}`);
  const set = pool[Math.floor(rng() * pool.length)];
  return {
    setId: set.id,
    title: set.title,
    columnKeys: ['A', 'B', 'V', 'G'] as const,
  };
}

export function getAsocijacijeClue(
  setId: string,
  col: 'A' | 'B' | 'V' | 'G',
  rowIdx: number,
  sets: AsocijacijaSet[] = ASOCIJACIJE_TEST_FIXTURES,
) {
  const set = sets.find((s) => s.id === setId) ?? ASOCIJACIJE_TEST_FIXTURES.find((s) => s.id === setId);
  if (!set) throw new Error('Nepoznata Asocijacija.');
  if (!Number.isInteger(rowIdx) || rowIdx < 0 || rowIdx > 3) {
    throw new Error('Nevažeće polje.');
  }
  return set.columns[col].clues[rowIdx];
}

export function checkAsocijacijeGuess(
  setId: string,
  target: 'A' | 'B' | 'V' | 'G' | 'FINAL',
  guess: string,
  sets: AsocijacijaSet[] = ASOCIJACIJE_TEST_FIXTURES,
): { correct: boolean; canonicalAnswer?: string } {
  const set = sets.find((s) => s.id === setId) ?? ASOCIJACIJE_TEST_FIXTURES.find((s) => s.id === setId);
  if (!set) throw new Error('Nepoznata Asocijacija.');
  const norm = normalizeGuess(guess);
  if (!norm) return { correct: false };

  if (target === 'FINAL') {
    const matched = set.finalAnswers.some((ans) => normalizeGuess(ans) === norm);
    return {
      correct: matched,
      canonicalAnswer: matched ? set.finalAnswers[0] : undefined,
    };
  }

  const colObj = set.columns[target];
  const matched = colObj.answers.some((ans) => normalizeGuess(ans) === norm);
  return {
    correct: matched,
    canonicalAnswer: matched ? colObj.answers[0] : undefined,
  };
}

export function calculateAsocijacijePoints(
  solvedColumns: Record<'A' | 'B' | 'V' | 'G', boolean>,
  openedCounts: Record<'A' | 'B' | 'V' | 'G', number>,
  finalSolved: boolean,
): number {
  const cols: Array<'A' | 'B' | 'V' | 'G'> = ['A', 'B', 'V', 'G'];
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

export function getAsocijacijeRevealAll(
  setId: string,
  sets: AsocijacijaSet[] = ASOCIJACIJE_TEST_FIXTURES,
) {
  const set = sets.find((s) => s.id === setId) ?? ASOCIJACIJE_TEST_FIXTURES.find((s) => s.id === setId);
  if (!set) throw new Error('Nepoznata Asocijacija.');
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
      G: set.columns.G.clues,
    },
  };
}

// ---------------------------------------------------------------------------
// Unified Battle Board Seed Generator (never exposes puzzle data upfront)
// ---------------------------------------------------------------------------
export function generateBattleBoardsSeed(battleId: string): Array<{
  boardNumber: number;
  gameType: MiniGameType;
  gameSeed: Record<string, unknown>;
}> {
  const rng = createSecretRng(`battle:${battleId}`);
  const allGames: MiniGameType[] = ['slagalica', 'moj_broj', 'spojnice', 'skocko', 'asocijacije'];
  const assigned = shuffleWithRng(allGames, rng);

  return assigned.map((gameType, idx) => {
    const boardNumber = idx + 1;
    const seedKey = `${battleId}_b${boardNumber}`;
    return {
      boardNumber,
      gameType,
      gameSeed: { seedKey },
    };
  });
}

// ---------------------------------------------------------------------------
// Deterministic Rival Simulation (HMAC-SHA256 keyed with server secret)
// ---------------------------------------------------------------------------
export function computeDeterministicRivalScore(
  battleId: string,
  boardNumber: number,
  gameType: MiniGameType,
  rivalYear: StudyYear | number,
): { points: number; timeMs: number } {
  const hash = hmacSeedDigest(`rival:${battleId}:${boardNumber}:${gameType}`);
  const yearBonus = Math.min(6, Math.max(1, Number(rivalYear) || 2));

  const maxMap: Record<MiniGameType, number> = {
    slagalica: 26,
    moj_broj: 30,
    spojnice: 32,
    skocko: 30,
    asocijacije: 38,
  };
  const maxPts = maxMap[gameType] ?? 30;
  const ratio = 0.4 + (hash[0] / 255) * 0.42 + yearBonus * 0.015;
  let points = Math.round(Math.min(maxPts, maxPts * ratio));
  if (gameType === 'spojnice') {
    points = Math.min(32, Math.round(points / 4) * 4);
  } else if (gameType === 'moj_broj') {
    const tiers = [10, 15, 20, 30];
    points = tiers[hash[1] % tiers.length];
  } else if (gameType === 'skocko') {
    const tiers = [0, 10, 15, 20, 25, 30];
    points = tiers[1 + (hash[1] % (tiers.length - 1))];
  } else if (gameType === 'slagalica') {
    points = Math.max(8, Math.min(28, Math.round(points / 2) * 2));
  }

  const timeMs = 18000 + hash[2] * 140 + (hash[3] % 900);
  return { points, timeMs };
}
