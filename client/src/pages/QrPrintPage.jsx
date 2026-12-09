import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api } from '../api.js';
import { Button, Card, ErrorText } from '../components/ui.jsx';

// Printable QR stickers. /h/:householdId/qr prints every station of the household,
// /h/:householdId/qr/:slug just one. On screen: instructions + a print button; on paper
// (print: classes) only the stickers. The QR image is SVG from the server, so it stays sharp
// at any size. Stickers are always black on white, also in dark mode, so the preview looks
// like the paper.
export default function QrPrintPage() {
  const { householdId, slug } = useParams();
  const [household, setHousehold] = useState(null);
  const [stations, setStations] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([api('GET', `/households/${householdId}`), api('GET', `/households/${householdId}/stations`)])
      .then(([h, s]) => {
        setHousehold(h.household);
        setStations(slug ? s.stations.filter((st) => st.slug === slug) : s.stations);
      })
      .catch((err) => setError(err.status === 404 ? 'Namų ūkis nerastas arba tu nesi jo narys.' : err.message));
  }, [householdId, slug]);

  const back = (
    <Link to={`/h/${householdId}`} className="inline-block py-1 text-sm text-indigo-600 dark:text-indigo-400 print:hidden">
      ← Į namų ūkį
    </Link>
  );

  if (error) return <>{back}<ErrorText error={error} /></>;
  if (!stations) return <p className="text-slate-500 dark:text-neutral-400">Kraunama…</p>;
  if (stations.length === 0) {
    return <>{back}<p>{slug ? 'Stotelė nerasta.' : 'Šiame namų ūkyje dar nėra stotelių.'}</p></>;
  }

  return (
    <>
      <div className="print:hidden">
        {back}
        <h1 className="text-2xl font-semibold">
          {slug ? `QR kodas: ${stations[0].name}` : `QR kodai: ${household.name}`}
        </h1>
      </div>

      <Card className="space-y-2 text-sm print:hidden">
        <h2 className="text-lg font-semibold">Kaip naudoti</h2>
        <ol className="list-decimal space-y-1 pl-5 text-slate-700 dark:text-neutral-300">
          <li>Atspausdink šį puslapį (geriausia – lipnus popierius arba priklijuok lipnia juosta).</li>
          <li>Iškirpk kodą ir priklijuok ant prietaiso ar vietos, pvz., ant skalbimo mašinos.</li>
          <li>
            Nuskenuok telefono kamera arba programoje – „📷 Skenuoti QR kodą“. Atsidarys stotelė, kurioje vienu
            paspaudimu pažymi, kas padaryta.
          </li>
        </ol>
        <p className="text-slate-500 dark:text-neutral-400">
          Kodas veikia tik šio namų ūkio nariams: kiti, nuskenavę jį, pamatys „Stotelė nerasta“.
        </p>
        <Button onClick={() => window.print()} className="w-full">🖨 Spausdinti</Button>
      </Card>

      <div className={`grid gap-4 ${stations.length > 1 ? 'sm:grid-cols-2 print:grid-cols-2' : ''}`}>
        {stations.map((st) => <Sticker key={st.id} station={st} large={stations.length === 1} />)}
      </div>
    </>
  );
}

// One sticker: icon + name, the QR code, a short hint and the link for typing it in by hand.
function Sticker({ station, large }) {
  return (
    <figure
      className={`mx-auto flex w-full break-inside-avoid flex-col items-center gap-2 rounded-xl border-2 border-dashed border-slate-300 bg-white p-4 text-center text-black ${
        large ? 'max-w-sm' : 'max-w-xs'
      } print:border-slate-400`}
    >
      <figcaption className="text-2xl font-bold">
        {station.icon && <span className="mr-1">{station.icon}</span>}
        {station.name}
      </figcaption>
      <img src={`/api/stations/${station.slug}/qr`} alt={`QR kodas: ${station.name}`} className="aspect-square w-full" />
      <p className="text-sm font-medium">Nuskenuok ir pažymėk, kas padaryta</p>
      <p className="break-all text-[10px] text-slate-500">{station.url}</p>
    </figure>
  );
}
