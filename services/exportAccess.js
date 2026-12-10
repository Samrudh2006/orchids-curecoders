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

export function isGuestOwner(ownerEmail) {
  return !ownerEmail || ownerEmail === GUEST_EMAIL;
}

export function canDownloadReport({ ownerEmail, ownerUserId, requesterUserId }) {
  if (isGuestOwner(ownerEmail)) return true;
  if (!requesterUserId || !ownerUserId) return false;
  return requesterUserId === ownerUserId;
}
