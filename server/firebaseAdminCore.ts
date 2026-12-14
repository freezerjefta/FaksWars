import {
  applicationDefault,
  cert,
  getApp,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

export const EXPECTED_PROJECT_ID = 'fakswars-ns';

if (firebaseConfig.projectId !== EXPECTED_PROJECT_ID) {
  throw new Error(
    `Očekivani Firebase projectId u firebase-applet-config.json je "${EXPECTED_PROJECT_ID}", a pronađen je "${firebaseConfig.projectId}".`,
  );
}

interface RawServiceAccount {
  project_id?: string;
  projectId?: string;
  client_email?: string;
  clientEmail?: string;
  private_key?: string;
  privateKey?: string;
}

export function parseServiceAccountJson(rawInput: string): RawServiceAccount {
  let candidate = rawInput.trim();

  // Strip accidental outer matching quotes if user pasted "'...'" or '"{...}"'
  if (
    (candidate.startsWith('"') && candidate.endsWith('"')) ||
    (candidate.startsWith("'") && candidate.endsWith("'"))
  ) {
    const inner = candidate.slice(1, -1).trim();
    if (inner.startsWith('{') || inner.startsWith('{\\"')) {
      candidate = inner;
    }
  }

  // Handle JSON-encoded string (double-stringified)
  if (candidate.startsWith('{') === false && candidate.includes('eyJ')) {
    try {
      const decoded = Buffer.from(candidate, 'base64').toString('utf8').trim();
      if (decoded.startsWith('{')) {
        candidate = decoded;
      }
    } catch {
      // Ignore base64 decode failure
    }
  }

  const attempts: string[] = [candidate];
  if (candidate.includes('\\"')) {
    attempts.push(candidate.replace(/\\"/g, '"'));
  }
  // Repair literal CR/LF characters pasted inside JSON string fields (e.g., private_key)
  attempts.push(candidate.replace(/\r\n/g, '\\n').replace(/\n/g, '\\n'));

  for (const attempt of attempts) {
    try {
      const parsed = JSON.parse(attempt) as RawServiceAccount | string;
      if (typeof parsed === 'string') {
        const nested = JSON.parse(parsed) as RawServiceAccount;
        if (nested && typeof nested === 'object') return nested;
      }
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    } catch {
      // Try next normalization strategy
    }
  }

  throw new Error(
    'FIREBASE_SERVICE_ACCOUNT nije validan JSON. Kopiraj ceo sadržaj .json ključa od { do }.',
  );
}

export function resolveAdminCredential(env: NodeJS.ProcessEnv = process.env) {
  const rawJson = env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (rawJson) {
    const parsed = parseServiceAccountJson(rawJson);

    const keyProjectId = parsed.project_id ?? parsed.projectId;
    if (keyProjectId && keyProjectId !== EXPECTED_PROJECT_ID) {
      throw new Error(
        `FIREBASE_SERVICE_ACCOUNT pripada projektu "${keyProjectId}", a očekuje se "${EXPECTED_PROJECT_ID}".`,
      );
    }

    const clientEmail = (parsed.client_email ?? parsed.clientEmail ?? '').trim();
    const privateKey = (parsed.private_key ?? parsed.privateKey ?? '').replace(/\\n/g, '\n');

    if (!clientEmail || !privateKey) {
      throw new Error(
        'FIREBASE_SERVICE_ACCOUNT nema polja client_email ili private_key. Proveri da li je kopiran ceo JSON ključ.',
      );
    }

    const account: ServiceAccount = {
      projectId: EXPECTED_PROJECT_ID,
      clientEmail,
      privateKey,
    };
    return cert(account);
  }

  if (env.VERCEL === '1') {
    throw new Error(
      'FIREBASE_SERVICE_ACCOUNT nije podešen u Vercel Environment Variables (ili je potreban Redeploy nakon dodavanja).',
    );
  }

  // Fallback to Application Default Credentials (Cloud Run / GCP ADC) without requiring GOOGLE_APPLICATION_CREDENTIALS
  return applicationDefault();
}

export function initFirebaseAdmin(env: NodeJS.ProcessEnv = process.env): {
  adminApp: App;
  adminAuth: Auth;
  adminDb: Firestore;
} {
  const adminApp = getApps().length
    ? getApp()
    : initializeApp({
        credential: resolveAdminCredential(env),
        projectId: EXPECTED_PROJECT_ID,
      });

  const adminAuth = getAuth(adminApp);
  const dbId = firebaseConfig.firestoreDatabaseId;
  const adminDb =
    dbId && dbId !== '(default)'
      ? getFirestore(adminApp, dbId)
      : getFirestore(adminApp);

  return { adminApp, adminAuth, adminDb };
}
