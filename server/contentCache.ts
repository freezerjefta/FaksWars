import type { Firestore } from 'firebase-admin/firestore';
import { HttpError } from './httpError.ts';
import {
  ASOCIJACIJE_TEST_FIXTURES,
  type AsocijacijaSet,
  SPOJNICE_TEST_FIXTURES,
  type SpojniceSet,
} from './serbianData.ts';

export interface ActiveGameContent {
  spojniceSets: SpojniceSet[];
  asocijacijeSets: AsocijacijaSet[];
  extraWords: string[];
  loadedAt: number;
}

const CACHE_TTL_MS = 5 * 60 * 1000;

export function createFirestoreContentProvider(db: Firestore) {
  let cached: ActiveGameContent | null = null;
  let inflight: Promise<ActiveGameContent> | null = null;

  async function loadFresh(nowMs: number): Promise<ActiveGameContent> {
    const snap = await db.collection('game_content').where('active', '==', true).get();

    const spojniceSets: SpojniceSet[] = [];
    const asocijacijeSets: AsocijacijaSet[] = [];
    const extraWords: string[] = [];

    for (const doc of snap.docs) {
      const data = doc.data() as Record<string, unknown>;
      const type = data.type;
      if (type === 'spojnice' && Array.isArray(data.pairs) && data.pairs.length === 8) {
        spojniceSets.push({
          id: String(data.id ?? doc.id),
          title: String(data.title ?? ''),
          category: String(data.category ?? ''),
          pairs: data.pairs as Array<{ left: string; right: string }>,
          active: true,
        });
      } else if (type === 'asocijacije' && data.columns && Array.isArray(data.finalAnswers)) {
        asocijacijeSets.push({
          id: String(data.id ?? doc.id),
          title: String(data.title ?? ''),
          columns: data.columns as AsocijacijaSet['columns'],
          finalAnswers: data.finalAnswers as string[],
          active: true,
        });
      } else if (type === 'slagalica_word' && typeof data.word === 'string') {
        extraWords.push(data.word.trim().toLowerCase());
      }
    }

    if (
      process.env.NODE_ENV === 'production' &&
      (spojniceSets.length === 0 || asocijacijeSets.length === 0)
    ) {
      throw new HttpError(503, 'Sadržaj igre trenutno nije dostupan');
    }

    const bundle: ActiveGameContent = {
      spojniceSets: spojniceSets.length > 0 ? spojniceSets : SPOJNICE_TEST_FIXTURES,
      asocijacijeSets: asocijacijeSets.length > 0 ? asocijacijeSets : ASOCIJACIJE_TEST_FIXTURES,
      extraWords,
      loadedAt: nowMs,
    };
    cached = bundle;
    return bundle;
  }

  return {
    async getActiveContent(nowMs: number = Date.now()): Promise<ActiveGameContent> {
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
    invalidate(): void {
      cached = null;
    },
  };
}
