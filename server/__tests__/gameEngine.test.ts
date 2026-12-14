import { describe, expect, it } from 'vitest';
import {
  calculateAsocijacijePoints,
  calculateSkockoPoints,
  checkAsocijacijeGuess,
  checkSpojniceStep,
  computeDeterministicRivalScore,
  createSkockoSecret,
  evaluateMojBrojExpression,
  generateAsocijacijeSeed,
  generateBattleBoardsSeed,
  generateMojBrojSeed,
  generateSlagalicaSeed,
  generateSpojniceSeed,
  getGameHmacSecret,
  gradeSpojniceMatches,
  scoreSkockoCombination,
  tokenizeSerbianWord,
  validateSlagalicaWord,
} from '../gameEngine.ts';
import { ASOCIJACIJE_SETS, SPOJNICE_SETS } from '../serbianData.ts';

describe('Serbian tokenization & Slagalica', () => {
  it('tokenizes Serbian digraphs lj, nj, dž and diacritics č, ć, š, đ, ž', () => {
    expect(tokenizeSerbianWord('ljubav')).toEqual(['lj', 'u', 'b', 'a', 'v']);
    expect(tokenizeSerbianWord('njiva')).toEqual(['nj', 'i', 'v', 'a']);
    expect(tokenizeSerbianWord('džemper')).toEqual(['dž', 'e', 'm', 'p', 'e', 'r']);
    expect(tokenizeSerbianWord('takmičenje')).toEqual(['t', 'a', 'k', 'm', 'i', 'č', 'e', 'nj', 'e']);
    expect(tokenizeSerbianWord('reč!')).toEqual([]);
  });

  it('scores valid dictionary words from the rack and blocks rack cheating', () => {
    const letters = ['s', 't', 'u', 'd', 'e', 'n', 't', 'a', 'k', 'i', 'o', 'r'];
    const ok = validateSlagalicaWord(letters, 'student', 9, 'student');
    expect(ok.valid).toBe(true);
    expect(ok.points).toBe(14);

    const max = validateSlagalicaWord(letters, 'student', 7, 'student');
    expect(max.valid).toBe(true);
    expect(max.points).toBe(24); // 7*2 + 10 bonus

    const badRack = validateSlagalicaWord(letters, 'kampus', 7, 'student');
    expect(badRack.valid).toBe(false);
    expect(badRack.points).toBe(0);

    const unknownWord = validateSlagalicaWord(letters, 'stnud', 7, 'student');
    expect(unknownWord.valid).toBe(false);
    expect(unknownWord.points).toBe(0);

    const manastirLetters = ['m', 'a', 'n', 'a', 's', 't', 'i', 'r', 'k', 'o', 'e', 'p'];
    const manastir = validateSlagalicaWord(manastirLetters, 'manastir', 8, 'manastir');
    expect(manastir.valid).toBe(true);
    expect(manastir.points).toBe(26); // 8*2 + 10 bonus
  });

  it('generates deterministic Slagalica racks with >= 12 tiles', () => {
    const a = generateSlagalicaSeed('seed_abc');
    const b = generateSlagalicaSeed('seed_abc');
    expect(a).toEqual(b);
    expect(a.letters).toHaveLength(12);
    expect(a.maxTileLength).toBeGreaterThanOrEqual(8);
  });
});

describe('Moj broj safe parser', () => {
  it('grades exact and approximate integer expressions accurately', () => {
    const allowed = [2, 3, 5, 7, 15, 100];
    expect(evaluateMojBrojExpression('(100 * 5) + 15', allowed, 515)).toMatchObject({
      valid: true,
      result: 515,
      diff: 0,
      points: 30,
    });
    expect(evaluateMojBrojExpression('(100 * 5) + 15 - 2', allowed, 514)).toMatchObject({
      valid: true,
      result: 513,
      diff: 1,
      points: 20,
    });
    expect(evaluateMojBrojExpression('100 * 5', allowed, 504)).toMatchObject({
      valid: true,
      diff: 4,
      points: 15,
    });
    expect(evaluateMojBrojExpression('100 * 5', allowed, 509)).toMatchObject({
      valid: true,
      diff: 9,
      points: 10,
    });
    expect(evaluateMojBrojExpression('100 * 5', allowed, 600)).toMatchObject({
      valid: true,
      diff: 100,
      points: 0,
    });
  });

  it('rejects duplicate numbers, fractions, zero division, and injection payloads', () => {
    const allowed = [2, 3, 5, 7, 15, 100];
    expect(evaluateMojBrojExpression('100 + 100', allowed, 200).valid).toBe(false);
    expect(evaluateMojBrojExpression('5 / 2', allowed, 2).valid).toBe(false);
    expect(evaluateMojBrojExpression('5 / (3 - 3)', allowed, 0).valid).toBe(false);
    expect(evaluateMojBrojExpression('process.exit(1)', allowed, 100).valid).toBe(false);
    expect(evaluateMojBrojExpression('(() => 500)()', allowed, 500).valid).toBe(false);

    const seed = generateMojBrojSeed('mb_seed');
    expect(seed.numbers).toHaveLength(6);
    expect(seed.target).toBeGreaterThanOrEqual(100);
    expect(seed.target).toBeLessThanOrEqual(999);
  });
});

describe('Skočko scoring & secret determinism', () => {
  it('counts exact and misplaced symbols cleanly with duplicates', () => {
    const secret = createSkockoSecret('sk_test');
    expect(secret).toHaveLength(4);

    expect(
      scoreSkockoCombination(
        ['skocko', 'skocko', 'tref', 'pik'],
        ['skocko', 'pik', 'skocko', 'skocko'],
      ),
    ).toEqual({ exact: 1, misplaced: 2 });

    expect(
      scoreSkockoCombination(
        ['herc', 'karo', 'zvezda', 'pik'],
        ['herc', 'karo', 'zvezda', 'pik'],
      ),
    ).toEqual({ exact: 4, misplaced: 0 });
  });

  it('awards tiered Skočko points by attempt number', () => {
    expect(calculateSkockoPoints(true, 1)).toBe(30);
    expect(calculateSkockoPoints(true, 2)).toBe(30);
    expect(calculateSkockoPoints(true, 3)).toBe(25);
    expect(calculateSkockoPoints(true, 4)).toBe(20);
    expect(calculateSkockoPoints(true, 5)).toBe(15);
    expect(calculateSkockoPoints(true, 6)).toBe(10);
    expect(calculateSkockoPoints(false, 6)).toBe(0);
  });
});

describe('Spojnice & Asocijacije grading', () => {
  it('checks individual Spojnice steps and ignores duplicate left attempts in grading', () => {
    const seed = generateSpojniceSeed('sp_1');
    const set = SPOJNICE_SETS.find((s) => s.id === seed.setId)!;
    const first = set.pairs[0];
    const wrongRight = set.pairs[1].right;

    expect(checkSpojniceStep(set.id, first.left, first.right)).toEqual({
      validLeft: true,
      validRight: true,
      correct: true,
    });
    expect(checkSpojniceStep(set.id, first.left, wrongRight)).toEqual({
      validLeft: true,
      validRight: true,
      correct: false,
    });

    const graded = gradeSpojniceMatches(set.id, [
      { leftText: first.left, rightText: first.right },
      { leftText: first.left, rightText: wrongRight }, // duplicate left ignored
      { leftText: set.pairs[1].left, rightText: set.pairs[1].right },
    ]);
    expect(graded.correctCount).toBe(2);
    expect(graded.points).toBe(8);
  });

  it('matches Asocijacije guesses regardless of diacritics and scores unopened clues', () => {
    const seed = generateAsocijacijeSeed('asoc_1');
    const set = ASOCIJACIJE_SETS.find((s) => s.id === seed.setId)!;
    const colA = set.columns.A.answers[0];
    const finalAns = set.finalAnswers[0];

    expect(checkAsocijacijeGuess(set.id, 'A', colA).correct).toBe(true);
    expect(checkAsocijacijeGuess(set.id, 'FINAL', finalAns.toLowerCase()).correct).toBe(true);
    expect(checkAsocijacijeGuess(set.id, 'B', 'potpuno pogresan odgovor').correct).toBe(false);

    const zero = calculateAsocijacijePoints(
      { A: false, B: false, V: false, G: false },
      { A: 4, B: 4, V: 4, G: 4 },
      false,
    );
    expect(zero).toBe(0);

    const maxScore = calculateAsocijacijePoints(
      { A: false, B: false, V: false, G: false },
      { A: 1, B: 0, V: 0, G: 0 },
      true,
    );
    // Final: 10 + 4*2 = 18; plus A (5+3=8) + B (5+4=9) + V (5+4=9) + G (5+4=9) = 53
    expect(maxScore).toBe(53);
  });
});

describe('Security configuration & battle board seeding', () => {
  it('refuses startup in production without a valid GAME_HMAC_SECRET', () => {
    expect(() => getGameHmacSecret({ NODE_ENV: 'production' })).toThrow();
    expect(() =>
      getGameHmacSecret({ NODE_ENV: 'production', GAME_HMAC_SECRET: 'too_short' }),
    ).toThrow();
    expect(
      getGameHmacSecret({
        NODE_ENV: 'production',
        GAME_HMAC_SECRET: '0123456789abcdef0123456789abcdef',
      }),
    ).toBe('0123456789abcdef0123456789abcdef');
  });

  it('assigns all 5 unique mini-games without exposing puzzle payloads upfront', () => {
    const boards = generateBattleBoardsSeed('battle_123');
    expect(boards).toHaveLength(5);
    expect(new Set(boards.map((b) => b.gameType)).size).toBe(5);
    for (const b of boards) {
      expect(b.gameSeed).toEqual({ seedKey: `battle_123_b${b.boardNumber}` });
    }
  });

  it('produces completely different puzzles, board orders, and rival scores without the server HMAC secret', () => {
    const prevSecret = process.env.GAME_HMAC_SECRET;
    try {
      const customAsocPool = Array.from({ length: 8 }, (_, idx) => ({
        ...ASOCIJACIJE_SETS[0],
        id: `asoc_custom_${idx}`,
        title: `Set ${idx}`,
      }));

      // Snapshot without fixed GAME_HMAC_SECRET (ephemeral dev secret)
      delete process.env.GAME_HMAC_SECRET;
      const noSecretSlag = generateSlagalicaSeed('public_seed_123');
      const noSecretMb = generateMojBrojSeed('public_seed_123');
      const noSecretSk = createSkockoSecret('public_seed_123');
      const noSecretSp = generateSpojniceSeed('public_seed_123');
      const noSecretAsoc = ['s1', 's2', 's3', 's4'].map(
        (k) => generateAsocijacijeSeed(k, customAsocPool).setId,
      );
      const noSecretBoards = ['b1', 'b2', 'b3'].map((b) =>
        generateBattleBoardsSeed(b).map((x) => x.gameType),
      );
      const noSecretRival = [1, 2, 3, 4].map((n) =>
        computeDeterministicRivalScore('b1', n, 'slagalica', 2),
      );

      // Snapshot with real production HMAC secret A
      process.env.GAME_HMAC_SECRET = 'prod_secret_alpha_key_0123456789abcdef';
      const secretASlag = generateSlagalicaSeed('public_seed_123');
      const secretAMb = generateMojBrojSeed('public_seed_123');
      const secretASk = createSkockoSecret('public_seed_123');
      const secretASp = generateSpojniceSeed('public_seed_123');
      const secretAAsoc = ['s1', 's2', 's3', 's4'].map(
        (k) => generateAsocijacijeSeed(k, customAsocPool).setId,
      );
      const secretABoards = ['b1', 'b2', 'b3'].map((b) =>
        generateBattleBoardsSeed(b).map((x) => x.gameType),
      );
      const secretARival = [1, 2, 3, 4].map((n) =>
        computeDeterministicRivalScore('b1', n, 'slagalica', 2),
      );

      // Snapshot with different secret B
      process.env.GAME_HMAC_SECRET = 'prod_secret_bravo_key_fedcba9876543210';
      const secretBMb = generateMojBrojSeed('public_seed_123');
      const secretBSk = createSkockoSecret('public_seed_123');

      expect(secretASlag.letters).not.toEqual(noSecretSlag.letters);
      expect(secretAMb).not.toEqual(noSecretMb);
      expect(secretASk).not.toEqual(noSecretSk);
      expect(secretASp.rightItems).not.toEqual(noSecretSp.rightItems);
      expect(secretAAsoc).not.toEqual(noSecretAsoc);
      expect(secretABoards).not.toEqual(noSecretBoards);
      expect(secretARival).not.toEqual(noSecretRival);
      expect(secretAMb).not.toEqual(secretBMb);
      expect(secretASk).not.toEqual(secretBSk);
    } finally {
      if (prevSecret === undefined) delete process.env.GAME_HMAC_SECRET;
      else process.env.GAME_HMAC_SECRET = prevSecret;
    }
  });
});
