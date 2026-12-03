import React, { useEffect, useState } from "react";

function seenKey(userId) {
  return `fq_notes_seen_${userId}`;
}

function readSeen(userId) {
  try {
    return Number(window.localStorage.getItem(seenKey(userId))) || 0;
  } catch {
    return 0;
  }
}

function writeSeen(userId, value) {
  try {
    window.localStorage.setItem(seenKey(userId), String(value));
  } catch {
    // bez localStorage se zpráva ukáže znovu
  }
}

// Zprávy od rodičů (pochvaly a tresty), které dítě ještě nepotvrdilo.
export default function ParentNotes({ api, userId, refreshKey = 0 }) {
  const [notes, setNotes] = useState([]);
  const [seen, setSeen] = useState(() => readSeen(userId));

  useEffect(() => {
    let cancelled = false;
    Promise.resolve(api("/game/my-notes"))
      .then((data) => {
        if (!cancelled) setNotes(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!cancelled) setNotes([]);
      });
    return () => {
      cancelled = true;
    };
  }, [api, refreshKey]);

  const unseen = notes.filter((note) => note.id > seen);
  if (unseen.length === 0) return null;

  function acknowledge() {
    const latest = Math.max(...notes.map((note) => note.id));
    writeSeen(userId, latest);
    setSeen(latest);
  }

  return (
    <section aria-label="Zprávy od rodičů" className="space-y-2">
      {unseen.map((note) => {
        const praise = note.kind === "praise";
        return (
          <div
            key={note.id}
            className={`rounded-2xl border-2 p-4 ${praise ? "border-emerald-300 bg-emerald-50" : "border-amber-300 bg-amber-50"}`}
          >
            <p className="text-sm font-black text-stone-900">
              {praise ? "🌟 Pochvala od rodičů" : "⚠️ Zpráva od rodičů"}
              {note.amount ? ` · ${note.amount > 0 ? "+" : ""}${note.amount} zlata` : ""}
            </p>
            {note.text ? <p className="mt-1 text-sm text-stone-800">{note.text}</p> : null}
          </div>
        );
      })}
      <button
        type="button"
        onClick={acknowledge}
        className="w-full rounded-xl bg-stone-900 px-4 py-2 text-sm font-bold text-white transition hover:bg-stone-700"
      >
        Rozumím
      </button>
    </section>
  );
}
