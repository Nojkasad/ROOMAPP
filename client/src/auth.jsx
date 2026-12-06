import { createContext, useContext, useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router';
import { api } from './api.js';

// Who is logged in, shared with every page through React context.
// The real login lives in the httpOnly cookie; this is only the UI's copy of "who am I".
const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true); // true until /auth/me answers

  // On page load: ask the server whether the cookie is still a valid login.
  useEffect(() => {
    api('GET', '/auth/me')
      .then((data) => setUser(data.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  const value = {
    user,
    loading,
    login: async (username, password) => setUser((await api('POST', '/auth/login', { username, password })).user),
    register: async (form) => setUser((await api('POST', '/auth/register', form)).user),
    // A full page load to a clean /login, on purpose. Clearing `user` in place would make
    // RequireAuth redirect to /login?next=<current page> first, and the next person to log in
    // in this browser would land on a household they're not a member of.
    logout: async () => {
      await api('POST', '/auth/logout');
      window.location.assign('/login');
    },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

// Wrap pages that need a login. Not logged in -> /login?next=<this page>,
// so after scanning a QR code and logging in you land back on the station.
export function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <p className="p-6 text-slate-500 dark:text-neutral-400">Kraunama…</p>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  return children;
}
