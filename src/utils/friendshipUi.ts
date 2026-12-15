import type { FriendshipDoc } from '../../shared/types';

export type FriendActionType = 'send' | 'accept' | 'cancel' | 'load';

export type MemberFriendshipUiState =
  | { kind: 'self'; friendship: null }
  | { kind: 'unauthenticated'; friendship: null }
  | { kind: 'none'; friendship: null }
  | { kind: 'outgoing_pending'; friendship: FriendshipDoc }
  | { kind: 'incoming_pending'; friendship: FriendshipDoc }
  | { kind: 'accepted'; friendship: FriendshipDoc };

export function resolveMemberFriendshipState(
  myUid: string | null | undefined,
  targetUid: string,
  friendships: FriendshipDoc[],
): MemberFriendshipUiState {
  if (!myUid) {
    return { kind: 'unauthenticated', friendship: null };
  }
  if (myUid === targetUid) {
    return { kind: 'self', friendship: null };
  }

  const existing = friendships.find((f) => f.participants.includes(targetUid)) ?? null;
  if (!existing) {
    return { kind: 'none', friendship: null };
  }
  if (existing.status === 'accepted') {
    return { kind: 'accepted', friendship: existing };
  }
  if (existing.requesterId === myUid) {
    return { kind: 'outgoing_pending', friendship: existing };
  }
  return { kind: 'incoming_pending', friendship: existing };
}

function extractRawFirestoreMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? '');
  try {
    const parsed = JSON.parse(raw) as { error?: unknown };
    if (parsed && typeof parsed.error === 'string') {
      return parsed.error;
    }
  } catch {
    // Plain error string, not JSON-wrapped
  }
  return raw;
}

export function formatFriendActionError(
  error: unknown,
  action: FriendActionType,
  existing?: FriendshipDoc | null,
  myUid?: string | null,
): string {
  const lower = extractRawFirestoreMessage(error).toLowerCase();

  if (lower.includes('ne možeš dodati sebe')) {
    return 'Ne možeš poslati zahtev samom sebi.';
  }
  if (lower.includes('offline') || lower.includes('network') || lower.includes('unavailable')) {
    return 'Nema veze sa serverom. Proveri internet i pokušaj ponovo.';
  }
  if (lower.includes('quota')) {
    return 'Dnevni limit baze je dostignut. Pokušaj ponovo kasnije.';
  }
  if (lower.includes('unauthenticated')) {
    return 'Sesija je istekla. Prijavi se ponovo.';
  }
  if (
    lower.includes('already-exists') ||
    lower.includes('already exists') ||
    lower.includes('permission')
  ) {
    if (action === 'send') {
      if (existing?.status === 'accepted') {
        return 'Već ste prijatelji.';
      }
      if (existing?.status === 'pending' && myUid && existing.addresseeId === myUid) {
        return 'Ovaj član ti je već poslao zahtev — možeš ga prihvatiti.';
      }
      return 'Zahtev je već poslat.';
    }
    if (action === 'accept') {
      return 'Zahtev više nije aktivan ili je već obrađen.';
    }
    if (action === 'cancel') {
      return 'Zahtev je već otkazan ili prihvaćen.';
    }
    return 'Trenutno nije moguće učitati prijateljstva.';
  }
  if (lower.includes('not-found') || lower.includes('no document to update')) {
    if (action === 'accept') return 'Zahtev je u međuvremenu otkazan.';
    if (action === 'cancel') return 'Zahtev je već uklonjen.';
  }

  return 'Trenutno nije moguće obraditi zahtev za prijateljstvo. Pokušaj ponovo.';
}
