import React, { useState } from "react";
import ParentNoteForm from "./ParentNoteForm";
import ReturnReasonForm from "./ReturnReasonForm";

function greeting(hour) {
  if (hour < 10) return "Dobré ráno";
  if (hour < 18) return "Dobrý den";
  return "Dobrý večer";
}

const DAY_NAMES = ["Neděle", "Pondělí", "Úterý", "Středa", "Čtvrtek", "Pátek", "Sobota"];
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

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

// Dnešní stav dítěte: kolik dnešních rutin je splněných.
export function childProgress(tasks, childId, today = new Date()) {
  const key = dateKey(today);
  const mine = tasks.filter(
    (task) => task.user_id === childId && task.parent_task_id != null && task.due_date === key
  );
  return { total: mine.length, done: mine.filter((task) => task.is_completed).length };
}

function ApprovalRow({ task, childName, busy, onApprove, onReturn, onOpen }) {
  const [returning, setReturning] = useState(false);
  const hasPhoto = Boolean(task.proof_media_url) && String(task.proof_media_url).startsWith("data:image");
  return (
    <li className="rounded-2xl border-2 border-amber-400 bg-white p-3">
      <div className="flex items-start gap-3">
        {hasPhoto ? (
          <img
            src={task.proof_media_url}
            alt={`Důkaz k úkolu ${task.title}`}
            className="h-14 w-14 shrink-0 rounded-xl object-cover"
          />
        ) : (
          <span
            aria-hidden="true"
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-2xl"
          >
            {task.proof_media_url ? "📷" : task.requires_proof ? "📝" : "✋"}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="font-black text-stone-900">{task.title}</p>
          <p className="text-sm text-stone-600">
            {childName} · +{task.xp} XP
          </p>
          {task.proof_text ? <p className="mt-1 text-sm text-stone-700">„{task.proof_text}“</p> : null}
          {task.ai_flagged ? <p className="mt-1 text-xs font-semibold text-orange-700">AI doporučuje zkontrolovat</p> : null}
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onApprove}
          className="flex-1 rounded-xl bg-emerald-500 px-3 py-2 text-sm font-black text-emerald-950 transition hover:bg-emerald-400 disabled:opacity-60"
        >
          {busy ? "Schvaluji..." : "Schválit"}
        </button>
        {onReturn ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => setReturning((open) => !open)}
            aria-expanded={returning}
            className="flex-1 rounded-xl bg-rose-100 px-3 py-2 text-sm font-bold text-rose-800 transition hover:bg-rose-200 disabled:opacity-60"
          >
            Vrátit
          </button>
        ) : null}
        <button
          type="button"
          onClick={onOpen}
          className="flex-1 rounded-xl bg-stone-300 px-3 py-2 text-sm font-bold text-stone-800 transition hover:bg-stone-300"
        >
          Detail
        </button>
      </div>
      {returning ? (
        <ReturnReasonForm
          taskTitle={task.title}
          busy={busy}
          onCancel={() => setReturning(false)}
          onSubmit={async (reason) => {
            await onReturn(reason);
            setReturning(false);
          }}
        />
      ) : null}
    </li>
  );
}

// Úvod rodiče: nahoře co čeká na schválení, pod tím krátký stav dne každého dítěte.
export default function ParentToday({
  parentName,
  players,
  tasks,
  pendingTasks,
  busyTaskId,
  wishCount = 0,
  wishes = null,
  onApprove,
  onReturn,
  onApproveAll,
  onOpenTasks,
  onGiveNote,
  today = new Date(),
}) {
  const [noteFor, setNoteFor] = useState(null);
  const [noteBusy, setNoteBusy] = useState(false);
  const waiting = pendingTasks.length + wishCount;
  const nameOf = (userId) => players.find((child) => child.id === userId)?.username || "Dítě";

  return (
    <div className="space-y-5">
      <header>
        <p className="text-sm font-semibold text-stone-600">
          {DAY_NAMES[today.getDay()]} {today.getDate()}. {MONTH_NAMES[today.getMonth()]}
        </p>
        <h1 className="text-2xl font-black text-stone-900">
          {greeting(today.getHours())}
          {parentName ? `, ${parentName}` : ""}
        </h1>
      </header>

      <section aria-label="Čeká na tebe" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-black tracking-wide text-stone-600">ČEKÁ NA TEBE · {waiting}</h2>
          {pendingTasks.length > 1 ? (
            <button
              type="button"
              onClick={onApproveAll}
              className="rounded-full border border-emerald-400/60 px-3 py-1 text-xs font-bold text-emerald-800 hover:bg-emerald-500/10"
            >
              Schválit vše ({pendingTasks.length})
            </button>
          ) : null}
        </div>

        {pendingTasks.length > 0 ? (
          <ul className="space-y-3">
            {pendingTasks.map((task) => (
              <ApprovalRow
                key={task.id}
                task={task}
                childName={nameOf(task.user_id)}
                busy={busyTaskId === task.id}
                onApprove={() => onApprove(task.id)}
                onReturn={onReturn ? (reason) => onReturn(task.id, reason) : undefined}
                onOpen={onOpenTasks}
              />
            ))}
          </ul>
        ) : null}

        {wishes}

        {waiting === 0 ? (
          <p className="rounded-2xl bg-white p-4 text-sm text-stone-700">✅ Máš hotovo, nic na tebe nečeká.</p>
        ) : null}
      </section>

      {players.length > 0 ? (
        <section aria-label="Dnes u dětí" className="space-y-3">
          <h2 className="text-sm font-black tracking-wide text-stone-600">DNES</h2>
          <div className="space-y-3 rounded-2xl bg-white p-4">
            {players.map((child) => {
              const { total, done } = childProgress(tasks, child.id, today);
              const percent = total > 0 ? Math.round((done / total) * 100) : 0;
              return (
                <div key={child.id}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-bold text-stone-900">{child.username}</span>
                    <span className="text-stone-600">{total > 0 ? `${done} / ${total}` : "volno"}</span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label={`Postup dne: ${child.username}`}
                    aria-valuemin={0}
                    aria-valuemax={Math.max(total, 1)}
                    aria-valuenow={done}
                    className="mt-1 h-2 overflow-hidden rounded-full bg-stone-300"
                  >
                    <div className="h-2 rounded-full bg-emerald-500" style={{ width: `${percent}%` }} />
                  </div>
                  {onGiveNote ? (
                    <div className="mt-2 flex gap-2">
                      {[["praise", "🌟 Pochvala"], ["penalty", "⚠️ Trest"]].map(([kind, label]) => (
                        <button
                          key={kind}
                          type="button"
                          aria-label={`${kind === "praise" ? "Pochvala" : "Trest"}: ${child.username}`}
                          aria-expanded={noteFor?.id === child.id && noteFor?.kind === kind}
                          onClick={() =>
                            setNoteFor((current) => (current?.id === child.id && current?.kind === kind ? null : { id: child.id, kind }))
                          }
                          className="rounded-full border border-stone-300 px-3 py-1 text-xs font-bold text-stone-700 transition hover:bg-stone-50"
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {noteFor?.id === child.id ? (
                    <ParentNoteForm
                      key={noteFor.kind}
                      childName={child.username}
                      kind={noteFor.kind}
                      busy={noteBusy}
                      onCancel={() => setNoteFor(null)}
                      onSubmit={async (note) => {
                        setNoteBusy(true);
                        try {
                          const ok = await onGiveNote(child.id, note);
                          if (ok !== false) setNoteFor(null);
                        } finally {
                          setNoteBusy(false);
                        }
                      }}
                    />
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
