import 'dotenv/config';
import { initFirebaseAdmin, resolveAdminCredential } from './firebaseAdminCore.ts';

export { resolveAdminCredential };

const { adminApp, adminAuth, adminDb } = initFirebaseAdmin();

export { adminApp, adminAuth, adminDb };
