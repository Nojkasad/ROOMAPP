import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import QrScanner from 'qr-scanner';
import { Card, Button } from '../components/ui.jsx';
import { parseStationSlug } from '../lib/stationLink.js';

// In-app QR scanner. A station code opens /s/<slug> inside the app (the same page the phone's own
// camera would open). Notes for iPhone:
//   - the live camera works only over HTTPS (or localhost), so it works in the cloud copy;
//   - Safari has no built-in QR reader, so qr-scanner decodes the frames itself in a worker;
//   - the video must be inline and muted, or Safari opens it full screen / doesn't play it.
// Without a camera (plain http, permission refused) the photo button still works: it opens the
// camera app or the gallery and the code is read from the picture.
const NOT_A_STATION = 'Tai ne ROOMAPP stotelės kodas. Nukreipk kamerą į stotelės QR kodą.';

export default function ScanPage() {
  const navigate = useNavigate();
  const videoRef = useRef(null);
  const fileRef = useRef(null);
  const done = useRef(false); // a code was accepted: ignore further frames
  // starting | scanning | insecure | denied | nocamera
  const [status, setStatus] = useState(window.isSecureContext ? 'starting' : 'insecure');
  const [notice, setNotice] = useState('');

  function open(text) {
    const slug = parseStationSlug(text);
    if (!slug) {
      setNotice(NOT_A_STATION);
      return false;
    }
    done.current = true;
    navigate(`/s/${slug}`);
    return true;
  }

  useEffect(() => {
    if (!window.isSecureContext) return undefined;
    const video = videoRef.current;
    video.setAttribute('playsinline', ''); // iOS Safari: play inside the page, not full screen
    video.muted = true;

    const scanner = new QrScanner(
      video,
      (result) => {
        if (done.current) return;
        if (open(result.data)) scanner.stop();
      },
      {
        preferredCamera: 'environment', // the back camera on phones
        highlightScanRegion: true,
        highlightCodeOutline: true,
        maxScansPerSecond: 10,
        returnDetailedScanResult: true,
      },
    );

    let cancelled = false; // the page was left before the camera finished starting
    scanner
      .start()
      .then(() => { if (!cancelled) setStatus('scanning'); })
      .catch((err) => {
        if (cancelled) return;
        const denied = err?.name === 'NotAllowedError' || /denied|not allowed|permission/i.test(String(err?.message ?? err));
        setStatus(denied ? 'denied' : 'nocamera');
      });

    // Leaving the page turns the camera off (the library also pauses it while the app is in the background).
    return () => {
      cancelled = true;
      scanner.destroy();
    };
  }, []);

  async function scanPhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = ''; // the same photo can be picked again
    if (!file) return;
    setNotice('');
    try {
      const result = await QrScanner.scanImage(file, { returnDetailedScanResult: true });
      open(result.data);
    } catch {
      setNotice('Nuotraukoje QR kodas nerastas. Pabandyk iš arčiau ir su geresniu apšvietimu.');
    }
  }

  const cameraVisible = status === 'starting' || status === 'scanning';

  return (
    <>
      <div>
        <Link to="/" className="inline-block py-1 text-sm text-indigo-600 dark:text-indigo-400">← Mano namų ūkiai</Link>
        <h1 className="text-2xl font-semibold">Skenuoti QR kodą</h1>
      </div>

      <Card className="space-y-3">
        {/* The library draws the scan frame next to the video, so the wrapper must be relative. */}
        <div className={`relative overflow-hidden rounded-lg bg-black ${cameraVisible ? '' : 'hidden'}`}>
          <video ref={videoRef} className="aspect-square w-full object-cover" playsInline muted />
        </div>

        {status === 'starting' && <p className="text-sm text-slate-600 dark:text-neutral-400">Įjungiama kamera… Jei naršyklė klausia, leisk naudoti kamerą.</p>}
        {status === 'scanning' && <p className="text-sm text-slate-600 dark:text-neutral-400">Nukreipk kamerą į stotelės QR kodą.</p>}
        {status === 'insecure' && (
          <p className="text-sm text-slate-600 dark:text-neutral-400">
            Kamera tiesiogiai veikia tik saugiu adresu (https). Čia gali nufotografuoti kodą.
          </p>
        )}
        {status === 'denied' && (
          <p className="text-sm text-slate-600 dark:text-neutral-400">
            Kamera neleidžiama. „iPhone“: Nustatymai → Safari → Kamera → Leisti (arba „aA“ meniu adreso juostoje →
            Svetainės nustatymai). Arba nufotografuok kodą.
          </p>
        )}
        {status === 'nocamera' && <p className="text-sm text-slate-600 dark:text-neutral-400">Kamera nerasta. Gali nufotografuoti kodą arba pasirinkti nuotrauką.</p>}

        {notice && <p className="rounded-lg bg-amber-50 dark:bg-amber-950 p-2 text-sm text-amber-800 dark:text-amber-200">{notice}</p>}

        <input ref={fileRef} type="file" accept="image/*" capture="environment" onChange={scanPhoto} className="hidden" />
        <Button variant={cameraVisible ? 'secondary' : 'primary'} onClick={() => fileRef.current.click()} className="w-full">
          📷 Nufotografuoti kodą
        </Button>
      </Card>
    </>
  );
}
