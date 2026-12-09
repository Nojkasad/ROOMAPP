import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Card, Button, Input, ErrorText, EventList, CopyButton } from '../components/ui.jsx';
import { EmojiPicker } from '../components/EmojiPicker.jsx';

// One household: its stations (with QR codes), a form to add a station, members and history.
export default function HouseholdPage() {
  const { householdId } = useParams();
  const [household, setHousehold] = useState(null);
  const [stations, setStations] = useState([]);
  const [events, setEvents] = useState([]);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);

  // Three requests in parallel; the server checks membership on each one.
  const load = useCallback(async () => {
    try {
      const [h, s, e] = await Promise.all([
        api('GET', `/households/${householdId}`),
        api('GET', `/households/${householdId}/stations`),
        api('GET', `/households/${householdId}/events`),
      ]);
      setHousehold(h.household);
      setStations(s.stations);
      setEvents(e.events);
    } catch (err) {
      setError(err.status === 404 ? 'Namų ūkis nerastas arba tu nesi jo narys.' : err.message);
    }
  }, [householdId]);

  useEffect(() => { load(); }, [load]);

  if (error) {
    return (
      <>
        <ErrorText error={error} />
        <Link to="/" className="inline-block py-1 text-sm text-indigo-600 dark:text-indigo-400">← Mano namų ūkiai</Link>
      </>
    );
  }
  if (!household) return <p className="text-slate-500 dark:text-neutral-400">Kraunama…</p>;
  const isOwner = household.role === 'OWNER';

  return (
    <>
      <div>
        <Link to="/" className="inline-block py-1 text-sm text-indigo-600 dark:text-indigo-400">← Mano namų ūkiai</Link>
        <h1 className="text-2xl font-semibold">{household.name}</h1>
      </div>

      <Card className="space-y-2 text-sm">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-slate-600 dark:text-neutral-400">Pakvietimo kodas:</span>
          <b className="font-mono text-base tracking-wider">{household.inviteCode}</b>
          <CopyButton text={household.inviteCode} label="Kopijuoti kodą" />
        </div>
        <p className="text-slate-600 dark:text-neutral-400">
          Nariai: <span className="text-slate-900 dark:text-neutral-100">{household.members.map((m) => m.displayName).join(', ')}</span>
        </p>
      </Card>

      <SettingsCard household={household} onSaved={load} />

      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">Stotelės</h2>
        {stations.length > 0 && (
          <Link to={`/h/${householdId}/qr`} className="text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline">
            🖨 Visų QR kodai
          </Link>
        )}
      </div>
      {stations.length === 0 && (
        <p className="text-slate-500 dark:text-neutral-400">
          {isOwner ? 'Dar nėra stotelių. Sukurk pirmą žemiau.' : 'Dar nėra stotelių. Jas sukuria namų ūkio savininkas.'}
        </p>
      )}
      {stations.map((s) => <StationCard key={s.id} station={s} isOwner={isOwner} onChanged={load} />)}

      {/* Only the OWNER creates stations (the server answers 403 to a member).
          Creating is rare, so the form stays hidden behind a button. Exception: an empty
          household shows it straight away, so a new owner knows what to do. */}
      {!isOwner ? null : showForm || stations.length === 0 ? (
        <NewStationForm
          householdId={householdId}
          onCreated={() => { setShowForm(false); load(); }}
          onCancel={stations.length > 0 ? () => setShowForm(false) : null}
        />
      ) : (
        <Button variant="secondary" onClick={() => setShowForm(true)} className="w-full">
          + Nauja stotelė
        </Button>
      )}

      <Card>
        <h2 className="mb-2 text-lg font-semibold">Istorija</h2>
        <EventList events={events} />
      </Card>

      <LeaveButton household={household} />
    </>
  );
}

// Leave the household. The confirm text says what will happen, using the same rules as the server
// (services/households.js leaveHousehold): the owner hands over to the earliest member,
// and the last person leaving deletes the household for good.
function LeaveButton({ household }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const others = household.members.filter((m) => m.id !== user.id); // ordered by joining time
  let warning = `Palikti „${household.name}“? Nebematysi jo stotelių ir istorijos.`;
  if (others.length === 0) {
    warning = `Esi paskutinis narys. Palikus „${household.name}“ bus visam laikui ištrintas kartu su stotelėmis, QR kodais ir istorija. Tęsti?`;
  } else if (household.role === 'OWNER') {
    warning = `Palikti „${household.name}“? Savininku taps ${others[0].displayName}.`;
  }

  async function leave() {
    if (!window.confirm(warning)) return;
    setBusy(true);
    setError('');
    try {
      await api('POST', `/households/${household.id}/leave`);
      navigate('/');
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button variant="secondary" onClick={leave} disabled={busy} className="w-full text-red-700 dark:text-red-400">
        Palikti namų ūkį
      </Button>
      <ErrorText error={error} />
    </div>
  );
}

// This household's own settings (client configuration). Only the OWNER can change them;
// the server enforces that too (PATCH .../settings answers 403 to a member).
function SettingsCard({ household, onSaved }) {
  const current = household.settings.undoWindowSeconds;
  const [value, setValue] = useState(String(current));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const isOwner = household.role === 'OWNER';

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('PATCH', `/households/${household.id}/settings`, { undoWindowSeconds: Number(value) });
      await onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="space-y-2 text-sm">
      <h2 className="text-lg font-semibold">Nustatymai</h2>
      {isOwner ? (
        <form onSubmit={save} className="flex items-end gap-2">
          <div className="flex-1">
            <Input
              label="Kiek sekundžių galima atšaukti veiksmą"
              type="number"
              min={10}
              max={300}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              hint="Nuo 10 iki 300 s. Galioja tik šiam namų ūkiui."
              error={error || undefined}
            />
          </div>
          <Button type="submit" disabled={busy || Number(value) === current} className="mb-6">Išsaugoti</Button>
        </form>
      ) : (
        <p className="text-slate-600 dark:text-neutral-400">
          Veiksmą galima atšaukti per <b className="text-slate-900 dark:text-neutral-100">{current} s</b>. Keisti gali tik savininkas.
        </p>
      )}
    </Card>
  );
}

// A station card is information only: name and current state, press it to see the latest changes
// and the QR code. Changing the state happens on the station page the QR opens (/s/<slug>).
// From the open card the owner can edit or delete the station (the server allows only the OWNER);
// every member can print its QR code.
function StationCard({ station, isOwner, onChanged }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const printLink = `/h/${station.householdId}/qr/${station.slug}`;

  if (editing) {
    return (
      <EditStationForm
        station={station}
        onDone={async () => {
          setEditing(false);
          await onChanged(); // reload either way: after a conflict the card must show the real state
        }}
      />
    );
  }

  return (
    // Not <Card>: its padding would wrap the button, and the whole card should be clickable.
    <section className="rounded-xl bg-white dark:bg-neutral-900 shadow-sm ring-1 ring-slate-200 dark:ring-neutral-800">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 rounded-xl p-4 text-left hover:bg-slate-50 dark:hover:bg-neutral-800"
      >
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-semibold">
            {station.icon && <span className="mr-1">{station.icon}</span>}
            {station.name}
          </h3>
          <p>
            <span className="text-slate-500 dark:text-neutral-400">Dabar: </span>
            <b className="text-slate-900 dark:text-neutral-100">{station.currentState.name}</b>
          </p>
        </div>
        <span aria-hidden="true" className={`text-slate-400 dark:text-neutral-500 transition-transform ${open ? 'rotate-180' : ''}`}>▾</span>
      </button>
      {open && (
        <div className="border-t border-slate-100 dark:border-neutral-800">
          <div className="flex gap-4 p-4 pt-3">
            <div className="min-w-0 flex-1">
              <h4 className="text-sm font-medium text-slate-600 dark:text-neutral-400">Paskutiniai pakeitimai</h4>
              <EventList events={station.history} showStation={false} />
            </div>
            {/* The small QR opens the printable sticker */}
            <Link to={printLink} title="Padidinti ir spausdinti" className="shrink-0">
              <img src={`/api/stations/${station.slug}/qr`} alt={`QR: ${station.name}`} className="h-24 w-24 rounded bg-white p-1" />
            </Link>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 px-4 pb-3 text-sm font-medium">
            {isOwner && (
              <button type="button" onClick={() => setEditing(true)} className="text-indigo-600 dark:text-indigo-400 hover:underline">
                ✎ Redaguoti stotelę
              </button>
            )}
            <Link to={printLink} className="text-indigo-600 dark:text-indigo-400 hover:underline">🖨 Spausdinti QR</Link>
          </div>
        </div>
      )}
    </section>
  );
}

const MIN_STATES = 2;
const MAX_STATES = 10;

// A form row for one state. `key` keeps React's inputs stable when rows are removed;
// `id` is the saved state's id (null for a new one), so the server can tell renames from new states.
let nextRowKey = 0;
const stateRow = (state) => ({ key: nextRowKey++, id: state?.id ?? null, name: state?.name ?? '' });

function NewStationForm({ householdId, onCreated, onCancel }) {
  async function create({ name, icon, rows }) {
    await api('POST', `/households/${householdId}/stations`, { name, icon, states: rows.map((r) => r.name) });
    onCreated();
  }
  return (
    <StationForm
      title="Nauja stotelė"
      initial={{ name: '', icon: '', rows: [stateRow(), stateRow()] }}
      submitLabel="Sukurti stotelę"
      onSubmit={create}
      onCancel={onCancel}
    />
  );
}

// Edit or delete an existing station. Only the owner gets here (the server allows editing and
// deleting to the OWNER only). The server applies the same rules (planCycleEdit): the current
// state can't be removed, removed states are archived so the history keeps them, and an edit
// made from an out-of-date page gets 409.
function EditStationForm({ station, onDone }) {
  const [deleteError, setDeleteError] = useState('');

  async function save({ name, icon, rows }) {
    try {
      await api('PATCH', `/stations/${station.slug}`, {
        version: station.version,
        name,
        icon,
        states: rows.map(({ id, name: stateName }) => (id ? { id, name: stateName } : { name: stateName })),
      });
    } catch (err) {
      if (err.status === 409) throw new Error('Kažkas ką tik pakeitė šią stotelę. Spausk „Atšaukti“ ir redaguok iš naujo.');
      throw err;
    }
    await onDone();
  }

  async function remove() {
    const ok = window.confirm(
      `Ištrinti „${station.name}“? Kartu bus ištrinta jos istorija, o atspausdintas QR kodas nebeveiks.`,
    );
    if (!ok) return;
    setDeleteError('');
    try {
      await api('DELETE', `/stations/${station.slug}`);
      await onDone();
    } catch (err) {
      setDeleteError(err.message);
    }
  }

  const current = station.currentState;
  return (
    <StationForm
      title={`Redaguoti: ${station.name}`}
      initial={{ name: station.name, icon: station.icon ?? '', rows: station.states.map(stateRow) }}
      lockedStateId={current.id}
      lockedMessage={`„${current.name}“ yra dabartinė būsena – jos pašalinti negalima`}
      submitLabel="Išsaugoti"
      onSubmit={save}
      onCancel={onDone}
      footer={
        <div className="space-y-2 border-t border-slate-100 dark:border-neutral-800 pt-3">
          <Button type="button" variant="secondary" onClick={remove} className="w-full text-red-700 dark:text-red-400">
            Ištrinti stotelę
          </Button>
          <ErrorText error={deleteError} />
        </div>
      }
    />
  );
}

// Shared by creating and editing: icon, name and one row per state, in cycle order
// (the last state loops back to the first). Each row is a separate field so a reminder timer
// can later be added next to the name.
// lockedStateId: a row that can't be removed (the station's current state when editing).
function StationForm({ title, initial, lockedStateId = null, lockedMessage = '', submitLabel, onSubmit, onCancel, footer = null }) {
  const [name, setName] = useState(initial.name);
  const [icon, setIcon] = useState(initial.icon);
  const [rows, setRows] = useState(initial.rows);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const setRowName = (key, value) => setRows(rows.map((r) => (r.key === key ? { ...r, name: value } : r)));
  const addRow = () => {
    setRows([...rows, stateRow()]);
    setError('');
  };
  const atMinimum = rows.length <= MIN_STATES;
  const minMessage = `Stotelė turi turėti bent ${MIN_STATES} būsenas`;
  // A row that can't be removed keeps its ✕ visible but grey. Hovering shows why (title);
  // phones have no hover, so tapping it shows the same message instead.
  const whyNot = (r) => (atMinimum ? minMessage : r.id !== null && r.id === lockedStateId ? lockedMessage : '');
  function removeRow(r) {
    const reason = whyNot(r);
    if (reason) return setError(reason);
    setRows(rows.filter((x) => x.key !== r.key));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await onSubmit({ name, icon, rows });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} className="space-y-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        <div>
          <span className="mb-1 block text-sm text-slate-600 dark:text-neutral-400">Ikona ir pavadinimas</span>
          <div className="flex gap-2">
            <EmojiPicker value={icon} onChange={setIcon} />
            <input
              className="min-w-0 flex-1 rounded-lg border border-slate-300 dark:border-neutral-600 px-3 py-2 focus:border-indigo-500 focus:outline-none"
              placeholder="pvz. Gėlės"
              aria-label="Pavadinimas"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={50}
              required
            />
          </div>
        </div>
        <div className="space-y-2">
          <span className="block text-sm text-slate-600 dark:text-neutral-400">Būsenos (ciklo tvarka, po paskutinės grįžtama į pirmą)</span>
          {rows.map((r, i) => {
            const reason = whyNot(r);
            return (
              <div key={r.key} className="flex items-center gap-2">
                <span className="w-5 text-right text-sm text-slate-400 dark:text-neutral-500">{i + 1}.</span>
                <input
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 dark:border-neutral-600 px-3 py-2 focus:border-indigo-500 focus:outline-none"
                  placeholder={['pvz. Sausa', 'pvz. Palaistyta'][i] ?? 'Būsenos pavadinimas'}
                  aria-label={`Būsena ${i + 1}`}
                  value={r.name}
                  onChange={(e) => setRowName(r.key, e.target.value)}
                  maxLength={30}
                  required
                />
                {/* Later: preset timer input for this state goes here */}
                <button
                  type="button"
                  onClick={() => removeRow(r)}
                  // aria-disabled instead of disabled: a disabled button gets no hover/click,
                  // so the tooltip and the tap message would never show.
                  aria-disabled={Boolean(reason)}
                  title={reason || `Pašalinti būseną ${i + 1}`}
                  className={`rounded-lg px-2 py-1 ${
                    reason ? 'cursor-not-allowed text-slate-300 dark:text-neutral-600' : 'text-slate-400 dark:text-neutral-500 hover:bg-slate-100 dark:hover:bg-neutral-700 hover:text-red-600 dark:hover:text-red-400'
                  }`}
                  aria-label={`Pašalinti būseną ${i + 1}`}
                >
                  ✕
                </button>
              </div>
            );
          })}
          {rows.length < MAX_STATES && (
            <button type="button" onClick={addRow} className="text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:underline">
              + Pridėti būseną
            </button>
          )}
        </div>
        <ErrorText error={error} />
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>{submitLabel}</Button>
          {onCancel && <Button type="button" variant="secondary" onClick={onCancel}>Atšaukti</Button>}
        </div>
        {footer}
      </form>
    </Card>
  );
}
