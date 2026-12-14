import 'dotenv/config';
import type { Express } from 'express';
import { createApiApp } from '../server/app.ts';
import { adminAuth, adminDb } from '../server/firebaseAdmin.ts';
import { getGameHmacSecret } from '../server/gameEngine.ts';
import { createFirestoreStore } from '../server/store.ts';

let cachedApp: Express | null = null;

function getApp(): Express {
  if (cachedApp) return cachedApp;

  // Validate HMAC secret when serverless function initializes in production
  getGameHmacSecret();

  cachedApp = createApiApp({
    auth: {
      async verifyIdToken(token: string) {
        const decoded = await adminAuth.verifyIdToken(token);
        return {
          uid: decoded.uid,
          email: decoded.email,
          admin: decoded.admin === true,
        };
      },
    },
    store: createFirestoreStore(adminDb),
  });

  return cachedApp;
}

export default function handler(
  req: Parameters<Express>[0],
  res: Parameters<Express>[1],
) {
  try {
    const app = getApp();
    return app(req, res);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Greška pri inicijalizaciji servera.';
    res.status(500).json({ error: message });
  }
}
