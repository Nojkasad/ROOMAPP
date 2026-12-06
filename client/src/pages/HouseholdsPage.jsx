import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api } from '../api.js';
import { Card, Button, Input, ErrorText } from '../components/ui.jsx';

// Home page: my households, create a new one, or join one with an invite code.
export default function HouseholdsPage() {
  const navigate = useNavigate();
  const [households, setHouseholds] = useState(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api('GET', '/households').then((data) => setHouseholds(data.households));
  }, []);

  // Create or join, then open the household straight away.
  async function submit(e, path, body) {
    e.preventDefault();
    setError('');
    try {
      const { household } = await api('POST', path, body);
      navigate(`/h/${household.id}`);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <h1 className="text-2xl font-semibold">Mano namų ūkiai</h1>

      {/* The main action on a phone: scan the code on an appliance. */}
      <Link
        to="/scan"
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-4 text-lg font-medium text-white hover:bg-indigo-700"
      >
        📷 Skenuoti QR kodą
      </Link>

      <Card>
        {households === null && <p className="text-slate-500 dark:text-neutral-400">Kraunama…</p>}
        {households?.length === 0 && <p className="text-slate-500 dark:text-neutral-400">Dar neturi namų ūkio. Sukurk arba prisijunk su kodu.</p>}
        <ul className="divide-y divide-slate-100 dark:divide-neutral-800">
          {households?.map((h) => (
            <li key={h.id}>
              <Link to={`/h/${h.id}`} className="flex justify-between py-3 hover:text-indigo-600 dark:hover:text-indigo-400">
                <span className="font-medium">{h.name}</span>
                <span className="text-sm text-slate-500 dark:text-neutral-400">{h.role === 'OWNER' ? 'Savininkas' : 'Narys'} · {h.memberCount} nariai</span>
              </Link>
            </li>
          ))}
        </ul>
      </Card>

      <ErrorText error={error} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <form onSubmit={(e) => submit(e, '/households', { name })} className="space-y-3">
            <Input label="Naujas namų ūkis" placeholder="pvz. Bendrabutis 204" value={name} onChange={(e) => setName(e.target.value)} required />
            <Button type="submit" className="w-full">Sukurti</Button>
          </form>
        </Card>
        <Card>
          <form onSubmit={(e) => submit(e, '/households/join', { inviteCode: code })} className="space-y-3">
            <Input label="Įstoti į namų ūkį su kodu" placeholder="pvz. DEMO2026" autoCapitalize="characters" value={code} onChange={(e) => setCode(e.target.value)} required />
            <Button type="submit" variant="secondary" className="w-full">Įstoti</Button>
          </form>
        </Card>
      </div>
    </>
  );
}
