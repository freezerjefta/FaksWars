import { describe, expect, it } from 'vitest';
import type { FriendshipDoc } from '../../shared/types';
import {
  formatFriendActionError,
  resolveMemberFriendshipState,
} from '../utils/friendshipUi';

function makeFriendship(overrides: Partial<FriendshipDoc> = {}): FriendshipDoc {
  return {
    id: 'u1_u2',
    requesterId: 'u1',
    addresseeId: 'u2',
    participants: ['u1', 'u2'],
    status: 'pending',
    ...overrides,
  };
}

describe('Clan member friendship UI helpers', () => {
  it('resolves all 5 member friendship states accurately', () => {
    expect(resolveMemberFriendshipState('u1', 'u1', [])).toEqual({
      kind: 'self',
      friendship: null,
    });

    expect(resolveMemberFriendshipState(null, 'u2', [])).toEqual({
      kind: 'unauthenticated',
      friendship: null,
    });

    expect(resolveMemberFriendshipState('u1', 'u2', [])).toEqual({
      kind: 'none',
      friendship: null,
    });

    const outgoing = makeFriendship({ requesterId: 'u1', addresseeId: 'u2', status: 'pending' });
    expect(resolveMemberFriendshipState('u1', 'u2', [outgoing]).kind).toBe('outgoing_pending');

    const incoming = makeFriendship({ requesterId: 'u2', addresseeId: 'u1', status: 'pending' });
    expect(resolveMemberFriendshipState('u1', 'u2', [incoming]).kind).toBe('incoming_pending');

    const accepted = makeFriendship({ status: 'accepted' });
    expect(resolveMemberFriendshipState('u1', 'u2', [accepted]).kind).toBe('accepted');
  });

  it('formats JSON-wrapped Firestore errors into clear Serbian messages without leaking raw error text', () => {
    const wrappedPermError = new Error(
      JSON.stringify({
        error: '7 PERMISSION_DENIED: Missing or insufficient permissions.',
        operationType: 'create',
        path: 'friendships/u1_u2',
      }),
    );

    const msgSend = formatFriendActionError(wrappedPermError, 'send', null, 'u1');
    expect(msgSend).toBe('Zahtev je već poslat.');
    expect(msgSend).not.toContain('PERMISSION_DENIED');
    expect(msgSend).not.toContain('{');

    const incoming = makeFriendship({ requesterId: 'u2', addresseeId: 'u1', status: 'pending' });
    expect(formatFriendActionError(wrappedPermError, 'send', incoming, 'u1')).toContain(
      'već poslao zahtev',
    );

    const accepted = makeFriendship({ status: 'accepted' });
    expect(formatFriendActionError(wrappedPermError, 'send', accepted, 'u1')).toBe(
      'Već ste prijatelji.',
    );

    expect(
      formatFriendActionError(
        new Error(JSON.stringify({ error: 'Failed to get document because the client is offline.' })),
        'send',
      ),
    ).toContain('Nema veze sa serverom');

    expect(formatFriendActionError(new Error('not-found'), 'accept')).toContain('otkazan');
  });
});
