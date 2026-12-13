import 'dotenv/config';
import {
  applicationDefault,
  cert,
  getApp,
  getApps,
  initializeApp,
  type ServiceAccount,
} from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

const EXPECTED_PROJECT_ID = 'fakswars-ns';

if (firebaseConfig.projectId !== EXPECTED_PROJECT_ID) {
  throw new Error(
    `Očekivani Firebase projectId u firebase-applet-config.json je "${EXPECTED_PROJECT_ID}", a pronađen je "${firebaseConfig.projectId}".`,
  );
}

export function resolveAdminCredential(env: NodeJS.ProcessEnv = process.env) {
  const rawJson = env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (rawJson) {
    const parsed = JSON.parse(rawJson) as {
      project_id?: string;
      projectId?: string;
      client_email?: string;
      clientEmail?: string;
      private_key?: string;
      privateKey?: string;
    };

    const keyProjectId = parsed.project_id ?? parsed.projectId;
    if (keyProjectId && keyProjectId !== EXPECTED_PROJECT_ID) {
      throw new Error(
        `FIREBASE_SERVICE_ACCOUNT pripada projektu "${keyProjectId}", a očekuje se "${EXPECTED_PROJECT_ID}".`,
      );
    }

    const account: ServiceAccount = {
      projectId: EXPECTED_PROJECT_ID,
      clientEmail: parsed.client_email ?? parsed.clientEmail ?? '',
      privateKey: (parsed.private_key ?? parsed.privateKey ?? '').replace(/\\n/g, '\n'),
    };
    return cert(account);
  }

  // Fallback to Application Default Credentials (Cloud Run / GCP ADC) without requiring GOOGLE_APPLICATION_CREDENTIALS
  return applicationDefault();
}

export const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      credential: resolveAdminCredential(),
      projectId: EXPECTED_PROJECT_ID,
    });

export const adminAuth = getAuth(adminApp);

const dbId = firebaseConfig.firestoreDatabaseId;
export const adminDb =
  dbId && dbId !== '(default)'
    ? getFirestore(adminApp, dbId)
    : getFirestore(adminApp);
