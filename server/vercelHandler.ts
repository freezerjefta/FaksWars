import 'dotenv/config';
import type { Express, Request, Response } from 'express';
import { createApiApp } from './app.ts';
import { adminAuth, adminDb } from './firebaseAdmin.ts';
import { getGameHmacSecret } from './gameEngine.ts';
import { createFirestoreStore } from './store.ts';

let cachedApp: Express | null = null;

export function normalizeVercelApiUrl(rawUrl: string): string {
  const url = new URL(rawUrl || '/api', 'http://localhost');
  const vercelPath = url.searchParams.get('__vercel_path');
  if (vercelPath !== null) {
    url.searchParams.delete('__vercel_path');
    const cleanSubpath = vercelPath.replace(/^\/+/, '');
    const qs = url.searchParams.toString();
    return `/api/${cleanSubpath}${qs ? `?${qs}` : ''}`;
  }
  return rawUrl || '/api';
}

function getApp(): Express {
  if (cachedApp) return cachedApp;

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

export default function handler(req: Request, res: Response) {
  try {
    req.url = normalizeVercelApiUrl(req.url);

    // Handle pre-parsed body in Vercel Node runtime so express.json() doesn't re-read a drained stream
    const reqWithBodyFlag = req as Request & { _body?: boolean };
    if (req.body !== undefined && !reqWithBodyFlag._body) {
      if (typeof req.body === 'string' && req.headers['content-type']?.includes('application/json')) {
        try {
          req.body = JSON.parse(req.body);
        } catch {
          // Leave as-is if malformed
        }
      }
      if (typeof req.body === 'object' && req.body !== null) {
        reqWithBodyFlag._body = true;
      }
    }

    const app = getApp();
    return app(req, res);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Greška pri inicijalizaciji servera.';
    res.status(500).json({ error: message });
  }
}
