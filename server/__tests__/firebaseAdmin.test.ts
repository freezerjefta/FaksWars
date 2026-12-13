import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { adminApp, resolveAdminCredential } from '../firebaseAdmin.ts';

describe('Firebase Admin SDK initialization', () => {
  it('targets projectId fakswars-ns', () => {
    expect(adminApp.options.projectId).toBe('fakswars-ns');
  });

  it('builds certificate credentials from FIREBASE_SERVICE_ACCOUNT JSON and falls back to ADC without GOOGLE_APPLICATION_CREDENTIALS', () => {
    const { privateKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    });

    const validJson = JSON.stringify({
      type: 'service_account',
      project_id: 'fakswars-ns',
      client_email: 'test-sa@fakswars-ns.iam.gserviceaccount.com',
      private_key: privateKey.replace(/\n/g, '\\n'),
    });

    const certCred = resolveAdminCredential({ FIREBASE_SERVICE_ACCOUNT: validJson });
    expect(certCred).toBeDefined();

    const wrongProjectJson = JSON.stringify({
      type: 'service_account',
      project_id: 'other-project',
      client_email: 'test-sa@other-project.iam.gserviceaccount.com',
      private_key: privateKey,
    });
    expect(() =>
      resolveAdminCredential({ FIREBASE_SERVICE_ACCOUNT: wrongProjectJson }),
    ).toThrow(/fakswars-ns/);

    const adcCred = resolveAdminCredential({});
    expect(adcCred).toBeDefined();
  });
});
