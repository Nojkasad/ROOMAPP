import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api.js';
import { Card, Button, ErrorText, EventList } from '../components/ui.jsx';

// What a station's QR code opens: the current state and one big button to move it on.
export default function StationPage() {
  const { slug } = useParams();
  const [station, setStation] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setStation((await api('GET', `/stations/${slug}`)).station);
    } catch (err) {
      setError(err.status === 404 ? 'Stotelė nerasta arba tu nesi šio namų ūkio narys.' : err.message);
    }
  }, [slug]);

  useEffect(() => { load(); }, [load]);

  // Sends the version this page saw. If someone changed the station in the meantime,
  // the server answers 409: we show a note and load the fresh state instead of skipping a step.
  async function advance() {
    setBusy(true);
    setNotice('');
    try {
      setStation((await api('POST', `/stations/${slug}/advance`, { version: station.version })).station);
    } catch (err) {
      if (err.status !== 409) throw err;
      setNotice('Kažkas ką tik pakeitė šią stotelę. Parodyta nauja būsena, spausk dar kartą, jei reikia.');
      await load();
    } finally {
      setBusy(false);
    }
  }

  if (error) {
    return (
      <>
        <ErrorText error={error} />
        <Link to="/" className="inline-block py-1 text-sm text-indigo-600 dark:text-indigo-400">← Mano namų ūkiai</Link>
      </>
    );
  }
  if (!station) return <p className="text-slate-500 dark:text-neutral-400">Kraunama…</p>;

  return (
    <>
      <div>
        <Link to={`/h/${station.householdId}`} className="inline-block py-1 text-sm text-indigo-600 dark:text-indigo-400">← Į namų ūkį</Link>
      </div>

      <Card className="space-y-4 text-center">
        {station.icon && <div className="text-5xl">{station.icon}</div>}
        <h1 className="text-2xl font-semibold">{station.name}</h1>
        <div>
          <p className="text-sm text-slate-500 dark:text-neutral-400">Dabar</p>
          <p className="text-4xl font-bold text-slate-900 dark:text-neutral-100">{station.currentState.name}</p>
        </div>
        <Button onClick={advance} disabled={busy} className="w-full py-4 text-lg">
          Pažymėti: {station.nextState.name}
        </Button>
        {notice && <p className="rounded-lg bg-amber-50 dark:bg-amber-950 p-2 text-sm text-amber-800 dark:text-amber-200">{notice}</p>}
        <p className="text-xs text-slate-500 dark:text-neutral-400">Ciklas: {station.states.map((s) => s.name).join(' → ')} → …</p>
      </Card>

      <Card>
        <h2 className="mb-2 text-lg font-semibold">Paskutiniai pakeitimai</h2>
        <EventList events={station.history} showStation={false} />
      </Card>
    </>
  );
}
