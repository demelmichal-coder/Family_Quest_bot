import React, { useState } from "react";
import { ONBOARDING_MESSAGES } from "../constants/messages";
import { ROLE_CHILD } from "../constants/roles";
import { getErrorMessage } from "../utils/errors";

function Onboarding({ user, api, onJoined, onSwitchAccount }) {
  const [mode, setMode] = useState("create");
  const [familyName, setFamilyName] = useState("");
  const [username, setUsername] = useState(user?.username || "");
  const [inviteCode, setInviteCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleCreate(event) {
    event.preventDefault();
    setBusy(true);
    setError("");

    try {
      await api("/family/create", {
        method: "POST",
        body: {
          family_name: familyName.trim(),
          user_name: username.trim(),
        },
        includeTelegramHeaders: false,
      });
      await onJoined();
    } catch (joinError) {
      setError(getErrorMessage(joinError, ONBOARDING_MESSAGES.createFamilyError));
    } finally {
      setBusy(false);
    }
  }

  async function handleJoin(event) {
    event.preventDefault();
    setBusy(true);
    setError("");

    try {
      await api("/family/join", {
        method: "POST",
        body: {
          family_code: inviteCode.trim().toUpperCase(),
          role: ROLE_CHILD,
          user_name: username.trim(),
        },
        includeTelegramHeaders: false,
      });
      await onJoined();
    } catch (joinError) {
      setError(getErrorMessage(joinError, ONBOARDING_MESSAGES.joinFamilyError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-stone-50 px-4 py-8">
      <div className="mx-auto max-w-3xl rounded-3xl bg-white p-6 shadow-sm">
        <div className="text-sm font-bold uppercase tracking-[0.3em] text-emerald-700">
          Family Quest
        </div>
        <h1 className="mt-3 text-4xl font-black text-stone-900">Nastavení rodiny</h1>
        <p className="mt-3 text-sm text-stone-700">
          Nejdřív je potřeba založit rodinu nebo se připojit pomocí kódu od rodiče.
        </p>
        <button
          type="button"
          onClick={onSwitchAccount}
          className="mt-4 w-full rounded-xl border border-stone-300 bg-stone-100 px-4 py-3 text-sm font-bold text-stone-800 transition hover:bg-stone-200"
        >
          Mám už účet a rodinu, chci se přihlásit jiným profilem
        </button>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl bg-emerald-50 p-4">
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-700">Rodič</div>
            <div className="mt-2 text-sm font-semibold text-emerald-900">
              Správa dětí, úkolů, odměn a rodinného žebříčku.
            </div>
          </div>
          <div className="rounded-2xl border border-amber-300/50 bg-amber-50/80 p-4">
            <div className="text-xs font-bold uppercase tracking-[0.2em] text-amber-700">Dítě</div>
            <div className="mt-2 text-sm font-semibold text-amber-950">
              Plnění misí, sbírání XP a nákup odměn za zlato.
            </div>
          </div>
        </div>

        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={() => setMode("create")}
            className={`rounded-2xl px-4 py-3 text-sm font-bold transition ${
              mode === "create"
                ? "bg-emerald-600 text-white"
                : "bg-stone-100 text-stone-800 hover:bg-stone-200"
            }`}
          >
            Vytvořit rodinu
          </button>
          <button
            type="button"
            onClick={() => setMode("join")}
            className={`rounded-2xl px-4 py-3 text-sm font-bold transition ${
              mode === "join"
                ? "bg-emerald-600 text-white"
                : "bg-yellow-100 text-yellow-950 hover:bg-yellow-200"
            }`}
          >
            Připojit se kódem
          </button>
        </div>

        {error ? (
          <div className="mt-4 rounded-2xl border border-rose-400/40 bg-rose-400/10 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        ) : null}

        {mode === "create" ? (
          <form className="mt-6 space-y-4" onSubmit={handleCreate}>
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-stone-700">Tvoje jméno</span>
              <input
                required
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-stone-900"
                placeholder="Třeba Mamka"
              />
            </label>
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-stone-700">Název rodiny</span>
              <input
                required
                value={familyName}
                onChange={(event) => setFamilyName(event.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-stone-900"
                placeholder="Třeba Demelovi"
              />
            </label>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-emerald-600 px-4 py-3 font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {busy ? "Zakládám..." : "Založit rodinu jako rodič"}
            </button>
          </form>
        ) : (
          <form className="mt-6 space-y-4" onSubmit={handleJoin}>
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-stone-700">Tvoje jméno</span>
              <input
                required
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-stone-900"
                placeholder="Třeba Kuba"
              />
            </label>
            <label className="block">
              <span className="mb-2 block text-sm font-semibold text-stone-700">Kód rodiny</span>
              <input
                required
                value={inviteCode}
                onChange={(event) => setInviteCode(event.target.value)}
                className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-stone-900 uppercase"
                placeholder="ABC123"
              />
            </label>
            <p className="rounded-xl bg-stone-100 px-4 py-3 text-sm text-stone-600">
              Připojíš se jako dítě. Druhého rodiče povýší stávající rodič v administraci
              (Členové rodiny).
            </p>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-2xl bg-yellow-400 px-4 py-3 font-bold text-yellow-950 transition hover:bg-yellow-300 disabled:opacity-60"
            >
              {busy ? "Připojuji..." : "Připojit se do rodiny"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default Onboarding;
