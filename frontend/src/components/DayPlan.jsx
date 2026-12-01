import React, { useState } from "react";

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
  { key: "extra", label: "Mimořádné", icon: "⭐" },
];

// Mimořádný úkol = nepravidelný, zadaný rodičem (ne instance rutiny).
export function isExtraTask(task) {
  return !task.is_daily && task.parent_task_id == null;
}

// Část dne se pozná z názvu rutiny nebo z času připomínky; ostatní rutiny jsou „přes den“.
export function dayPartOf(task) {
  if (isExtraTask(task)) return "extra";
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
      <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-emerald-600 text-sm font-black text-emerald-600">
        ✓
      </span>
    );
  }
  if (status === "waiting") {
    return (
      <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-amber-500 text-xs text-amber-600">
        ⏳
      </span>
    );
  }
  return <span aria-hidden="true" className="block h-7 w-7 shrink-0 rounded-full border-2 border-stone-400" />;
}

function PlanRow({ task, readOnly, busy, expanded, onToggle, onComplete }) {
  const status = taskStatus(task);
  const finished = status !== "open";
  const needsPhoto = task.requires_proof && !task.proof_submitted_at;
  const panelId = `task-detail-${task.id}`;
  const canComplete = !finished && !readOnly;
  const returned = status === "open" && String(task.feedback || "").startsWith("Vráceno");

  const meta = [
    status === "done" ? "Hotovo" : status === "waiting" ? "Čeká na schválení" : null,
    returned ? "↩ Vráceno k opravě" : null,
    status === "open" && task.requires_proof ? "📷 s fotkou" : null,
    status === "open" && task.due_time ? `v ${task.due_time}` : null,
  ].filter(Boolean);

  return (
    <li
      className={`rounded-2xl bg-white ${
        returned
          ? "border-2 border-rose-400"
          : !finished && task.requires_proof
          ? "border-2 border-amber-400"
          : "border-2 border-transparent"
      }`}
    >
      <div className="flex items-center">
      {canComplete ? (
        <button
          type="button"
          disabled={busy}
          onClick={onComplete}
          aria-label={needsPhoto ? `Vyfotit a splnit: ${task.title}` : `Splnit: ${task.title}`}
          className="shrink-0 py-3 pl-3 pr-1 disabled:opacity-60"
        >
          <StatusIcon status={status} />
        </button>
      ) : (
        <span className="shrink-0 py-3 pl-3 pr-1">
          <StatusIcon status={status} />
        </span>
      )}
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={onToggle}
        className="flex min-w-0 flex-1 items-center gap-3 py-3 pl-2 pr-3 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2">
            {task.assignee_name ? (
              <span className="rounded-full bg-stone-200 px-2 py-0.5 text-xs font-black text-stone-800">
                {task.assignee_name}
              </span>
            ) : null}
            <span className={`font-semibold ${finished ? "text-stone-500" : "text-stone-900"}`}>{task.title}</span>
          </span>
          {meta.length > 0 ? (
            <span className={`mt-0.5 block text-xs ${returned ? "font-semibold text-rose-700" : "text-amber-800"}`}>
              {meta.join(" · ")}
            </span>
          ) : null}
        </span>
        <span className={`shrink-0 text-sm font-semibold ${finished ? "text-stone-400" : "text-stone-700"}`}>
          +{task.xp}
        </span>
        <span aria-hidden="true" className={`shrink-0 text-stone-400 transition ${expanded ? "rotate-180" : ""}`}>
          ⌄
        </span>
      </button>
      </div>

      {expanded ? (
        <div id={panelId} className="border-t border-stone-200 px-3 pb-3 pt-3">
          {task.description ? (
            <p className="whitespace-pre-line text-sm text-stone-700">{task.description}</p>
          ) : (
            <p className="text-sm text-stone-500">Bez dalšího popisu.</p>
          )}
          <p className="mt-2 text-xs font-semibold text-stone-500">
            {task.xp} XP · {task.gold} zlata
            {task.requires_proof ? " · důkaz fotkou" : ""}
          </p>
          {task.feedback ? (
            <p className={`mt-2 rounded-lg px-2 py-1 text-xs ${returned ? "bg-rose-100 text-rose-900" : "bg-emerald-100 text-emerald-900"}`}>{returned ? "↩" : "💬"} {task.feedback}</p>
          ) : null}
          {task.ai_review_note ? <p className="mt-2 text-xs text-stone-600">{task.ai_review_note}</p> : null}
          {!finished && !readOnly ? (
            <button
              type="button"
              disabled={busy}
              onClick={onComplete}
              className="mt-3 w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
            >
              {busy ? "Dokončuji..." : needsPhoto ? "Vyfotit a splnit" : "Splnit"}
            </button>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

// Denní plán: hlavička s postupem dne a XP, pod ní úkoly podle části dne. Detail se rozklikne.
export default function DayPlan({
  tasks,
  date = new Date(),
  title = "Dnešní úkoly",
  avatar = null,
  level = null,
  levelXp = 0,
  levelMax = 100,
  gold = null,
  streak = null,
  isParent = false,
  currentUserId = null,
  activeTaskId = null,
  onComplete,
}) {
  const [openId, setOpenId] = useState(null);
  const total = tasks.length;
  const doneCount = tasks.filter((task) => task.is_completed).length;
  const isWeekend = [0, 6].includes(date.getDay());

  return (
    <section className="text-stone-900">
      <div className="flex items-start gap-3">
        {avatar}
        <div className="min-w-0 flex-1">
          <p className="text-sm text-stone-600">
            {DAY_NAMES[date.getDay()].replace(/^./, (c) => c.toUpperCase())} {date.getDate()}. {MONTH_NAMES[date.getMonth()]} ·{" "}
            {isWeekend ? "víkend" : "pracovní den"}
          </p>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h1 className="text-2xl font-black">{title}</h1>
            <p className="text-sm font-bold text-emerald-800">
              {total > 0 ? `${doneCount} ze ${total} hotovo` : "Volno"}
            </p>
          </div>
        </div>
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
              className={`h-2 flex-1 rounded-full ${task.is_completed ? "bg-emerald-600" : "bg-stone-300"}`}
            />
          ))}
        </div>
      ) : null}

      {level != null ? (
        <div className="mt-3">
          <div className="flex items-center justify-between text-xs text-stone-600">
            <span>
              Level {level} · {levelXp}/{levelMax} XP
            </span>
            <span>
              {streak ? `🔥 ${streak} ${streak === 1 ? "den" : streak < 5 ? "dny" : "dní"} · ` : ""}
              {gold != null ? `${gold} zlata` : ""}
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
            <div className="h-1.5 rounded-full bg-amber-500" style={{ width: `${Math.min(100, (levelXp / levelMax) * 100)}%` }} />
          </div>
        </div>
      ) : null}

      {total === 0 ? (
        <p className="mt-5 rounded-2xl bg-white p-6 text-center text-stone-600">🌤️ Na dnešek nemáš žádný úkol. Užij si volno!</p>
      ) : (
        DAY_PARTS.map((part) => {
          const rows = tasks.filter((task) => dayPartOf(task) === part.key);
          if (rows.length === 0) return null;
          return (
            <div key={part.key} className="mt-5">
              <h2 className="mb-2 text-sm text-stone-500">
                <span aria-hidden="true">{part.icon}</span> {part.label}
              </h2>
              <ul className="space-y-2">
                {rows.map((task) => (
                  <PlanRow
                    key={task.id}
                    task={task}
                    readOnly={isParent && task.user_id != null && task.user_id !== currentUserId}
                    busy={activeTaskId === task.id}
                    expanded={openId === task.id}
                    onToggle={() => setOpenId((current) => (current === task.id ? null : task.id))}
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
