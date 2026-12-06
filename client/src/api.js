// One place for every call to the backend.
// Same origin (Vite proxies /api to Express), so the session cookie is sent automatically.

export class ApiError extends Error {
  // field: which form input the server blamed (e.g. 'password'), if any.
  constructor(status, message, field) {
    super(message);
    this.status = status;
    this.field = field;
  }
}

export async function api(method, path, body) {
  let res;
  try {
    res = await fetch('/api' + path, {
      method,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    // No answer at all (offline, server down): status 0 and a readable message instead of "Failed to fetch".
    throw new ApiError(0, 'Nepavyko susisiekti su serveriu. Patikrink ryšį ir bandyk dar kartą.');
  }
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error || `Klaida (${res.status})`, data?.field);
  return data;
}

// "2026-11-15T20:32:38Z" -> "11-15 22:32" in the user's time zone.
export function formatTime(iso) {
  return new Date(iso).toLocaleString('lt-LT', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}
