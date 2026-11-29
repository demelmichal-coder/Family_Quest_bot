import React, { useEffect, useState } from "react";

const DAY_NAMES = ["Neděle", "Pondělí", "Úterý", "Středa", "Čtvrtek", "Pátek", "Sobota"];

// Přehled úkolů na další dny, aby dítě vidělo, co ho čeká. Dnešek se ukazuje výš.
export default function UpcomingPlan({ api }) {
  const [plan, setPlan] = useState([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await api("/tasks/schedule?days=7");
        if (active && Array.isArray(data)) setPlan(data.slice(1));
      } catch {
        if (active) setFailed(true);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [api]);

  if (failed || plan.length === 0) return null;

  return (
    <section className="space-y-3">
      <h2 className="mt-6 text-2xl font-black text-yellow-100">Další dny</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {plan.map((day) => {
          const date = new Date(`${day.date}T12:00:00`);
          return (
            <div key={day.date} className="rounded-2xl border border-yellow-300/30 bg-yellow-50/90 p-4 text-yellow-950">
              <p className="text-sm font-black">
                {DAY_NAMES[date.getDay()]} {date.getDate()}. {date.getMonth() + 1}.
                <span className="ml-2 text-xs font-semibold text-yellow-900/70">
                  {day.is_weekend ? "víkend" : "pracovní den"}
                </span>
              </p>
              {day.tasks.length > 0 ? (
                <ul className="mt-2 space-y-1 text-sm">
                  {day.tasks.map((task) => (
                    <li key={`${task.child_name || ""}-${task.title}`}>
                      {task.child_name ? <strong className="mr-1">{task.child_name}:</strong> : null}
                      {task.title}
                      <span className="ml-2 text-xs text-yellow-900/70">
                        +{task.xp} XP{task.due_time ? ` · ${task.due_time}` : ""}{task.requires_proof ? " · s fotkou" : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-yellow-900/70">Volno.</p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
