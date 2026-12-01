import React, { useState } from "react";

// Krátký formulář pro vrácení úkolu dítěti k opravě (důvod je nepovinný).
export default function ReturnReasonForm({ taskTitle, busy = false, onSubmit, onCancel }) {
  const [reason, setReason] = useState("");

  function handleSubmit(event) {
    event.preventDefault();
    onSubmit(reason.trim());
  }

  return (
    <form onSubmit={handleSubmit} className="mt-2 space-y-2 rounded-xl bg-rose-50 p-3">
      <label className="block">
        <span className="mb-1 block text-xs font-semibold text-rose-900">Proč vracíš „{taskTitle}“? (nepovinné)</span>
        <input
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          maxLength={300}
          placeholder="Třeba: chybí fotka, nádobí není umyté"
          className="w-full rounded-xl border border-rose-200 bg-white px-3 py-2 text-sm text-stone-900 outline-none focus:border-rose-400"
        />
      </label>
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={busy}
          className="flex-1 rounded-xl bg-rose-600 px-3 py-2 text-sm font-bold text-white transition hover:bg-rose-700 disabled:opacity-60"
        >
          {busy ? "Vracím..." : "Vrátit dítěti"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-xl bg-white px-3 py-2 text-sm font-semibold text-stone-700 transition hover:bg-stone-100"
        >
          Zrušit
        </button>
      </div>
    </form>
  );
}
