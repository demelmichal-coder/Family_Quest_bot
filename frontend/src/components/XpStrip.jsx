import React from "react";

function daysWord(count) {
  if (count === 1) return "den";
  return count > 1 && count < 5 ? "dny" : "dní";
}

// Tenký pruh se stavem hráče: level, XP do dalšího levelu, série dní a zlato.
export default function XpStrip({ level, levelXp, levelMax = 100, gold = 0, streak = 0, className = "" }) {
  const percent = Math.min(100, Math.round((levelXp / levelMax) * 100));
  return (
    <div className={`mx-auto w-full max-w-2xl ${className}`}>
      <div className="flex items-center justify-between text-xs text-stone-600">
        <span>
          Level {level} · {levelXp}/{levelMax} XP
        </span>
        <span>
          {streak ? `🔥 ${streak} ${daysWord(streak)} · ` : ""}
          {gold} zlata
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="XP do dalšího levelu"
        aria-valuemin={0}
        aria-valuemax={levelMax}
        aria-valuenow={levelXp}
        className="mt-1 h-1.5 overflow-hidden rounded-full bg-stone-300"
      >
        <div className="h-1.5 rounded-full bg-amber-500" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
