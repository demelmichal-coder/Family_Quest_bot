import React, { useState } from "react";

function storageKey(userId) {
  return `fq_goal_${userId ?? "anon"}`;
}

function readGoalId(userId) {
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    return raw ? Number(raw) : null;
  } catch {
    return null;
  }
}

function saveGoalId(userId, id) {
  try {
    window.localStorage.setItem(storageKey(userId), String(id));
  } catch {
    // Cíl se jen nezapamatuje.
  }
}

function tasksWord(count) {
  if (count === 1) return "úkol";
  return count > 1 && count < 5 ? "úkoly" : "úkolů";
}

// Karta „Šetřím na“: dítě si vybere odměnu z obchodu a vidí, kolik zlata ještě chybí.
export default function SavingsGoal({ userId = null, rewards = [], gold = 0, avgTaskGold = 0 }) {
  const [goalId, setGoalId] = useState(() => readGoalId(userId));
  const [choosing, setChoosing] = useState(false);
  const goal = rewards.find((reward) => reward.id === goalId) || null;

  function pick(id) {
    setGoalId(id);
    saveGoalId(userId, id);
    setChoosing(false);
  }

  if (rewards.length === 0) return null;

  if (!goal || choosing) {
    return (
      <section aria-label="Šetřím na" className="rounded-2xl bg-white p-4">
        <h2 className="text-sm font-black tracking-wide text-stone-600">ŠETŘÍM NA</h2>
        <p className="mt-1 text-sm text-stone-700">Vyber si odměnu, ke které chceš dojít:</p>
        <ul className="mt-2 space-y-1.5">
          {rewards.map((reward) => (
            <li key={reward.id}>
              <button
                type="button"
                onClick={() => pick(reward.id)}
                className="flex w-full items-center justify-between rounded-xl bg-stone-100 px-3 py-2 text-left text-sm font-semibold text-stone-900 transition hover:bg-stone-200"
              >
                <span>{reward.name}</span>
                <span className="text-xs text-stone-600">{reward.cost} zlata</span>
              </button>
            </li>
          ))}
        </ul>
        {goal ? (
          <button type="button" onClick={() => setChoosing(false)} className="mt-2 text-xs font-semibold text-stone-600 underline">
            Nechat původní cíl
          </button>
        ) : null}
      </section>
    );
  }

  const missing = Math.max(0, goal.cost - gold);
  const percent = goal.cost > 0 ? Math.min(100, Math.round((gold / goal.cost) * 100)) : 100;
  const tasksNeeded = avgTaskGold > 0 ? Math.ceil(missing / avgTaskGold) : null;

  return (
    <section aria-label="Šetřím na" className="rounded-2xl bg-white p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-black tracking-wide text-stone-600">ŠETŘÍM NA</h2>
        <button type="button" onClick={() => setChoosing(true)} className="text-xs font-semibold text-stone-600 underline">
          změnit
        </button>
      </div>
      <div className="mt-1 flex items-center justify-between text-sm">
        <span className="font-bold text-stone-900">{goal.name}</span>
        <span className="text-stone-600">
          {Math.min(gold, goal.cost)}/{goal.cost} zlata
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={`Šetření na ${goal.name}`}
        aria-valuemin={0}
        aria-valuemax={goal.cost}
        aria-valuenow={Math.min(gold, goal.cost)}
        className="mt-1.5 h-2 overflow-hidden rounded-full bg-stone-200"
      >
        <div className="h-2 rounded-full bg-emerald-600" style={{ width: `${percent}%` }} />
      </div>
      <p className="mt-1.5 text-xs font-semibold text-emerald-800">
        {missing === 0
          ? "Máš našetřeno! Jdi do Obchodu a kup si to."
          : `Chybí ti ${missing} zlata${tasksNeeded ? `, to jsou asi ${tasksNeeded} ${tasksWord(tasksNeeded)}` : ""}.`}
      </p>
    </section>
  );
}
