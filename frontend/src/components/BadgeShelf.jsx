import React from "react";

// Police s odznaky: získané svítí, ostatní jsou šedé se zámkem, aby bylo vidět, co se dá získat.
export default function BadgeShelf({ achievements = [] }) {
  if (achievements.length === 0) return null;
  const unlocked = achievements.filter((item) => item.unlocked);
  const nextUp = achievements
    .filter((item) => !item.unlocked && item.target > 0)
    .sort((a, b) => b.progress / b.target - a.progress / a.target)[0];

  return (
    <section aria-label="Odznaky" className="rounded-2xl bg-white p-4">
      <h2 className="text-sm font-black tracking-wide text-stone-600">
        ODZNAKY · {unlocked.length} Z {achievements.length}
      </h2>
      <ul className="mt-3 grid grid-cols-5 gap-2 text-center">
        {achievements.map((item) => (
          <li key={item.id} title={item.description}>
            <span
              className={`mx-auto flex h-11 w-11 items-center justify-center rounded-full text-xl ${
                item.unlocked ? "bg-amber-100" : "bg-stone-100 grayscale"
              }`}
            >
              {item.unlocked ? item.icon || "⭐" : "🔒"}
            </span>
            <span
              className={`mt-1 block text-[11px] leading-tight ${item.unlocked ? "font-semibold text-stone-800" : "text-stone-500"}`}
            >
              {item.title}
            </span>
          </li>
        ))}
      </ul>
      {nextUp ? (
        <p className="mt-3 text-xs text-stone-600">
          Další odznak: <span className="font-semibold text-stone-800">{nextUp.title}</span> ({nextUp.progress}/{nextUp.target}) –{" "}
          {nextUp.description}
        </p>
      ) : (
        <p className="mt-3 text-xs font-semibold text-emerald-800">Máš všechny odznaky, to je skvělé!</p>
      )}
    </section>
  );
}
