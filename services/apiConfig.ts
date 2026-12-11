/**
 * Dynamically resolves the backend API base URL depending on the environment.
 * - In local development: defaults to http://localhost:3001
 * - In deployed environment (Vercel): uses VITE_API_URL env variable if set, otherwise falls back to window.location.origin
 */
export const getApiUrl = (): string => {
  const envUrl = import.meta.env.VITE_API_URL;
  if (envUrl) {
    return envUrl.endsWith('/') ? envUrl.slice(0, -1) : envUrl;
  }
  
  return '';
};

export const getAuthHeaders = (): Record<string, string> => {
  const token = localStorage.getItem('curecoders_auth_token');
  const headers: Record<string, string> = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  // Anonymous visitors get a session token on their first saved run. It names
  // the guest account that owns their rows, so a report can only be reopened by
  // the browser that made it.
  const guestToken = localStorage.getItem('curecoders_guest_token');
  if (guestToken) headers['X-Guest-Token'] = guestToken;
  return headers;
};

export default getApiUrl;
