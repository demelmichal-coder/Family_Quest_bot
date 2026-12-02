import React, { useEffect, useState } from "react";

// Denní truhla: po splnění všech dnešních úkolů si dítě otevře truhlu s malým bonusem ve zlatě.
export default function DailyChest({ api, refreshKey = 0, onOpened }) {
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [reward, setReward] = useState(null);
  const [rewardXp, setRewardXp] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.resolve(api("/game/chest-status"))
      .then((data) => {
        if (!cancelled) setStatus(data);
      })
      .catch(() => {
        if (!cancelled) setStatus(null);
      });
    return () => {
      cancelled = true;
    };
  }, [api, refreshKey]);

  async function open() {
    setBusy(true);
    setError("");
    try {
      const response = await api("/game/open-chest", { method: "POST" });
      setReward(response.gold);
      setRewardXp(response.xp || 0);
      setStatus((current) => ({ ...(current || {}), available: false, opened: true }));
      onOpened?.(response);
    } catch (openError) {
      setError(openError?.message || "Truhlu se nepodařilo otevřít.");
    } finally {
      setBusy(false);
    }
  }

  if (!status || status.total === 0) return null;

  if (reward != null) {
    return (
      <section aria-label="Denní truhla" className="rounded-2xl bg-amber-100 p-4 text-center">
        <p className="text-3xl" aria-hidden="true">
          🎁
        </p>
        <p className="font-black text-amber-950">V truhle bylo {reward} zlata{rewardXp ? ` a ${rewardXp} XP` : ""}!</p>
        <p className="text-xs text-amber-900">Zítra se otevře další.</p>
      </section>
    );
  }

  if (status.opened) {
    return (
      <section aria-label="Denní truhla" className="rounded-2xl bg-white p-4 text-sm text-stone-700">
        🎁 Dnešní truhlu už máš otevřenou. Zítra přijde další.
      </section>
    );
  }

  if (status.available) {
    return (
      <section aria-label="Denní truhla" className="rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-center">
        <p className="text-3xl" aria-hidden="true">
          🎁
        </p>
        <p className="font-black text-amber-950">Dnešek máš celý hotový!</p>
        <p className="text-xs text-amber-900">Čeká na tebe denní truhla se zlatem a bonusem XP.</p>
        <button
          type="button"
          onClick={open}
          disabled={busy}
          className="mt-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
        >
          {busy ? "Otevírám..." : "Otevřít truhlu"}
        </button>
        {error ? (
          <p role="alert" className="mt-2 text-xs font-semibold text-rose-700">
            {error}
          </p>
        ) : null}
      </section>
    );
  }

  return (
    <section aria-label="Denní truhla" className="flex items-center gap-3 rounded-2xl bg-white p-4 text-sm text-stone-700">
      <span className="text-2xl grayscale" aria-hidden="true">
        🎁
      </span>
      <span>
        Denní truhla se otevře po splnění všech dnešních úkolů ({status.done}/{status.total}).
      </span>
    </section>
  );
}
