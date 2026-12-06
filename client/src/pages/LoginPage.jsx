import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { useAuth } from '../auth.jsx';
import { Card, Button, Input, ErrorText } from '../components/ui.jsx';

// Login (/login) and registration (/register): same page, different mode.
// Separate URLs so registration can be linked directly and the back button works.
// ?next= is passed between the two, so after scanning a QR code you still land on the station.
export default function LoginPage({ mode }) {
  const { user, login, register } = useAuth();
  const [params] = useSearchParams();
  const [form, setForm] = useState({ username: '', password: '', displayName: '' });
  // error.field set = shown under that input; otherwise shown above the button.
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const isLogin = mode === 'login';

  // Where to go after logging in, e.g. the station page whose QR was scanned.
  // Only paths inside this app ("/..."), never another site.
  const next = params.get('next');
  const target = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
  const keepNext = next ? `?next=${encodeURIComponent(next)}` : '';

  if (user) return <Navigate to={target} replace />; // logged in -> the redirect happens on re-render

  const fieldError = (field) => (error?.field === field ? error.message : undefined);
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  async function handleSubmit(e) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (isLogin) await login(form.username, form.password);
      else await register(form);
    } catch (err) {
      setError({ message: err.message, field: err.field });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mx-auto max-w-sm">
      <h1 className="mb-4 text-xl font-semibold">{isLogin ? 'Prisijungimas' : 'Registracija'}</h1>
      <form onSubmit={handleSubmit} className="space-y-3">
        <Input
          label="Vartotojo vardas"
          value={form.username}
          onChange={set('username')}
          autoComplete="username"
          autoCapitalize="none"
          hint={isLogin ? null : '3–30 simbolių: raidės a–z, skaičiai ir _'}
          error={fieldError('username')}
          required
        />
        {!isLogin && (
          <Input
            label="Rodomas vardas (neprivaloma)"
            value={form.displayName}
            onChange={set('displayName')}
            maxLength={50}
            hint="Taip tave matys kiti nariai. Jei tuščia – rodomas vartotojo vardas."
            error={fieldError('displayName')}
          />
        )}
        <Input
          label="Slaptažodis"
          type="password"
          value={form.password}
          onChange={set('password')}
          autoComplete={isLogin ? 'current-password' : 'new-password'}
          hint={isLogin ? null : 'Bent 8 simboliai'}
          error={fieldError('password')}
          required
        />
        <ErrorText error={error && !error.field ? error.message : null} />
        <Button type="submit" disabled={busy} className="w-full">
          {isLogin ? 'Prisijungti' : 'Sukurti paskyrą'}
        </Button>
      </form>
      <Link to={(isLogin ? '/register' : '/login') + keepNext} className="mt-4 inline-block text-sm text-indigo-600 dark:text-indigo-400 hover:underline">
        {isLogin ? 'Neturi paskyros? Registruokis' : 'Jau turi paskyrą? Prisijunk'}
      </Link>
      {/* Demo accounts: only in development (npm run dev), never in a production build */}
      {isLogin && import.meta.env.DEV && (
        <p className="mt-2 text-xs text-slate-500 dark:text-neutral-400">Demo (slaptažodis demo1234): tomas, ieva – „Demo namai“; jonas, ona – „Bendrabutis 204“</p>
      )}
    </Card>
  );
}
