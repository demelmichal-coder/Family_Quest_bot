import React, { useState } from "react";

const QUICK_AMOUNTS = [0, 5, 10, 20];

// Pochvala nebo trest od rodiče: krátká zpráva a volitelně zlato navíc nebo pryč.
export default function ParentNoteForm({ childName, kind, busy = false, onSubmit, onCancel }) {
  const isPraise = kind === "praise";
  const [amount, setAmount] = useState(isPraise ? 5 : 0);
  const [text, setText] = useState("");
  const [error, setError] = useState("");

  function handleSubmit(event) {
    event.preventDefault();
    if (amount === 0 && !text.trim()) {
      setError("Napiš zprávu nebo vyber množství zlata.");
      return;
    }
    setError("");
    onSubmit({ kind, amount, text: text.trim() });
  }

  const tone = isPraise ? "bg-emerald-50 border-emerald-200" : "bg-amber-50 border-amber-200";
  const button = isPraise ? "bg-emerald-600 hover:bg-emerald-700" : "bg-amber-600 hover:bg-amber-700";

  return (
    <form onSubmit={handleSubmit} aria-label={isPraise ? "Pochvala" : "Trest"} className={`mt-2 space-y-2 rounded-xl border p-3 ${tone}`}>
      <p className="text-xs font-bold text-stone-800">
        {isPraise ? `Pochvala pro ${childName}` : `Trest pro ${childName}`}
      </p>
      <div className="flex gap-2" role="group" aria-label={isPraise ? "Kolik zlata přidat" : "Kolik zlata odebrat"}>
        {QUICK_AMOUNTS.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={amount === value}
            onClick={() => setAmount(value)}
            className={`flex-1 rounded-xl border px-2 py-1.5 text-sm font-bold transition ${
              amount === value ? "border-stone-900 bg-stone-900 text-white" : "border-stone-300 bg-white text-stone-800"
            }`}
          >
            {value === 0 ? "bez zlata" : `${isPraise ? "+" : "−"}${value}`}
          </button>
        ))}
      </div>
      <input
        value={text}
        onChange={(event) => setText(event.target.value)}
        maxLength={200}
        aria-label="Zpráva dítěti"
        placeholder={isPraise ? "Třeba: skvěle jsi pomohl s nákupem" : "Třeba: hádka s bráchou"}
        className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-stone-500"
      />
      {error ? (
        <p role="alert" className="text-xs font-semibold text-rose-700">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy}
          className={`flex-1 rounded-xl px-3 py-2 text-sm font-bold text-white transition disabled:opacity-60 ${button}`}
        >
          {busy ? "Odesílám..." : isPraise ? "Pochválit" : "Udělit trest"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm font-bold text-stone-700 transition hover:bg-stone-50"
        >
          Zrušit
        </button>
      </div>
    </form>
  );
}
