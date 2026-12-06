import { Link } from 'react-router';
import { useAuth } from '../auth.jsx';

// Top bar + page width, shared by every page.
export function Layout({ children }) {
  const { user, logout } = useAuth();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-neutral-950 dark:text-neutral-100">
      <header className="border-b border-slate-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
          <Link to="/" className="text-lg font-bold text-slate-900 dark:text-neutral-100">ROOMAPP</Link>
          {user && (
            <div className="flex items-center gap-3 text-sm">
              <Link to="/scan" className="rounded-lg bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-700">📷 Skenuoti</Link>
              <span className="text-slate-600 dark:text-neutral-400">{user.displayName}</span>
              <button onClick={logout} className="text-indigo-600 dark:text-indigo-400 hover:underline">Atsijungti</button>
            </div>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-2xl space-y-4 p-4">{children}</main>
    </div>
  );
}
