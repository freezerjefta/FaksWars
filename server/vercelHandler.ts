import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Express, Request, Response } from 'express';
import { createApiApp } from './app.ts';
import { initFirebaseAdmin } from './firebaseAdminCore.ts';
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

function sendNodeJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function getApp(): Express {
  if (cachedApp) return cachedApp;

  getGameHmacSecret();
  const { adminAuth, adminDb } = initFirebaseAdmin();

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

function buildHealthSnapshot() {
  let hmacError: string | null = null;
  let firebaseError: string | null = null;

  try {
    getGameHmacSecret();
  } catch (err) {
    hmacError = err instanceof Error ? err.message : 'HMAC error';
  }

  try {
    initFirebaseAdmin();
  } catch (err) {
    firebaseError = err instanceof Error ? err.message : 'Firebase Admin error';
  }

  return {
    ok: !hmacError && !firebaseError,
    vercel: process.env.VERCEL === '1',
    hasHmacSecret: Boolean(process.env.GAME_HMAC_SECRET?.trim()),
    hasServiceAccount: Boolean(process.env.FIREBASE_SERVICE_ACCOUNT?.trim()),
    hmacError,
    firebaseError,
  };
}

type VercelIncoming = IncomingMessage & {
  body?: unknown;
  _body?: boolean;
};

export default function handler(req: VercelIncoming, res: ServerResponse) {
  try {
    req.url = normalizeVercelApiUrl(req.url || '/api');

    if (req.method === 'GET' && req.url.split('?')[0] === '/api/health') {
      const health = buildHealthSnapshot();
      sendNodeJson(res, health.ok ? 200 : 500, health);
      return;
    }

    // Handle pre-parsed body in Vercel Node runtime so express.json() doesn't re-read a drained stream
    if (req.body !== undefined && !req._body) {
      if (typeof req.body === 'string' && req.headers['content-type']?.includes('application/json')) {
        try {
          req.body = JSON.parse(req.body);
        } catch {
          // Leave as-is if malformed
        }
      }
      if (typeof req.body === 'object' && req.body !== null) {
        req._body = true;
      }
    }

    const app = getApp();
    return app(req as unknown as Request, res as unknown as Response);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Greška pri inicijalizaciji servera.';
    sendNodeJson(res, 500, { error: message });
  }
}
