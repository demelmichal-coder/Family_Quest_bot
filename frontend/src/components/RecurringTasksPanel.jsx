import React, { useEffect, useState } from "react";
import { getErrorMessage } from "../utils/errors";
import { routinesFor, SCHEDULE_OPTIONS, scheduleBody, scheduleKeyOf } from "../data/routinePreset";

export default function RecurringTasksPanel({ api, players, onChanged }) {
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function loadTemplates() {
    setLoading(true);
    try {
      const list = await api("/tasks/recurring");
      setTemplates(Array.isArray(list) ? list : []);
    } catch (loadError) {
      setError(getErrorMessage(loadError, "Opakované úkoly se nepodařilo načíst."));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTemplates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function childName(userId) {
    return players.find((child) => child.id === userId)?.username || "Dítě";
  }

  async function handleCreatePreset() {
    setCreating(true);
    setError("");
    setMessage("");
    let created = 0;
    try {
      for (const [index, child] of players.entries()) {
        for (const routine of routinesFor(index, players.length)) {
          const exists = templates.some((item) => item.user_id === child.id && item.title === routine.title);
          if (exists) continue;
          await api("/tasks/recurring", {
            method: "POST",
            body: {
              title: routine.title,
              description: routine.description,
              xp: routine.xp,
              gold: routine.gold,
              user_id: child.id,
              recurrence: routine.recurrence,
              recurrence_days: routine.recurrence_days,
              requires_proof: Boolean(routine.requires_proof),
              due_time: routine.due_time || null,
            },
          });
          created += 1;
        }
      }
      setMessage(created ? `Rutina vytvořena (${created} úkolů).` : "Rutina už u všech dětí je.");
      await loadTemplates();
      await onChanged?.();
    } catch (createError) {
      setError(getErrorMessage(createError, "Rutinu se nepodařilo vytvořit."));
    } finally {
      setCreating(false);
    }
  }

  async function handleScheduleChange(template, key) {
    setBusyId(template.id);
    setError("");
    setMessage("");
    try {
      await api(`/tasks/${template.id}`, { method: "PUT", body: scheduleBody(key) });
      setMessage("Plán úkolu je uložen.");
      await loadTemplates();
    } catch (saveError) {
      setError(getErrorMessage(saveError, "Plán se nepodařilo uložit."));
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(template) {
    if (!window.confirm(`Smazat opakovaný úkol "${template.title}" u ${childName(template.user_id)}?`)) {
      return;
    }
    setBusyId(template.id);
    setError("");
    setMessage("");
    try {
      await api(`/tasks/${template.id}`, { method: "DELETE" });
      setMessage("Opakovaný úkol byl smazán.");
      await loadTemplates();
      await onChanged?.();
    } catch (deleteError) {
      setError(getErrorMessage(deleteError, "Úkol se nepodařilo smazat."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="rounded-3xl border border-emerald-500/30 bg-white p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-stone-900">Opakované úkoly (rutiny)</h2>
          <p className="mt-1 text-sm text-stone-600">
            Šablony se dětem samy vytváří podle plánu. Tady je můžeš upravit nebo smazat.
          </p>
        </div>
        <button
          type="button"
          onClick={handleCreatePreset}
          disabled={creating || players.length === 0}
          className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-sm font-semibold text-emerald-900 transition hover:bg-emerald-500/20 disabled:opacity-50"
        >
          {creating ? "Vytvářím..." : "Vytvořit rutinu pro všechny děti"}
        </button>
      </div>

      {message ? <p className="mb-3 text-sm text-emerald-800">{message}</p> : null}
      {error ? <p className="mb-3 text-sm text-rose-700">{error}</p> : null}

      {loading ? (
        <p className="text-sm text-stone-600">Načítám…</p>
      ) : templates.length === 0 ? (
        <p className="text-sm text-stone-600">Zatím tu nejsou žádné opakované úkoly.</p>
      ) : (
        <ul className="space-y-3">
          {templates.map((template) => {
            const currentKey = scheduleKeyOf(template);
            return (
              <li
                key={template.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-stone-100 px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-stone-900">{template.title}</p>
                  <p className="text-xs text-stone-600">
                    {childName(template.user_id)} • {template.xp} XP • {template.gold} zlata
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label className="sr-only" htmlFor={`schedule-${template.id}`}>
                    Plán úkolu {template.title}
                  </label>
                  <select
                    id={`schedule-${template.id}`}
                    value={currentKey}
                    disabled={busyId === template.id}
                    onChange={(event) => handleScheduleChange(template, event.target.value)}
                    className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900"
                  >
                    {currentKey === "custom" ? <option value="custom">Vlastní</option> : null}
                    {SCHEDULE_OPTIONS.map((option) => (
                      <option key={option.key} value={option.key}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleDelete(template)}
                    disabled={busyId === template.id}
                    className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm font-semibold text-rose-900 transition hover:bg-rose-500/20 disabled:opacity-50"
                  >
                    Smazat
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
