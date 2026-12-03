import React, { useEffect } from "react";

// Oslava nově získaného odznaku. Zavře se sama, nebo klepnutím.
export default function NewBadgePop({ badges, onDone }) {
  useEffect(() => {
    if (!badges || badges.length === 0) return undefined;
    const timer = window.setTimeout(onDone, 4500);
    return () => window.clearTimeout(timer);
  }, [badges, onDone]);

  if (!badges || badges.length === 0) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 px-6" role="dialog" aria-label="Nový odznak">
      <div className="w-full max-w-xs rounded-3xl bg-white p-6 text-center shadow-xl">
        <p className="text-xs font-black tracking-widest text-amber-600">NOVÝ ODZNAK!</p>
        <p className="mt-2 text-6xl" aria-hidden="true">
          🏅
        </p>
        {badges.map((badge) => (
          <div key={badge.id} className="mt-2">
            <p className="text-xl font-black text-stone-900">{badge.title}</p>
            {badge.description ? <p className="text-sm text-stone-600">{badge.description}</p> : null}
          </div>
        ))}
        <button
          type="button"
          onClick={onDone}
          className="mt-4 w-full rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white transition hover:bg-emerald-700"
        >
          Super!
        </button>
      </div>
    </div>
  );
}
