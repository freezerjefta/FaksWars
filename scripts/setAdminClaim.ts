import 'dotenv/config';

async function main() {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT?.trim() && !process.env.GOOGLE_CLOUD_QUOTA_PROJECT) {
    process.env.GOOGLE_CLOUD_QUOTA_PROJECT = 'fakswars-ns';
  }

  const { adminAuth } = await import('../server/firebaseAdmin.ts');

  const target = process.argv[2]?.trim();
  const revoke = process.argv.includes('--revoke');

  if (!target) {
    console.error('Upotreba: npx tsx scripts/setAdminClaim.ts <email-ili-uid> [--revoke]');
    process.exit(1);
  }

  const user = target.includes('@')
    ? await adminAuth.getUserByEmail(target)
    : await adminAuth.getUser(target);

  const existingClaims = (user.customClaims ?? {}) as Record<string, unknown>;
  const { admin: _ignored, ...baseClaims } = existingClaims;
  const nextClaims: Record<string, unknown> = revoke
    ? baseClaims
    : { ...baseClaims, admin: true };

  await adminAuth.setCustomUserClaims(user.uid, nextClaims);
  console.log(
    revoke
      ? `Uklonjen admin claim za korisnika ${user.email ?? user.uid} (${user.uid}).`
      : `Postavljen admin: true claim za korisnika ${user.email ?? user.uid} (${user.uid}). Korisnik mora ponovo da se prijavi ili osveži ID token.`,
  );
}

main().catch((err) => {
  console.error('Greška pri postavljanju admin claim-a:', err);
  process.exit(1);
});
