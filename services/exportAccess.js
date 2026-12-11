/**
 * Who may download a saved research report.
 *
 * Every query is stored in a workspace. A signed-in user's queries live in
 * their own workspace, so their reports belong to them. Anonymous visitors
 * share the guest workspace, and a guest report is deliberately open: the
 * visitor has no account to prove anything with.
 *
 * Before this existed, /api/reports/excel and /api/reports/pptx returned any
 * query by id to anyone who knew the id.
 */
export const GUEST_EMAIL = "guest@curecoders.com";

// Anonymous runs are now written into a per-session guest account, whose email
// looks like guest+<random>@curecoders.local. Those rows are NOT open: the
// visitor's browser holds a signed session token naming that account, and the
// token is what proves the row is theirs. The old shared guest address above is
// still open for the rows that already exist under it.
export const SESSION_GUEST_PREFIX = "guest+";
export const SESSION_GUEST_DOMAIN = "@curecoders.local";

export function isGuestOwner(ownerEmail) {
  return !ownerEmail || ownerEmail === GUEST_EMAIL;
}

export function isSessionGuest(ownerEmail) {
  return typeof ownerEmail === "string"
    && ownerEmail.startsWith(SESSION_GUEST_PREFIX)
    && ownerEmail.endsWith(SESSION_GUEST_DOMAIN);
}

export function canDownloadReport({ ownerEmail, ownerUserId, requesterUserId, guestSessionUserId }) {
  if (isSessionGuest(ownerEmail)) {
    // Only the session that created the row may read it.
    return Boolean(guestSessionUserId && ownerUserId && guestSessionUserId === ownerUserId);
  }
  if (isGuestOwner(ownerEmail)) return true;
  if (!requesterUserId || !ownerUserId) return false;
  return requesterUserId === ownerUserId;
}
