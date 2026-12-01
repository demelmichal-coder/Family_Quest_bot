import React from "react";

function daysWord(count) {
  if (count === 1) return "den";
  return count > 1 && count < 5 ? "dny" : "dní";
}

// Karta hráče: avatar s levelem, jméno, liga, XP do dalšího levelu, zlato a série dní.
export default function PlayerCard({
  avatar,
  name,
  level,
  levelXp,
  levelMax = 100,
  totalXp = 0,
  gold = 0,
  streak = 0,
  leagueName = "",
}) {
  const percent = Math.min(100, Math.round((levelXp / levelMax) * 100));
  const xpMissing = Math.max(0, levelMax - levelXp);

  return (
    <section aria-label="Karta hráče" className="rounded-3xl bg-slate-900 p-4 text-white">
      <div className="flex items-center gap-4">
        <div className="relative shrink-0">
          {avatar}
          <span
            aria-label={`Level ${level}`}
            className="absolute -bottom-1 -right-1 flex h-9 min-w-9 items-center justify-center rounded-full border-2 border-slate-900 bg-amber-400 px-1 text-sm font-black text-slate-900"
          >
            {level}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-black">{name}</h1>
          {leagueName ? <p className="text-xs font-bold tracking-wide text-amber-300">{leagueName.toUpperCase()}</p> : null}
          <p className="text-xs text-slate-300">Level {level} · celkem {totalXp} XP</p>
        </div>
      </div>

      <div className="mt-4">
        <div className="flex items-center justify-between text-xs font-bold">
          <span className="text-amber-300">
            ⚡ {levelXp}/{levelMax} XP
          </span>
          <span className="text-slate-300">
            do levelu {level + 1} chybí {xpMissing}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="XP do dalšího levelu"
          aria-valuemin={0}
          aria-valuemax={levelMax}
          aria-valuenow={levelXp}
          className="mt-1.5 h-3 overflow-hidden rounded-full bg-slate-700"
        >
          <div className="h-3 rounded-full bg-amber-400" style={{ width: `${percent}%` }} />
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-slate-800 px-3 py-2">
          <p className="text-xs font-semibold text-slate-300">Zlato</p>
          <p className="text-xl font-black text-amber-300">🪙 {gold}</p>
        </div>
        <div className="rounded-2xl bg-slate-800 px-3 py-2">
          <p className="text-xs font-semibold text-slate-300">Série</p>
          <p className="text-xl font-black text-orange-300">
            🔥 {streak} {daysWord(streak)}
          </p>
        </div>
      </div>
    </section>
  );
}
