import React from "react";

const DAY_NAMES = ["neděle", "pondělí", "úterý", "středa", "čtvrtek", "pátek", "sobota"];
const MONTH_NAMES = [
  "ledna",
  "února",
  "března",
  "dubna",
  "května",
  "června",
  "července",
  "srpna",
  "září",
  "října",
  "listopadu",
  "prosince",
];

export const DAY_PARTS = [
  { key: "morning", label: "Ráno", icon: "🌅" },
  { key: "day", label: "Přes den", icon: "🎒" },
  { key: "evening", label: "Večer", icon: "🌙" },
];

// Část dne se pozná z názvu rutiny nebo z času připomínky; ostatní úkoly jsou „přes den“.
export function dayPartOf(task) {
  const title = (task.title || "").toLowerCase();
  if (title.startsWith("ranní")) return "morning";
  if (title.startsWith("večerní")) return "evening";
  const hour = Number.parseInt((task.due_time || "").slice(0, 2), 10);
  if (Number.isFinite(hour)) {
    if (hour < 10) return "morning";
    if (hour >= 17) return "evening";
  }
  return "day";
}

export function taskStatus(task) {
  if (task.approved) return "done";
  if (task.is_completed) return "waiting";
  return "open";
}

function StatusIcon({ status }) {
  if (status === "done") {
    return (
      <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-lg font-black text-white">
        ✓
      </span>
    );
  }
  if (status === "waiting") {
    return (
      <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-400 text-base text-amber-950">
        ⏳
      </span>
    );
  }
  return <span aria-hidden="true" className="h-8 w-8 shrink-0 rounded-full border-[3px] border-stone-400 bg-white" />;
}

function PlanRow({ task, readOnly, busy, onComplete }) {
  const status = taskStatus(task);
  const finished = status !== "open";
  const needsPhoto = task.requires_proof && !task.proof_submitted_at;

  return (
    <li
      className={`rounded-2xl border-2 bg-white p-3 ${
        finished ? "border-transparent" : task.requires_proof ? "border-amber-400" : "border-stone-200"
      }`}
    >
      <div className="flex items-start gap-3">
        <StatusIcon status={status} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {task.assignee_name ? (
              <span className="rounded-full bg-stone-200 px-2 py-0.5 text-xs font-black text-stone-800">
                {task.assignee_name}
              </span>
            ) : null}
            <span className={`font-black ${finished ? "text-stone-500" : "text-stone-900"}`}>{task.title}</span>
          </div>
          <p className="mt-0.5 text-xs font-semibold text-stone-600">
            {status === "done" ? "Hotovo" : status === "waiting" ? "Čeká na schválení" : null}
            {status === "open" && task.requires_proof ? "📷 s fotkou" : null}
            {status === "open" && task.due_time ? `${task.requires_proof ? " · " : "Připomínka "}${task.due_time}` : null}
          </p>
          {!finished && task.description ? (
            <p className="mt-1 whitespace-pre-line text-sm text-stone-700">{task.description}</p>
          ) : null}
          {task.feedback ? (
            <p className="mt-1 rounded-lg bg-emerald-100 px-2 py-1 text-xs text-emerald-900">💬 {task.feedback}</p>
          ) : null}
        </div>
        <span className={`shrink-0 text-sm font-black ${finished ? "text-stone-400" : "text-stone-800"}`}>
          +{task.xp} XP
        </span>
      </div>
      {!finished && !readOnly ? (
        <button
          type="button"
          disabled={busy}
          onClick={onComplete}
          className="mt-3 w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-black text-white transition hover:bg-emerald-700 disabled:opacity-60"
        >
          {busy ? "Dokončuji..." : needsPhoto ? "Vyfotit a splnit" : "Splnit"}
        </button>
      ) : null}
    </li>
  );
}

// Denní plán: úkoly na dnešek podle části dne, s ukazatelem, kolik už je hotovo.
export default function DayPlan({ tasks, date = new Date(), isParent = false, currentUserId = null, activeTaskId = null, onComplete }) {
  const total = tasks.length;
  const doneCount = tasks.filter((task) => task.is_completed).length;
  const isWeekend = [0, 6].includes(date.getDay());

  return (
    <section className="rounded-3xl bg-stone-100 p-4 text-stone-900 shadow-xl sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-sm font-semibold capitalize text-stone-600">
            {DAY_NAMES[date.getDay()]} {date.getDate()}. {MONTH_NAMES[date.getMonth()]} · {isWeekend ? "víkend" : "pracovní den"}
          </p>
          <h2 className="text-2xl font-black">Dnešní úkoly</h2>
        </div>
        <p className="text-sm font-black text-emerald-800">
          {total > 0 ? `${doneCount} z ${total} hotovo` : "Volno"}
        </p>
      </div>

      {total > 0 ? (
        <div
          role="progressbar"
          aria-label="Splněné úkoly dne"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={doneCount}
          className="mt-3 flex gap-1"
        >
          {tasks.map((task, index) => (
            <div
              key={task.id ?? index}
              className={`h-2 flex-1 rounded-full ${task.is_completed ? "bg-emerald-500" : "bg-stone-300"}`}
            />
          ))}
        </div>
      ) : null}

      {total === 0 ? (
        <p className="mt-4 rounded-2xl bg-white p-6 text-center text-stone-600">🌤️ Na dnešek nemáš žádný úkol. Užij si volno!</p>
      ) : (
        DAY_PARTS.map((part) => {
          const rows = tasks.filter((task) => dayPartOf(task) === part.key);
          if (rows.length === 0) return null;
          return (
            <div key={part.key} className="mt-4">
              <h3 className="mb-2 text-sm font-black text-stone-600">
                <span aria-hidden="true">{part.icon}</span> {part.label}
              </h3>
              <ul className="space-y-2">
                {rows.map((task) => (
                  <PlanRow
                    key={task.id}
                    task={task}
                    readOnly={isParent && task.user_id != null && task.user_id !== currentUserId}
                    busy={activeTaskId === task.id}
                    onComplete={() => onComplete(task.id)}
                  />
                ))}
              </ul>
            </div>
          );
        })
      )}
    </section>
  );
}
