import { describe, it, expect } from 'vitest';
import { canDownloadReport, isGuestOwner, GUEST_EMAIL } from '../exportAccess.js';

describe('who may download a saved report', () => {
  it('treats the shared guest workspace as open', () => {
    expect(isGuestOwner(GUEST_EMAIL)).toBe(true);
    expect(canDownloadReport({ ownerEmail: GUEST_EMAIL, ownerUserId: 'guest', requesterUserId: null })).toBe(true);
  });

  it('lets the owner download their own report', () => {
    expect(
      canDownloadReport({ ownerEmail: 'analyst@example.com', ownerUserId: 'user-1', requesterUserId: 'user-1' })
    ).toBe(true);
  });

  it('refuses another signed-in account', () => {
    expect(
      canDownloadReport({ ownerEmail: 'analyst@example.com', ownerUserId: 'user-1', requesterUserId: 'user-2' })
    ).toBe(false);
  });

  it('refuses an anonymous request for a signed-in account report', () => {
    expect(
      canDownloadReport({ ownerEmail: 'analyst@example.com', ownerUserId: 'user-1', requesterUserId: null })
    ).toBe(false);
  });

  it('treats a query with no resolvable owner as guest', () => {
    expect(canDownloadReport({ ownerEmail: null, ownerUserId: null, requesterUserId: 'user-1' })).toBe(true);
    expect(canDownloadReport({ ownerEmail: '', ownerUserId: null, requesterUserId: null })).toBe(true);
  });
});

describe('per-session anonymous runs', () => {
  const sessionEmail = 'guest+9f1c@curecoders.local';
  it('is recognised as a session guest, and the old shared address is not', async () => {
    const { isSessionGuest } = await import('../exportAccess.js');
    expect(isSessionGuest(sessionEmail)).toBe(true);
    expect(isSessionGuest(GUEST_EMAIL)).toBe(false);
    expect(isSessionGuest('analyst@example.com')).toBe(false);
    expect(isSessionGuest(null)).toBe(false);
  });

  it('opens only for the session that created the row', async () => {
    const { canDownloadReport } = await import('../exportAccess.js');
    expect(canDownloadReport({ ownerEmail: sessionEmail, ownerUserId: 'g1', requesterUserId: null, guestSessionUserId: 'g1' })).toBe(true);
    expect(canDownloadReport({ ownerEmail: sessionEmail, ownerUserId: 'g1', requesterUserId: null, guestSessionUserId: 'g2' })).toBe(false);
    expect(canDownloadReport({ ownerEmail: sessionEmail, ownerUserId: 'g1', requesterUserId: null })).toBe(false);
    expect(canDownloadReport({ ownerEmail: sessionEmail, ownerUserId: 'g1', requesterUserId: 'u1' })).toBe(false);
  });
});
