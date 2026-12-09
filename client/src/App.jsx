import { Routes, Route, Link } from 'react-router';
import { RequireAuth } from './auth.jsx';
import { Layout } from './components/Layout.jsx';
import LoginPage from './pages/LoginPage.jsx';
import HouseholdsPage from './pages/HouseholdsPage.jsx';
import HouseholdPage from './pages/HouseholdPage.jsx';
import StationPage from './pages/StationPage.jsx';
import ScanPage from './pages/ScanPage.jsx';
import QrPrintPage from './pages/QrPrintPage.jsx';

// Every screen of the app. Pages that need a login are wrapped in RequireAuth.
export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/login" element={<LoginPage key="login" mode="login" />} />
        <Route path="/register" element={<LoginPage key="register" mode="register" />} />
        <Route path="/" element={<RequireAuth><HouseholdsPage /></RequireAuth>} />
        <Route path="/h/:householdId" element={<RequireAuth><HouseholdPage /></RequireAuth>} />
        {/* Printable QR stickers: all stations, or one */}
        <Route path="/h/:householdId/qr" element={<RequireAuth><QrPrintPage /></RequireAuth>} />
        <Route path="/h/:householdId/qr/:slug" element={<RequireAuth><QrPrintPage /></RequireAuth>} />
        {/* What a station's QR code opens */}
        <Route path="/s/:slug" element={<RequireAuth><StationPage /></RequireAuth>} />
        {/* In-app QR scanner: reads a station code and opens /s/<slug> */}
        <Route path="/scan" element={<RequireAuth><ScanPage /></RequireAuth>} />
        <Route path="*" element={<p>Puslapis nerastas. <Link to="/" className="text-indigo-600 dark:text-indigo-400">Į pradžią</Link></p>} />
      </Routes>
    </Layout>
  );
}
