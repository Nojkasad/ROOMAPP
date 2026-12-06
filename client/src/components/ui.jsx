import { useId, useState } from 'react';
import { formatTime } from '../api.js';

// Small shared building blocks so every page looks the same.

export function Card({ children, className = '' }) {
  return <section className={`rounded-xl bg-white dark:bg-neutral-900 p-4 shadow-sm ring-1 ring-slate-200 dark:ring-neutral-800 ${className}`}>{children}</section>;
}

export function Button({ children, variant = 'primary', className = '', ...props }) {
  const styles = {
    primary: 'bg-indigo-600 text-white hover:bg-indigo-700',
    secondary: 'bg-slate-100 dark:bg-neutral-800 text-slate-800 dark:text-neutral-200 hover:bg-slate-200 dark:hover:bg-neutral-700',
  }[variant];
  return (
    <button
      className={`rounded-lg px-4 py-2 font-medium disabled:opacity-50 ${styles} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

// Label linked to the input by id/htmlFor, so screen readers announce the field's name.
// Optional hint shows the rule before the user submits (and is read out too, via aria-describedby).
// Optional error marks the field invalid (red border + aria-invalid) and is read out after the hint.
export function Input({ label, hint, error, ...props }) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  const border = error
    ? 'border-red-500 focus:border-red-600'
    : 'border-slate-300 dark:border-neutral-600 focus:border-indigo-500';
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm text-slate-600 dark:text-neutral-400">{label}</label>
      <input
        id={id}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        className={`w-full rounded-lg border px-3 py-2 focus:outline-none ${border}`}
        {...props}
      />
      {hint && <p id={`${id}-hint`} className="mt-1 text-xs text-slate-500 dark:text-neutral-400">{hint}</p>}
      {error && <p id={`${id}-error`} className="mt-1 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}

export function ErrorText({ error }) {
  return error ? <p className="text-sm text-red-600 dark:text-red-400">{error}</p> : null;
}

// Copies text to the clipboard and says so for 2 seconds.
// The clipboard API needs https or localhost; anywhere else we show the text to copy by hand.
export function CopyButton({ text, label }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Nukopijuok:', text);
    }
  }
  return (
    <button type="button" onClick={copy} className="rounded-md bg-slate-100 dark:bg-neutral-800 px-2 py-1 text-xs font-medium text-slate-700 dark:text-neutral-200 hover:bg-slate-200 dark:hover:bg-neutral-700">
      {copied ? 'Nukopijuota ✓' : label}
    </button>
  );
}

// History rows: who and when on the first line, what changed on the second.
// Every row has the same two-line shape, so the list doesn't look ragged.
export function EventList({ events, showStation = true }) {
  if (!events.length) return <p className="text-sm text-slate-500 dark:text-neutral-400">Dar nieko neįvyko.</p>;
  return (
    <ul className="divide-y divide-slate-100 dark:divide-neutral-800">
      {events.map((e) => (
        <li key={e.id} className="py-2 text-sm">
          <div className="flex justify-between gap-3 text-xs text-slate-500 dark:text-neutral-400">
            <span className="font-medium text-slate-700 dark:text-neutral-200">{e.user.displayName}</span>
            <span>{formatTime(e.createdAt)}</span>
          </div>
          <div>
            {showStation && <>{e.station.icon && `${e.station.icon} `}{e.station.name}: </>}
            {e.from} → <b>{e.to}</b>
          </div>
        </li>
      ))}
    </ul>
  );
}
