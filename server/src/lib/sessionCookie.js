import { SESSION_MAX_AGE_MS } from '../services/sessions.js';

export const SESSION_COOKIE = 'sid';

// COOKIE_SECURE=true/false from the environment. Unset: secure in production only.
// The local containers run in production mode over plain http://localhost, so they set it to false;
// in the cloud (HTTPS) it is true.
function cookieSecure() {
  const value = process.env.COOKIE_SECURE;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return process.env.NODE_ENV === 'production';
}

const cookieOptions = () => ({
  httpOnly: true, // JavaScript in the page can't read it (protects against XSS stealing the login)
  sameSite: 'lax', // not sent on cross-site POSTs (protects against CSRF), still sent when opening a QR link
  secure: cookieSecure(), // HTTPS only once hosted; localhost is plain HTTP
  path: '/',
});

export function setSessionCookie(res, token) {
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions(), maxAge: SESSION_MAX_AGE_MS });
}

export function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, cookieOptions());
}
