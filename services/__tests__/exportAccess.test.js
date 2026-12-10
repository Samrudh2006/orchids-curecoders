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
