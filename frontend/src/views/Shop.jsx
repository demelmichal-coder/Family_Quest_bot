import React, { useState } from "react";
import { Ticket } from "lucide-react";
import { SHOP_MESSAGES } from "../constants/messages";
import { getErrorMessage } from "../utils/errors";

function Shop({ user, rewards, purchases, onBuyReward }) {
  const [busyRewardId, setBusyRewardId] = useState(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function handleBuy(reward) {
    if (!onBuyReward) {
      return;
    }

    setBusyRewardId(reward.id);
    setMessage("");
    setError("");

    try {
      const response = await onBuyReward(reward.id);
      if (response?.detail) {
        setMessage(response.detail);
      }
    } catch (purchaseError) {
      setError(getErrorMessage(purchaseError, SHOP_MESSAGES.buyRewardError));
    } finally {
      setBusyRewardId(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6 text-stone-900">
      <h1 className="text-2xl font-black">Obchod s odměnami</h1>

      {message ? (
        <div className="rounded-2xl bg-emerald-100 px-4 py-3 text-sm font-semibold text-emerald-900">{message}</div>
      ) : null}
      {error ? (
        <div className="rounded-2xl bg-rose-100 px-4 py-3 text-sm font-semibold text-rose-900">{error}</div>
      ) : null}

      <section className="space-y-2">
        {rewards.length > 0 ? (
          rewards.map((reward) => {
            const canAfford = (user?.gold || 0) >= reward.cost;
            return (
              <div key={reward.id} className="flex items-center gap-3 rounded-2xl bg-white p-3">
                <span
                  aria-hidden="true"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50"
                >
                  <Ticket size={24} strokeWidth={1.5} color="#059669" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold">{reward.name}</h3>
                  {reward.description ? <p className="text-sm text-stone-600">{reward.description}</p> : null}
                  <p className="mt-0.5 text-sm font-semibold text-amber-800">{reward.cost} zlata</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleBuy(reward)}
                  disabled={!canAfford || busyRewardId === reward.id}
                  className="shrink-0 rounded-xl bg-emerald-600 px-3 py-2 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:bg-stone-300 disabled:text-stone-500"
                >
                  {busyRewardId === reward.id
                    ? SHOP_MESSAGES.buyingButton
                    : canAfford
                      ? SHOP_MESSAGES.buyButton
                      : SHOP_MESSAGES.insufficientGold}
                </button>
              </div>
            );
          })
        ) : (
          <p className="rounded-2xl bg-white p-6 text-center text-stone-600">Obchod je zatím prázdný.</p>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-sm text-stone-500">🛒 Historie nákupů</h2>
        {purchases.length > 0 ? (
          purchases.map((purchase) => (
            <div key={purchase.id} className="flex items-center justify-between rounded-2xl bg-white px-4 py-3">
              <span className="font-semibold">{purchase.reward_name}</span>
              <span className="text-sm text-stone-600">-{purchase.cost} zlata</span>
            </div>
          ))
        ) : (
          <p className="rounded-2xl bg-white px-4 py-5 text-sm text-stone-600">
            Zatím bez nákupů. Až něco koupíš za zlato, uvidíš to tady.
          </p>
        )}
      </section>
    </div>
  );
}

export default Shop;
