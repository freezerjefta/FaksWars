import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { createApiApp } from './server/app.ts';
import { adminAuth, adminDb } from './server/firebaseAdmin.ts';
import { getGameHmacSecret } from './server/gameEngine.ts';
import { createFirestoreStore } from './server/store.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Fail fast in production if GAME_HMAC_SECRET is missing or too short
getGameHmacSecret();

const app = createApiApp({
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
