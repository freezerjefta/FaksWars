import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import type { MiniGameType } from './shared/types.ts';
import { NOVI_SAD_DEPARTMENTS, NOVI_SAD_FACULTIES } from './shared/noviSadData.ts';
import {
  checkAsocijacijeGuess,
  evaluateMojBrojExpression,
  evaluateSkockoGuess,
  generateAsocijacijeSeed,
  generateBattleBoardsSeed,
  generateMojBrojSeed,
  generateSkockoSession,
  generateSlagalicaSeed,
  generateSpojniceSeed,
  getAsocijacijeClue,
  getAsocijacijeRevealAll,
  gradeSpojniceMatches,
  signResultReceipt,
  type SkockoSymbol,
  validateSlagalicaWord,
} from './server/gameEngine.ts';
import { SPOJNICE_SETS } from './server/serbianData.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Initialize Firebase Admin ONLY for ID token verification (no IAM required)
const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

interface AuthenticatedRequest extends express.Request {
  uid?: string;
  userEmail?: string;
}

async function requireAuth(
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction,
) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Potrebna je prijava za pristup igri.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.uid = decoded.uid;
    req.userEmail = decoded.email;
    next();
  } catch {
    res.status(401).json({ error: 'Nevažeća ili istekla sesija.' });
  }
}

// In-memory active round start timestamps per user+seedKey for accurate server-side tiebreaker ms
const activeRoundTimers = new Map<string, number>();

function markRoundStart(uid: string, seedKey: string): number {
  const key = `${uid}:${seedKey}`;
  const now = Date.now();
  activeRoundTimers.set(key, now);
  // Keep map bounded
  if (activeRoundTimers.size > 5000) {
    const firstKey = activeRoundTimers.keys().next().value;
    if (firstKey) activeRoundTimers.delete(firstKey);
  }
  return now;
}

function getElapsedMs(uid: string, seedKey: string, maxDurationMs: number): number {
  const key = `${uid}:${seedKey}`;
  const started = activeRoundTimers.get(key);
  if (!started) return Math.min(maxDurationMs, 30000);
  const elapsed = Math.max(250, Date.now() - started);
  return Math.min(elapsed, maxDurationMs);
}

const app = express();
app.use(express.json({ limit: '100kb' }));

// Public catalog endpoint
app.get('/api/catalog', (_req, res) => {
  res.json({
    faculties: NOVI_SAD_FACULTIES,
    departments: NOVI_SAD_DEPARTMENTS,
  });
});

// Generate 5 shuffled battle boards for a 5v5 match
app.post('/api/battle/generate-boards', requireAuth, (req: AuthenticatedRequest, res) => {
  const battleId = typeof req.body?.battleId === 'string' ? req.body.battleId.trim() : '';
  if (!battleId || battleId.length > 128) {
    res.status(400).json({ error: 'Neispravan ID bitke.' });
    return;
  }
  const boards = generateBattleBoardsSeed(battleId);
  res.json({ boards });
});

// Compute deterministic server-side rival board attempt when challenging a starter rival clan
app.post('/api/battle/simulate-rival-board', requireAuth, (req: AuthenticatedRequest, res) => {
  const { battleId, boardNumber, gameType, rivalYear } = req.body ?? {};
  if (typeof battleId !== 'string' || typeof boardNumber !== 'number' || typeof gameType !== 'string') {
    res.status(400).json({ error: 'Nedostaju parametri table.' });
    return;
  }

  const hash = crypto
    .createHash('sha256')
    .update(`rival:${battleId}:${boardNumber}:${gameType}`)
    .digest();
  const yearBonus = typeof rivalYear === 'number' ? Math.min(6, rivalYear) : 2;

  const maxMap: Record<MiniGameType, number> = {
    slagalica: 26,
    moj_broj: 30,
    spojnice: 32,
    skocko: 30,
    asocijacije: 38,
  };
  const maxPts = maxMap[gameType as MiniGameType] ?? 30;
  // Balanced realistic rival score (between ~40% and ~85% of max)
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

  const timeMs = 18000 + (hash[2] * 140) + (hash[3] % 900);
  res.json({ points, timeMs });
});

// ---------------------------------------------------------------------------
// 1. SLAGALICA API
// ---------------------------------------------------------------------------
app.post('/api/game/slagalica/start', requireAuth, (req: AuthenticatedRequest, res) => {
  const seedKey =
    typeof req.body?.seedKey === 'string' && req.body.seedKey
      ? req.body.seedKey
      : `solo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const seed = generateSlagalicaSeed(seedKey);
  markRoundStart(req.uid!, seedKey);
  res.json({
    seedKey,
    letters: seed.letters,
    maxTileLength: seed.maxTileLength,
    durationSec: 60,
  });
});

app.post('/api/game/slagalica/submit', requireAuth, (req: AuthenticatedRequest, res) => {
  const seedKey = typeof req.body?.seedKey === 'string' ? req.body.seedKey : '';
  const word = typeof req.body?.word === 'string' ? req.body.word : '';
  if (!seedKey) {
    res.status(400).json({ error: 'Nedostaje seedKey.' });
    return;
  }
  const seed = generateSlagalicaSeed(seedKey);
  const result = validateSlagalicaWord(
    seed.letters,
    word,
    seed.maxTileLength,
    seed.bestWord,
  );
  const timeMs = getElapsedMs(req.uid!, seedKey, 60000);
  const receipt = signResultReceipt({
    uid: req.uid!,
    gameType: 'slagalica',
    seedKey,
    points: result.points,
    timeMs,
  });
  res.json({ ...result, timeMs, receipt });
});

// ---------------------------------------------------------------------------
// 2. MOJ BROJ API
// ---------------------------------------------------------------------------
app.post('/api/game/moj-broj/start', requireAuth, (req: AuthenticatedRequest, res) => {
  const seedKey =
    typeof req.body?.seedKey === 'string' && req.body.seedKey
      ? req.body.seedKey
      : `solo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const seed = generateMojBrojSeed(seedKey);
  markRoundStart(req.uid!, seedKey);
  res.json({
    seedKey,
    target: seed.target,
    numbers: seed.numbers,
    durationSec: 60,
  });
});

app.post('/api/game/moj-broj/submit', requireAuth, (req: AuthenticatedRequest, res) => {
  const seedKey = typeof req.body?.seedKey === 'string' ? req.body.seedKey : '';
  const expression = typeof req.body?.expression === 'string' ? req.body.expression : '';
  if (!seedKey) {
    res.status(400).json({ error: 'Nedostaje seedKey.' });
    return;
  }
  const seed = generateMojBrojSeed(seedKey);
  const result = evaluateMojBrojExpression(expression, seed.numbers, seed.target);
  const timeMs = getElapsedMs(req.uid!, seedKey, 60000);
  const receipt = signResultReceipt({
    uid: req.uid!,
    gameType: 'moj_broj',
    seedKey,
    points: result.points,
    timeMs,
  });
  res.json({ ...result, target: seed.target, timeMs, receipt });
});

// ---------------------------------------------------------------------------
// 3. SPOJNICE API
// ---------------------------------------------------------------------------
app.post('/api/game/spojnice/start', requireAuth, (req: AuthenticatedRequest, res) => {
  const seedKey =
    typeof req.body?.seedKey === 'string' && req.body.seedKey
      ? req.body.seedKey
      : `solo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const seed = generateSpojniceSeed(seedKey);
  markRoundStart(req.uid!, seedKey);
  res.json({
    seedKey,
    ...seed,
    durationSec: 60,
  });
});

app.post('/api/game/spojnice/step', requireAuth, (req: AuthenticatedRequest, res) => {
  const { setId, leftText, rightText } = req.body ?? {};
  const set = SPOJNICE_SETS.find((s) => s.id === setId);
  if (!set || typeof leftText !== 'string' || typeof rightText !== 'string') {
    res.status(400).json({ error: 'Neispravan par za proveru.' });
    return;
  }
  const expected = set.pairs.find((p) => p.left === leftText)?.right ?? '';
  const correct = expected === rightText;
  res.json({ correct, expectedRight: expected });
});

app.post('/api/game/spojnice/finish', requireAuth, (req: AuthenticatedRequest, res) => {
  const seedKey = typeof req.body?.seedKey === 'string' ? req.body.seedKey : '';
  const setId = typeof req.body?.setId === 'string' ? req.body.setId : '';
  const attempts = Array.isArray(req.body?.attempts) ? req.body.attempts : [];
  if (!seedKey || !setId) {
    res.status(400).json({ error: 'Nedostaju podaci za završetak Spojnica.' });
    return;
  }
  const graded = gradeSpojniceMatches(setId, attempts);
  const timeMs = getElapsedMs(req.uid!, seedKey, 60000);
  const receipt = signResultReceipt({
    uid: req.uid!,
    gameType: 'spojnice',
    seedKey,
    points: graded.points,
    timeMs,
  });
  res.json({ ...graded, timeMs, receipt });
});

// ---------------------------------------------------------------------------
// 4. SKOČKO API
// ---------------------------------------------------------------------------
app.post('/api/game/skocko/start', requireAuth, (req: AuthenticatedRequest, res) => {
  const seedKey =
    typeof req.body?.seedKey === 'string' && req.body.seedKey
      ? req.body.seedKey
      : `solo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const session = generateSkockoSession(seedKey);
  markRoundStart(req.uid!, seedKey);
  res.json({
    seedKey,
    sessionToken: session.sessionToken,
    symbols: session.symbols,
    durationSec: 75,
  });
});

app.post('/api/game/skocko/guess', requireAuth, (req: AuthenticatedRequest, res) => {
  const { seedKey, sessionToken, guess, attemptNumber } = req.body ?? {};
  if (
    typeof seedKey !== 'string' ||
    typeof sessionToken !== 'string' ||
    !Array.isArray(guess) ||
    typeof attemptNumber !== 'number'
  ) {
    res.status(400).json({ error: 'Neispravan pokušaj za Skočka.' });
    return;
  }
  try {
    const evalRes = evaluateSkockoGuess(
      sessionToken,
      guess as SkockoSymbol[],
      attemptNumber,
    );
    const timeMs = getElapsedMs(req.uid!, seedKey, 75000);
    const receipt = evalRes.finished
      ? signResultReceipt({
          uid: req.uid!,
          gameType: 'skocko',
          seedKey,
          points: evalRes.points,
          timeMs,
        })
      : undefined;
    res.json({ ...evalRes, timeMs, receipt });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Greška pri proveri kombinacije.',
    });
  }
});

// ---------------------------------------------------------------------------
// 5. ASOCIJACIJE API
// ---------------------------------------------------------------------------
app.post('/api/game/asocijacije/start', requireAuth, (req: AuthenticatedRequest, res) => {
  const seedKey =
    typeof req.body?.seedKey === 'string' && req.body.seedKey
      ? req.body.seedKey
      : `solo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const seed = generateAsocijacijeSeed(seedKey);
  markRoundStart(req.uid!, seedKey);
  res.json({
    seedKey,
    ...seed,
    durationSec: 90,
  });
});

app.post('/api/game/asocijacije/clue', requireAuth, (req: AuthenticatedRequest, res) => {
  const { setId, col, rowIdx } = req.body ?? {};
  if (
    typeof setId !== 'string' ||
    !['A', 'B', 'V', 'G'].includes(col) ||
    typeof rowIdx !== 'number'
  ) {
    res.status(400).json({ error: 'Neispravan zahtev za polje.' });
    return;
  }
  try {
    const clue = getAsocijacijeClue(setId, col, rowIdx);
    res.json({ col, rowIdx, clue });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Greška.' });
  }
});

app.post('/api/game/asocijacije/guess', requireAuth, (req: AuthenticatedRequest, res) => {
  const { setId, target, guess } = req.body ?? {};
  if (
    typeof setId !== 'string' ||
    !['A', 'B', 'V', 'G', 'FINAL'].includes(target) ||
    typeof guess !== 'string'
  ) {
    res.status(400).json({ error: 'Neispravan pokušaj.' });
    return;
  }
  try {
    const result = checkAsocijacijeGuess(setId, target, guess);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Greška.' });
  }
});

app.post('/api/game/asocijacije/finish', requireAuth, (req: AuthenticatedRequest, res) => {
  const { seedKey, setId, solvedColumns, openedCounts, finalSolved } = req.body ?? {};
  if (typeof seedKey !== 'string' || typeof setId !== 'string') {
    res.status(400).json({ error: 'Nedostaju podaci.' });
    return;
  }
  const cols: Array<'A' | 'B' | 'V' | 'G'> = ['A', 'B', 'V', 'G'];
  let points = 0;
  let solvedColCount = 0;
  for (const c of cols) {
    if (solvedColumns?.[c]) {
      solvedColCount++;
      const opened = Math.min(4, Math.max(0, Number(openedCounts?.[c] ?? 4)));
      points += 5 + (4 - opened);
    }
  }
  if (finalSolved) {
    const unopenedCols = 4 - solvedColCount;
    points += 10 + unopenedCols * 2;
    // Also award remaining unsolved columns if final was guessed early
    for (const c of cols) {
      if (!solvedColumns?.[c]) {
        const opened = Math.min(4, Math.max(0, Number(openedCounts?.[c] ?? 0)));
        points += 5 + (4 - opened);
      }
    }
  }

  const timeMs = getElapsedMs(req.uid!, seedKey, 90000);
  const fullSolution = getAsocijacijeRevealAll(setId);
  const receipt = signResultReceipt({
    uid: req.uid!,
    gameType: 'asocijacije',
    seedKey,
    points,
    timeMs,
  });

  res.json({ points, timeMs, fullSolution, receipt });
});

// ---------------------------------------------------------------------------
// Vite Dev Middleware / Static Prod Serving
// ---------------------------------------------------------------------------
async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FaksWars server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
