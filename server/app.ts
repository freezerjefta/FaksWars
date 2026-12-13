import crypto from 'node:crypto';
import express from 'express';
import { NOVI_SAD_DEPARTMENTS, NOVI_SAD_FACULTIES } from '../shared/noviSadData.ts';
import type { BattleLineupSlot, MiniGameType } from '../shared/types.ts';
import {
  calculateAsocijacijePoints,
  calculateSkockoPoints,
  checkAsocijacijeGuess,
  checkSpojniceStep,
  createSkockoSecret,
  evaluateMojBrojExpression,
  generateAsocijacijeSeed,
  generateBattleBoardsSeed,
  generateMojBrojSeed,
  generateOpaqueSessionId,
  generateSlagalicaSeed,
  generateSpojniceSeed,
  getAsocijacijeClue,
  getAsocijacijeRevealAll,
  gradeSpojniceMatches,
  scoreSkockoCombination,
  SKOCKO_SYMBOLS,
  type SkockoSymbol,
  validateSlagalicaWord,
} from './gameEngine.ts';
import { buildClaimId, HttpError, type GameSessionDoc, type ServerStore } from './store.ts';

export interface AuthVerifier {
  verifyIdToken(token: string): Promise<{ uid: string; email?: string; admin?: boolean }>;
}

export interface AuthenticatedRequest extends express.Request {
  uid?: string;
  userEmail?: string;
  isAdmin?: boolean;
}

export interface CreateApiAppOptions {
  auth: AuthVerifier;
  store: ServerStore;
  now?: () => number;
  gameRateLimitMax?: number;
  gameRateLimitWindowMs?: number;
}

const ROUND_GRACE_MS = 5000;

function createRateLimiter(opts: {
  windowMs: number;
  maxRequests: number;
  now: () => number;
}) {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return (
    req: AuthenticatedRequest,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    const key = req.uid || req.ip || 'anonymous';
    const current = opts.now();
    const existing = buckets.get(key);

    if (!existing || current >= existing.resetAt) {
      if (buckets.size > 10000) {
        for (const [k, v] of buckets) {
          if (current >= v.resetAt) buckets.delete(k);
        }
        if (buckets.size > 10000) buckets.clear();
      }
      buckets.set(key, { count: 1, resetAt: current + opts.windowMs });
      next();
      return;
    }

    if (existing.count >= opts.maxRequests) {
      const retrySec = Math.max(1, Math.ceil((existing.resetAt - current) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({
        error: 'Previše zahteva ka serveru igre. Sačekaj trenutak pa pokušaj ponovo.',
      });
      return;
    }

    existing.count += 1;
    next();
  };
}

function sendError(res: express.Response, err: unknown, fallback: string) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  const msg = err instanceof Error ? err.message : fallback;
  res.status(400).json({ error: msg || fallback });
}

function clampRemainingSec(expiresAt: number, graceMs: number, nowMs: number, fallbackSec: number): number {
  const realEnd = expiresAt - graceMs;
  const rem = Math.ceil((realEnd - nowMs) / 1000);
  return Math.max(1, Math.min(fallbackSec, rem));
}

function computeElapsedMs(startedAt: number, durationMs: number, nowMs: number): number {
  return Math.min(durationMs, Math.max(250, nowMs - startedAt));
}

export function createApiApp(options: CreateApiAppOptions): express.Express {
  const now = options.now ?? (() => Date.now());
  const app = express();
  app.use(express.json({ limit: '100kb' }));

  const requireAuth = async (
    req: AuthenticatedRequest,
    res: express.Response,
    next: express.NextFunction,
  ) => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Potrebna je prijava za pristup igri.' });
      return;
    }
    const token = authHeader.slice('Bearer '.length).trim();
    try {
      const decoded = await options.auth.verifyIdToken(token);
      req.uid = decoded.uid;
      req.userEmail = decoded.email;
      req.isAdmin = decoded.admin === true;
      next();
    } catch {
      res.status(401).json({ error: 'Nevažeća ili istekla sesija.' });
    }
  };

  const gameRateLimit = createRateLimiter({
    windowMs: options.gameRateLimitWindowMs ?? 60_000,
    maxRequests: options.gameRateLimitMax ?? 60,
    now,
  });

  app.use('/api/game', requireAuth, gameRateLimit);

  // Public catalog
  app.get('/api/catalog', (_req, res) => {
    res.json({
      faculties: NOVI_SAD_FACULTIES,
      departments: NOVI_SAD_DEPARTMENTS,
    });
  });

  // Helper to resolve battle vs practice start context (never trusts client seedKey)
  async function resolveStartContext(
    body: Record<string, unknown>,
    gameType: MiniGameType,
    uid: string,
    nowMs: number,
  ): Promise<{
    mode: 'practice' | 'battle';
    seedKey: string;
    battleId?: string;
    boardNumber?: number;
  }> {
    if (body?.battleId !== undefined && body?.battleId !== null && body?.battleId !== '') {
      const battleId = typeof body.battleId === 'string' ? body.battleId.trim() : '';
      const boardNumber = Number(body.boardNumber);
      if (
        !battleId ||
        battleId.length > 128 ||
        !Number.isInteger(boardNumber) ||
        boardNumber < 1 ||
        boardNumber > 5
      ) {
        throw new HttpError(400, 'Neispravan ID bitke ili broj table.');
      }
      const { seedKey } = await options.store.getBattleStartEligibility(
        battleId,
        boardNumber,
        gameType,
        uid,
        nowMs,
      );
      return { mode: 'battle', battleId, boardNumber, seedKey };
    }

    return {
      mode: 'practice',
      seedKey: `practice_${gameType}_${crypto.randomUUID()}`,
    };
  }

  // -------------------------------------------------------------------------
  // BATTLE & PLAYOFF ROUTES
  // -------------------------------------------------------------------------
  app.post('/api/battle/generate-boards', requireAuth, (req: AuthenticatedRequest, res) => {
    const battleId = typeof req.body?.battleId === 'string' ? req.body.battleId.trim() : '';
    if (!battleId || battleId.length > 128) {
      res.status(400).json({ error: 'Neispravan ID bitke.' });
      return;
    }
    const boards = generateBattleBoardsSeed(battleId);
    res.json({ boards });
  });

  app.post('/api/battle/simulate-rival-board', requireAuth, async (req: AuthenticatedRequest, res) => {
    const battleId = typeof req.body?.battleId === 'string' ? req.body.battleId.trim() : '';
    if (!battleId) {
      res.status(400).json({ error: 'Nedostaje ID bitke.' });
      return;
    }
    try {
      const result = await options.store.simulateRivalBoards(battleId, req.uid!, now());
      res.json(result);
    } catch (err) {
      sendError(res, err, 'Greška pri simulaciji rivalskih tabli.');
    }
  });

  app.post('/api/battle/accept', requireAuth, async (req: AuthenticatedRequest, res) => {
    const battleId = typeof req.body?.battleId === 'string' ? req.body.battleId.trim() : '';
    const defenderLineup = req.body?.defenderLineup as BattleLineupSlot[] | undefined;
    if (!battleId || !Array.isArray(defenderLineup) || defenderLineup.length !== 5) {
      res.status(400).json({ error: 'Nedostaje ID bitke ili neispravna postava.' });
      return;
    }
    try {
      await options.store.acceptBattle(battleId, req.uid!, defenderLineup, now());
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err, 'Greška pri prihvatanju izazova.');
    }
  });

  app.post('/api/battle/submit-board', requireAuth, async (req: AuthenticatedRequest, res) => {
    const battleId = typeof req.body?.battleId === 'string' ? req.body.battleId.trim() : '';
    const boardNumber = Number(req.body?.boardNumber);
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    if (
      !battleId ||
      !Number.isInteger(boardNumber) ||
      boardNumber < 1 ||
      boardNumber > 5 ||
      !sessionId
    ) {
      res.status(400).json({ error: 'Neispravni podaci za upis rezultata table.' });
      return;
    }
    try {
      const result = await options.store.settleBattleBoard(
        battleId,
        boardNumber,
        sessionId,
        req.uid!,
        now(),
      );
      res.json(result);
    } catch (err) {
      sendError(res, err, 'Greška pri upisu rezultata table.');
    }
  });

  app.post('/api/playoff/ensure', requireAuth, async (_req: AuthenticatedRequest, res) => {
    try {
      const tournament = await options.store.ensurePlayoffTournament();
      res.json({ tournament });
    } catch (err) {
      sendError(res, err, 'Greška pri učitavanju Playoff turnira.');
    }
  });

  app.post('/api/playoff/advance', requireAuth, async (req: AuthenticatedRequest, res) => {
    if (!req.isAdmin) {
      res.status(403).json({
        error: 'Samo administrator sa admin claim-om može pokrenuti sledeću Playoff rundu.',
      });
      return;
    }
    try {
      const tournament = await options.store.advancePlayoff(now());
      res.json({ tournament });
    } catch (err) {
      sendError(res, err, 'Greška pri odigravanju Playoff runde.');
    }
  });

  // -------------------------------------------------------------------------
  // 1. SLAGALICA API
  // -------------------------------------------------------------------------
  app.post('/api/game/slagalica/start', async (req: AuthenticatedRequest, res) => {
    try {
      const nowMs = now();
      const ctx = await resolveStartContext(req.body ?? {}, 'slagalica', req.uid!, nowMs);
      const seed = generateSlagalicaSeed(ctx.seedKey);
      const durationMs = 60_000;
      const sessionId = generateOpaqueSessionId('slag');
      const sessionDoc: GameSessionDoc = {
        sessionId,
        uid: req.uid!,
        mode: ctx.mode,
        gameType: 'slagalica',
        seedKey: ctx.seedKey,
        ...(ctx.battleId ? { battleId: ctx.battleId, boardNumber: ctx.boardNumber } : {}),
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
        bestWord: seed.bestWord,
      };
      const claim = {
        id: buildClaimId(req.uid!, ctx.seedKey),
        uid: req.uid!,
        seedKey: ctx.seedKey,
        sessionId,
        startedAt: sessionDoc.startedAt,
        expiresAt: sessionDoc.expiresAt,
        submitted: false,
      };
      const active = await options.store.startSession(sessionDoc, claim, nowMs);
      res.json({
        sessionId: active.sessionId,
        letters: active.letters,
        maxTileLength: active.maxTileLength,
        durationSec: clampRemainingSec(active.expiresAt, ROUND_GRACE_MS, nowMs, 60),
      });
    } catch (err) {
      sendError(res, err, 'Greška pri pokretanju Slagalice.');
    }
  });

  app.post('/api/game/slagalica/submit', async (req: AuthenticatedRequest, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    const word = typeof req.body?.word === 'string' ? req.body.word : '';
    if (!sessionId) {
      res.status(400).json({ error: 'Nedostaje sessionId.' });
      return;
    }
    try {
      const nowMs = now();
      const payload = await options.store.mutateSession(
        sessionId,
        req.uid!,
        { requireOpen: true, checkExpiry: true, markClaimSubmitted: true, settlePractice: true },
        nowMs,
        (session) => {
          if (session.gameType !== 'slagalica') {
            throw new HttpError(400, 'Nevažeća sesija za Slagalicu.');
          }
          const result = validateSlagalicaWord(
            session.letters ?? [],
            word,
            session.maxTileLength ?? 0,
            session.bestWord ?? '',
          );
          const timeMs = computeElapsedMs(session.startedAt, session.durationMs, nowMs);
          return {
            patch: {
              finished: true,
              finalPoints: result.points,
              finalTimeMs: timeMs,
              won: result.valid && result.points > 0,
            },
            awardPoints: result.points,
            awardWon: result.valid && result.points > 0,
            result: { ...result, timeMs, sessionId: session.sessionId },
          };
        },
      );
      res.json(payload);
    } catch (err) {
      sendError(res, err, 'Greška pri proveri reči.');
    }
  });

  // -------------------------------------------------------------------------
  // 2. MOJ BROJ API
  // -------------------------------------------------------------------------
  app.post('/api/game/moj-broj/start', async (req: AuthenticatedRequest, res) => {
    try {
      const nowMs = now();
      const ctx = await resolveStartContext(req.body ?? {}, 'moj_broj', req.uid!, nowMs);
      const seed = generateMojBrojSeed(ctx.seedKey);
      const durationMs = 60_000;
      const sessionId = generateOpaqueSessionId('mb');
      const sessionDoc: GameSessionDoc = {
        sessionId,
        uid: req.uid!,
        mode: ctx.mode,
        gameType: 'moj_broj',
        seedKey: ctx.seedKey,
        ...(ctx.battleId ? { battleId: ctx.battleId, boardNumber: ctx.boardNumber } : {}),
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
        numbers: seed.numbers,
      };
      const claim = {
        id: buildClaimId(req.uid!, ctx.seedKey),
        uid: req.uid!,
        seedKey: ctx.seedKey,
        sessionId,
        startedAt: sessionDoc.startedAt,
        expiresAt: sessionDoc.expiresAt,
        submitted: false,
      };
      const active = await options.store.startSession(sessionDoc, claim, nowMs);
      res.json({
        sessionId: active.sessionId,
        target: active.target,
        numbers: active.numbers,
        durationSec: clampRemainingSec(active.expiresAt, ROUND_GRACE_MS, nowMs, 60),
      });
    } catch (err) {
      sendError(res, err, 'Greška pri pokretanju igre Moj broj.');
    }
  });

  app.post('/api/game/moj-broj/submit', async (req: AuthenticatedRequest, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    const expression = typeof req.body?.expression === 'string' ? req.body.expression : '';
    if (!sessionId) {
      res.status(400).json({ error: 'Nedostaje sessionId.' });
      return;
    }
    try {
      const nowMs = now();
      const payload = await options.store.mutateSession(
        sessionId,
        req.uid!,
        { requireOpen: true, checkExpiry: true, markClaimSubmitted: true, settlePractice: true },
        nowMs,
        (session) => {
          if (session.gameType !== 'moj_broj') {
            throw new HttpError(400, 'Nevažeća sesija za Moj broj.');
          }
          const result = evaluateMojBrojExpression(
            expression,
            session.numbers ?? [],
            session.target ?? 0,
          );
          const timeMs = computeElapsedMs(session.startedAt, session.durationMs, nowMs);
          return {
            patch: {
              finished: true,
              finalPoints: result.points,
              finalTimeMs: timeMs,
              won: result.points > 0,
            },
            awardPoints: result.points,
            awardWon: result.points > 0,
            result: {
              ...result,
              target: session.target,
              timeMs,
              sessionId: session.sessionId,
            },
          };
        },
      );
      res.json(payload);
    } catch (err) {
      sendError(res, err, 'Greška pri proveri izraza.');
    }
  });

  // -------------------------------------------------------------------------
  // 3. SPOJNICE API
  // -------------------------------------------------------------------------
  app.post('/api/game/spojnice/start', async (req: AuthenticatedRequest, res) => {
    try {
      const nowMs = now();
      const ctx = await resolveStartContext(req.body ?? {}, 'spojnice', req.uid!, nowMs);
      const seed = generateSpojniceSeed(ctx.seedKey);
      const durationMs = 60_000;
      const sessionId = generateOpaqueSessionId('spoj');
      const sessionDoc: GameSessionDoc = {
        sessionId,
        uid: req.uid!,
        mode: ctx.mode,
        gameType: 'spojnice',
        seedKey: ctx.seedKey,
        ...(ctx.battleId ? { battleId: ctx.battleId, boardNumber: ctx.boardNumber } : {}),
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
        correctCount: 0,
      };
      const claim = {
        id: buildClaimId(req.uid!, ctx.seedKey),
        uid: req.uid!,
        seedKey: ctx.seedKey,
        sessionId,
        startedAt: sessionDoc.startedAt,
        expiresAt: sessionDoc.expiresAt,
        submitted: false,
      };
      const active = await options.store.startSession(sessionDoc, claim, nowMs);
      res.json({
        sessionId: active.sessionId,
        title: active.title,
        category: active.category,
        leftItems: active.leftItems,
        rightItems: active.rightItems,
        durationSec: clampRemainingSec(active.expiresAt, ROUND_GRACE_MS, nowMs, 60),
      });
    } catch (err) {
      sendError(res, err, 'Greška pri pokretanju Spojnica.');
    }
  });

  app.post('/api/game/spojnice/step', async (req: AuthenticatedRequest, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    const leftText = typeof req.body?.leftText === 'string' ? req.body.leftText : '';
    const rightText = typeof req.body?.rightText === 'string' ? req.body.rightText : '';
    if (!sessionId || !leftText || !rightText) {
      res.status(400).json({ error: 'Neispravan par za proveru.' });
      return;
    }
    try {
      const nowMs = now();
      const payload = await options.store.mutateSession(
        sessionId,
        req.uid!,
        { requireOpen: true, checkExpiry: true },
        nowMs,
        (session) => {
          if (session.gameType !== 'spojnice' || !session.setId) {
            throw new HttpError(400, 'Nevažeća sesija za Spojnice.');
          }
          const prevAttempts = session.attempts ?? [];
          const prevUsedRight = session.usedRight ?? [];
          if (prevAttempts.some((a) => a.leftText === leftText)) {
            throw new HttpError(400, 'Ovaj levi pojam je već pokušan.');
          }
          if (prevUsedRight.includes(rightText)) {
            throw new HttpError(400, 'Ovaj desni pojam je već iskorišćen.');
          }

          const stepCheck = checkSpojniceStep(session.setId, leftText, rightText);
          if (!stepCheck.validLeft || !stepCheck.validRight) {
            throw new HttpError(400, 'Pojam ne pripada ovoj rundi.');
          }

          const nextAttempts = [
            ...prevAttempts,
            { leftText, rightText, correct: stepCheck.correct },
          ];
          const nextUsedRight = stepCheck.correct
            ? [...prevUsedRight, rightText]
            : prevUsedRight;
          const nextCorrectCount =
            (session.correctCount ?? 0) + (stepCheck.correct ? 1 : 0);

          return {
            patch: {
              attempts: nextAttempts,
              usedRight: nextUsedRight,
              correctCount: nextCorrectCount,
            },
            // Never return expectedRight mid-game!
            result: { correct: stepCheck.correct },
          };
        },
      );
      res.json(payload);
    } catch (err) {
      sendError(res, err, 'Greška pri proveri para.');
    }
  });

  app.post('/api/game/spojnice/finish', async (req: AuthenticatedRequest, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    if (!sessionId) {
      res.status(400).json({ error: 'Nedostaje sessionId.' });
      return;
    }
    try {
      const nowMs = now();
      const payload = await options.store.mutateSession(
        sessionId,
        req.uid!,
        { requireOpen: true, checkExpiry: true, markClaimSubmitted: true, settlePractice: true },
        nowMs,
        (session) => {
          if (session.gameType !== 'spojnice' || !session.setId) {
            throw new HttpError(400, 'Nevažeća sesija za Spojnice.');
          }
          // Strictly grade server-recorded attempts only (ignore any client-sent attempts)
          const graded = gradeSpojniceMatches(session.setId, session.attempts ?? []);
          const timeMs = computeElapsedMs(session.startedAt, session.durationMs, nowMs);
          return {
            patch: {
              finished: true,
              finalPoints: graded.points,
              finalTimeMs: timeMs,
              won: graded.points > 0,
            },
            awardPoints: graded.points,
            awardWon: graded.points > 0,
            result: {
              ...graded,
              timeMs,
              sessionId: session.sessionId,
            },
          };
        },
      );
      res.json(payload);
    } catch (err) {
      sendError(res, err, 'Greška pri završetku Spojnica.');
    }
  });

  // -------------------------------------------------------------------------
  // 4. SKOČKO API (Opaque sessionId only; secret never leaves server until end)
  // -------------------------------------------------------------------------
  app.post('/api/game/skocko/start', async (req: AuthenticatedRequest, res) => {
    try {
      const nowMs = now();
      const ctx = await resolveStartContext(req.body ?? {}, 'skocko', req.uid!, nowMs);
      const durationMs = 75_000;
      const sessionId = generateOpaqueSessionId('sk');
      const secret = createSkockoSecret(ctx.seedKey);
      const sessionDoc: GameSessionDoc = {
        sessionId,
        uid: req.uid!,
        mode: ctx.mode,
        gameType: 'skocko',
        seedKey: ctx.seedKey,
        ...(ctx.battleId ? { battleId: ctx.battleId, boardNumber: ctx.boardNumber } : {}),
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
        guesses: [],
      };
      const claim = {
        id: buildClaimId(req.uid!, ctx.seedKey),
        uid: req.uid!,
        seedKey: ctx.seedKey,
        sessionId,
        startedAt: sessionDoc.startedAt,
        expiresAt: sessionDoc.expiresAt,
        submitted: false,
      };
      const active = await options.store.startSession(sessionDoc, claim, nowMs);
      res.json({
        sessionId: active.sessionId,
        symbols: [...SKOCKO_SYMBOLS],
        attemptsUsed: active.attemptsUsed ?? 0,
        durationSec: clampRemainingSec(active.expiresAt, ROUND_GRACE_MS, nowMs, 75),
      });
    } catch (err) {
      sendError(res, err, 'Greška pri pokretanju Skočka.');
    }
  });

  app.post('/api/game/skocko/guess', async (req: AuthenticatedRequest, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    const guess = req.body?.guess as SkockoSymbol[] | undefined;
    if (!sessionId || !Array.isArray(guess)) {
      res.status(400).json({ error: 'Neispravan pokušaj za Skočka.' });
      return;
    }
    try {
      const nowMs = now();
      const payload = await options.store.mutateSession(
        sessionId,
        req.uid!,
        { requireOpen: true, checkExpiry: true, markClaimSubmitted: true, settlePractice: true },
        nowMs,
        (session) => {
          if (session.gameType !== 'skocko' || !session.secret) {
            throw new HttpError(400, 'Nevažeća sesija za Skočka.');
          }
          const used = session.attemptsUsed ?? 0;
          if (used >= 6) {
            throw new HttpError(400, 'Iskorišćeno je svih 6 pokušaja.');
          }

          const attemptNumber = used + 1;
          const { exact, misplaced } = scoreSkockoCombination(session.secret, guess);
          const won = exact === 4;
          const finished = won || attemptNumber >= 6;
          const points = calculateSkockoPoints(won, attemptNumber);
          const timeMs = computeElapsedMs(session.startedAt, session.durationMs, nowMs);

          const nextGuesses = [...(session.guesses ?? []), { guess, exact, misplaced }];
          const patch: Partial<GameSessionDoc> = {
            attemptsUsed: attemptNumber,
            guesses: nextGuesses,
            ...(finished
              ? {
                  finished: true,
                  finalPoints: points,
                  finalTimeMs: timeMs,
                  won,
                }
              : {}),
          };

          return {
            patch,
            awardPoints: finished ? points : undefined,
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
              ...(finished ? { solution: session.secret } : {}),
            },
          };
        },
      );
      res.json(payload);
    } catch (err) {
      sendError(res, err, 'Greška pri proveri kombinacije.');
    }
  });

  app.post('/api/game/skocko/finish', async (req: AuthenticatedRequest, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    if (!sessionId) {
      res.status(400).json({ error: 'Nedostaje sessionId.' });
      return;
    }
    try {
      const nowMs = now();
      const payload = await options.store.mutateSession(
        sessionId,
        req.uid!,
        { requireOpen: true, checkExpiry: true, markClaimSubmitted: true, settlePractice: true },
        nowMs,
        (session) => {
          if (session.gameType !== 'skocko' || !session.secret) {
            throw new HttpError(400, 'Nevažeća sesija za Skočka.');
          }
          const timeMs = computeElapsedMs(session.startedAt, session.durationMs, nowMs);
          return {
            patch: {
              finished: true,
              finalPoints: 0,
              finalTimeMs: timeMs,
              won: false,
            },
            awardPoints: 0,
            awardWon: false,
            result: {
              points: 0,
              timeMs,
              won: false,
              finished: true,
              solution: session.secret,
              sessionId: session.sessionId,
            },
          };
        },
      );
      res.json(payload);
    } catch (err) {
      sendError(res, err, 'Greška pri završetku Skočka.');
    }
  });

  // -------------------------------------------------------------------------
  // 5. ASOCIJACIJE API (Session-tracked clues, guesses & finish)
  // -------------------------------------------------------------------------
  app.post('/api/game/asocijacije/start', async (req: AuthenticatedRequest, res) => {
    try {
      const nowMs = now();
      const ctx = await resolveStartContext(req.body ?? {}, 'asocijacije', req.uid!, nowMs);
      const seed = generateAsocijacijeSeed(ctx.seedKey);
      const durationMs = 90_000;
      const sessionId = generateOpaqueSessionId('asoc');
      const sessionDoc: GameSessionDoc = {
        sessionId,
        uid: req.uid!,
        mode: ctx.mode,
        gameType: 'asocijacije',
        seedKey: ctx.seedKey,
        ...(ctx.battleId ? { battleId: ctx.battleId, boardNumber: ctx.boardNumber } : {}),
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
        finalSolved: false,
      };
      const claim = {
        id: buildClaimId(req.uid!, ctx.seedKey),
        uid: req.uid!,
        seedKey: ctx.seedKey,
        sessionId,
        startedAt: sessionDoc.startedAt,
        expiresAt: sessionDoc.expiresAt,
        submitted: false,
      };
      const active = await options.store.startSession(sessionDoc, claim, nowMs);
      res.json({
        sessionId: active.sessionId,
        title: active.title,
        columnKeys: ['A', 'B', 'V', 'G'],
        durationSec: clampRemainingSec(active.expiresAt, ROUND_GRACE_MS, nowMs, 90),
      });
    } catch (err) {
      sendError(res, err, 'Greška pri pokretanju Asocijacija.');
    }
  });

  app.post('/api/game/asocijacije/clue', async (req: AuthenticatedRequest, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    const col = req.body?.col;
    const rowIdx = req.body?.rowIdx;
    if (
      !sessionId ||
      !['A', 'B', 'V', 'G'].includes(col) ||
      typeof rowIdx !== 'number' ||
      !Number.isInteger(rowIdx) ||
      rowIdx < 0 ||
      rowIdx > 3
    ) {
      res.status(400).json({ error: 'Neispravan zahtev za polje.' });
      return;
    }
    const typedCol = col as 'A' | 'B' | 'V' | 'G';
    try {
      const nowMs = now();
      const payload = await options.store.mutateSession(
        sessionId,
        req.uid!,
        { requireOpen: true, checkExpiry: true },
        nowMs,
        (session) => {
          if (session.gameType !== 'asocijacije' || !session.setId) {
            throw new HttpError(400, 'Nevažeća sesija za Asocijacije.');
          }
          if (session.finalSolved) {
            throw new HttpError(400, 'Konačno rešenje je već pogođeno.');
          }
          if (session.solvedColumns?.[typedCol]) {
            throw new HttpError(400, 'Ova kolona je već rešena.');
          }

          const clue = getAsocijacijeClue(session.setId, typedCol, rowIdx);
          const opened = session.openedClues ?? { A: [], B: [], V: [], G: [] };
          const colList = opened[typedCol] ?? [];
          const nextOpened = colList.includes(rowIdx)
            ? opened
            : { ...opened, [typedCol]: [...colList, rowIdx] };

          return {
            patch: { openedClues: nextOpened },
            result: { col: typedCol, rowIdx, clue },
          };
        },
      );
      res.json(payload);
    } catch (err) {
      sendError(res, err, 'Greška pri otvaranju polja.');
    }
  });

  app.post('/api/game/asocijacije/guess', async (req: AuthenticatedRequest, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    const target = req.body?.target;
    const guess = req.body?.guess;
    if (
      !sessionId ||
      !['A', 'B', 'V', 'G', 'FINAL'].includes(target) ||
      typeof guess !== 'string'
    ) {
      res.status(400).json({ error: 'Neispravan pokušaj.' });
      return;
    }
    const typedTarget = target as 'A' | 'B' | 'V' | 'G' | 'FINAL';
    try {
      const nowMs = now();
      const payload = await options.store.mutateSession<{
        correct: boolean;
        canonicalAnswer?: string;
      }>(
        sessionId,
        req.uid!,
        { requireOpen: true, checkExpiry: true },
        nowMs,
        (session) => {
          if (session.gameType !== 'asocijacije' || !session.setId) {
            throw new HttpError(400, 'Nevažeća sesija za Asocijacije.');
          }
          if (session.finalSolved) {
            throw new HttpError(400, 'Konačno rešenje je već pogođeno.');
          }
          if (typedTarget !== 'FINAL' && session.solvedColumns?.[typedTarget]) {
            throw new HttpError(400, 'Ova kolona je već rešena.');
          }

          const check = checkAsocijacijeGuess(session.setId, typedTarget, guess);
          if (!check.correct) {
            return { result: { correct: false } };
          }

          if (typedTarget === 'FINAL') {
            return {
              patch: { finalSolved: true },
              result: { correct: true, canonicalAnswer: check.canonicalAnswer },
            };
          }

          const prevSolved = session.solvedColumns ?? { A: false, B: false, V: false, G: false };
          return {
            patch: {
              solvedColumns: { ...prevSolved, [typedTarget]: true },
            },
            result: { correct: true, canonicalAnswer: check.canonicalAnswer },
          };
        },
      );
      res.json(payload);
    } catch (err) {
      sendError(res, err, 'Greška pri proveri odgovora.');
    }
  });

  app.post('/api/game/asocijacije/finish', async (req: AuthenticatedRequest, res) => {
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    if (!sessionId) {
      res.status(400).json({ error: 'Nedostaje sessionId.' });
      return;
    }
    try {
      const nowMs = now();
      const payload = await options.store.mutateSession(
        sessionId,
        req.uid!,
        { requireOpen: true, checkExpiry: true, markClaimSubmitted: true, settlePractice: true },
        nowMs,
        (session) => {
          if (session.gameType !== 'asocijacije' || !session.setId) {
            throw new HttpError(400, 'Nevažeća sesija za Asocijacije.');
          }

          // Compute points strictly from server-side session state (never trust client counts)
          const solvedColumns = session.solvedColumns ?? {
            A: false,
            B: false,
            V: false,
            G: false,
          };
          const opened = session.openedClues ?? { A: [], B: [], V: [], G: [] };
          const openedCounts = {
            A: opened.A?.length ?? 0,
            B: opened.B?.length ?? 0,
            V: opened.V?.length ?? 0,
            G: opened.G?.length ?? 0,
          };
          const finalSolved = Boolean(session.finalSolved);
          const points = calculateAsocijacijePoints(solvedColumns, openedCounts, finalSolved);
          const timeMs = computeElapsedMs(session.startedAt, session.durationMs, nowMs);
          const fullSolution = getAsocijacijeRevealAll(session.setId);

          return {
            patch: {
              finished: true,
              finalPoints: points,
              finalTimeMs: timeMs,
              won: finalSolved,
            },
            awardPoints: points,
            awardWon: finalSolved || points > 0,
            result: {
              points,
              timeMs,
              fullSolution,
              sessionId: session.sessionId,
            },
          };
        },
      );
      res.json(payload);
    } catch (err) {
      sendError(res, err, 'Greška pri završetku Asocijacija.');
    }
  });

  return app;
}
