import React, { useEffect } from "react";

// Krátká bublina po splnění úkolu: kolik XP a zlata dítě získalo, případně oslava celého dne.
export default function CelebrationPop({ celebration, onDone }) {
  useEffect(() => {
    if (!celebration) return undefined;
    const timer = window.setTimeout(onDone, celebration.dayDone ? 3200 : 1800);
    return () => window.clearTimeout(timer);
  }, [celebration, onDone]);

  if (!celebration) return null;
  const parts = [];
  if (celebration.xp) parts.push(`+${celebration.xp} XP`);
  if (celebration.gold) parts.push(`+${celebration.gold} zlata`);

  return (
    <div className="pointer-events-none fixed inset-x-0 top-24 z-[70] flex justify-center px-4" role="status">
      <div className="animate-bounce rounded-2xl bg-emerald-600 px-5 py-3 text-center text-white shadow-lg">
        {celebration.dayDone ? <p className="text-lg font-black">Dnešek máš celý hotový! 🎉</p> : null}
        <p className="font-black">{parts.length > 0 ? parts.join(" · ") : "Splněno!"}</p>
      </div>
    </div>
  );
}
