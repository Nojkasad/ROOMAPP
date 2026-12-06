import { useState } from 'react';

// A short list chosen for household chores: quicker to pick from than a full emoji keyboard,
// and no extra library. Stored in Station.icon (a plain string), so any emoji would work.
const EMOJIS = [
  '🧺', '👕', '🧦', '🍽️', '🥣', '🍳', '🧽', '🧼',
  '🗑️', '♻️', '🌱', '🪴', '🌵', '💧', '🚿', '🛁',
  '🚽', '🧹', '🧻', '🛏️', '🪟', '🐕', '🐈', '🐟',
  '🥛', '☕', '🧊', '🔌', '🚲', '📦', '💊', '🌡️',
];

// Button showing the chosen emoji; clicking it opens a grid to choose another.
export function EmojiPicker({ value, onChange }) {
  const [open, setOpen] = useState(false);

  function pick(emoji) {
    onChange(emoji);
    setOpen(false);
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex h-[42px] w-12 items-center justify-center rounded-lg border border-slate-300 dark:border-neutral-600 text-2xl hover:bg-slate-50 dark:hover:bg-neutral-800"
        aria-label="Pasirinkti ikoną"
        aria-expanded={open}
      >
        {value || <span className="text-base text-slate-400 dark:text-neutral-500">🙂+</span>}
      </button>

      {open && (
        <>
          {/* Invisible layer behind the grid: clicking anywhere else closes it */}
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute left-0 z-20 mt-1 w-72 rounded-xl bg-white dark:bg-neutral-900 p-2 shadow-lg ring-1 ring-slate-200 dark:ring-neutral-800">
            <div className="grid grid-cols-8 gap-1">
              {EMOJIS.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => pick(e)}
                  className={`rounded-lg p-1 text-xl hover:bg-slate-100 dark:hover:bg-neutral-700 ${e === value ? 'bg-indigo-100 dark:bg-indigo-900' : ''}`}
                >
                  {e}
                </button>
              ))}
            </div>
            {value && (
              <button type="button" onClick={() => pick('')} className="mt-2 w-full text-sm text-slate-500 dark:text-neutral-400 hover:underline">
                Be ikonos
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
