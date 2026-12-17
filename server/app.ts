import crypto from 'node:crypto';
import express from 'express';
import {
  NOVI_SAD_DEPARTMENTS,
  NOVI_SAD_FACULTIES,
} from '../shared/noviSadData.ts';
import type {
  CrestConfig,
  MiniGameType,
} from '../shared/types.ts';
import {
  calculateAsocijacijePoints,
  calculateSkockoPoints,
  checkAsocijacijeGuess,
  checkSpojniceStep,
  createSkockoSecret,
  evaluateMojBrojExpression,
  generateAsocijacijeSeed,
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
import {
  buildClaimId,
  HttpError,
  type AsocijacijeTarget,
  type GameSessionDoc,
  type ServerStore,
} from './store.ts';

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
const ASOCIJACIJE_MAX_WRONG = 3;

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
    if (err.status >= 500) {
      console.error('Server HttpError:', err);
      res.status(err.status).json({
        error: err.status === 503 ? err.message : 'Došlo je do greške na serveru. Pokušaj ponovo.',
      });
      return;
    }
    res.status(err.status).json({ error: err.message });
    return;
  }
  const msg = err instanceof Error ? err.message : fallback;
  res.status(400).json({ error: msg || fallback });
}

function computeEffectiveRoundDurationMs(
  baseDurationMs: number,
  battleEndsAtMs: number | undefined,
  nowMs: number,
): number {
  if (battleEndsAtMs === undefined) {
    return baseDurationMs;
  }
  const remainingBattleMs = Math.max(1000, battleEndsAtMs - nowMs);
  const cappedWholeSecMs = Math.floor(remainingBattleMs / 1000) * 1000;
  return Math.min(baseDurationMs, Math.max(1000, cappedWholeSecMs));
}

function clampRemainingSec(
  session: Pick<GameSessionDoc, 'expiresAt' | 'battleEndsAt'>,
  graceMs: number,
  nowMs: number,
  fallbackSec: number,
): number {
  const realEnd = session.expiresAt - graceMs;
  const rem = Math.ceil((realEnd - nowMs) / 1000);
  if (typeof session.battleEndsAt === 'number') {
    const battleRem = Math.floor((session.battleEndsAt - nowMs) / 1000);
    return Math.max(1, Math.min(fallbackSec, rem, battleRem));
  }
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

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Public catalog
  app.get('/api/catalog', (_req, res) => {
    res.json({
      faculties: NOVI_SAD_FACULTIES,
      departments: NOVI_SAD_DEPARTMENTS,
    });
  });

  // Helper to resolve battle vs duel vs practice start context (never trusts client seedKey)
  async function resolveStartContext(
    body: Record<string, unknown>,
    gameType: MiniGameType,
    uid: string,
    nowMs: number,
  ): Promise<{
    mode: 'practice' | 'battle' | 'duel';
    seedKey: string;
    generatorSeed: string;
    battleId?: string;
    duelId?: string;
    boardNumber?: number;
    battleEndsAtMs?: number;
  }> {
    const hasBattleId =
      body?.battleId !== undefined && body?.battleId !== null && body?.battleId !== '';
    const hasDuelId =
      body?.duelId !== undefined && body?.duelId !== null && body?.duelId !== '';

    if (hasBattleId && hasDuelId) {
      throw new HttpError(400, 'Neispravan zahtev: ne može i battleId i duelId istovremeno.');
    }

    if (hasBattleId) {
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
      const { seedKey, battleEndsAtMs } = await options.store.getBattleStartEligibility(
        battleId,
        boardNumber,
        gameType,
        uid,
        nowMs,
      );
      return {
        mode: 'battle',
        battleId,
        boardNumber,
        battleEndsAtMs,
        seedKey,
        generatorSeed: seedKey,
      };
    }

    if (hasDuelId) {
      const duelId = typeof body.duelId === 'string' ? body.duelId.trim() : '';
      const boardNumber = Number(body.boardNumber);
      if (
        !duelId ||
        duelId.length > 128 ||
        !Number.isInteger(boardNumber) ||
        boardNumber < 1 ||
        boardNumber > 5
      ) {
        throw new HttpError(400, 'Neispravan ID duela ili broj table.');
      }
      const { seedKey, duelEndsAtMs } = await options.store.getDuelStartEligibility(
        duelId,
        boardNumber,
        gameType,
        uid,
        nowMs,
      );
      return {
        mode: 'duel',
        duelId,
        boardNumber,
        battleEndsAtMs: duelEndsAtMs,
        seedKey,
        generatorSeed: seedKey,
      };
    }

    const seedKey = `practice_${gameType}_${crypto.randomUUID()}`;
    return {
      mode: 'practice',
      seedKey,
      generatorSeed: seedKey,
    };
  }

  function buildContextSessionFields(ctx: {
    battleId?: string;
    duelId?: string;
    boardNumber?: number;
    battleEndsAtMs?: number;
  }): Partial<GameSessionDoc> {
    if (ctx.battleId) {
      return {
        battleId: ctx.battleId,
        boardNumber: ctx.boardNumber,
        ...(ctx.battleEndsAtMs !== undefined ? { battleEndsAt: ctx.battleEndsAtMs } : {}),
      };
    }
    if (ctx.duelId) {
      return {
        duelId: ctx.duelId,
        boardNumber: ctx.boardNumber,
        ...(ctx.battleEndsAtMs !== undefined ? { battleEndsAt: ctx.battleEndsAtMs } : {}),
      };
    }
    return {};
  }

  // -------------------------------------------------------------------------
  // CLAN JOIN & ONBOARDING ATOMIC ROUTE
  // -------------------------------------------------------------------------
  app.post('/api/clan/join', requireAuth, async (req: AuthenticatedRequest, res) => {
    const customClanName =
      typeof req.body?.customClanName === 'string' ? req.body.customClanName : undefined;
    const customCrestConfig =
      req.body?.customCrestConfig && typeof req.body.customCrestConfig === 'object'
        ? (req.body.customCrestConfig as CrestConfig)
        : undefined;
    try {
      const result = await options.store.joinClan(
        {
          callerUid: req.uid!,
          customClanName,
          customCrestConfig,
        },
        now(),
      );
      res.json(result);
    } catch (err) {
      sendError(res, err, 'Greška pri učlanjenju u klan.');
    }
  });

  app.post('/api/clan/sync-members', requireAuth, async (req: AuthenticatedRequest, res) => {
    const clanId = typeof req.body?.clanId === 'string' ? req.body.clanId.trim() : '';
    if (!clanId || clanId.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(clanId)) {
      res.status(400).json({ error: 'Neispravan ID klana.' });
      return;
    }
    try {
      const result = await options.store.syncClanMembers(clanId);
      res.json(result);
    } catch (err) {
      sendError(res, err, 'Greška pri sinhronizaciji članova klana.');
    }
  });

  // -------------------------------------------------------------------------
  // BATTLE & PLAYOFF ROUTES (All battle creation, lineup & scoring server-side)
  // -------------------------------------------------------------------------
  app.post('/api/battle/create', requireAuth, async (req: AuthenticatedRequest, res) => {
    const defenderClanId =
      typeof req.body?.defenderClanId === 'string' ? req.body.defenderClanId.trim() : '';
    if (!defenderClanId) {
      res.status(400).json({ error: 'Nedostaje ID protivničkog klana.' });
      return;
    }
    try {
      const created = await options.store.createBattle(
        {
          callerUid: req.uid!,
          defenderClanId,
        },
        now(),
      );
      res.json(created);
    } catch (err) {
      sendError(res, err, 'Greška pri kreiranju 5v5 bitke.');
    }
  });

  app.post('/api/battle/claim-board', requireAuth, async (req: AuthenticatedRequest, res) => {
    const battleId = typeof req.body?.battleId === 'string' ? req.body.battleId.trim() : '';
    const boardNumber = Number(req.body?.boardNumber);
    if (
      !battleId ||
      battleId.length > 128 ||
      !Number.isInteger(boardNumber) ||
      boardNumber < 1 ||
      boardNumber > 5
    ) {
      res.status(400).json({ error: 'Neispravan ID bitke ili broj table (1–5).' });
      return;
    }
    try {
      const result = await options.store.claimBattleBoard(
        { battleId, boardNumber, callerUid: req.uid! },
        now(),
      );
      res.json(result);
    } catch (err) {
      sendError(res, err, 'Greška pri zauzimanju table.');
    }
  });

  app.post('/api/battle/unclaim-board', requireAuth, async (req: AuthenticatedRequest, res) => {
    const battleId = typeof req.body?.battleId === 'string' ? req.body.battleId.trim() : '';
    const boardNumber = Number(req.body?.boardNumber);
    if (
      !battleId ||
      battleId.length > 128 ||
      !Number.isInteger(boardNumber) ||
      boardNumber < 1 ||
      boardNumber > 5
    ) {
      res.status(400).json({ error: 'Neispravan ID bitke ili broj table (1–5).' });
      return;
    }
    try {
      const result = await options.store.unclaimBattleBoard(
        { battleId, boardNumber, callerUid: req.uid! },
        now(),
      );
      res.json(result);
    } catch (err) {
      sendError(res, err, 'Greška pri odjavi sa table.');
    }
  });

  app.post('/api/battle/finalize', requireAuth, async (req: AuthenticatedRequest, res) => {
    const battleId = typeof req.body?.battleId === 'string' ? req.body.battleId.trim() : '';
    if (!battleId || battleId.length > 128) {
      res.status(400).json({ error: 'Nedostaje ID bitke.' });
      return;
    }
    try {
      const result = await options.store.finalizeBattle(battleId, now());
      res.json(result);
    } catch (err) {
      sendError(res, err, 'Greška pri finalizaciji bitke.');
    }
  });

  app.post('/api/battle/submit-board', requireAuth, async (req: AuthenticatedRequest, res) => {
    const battleId = typeof req.body?.battleId === 'string' ? req.body.battleId.trim() : '';
    const duelId = typeof req.body?.duelId === 'string' ? req.body.duelId.trim() : '';
    const boardNumber = Number(req.body?.boardNumber);
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    if (
      (!battleId && !duelId) ||
      (battleId && duelId) ||
      !Number.isInteger(boardNumber) ||
      boardNumber < 1 ||
      boardNumber > 5 ||
      !sessionId
    ) {
      res.status(400).json({ error: 'Neispravni podaci za upis rezultata table.' });
      return;
    }
    try {
      if (duelId) {
        const result = await options.store.settleDuelBoard(
          duelId,
          boardNumber,
          sessionId,
          req.uid!,
          now(),
        );
        res.json(result);
        return;
      }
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

  // -------------------------------------------------------------------------
  // FRIENDLY 1v1 DUEL ROUTES (Zero points / XP / stats side effects)
  // -------------------------------------------------------------------------
  app.post('/api/duel/create', requireAuth, async (req: AuthenticatedRequest, res) => {
    const targetUid = typeof req.body?.targetUid === 'string' ? req.body.targetUid.trim() : '';
    if (!targetUid || targetUid.length > 128) {
      res.status(400).json({ error: 'Nedostaje ID prijatelja za duel.' });
      return;
    }
    try {
      const created = await options.store.createDuel(
        { callerUid: req.uid!, targetUid },
        now(),
      );
      res.json(created);
    } catch (err) {
      sendError(res, err, 'Greška pri slanju izazova za prijateljski duel.');
    }
  });

  app.post('/api/duel/accept', requireAuth, async (req: AuthenticatedRequest, res) => {
    const duelId = typeof req.body?.duelId === 'string' ? req.body.duelId.trim() : '';
    if (!duelId || duelId.length > 128) {
      res.status(400).json({ error: 'Nedostaje ID duela.' });
      return;
    }
    try {
      const result = await options.store.respondToDuelInvite(
        { duelId, callerUid: req.uid!, action: 'accept' },
        now(),
      );
      res.json(result);
    } catch (err) {
      sendError(res, err, 'Greška pri prihvatanju duela.');
    }
  });

  app.post('/api/duel/decline', requireAuth, async (req: AuthenticatedRequest, res) => {
    const duelId = typeof req.body?.duelId === 'string' ? req.body.duelId.trim() : '';
    if (!duelId || duelId.length > 128) {
      res.status(400).json({ error: 'Nedostaje ID duela.' });
      return;
    }
    try {
      const result = await options.store.respondToDuelInvite(
        { duelId, callerUid: req.uid!, action: 'decline' },
        now(),
      );
      res.json(result);
    } catch (err) {
      sendError(res, err, 'Greška pri odbijanju duela.');
    }
  });

  app.post('/api/duel/cancel', requireAuth, async (req: AuthenticatedRequest, res) => {
    const duelId = typeof req.body?.duelId === 'string' ? req.body.duelId.trim() : '';
    if (!duelId || duelId.length > 128) {
      res.status(400).json({ error: 'Nedostaje ID duela.' });
      return;
    }
    try {
      const result = await options.store.respondToDuelInvite(
        { duelId, callerUid: req.uid!, action: 'cancel' },
        now(),
      );
      res.json(result);
    } catch (err) {
      sendError(res, err, 'Greška pri otkazivanju duela.');
    }
  });

  app.post('/api/duel/finalize', requireAuth, async (req: AuthenticatedRequest, res) => {
    const duelId = typeof req.body?.duelId === 'string' ? req.body.duelId.trim() : '';
    if (!duelId || duelId.length > 128) {
      res.status(400).json({ error: 'Nedostaje ID duela.' });
      return;
    }
    try {
      const result = await options.store.finalizeDuel(duelId, now());
      res.json(result);
    } catch (err) {
      sendError(res, err, 'Greška pri zatvaranju duela.');
    }
  });

  app.post('/api/duel/submit-board', requireAuth, async (req: AuthenticatedRequest, res) => {
    const duelId = typeof req.body?.duelId === 'string' ? req.body.duelId.trim() : '';
    const boardNumber = Number(req.body?.boardNumber);
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    if (
      !duelId ||
      duelId.length > 128 ||
      !Number.isInteger(boardNumber) ||
      boardNumber < 1 ||
      boardNumber > 5 ||
      !sessionId
    ) {
      res.status(400).json({ error: 'Neispravni podaci za upis rezultata table duela.' });
      return;
    }
    try {
      const result = await options.store.settleDuelBoard(
        duelId,
        boardNumber,
        sessionId,
        req.uid!,
        now(),
      );
      res.json(result);
    } catch (err) {
      sendError(res, err, 'Greška pri upisu rezultata table duela.');
    }
  });

  const playoffRateLimit = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 30,
    now,
  });

  app.get('/api/playoff/current', playoffRateLimit, async (_req, res) => {
    try {
      const tournament = await options.store.getCurrentPlayoff(now());
      res.json({ tournament });
    } catch (err) {
      sendError(res, err, 'Greška pri učitavanju Playoff turnira.');
    }
  });

  app.post('/api/playoff/current', requireAuth, playoffRateLimit, async (_req: AuthenticatedRequest, res) => {
    try {
      const tournament = await options.store.syncCurrentPlayoff(now());
      res.json({ tournament });
    } catch (err) {
      sendError(res, err, 'Greška pri sinhronizaciji Playoff turnira.');
    }
  });

  app.post('/api/playoff/ensure', requireAuth, async (_req: AuthenticatedRequest, res) => {
    try {
      const tournament = await options.store.syncCurrentPlayoff(now());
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
      const tournament = await options.store.syncCurrentPlayoff(now());
      res.json({ tournament });
    } catch (err) {
      sendError(res, err, 'Greška pri osvežavanju Playoff runde.');
    }
  });

  // -------------------------------------------------------------------------
  // 1. SLAGALICA API
  // -------------------------------------------------------------------------
  app.post('/api/game/slagalica/start', async (req: AuthenticatedRequest, res) => {
    try {
      const nowMs = now();
      const [ctx, content] = await Promise.all([
        resolveStartContext(req.body ?? {}, 'slagalica', req.uid!, nowMs),
        options.store.getActiveContent(nowMs),
      ]);
      const seed = generateSlagalicaSeed(ctx.generatorSeed, content.extraWords);
      const durationMs = computeEffectiveRoundDurationMs(60_000, ctx.battleEndsAtMs, nowMs);
      const sessionId = generateOpaqueSessionId('slag');
      const sessionDoc: GameSessionDoc = {
        sessionId,
        uid: req.uid!,
        mode: ctx.mode,
        gameType: 'slagalica',
        seedKey: ctx.seedKey,
        ...buildContextSessionFields(ctx),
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
        durationSec: clampRemainingSec(active, ROUND_GRACE_MS, nowMs, 60),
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
      const content = await options.store.getActiveContent(nowMs);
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
            content.extraWords,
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
            result: {
              ...result,
              timeMs,
              sessionId: session.sessionId,
            },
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
      const seed = generateMojBrojSeed(ctx.generatorSeed);
      const durationMs = computeEffectiveRoundDurationMs(60_000, ctx.battleEndsAtMs, nowMs);
      const sessionId = generateOpaqueSessionId('mb');
      const sessionDoc: GameSessionDoc = {
        sessionId,
        uid: req.uid!,
        mode: ctx.mode,
        gameType: 'moj_broj',
        seedKey: ctx.seedKey,
        ...buildContextSessionFields(ctx),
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
        durationSec: clampRemainingSec(active, ROUND_GRACE_MS, nowMs, 60),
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
  // 3. SPOJNICE API (Sets loaded strictly from server content cache)
  // -------------------------------------------------------------------------
  app.post('/api/game/spojnice/start', async (req: AuthenticatedRequest, res) => {
    try {
      const nowMs = now();
      const [ctx, content] = await Promise.all([
        resolveStartContext(req.body ?? {}, 'spojnice', req.uid!, nowMs),
        options.store.getActiveContent(nowMs),
      ]);
      const seed = generateSpojniceSeed(ctx.generatorSeed, content.spojniceSets);
      const durationMs = computeEffectiveRoundDurationMs(60_000, ctx.battleEndsAtMs, nowMs);
      const sessionId = generateOpaqueSessionId('spoj');
      const sessionDoc: GameSessionDoc = {
        sessionId,
        uid: req.uid!,
        mode: ctx.mode,
        gameType: 'spojnice',
        seedKey: ctx.seedKey,
        ...buildContextSessionFields(ctx),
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
        durationSec: clampRemainingSec(active, ROUND_GRACE_MS, nowMs, 60),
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
      const content = await options.store.getActiveContent(nowMs);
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

          const stepCheck = checkSpojniceStep(
            session.setId,
            leftText,
            rightText,
            content.spojniceSets,
          );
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
      const content = await options.store.getActiveContent(nowMs);
      const payload = await options.store.mutateSession(
        sessionId,
        req.uid!,
        { requireOpen: true, checkExpiry: true, markClaimSubmitted: true, settlePractice: true },
        nowMs,
        (session) => {
          if (session.gameType !== 'spojnice' || !session.setId) {
            throw new HttpError(400, 'Nevažeća sesija za Spojnice.');
          }
          const graded = gradeSpojniceMatches(
            session.setId,
            session.attempts ?? [],
            content.spojniceSets,
          );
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
              points: graded.points,
              correctCount: graded.correctCount,
              results: graded.results,
              allPairs: graded.allPairs,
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
      const durationMs = computeEffectiveRoundDurationMs(75_000, ctx.battleEndsAtMs, nowMs);
      const sessionId = generateOpaqueSessionId('sk');
      const secret = createSkockoSecret(ctx.generatorSeed);
      const sessionDoc: GameSessionDoc = {
        sessionId,
        uid: req.uid!,
        mode: ctx.mode,
        gameType: 'skocko',
        seedKey: ctx.seedKey,
        ...buildContextSessionFields(ctx),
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
        durationSec: clampRemainingSec(active, ROUND_GRACE_MS, nowMs, 75),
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
  // 5. ASOCIJACIJE API (Session-tracked clues, 3-miss limit, & finish)
  // -------------------------------------------------------------------------
  app.post('/api/game/asocijacije/start', async (req: AuthenticatedRequest, res) => {
    try {
      const nowMs = now();
      const [ctx, content] = await Promise.all([
        resolveStartContext(req.body ?? {}, 'asocijacije', req.uid!, nowMs),
        options.store.getActiveContent(nowMs),
      ]);
      const seed = generateAsocijacijeSeed(ctx.generatorSeed, content.asocijacijeSets);
      const durationMs = computeEffectiveRoundDurationMs(90_000, ctx.battleEndsAtMs, nowMs);
      const sessionId = generateOpaqueSessionId('asoc');
      const initialWrong: Record<AsocijacijeTarget, number> = {
        A: 0,
        B: 0,
        V: 0,
        G: 0,
        FINAL: 0,
      };
      const sessionDoc: GameSessionDoc = {
        sessionId,
        uid: req.uid!,
        mode: ctx.mode,
        gameType: 'asocijacije',
        seedKey: ctx.seedKey,
        ...buildContextSessionFields(ctx),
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
        maxWrongAttempts: ASOCIJACIJE_MAX_WRONG,
        wrongGuesses: active.wrongGuesses ?? initialWrong,
        durationSec: clampRemainingSec(active, ROUND_GRACE_MS, nowMs, 90),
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
      const content = await options.store.getActiveContent(nowMs);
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

          const clue = getAsocijacijeClue(
            session.setId,
            typedCol,
            rowIdx,
            content.asocijacijeSets,
          );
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
    const typedTarget = target as AsocijacijeTarget;
    try {
      const nowMs = now();
      const content = await options.store.getActiveContent(nowMs);
      const payload = await options.store.mutateSession<{
        correct: boolean;
        canonicalAnswer?: string;
        remainingAttempts: number;
        locked: boolean;
        wrongGuesses: Record<AsocijacijeTarget, number>;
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

          const currentWrongMap: Record<AsocijacijeTarget, number> = {
            A: session.wrongGuesses?.A ?? 0,
            B: session.wrongGuesses?.B ?? 0,
            V: session.wrongGuesses?.V ?? 0,
            G: session.wrongGuesses?.G ?? 0,
            FINAL: session.wrongGuesses?.FINAL ?? 0,
          };

          if (currentWrongMap[typedTarget] >= ASOCIJACIJE_MAX_WRONG) {
            throw new HttpError(
              400,
              `Dostignut je maksimum od ${ASOCIJACIJE_MAX_WRONG} pogrešna pokušaja za ovaj cilj.`,
            );
          }

          const check = checkAsocijacijeGuess(
            session.setId,
            typedTarget,
            guess,
            content.asocijacijeSets,
          );
          if (!check.correct) {
            const nextWrongCount = currentWrongMap[typedTarget] + 1;
            const nextWrongMap = { ...currentWrongMap, [typedTarget]: nextWrongCount };
            const remainingAttempts = Math.max(0, ASOCIJACIJE_MAX_WRONG - nextWrongCount);
            return {
              patch: { wrongGuesses: nextWrongMap },
              result: {
                correct: false,
                remainingAttempts,
                locked: remainingAttempts === 0,
                wrongGuesses: nextWrongMap,
              },
            };
          }

          const remainingAttempts = Math.max(
            0,
            ASOCIJACIJE_MAX_WRONG - currentWrongMap[typedTarget],
          );

          if (typedTarget === 'FINAL') {
            return {
              patch: { finalSolved: true },
              result: {
                correct: true,
                canonicalAnswer: check.canonicalAnswer,
                remainingAttempts,
                locked: false,
                wrongGuesses: currentWrongMap,
              },
            };
          }

          const prevSolved = session.solvedColumns ?? { A: false, B: false, V: false, G: false };
          return {
            patch: {
              solvedColumns: { ...prevSolved, [typedTarget]: true },
            },
            result: {
              correct: true,
              canonicalAnswer: check.canonicalAnswer,
              remainingAttempts,
              locked: false,
              wrongGuesses: currentWrongMap,
            },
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
      const content = await options.store.getActiveContent(nowMs);
      const payload = await options.store.mutateSession(
        sessionId,
        req.uid!,
        { requireOpen: true, checkExpiry: true, markClaimSubmitted: true, settlePractice: true },
        nowMs,
        (session) => {
          if (session.gameType !== 'asocijacije' || !session.setId) {
            throw new HttpError(400, 'Nevažeća sesija za Asocijacije.');
          }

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
          const fullSolution = getAsocijacijeRevealAll(session.setId, content.asocijacijeSets);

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

  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      const status =
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        typeof (err as { status?: unknown }).status === 'number'
          ? (err as { status: number }).status
          : 500;
      if (status >= 500) {
        console.error('Unhandled server error:', err);
        res.status(status).json({ error: 'Došlo je do greške na serveru. Pokušaj ponovo.' });
        return;
      }
      const message =
        err instanceof Error && err.message
          ? err.message
          : 'Neočekivana greška na serveru.';
      res.status(status).json({ error: message });
    },
  );

  return app;
}
