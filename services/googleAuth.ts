/**
 * The Google sign-in button only exists when a real OAuth client id is
 * configured. A placeholder id renders a button that Google rejects, which
 * looks like a working sign-in and is not one.
 */
export function getGoogleClientId(): string | null {
  const raw = (import.meta as any).env?.VITE_GOOGLE_CLIENT_ID as
    | string
    | undefined;
  if (!raw) return null;
  const id = raw.trim();
  if (id.includes("placeholder") || id.includes("your_")) return null;
  if (!/^[0-9A-Za-z_-]+\.apps\.googleusercontent\.com$/.test(id)) return null;
  return id;
}
