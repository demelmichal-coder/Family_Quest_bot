import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import DayPlan, { dayPartOf } from "./DayPlan";

const tasks = [
  { id: 1, title: "Ranní rutina (samostatnost)", xp: 15, parent_task_id: 1, is_completed: true, approved: true },
  { id: 2, title: "Domácí práce: Kuchyně", xp: 20, parent_task_id: 2, is_completed: false, approved: false, requires_proof: true, description: "Nádobí do myčky" },
  { id: 3, title: "Domácí práce: Odpadky", xp: 20, parent_task_id: 3, is_completed: false, approved: false, requires_proof: true, due_time: "18:00" },
  { id: 4, title: "Večerní rutina", xp: 10, parent_task_id: 4, is_completed: true, approved: false },
  { id: 5, title: "Přečíst knihu", xp: 12, is_completed: false, approved: false },
];

describe("DayPlan", () => {
  it("zařadí úkoly do části dne", () => {
    expect(dayPartOf(tasks[0])).toBe("morning");
    expect(dayPartOf(tasks[1])).toBe("day");
    expect(dayPartOf(tasks[2])).toBe("evening");
    expect(dayPartOf(tasks[3])).toBe("evening");
    expect(dayPartOf(tasks[4])).toBe("extra");
  });

  it("ukáže postup a po rozkliknutí detail s tlačítkem", async () => {
    const onComplete = vi.fn();
    render(
      <DayPlan tasks={tasks} title="Adam" level={4} levelXp={40} gold={120} streak={5} date={new Date(2026, 11, 3)} onComplete={onComplete} />
    );

    expect(screen.getByRole("heading", { name: "Adam" })).toBeInTheDocument();
    expect(screen.getByText(/Čtvrtek 3\. prosince · pracovní den/)).toBeInTheDocument();
    expect(screen.getByText("2 ze 5 hotovo")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Splněné úkoly dne" })).toHaveAttribute("aria-valuenow", "2");
    expect(screen.getByText("Level 4 · 40/100 XP")).toBeInTheDocument();
    expect(screen.getByText("🔥 5 dní · 120 zlata")).toBeInTheDocument();
    expect(screen.getByText("Čeká na schválení")).toBeInTheDocument();
    expect(screen.getByText(/📷 s fotkou · v 18:00/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Mimořádné/ })).toBeInTheDocument();

    // Detail je zavřený, dokud ho dítě nerozklikne.
    expect(screen.queryByText("Nádobí do myčky")).toBeNull();
    expect(screen.queryByRole("button", { name: "Vyfotit a splnit" })).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: /Domácí práce: Kuchyně/, expanded: false }));
    expect(screen.getByText("Nádobí do myčky")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Vyfotit a splnit" }));
    expect(onComplete).toHaveBeenCalledWith(2);
  });

  it("kolečko u úkolu ho splní rovnou bez rozbalení", async () => {
    const onComplete = vi.fn();
    render(<DayPlan tasks={tasks} title="Adam" date={new Date(2026, 11, 3)} onComplete={onComplete} />);
    await userEvent.click(screen.getByRole("button", { name: /Vyfotit a splnit: Domácí práce: Kuchyně/ }));
    expect(onComplete).toHaveBeenCalledWith(2);
  });

  it("rodič nemá tlačítko ke splnění u úkolů dětí", async () => {
    render(
      <DayPlan
        tasks={[{ ...tasks[1], user_id: 9, assignee_name: "Filip" }]}
        isParent
        currentUserId={8}
        onComplete={vi.fn()}
      />
    );
    expect(screen.getByText("Filip")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Kuchyně/ }));
    expect(screen.getByText("Nádobí do myčky")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /splnit/i })).toBeNull();
  });

  it("bez úkolů ukáže volno", () => {
    render(<DayPlan tasks={[]} onComplete={vi.fn()} />);
    expect(screen.getByText("Volno")).toBeInTheDocument();
  });

  it("ukáže vrácený úkol", () => {
    const returned = [{ id: 7, title: "Úklid", xp: 10, parent_task_id: 9, is_completed: false, approved: false, feedback: "Vráceno: chybí fotka" }];
    render(<DayPlan tasks={returned} title="Adam" date={new Date(2026, 11, 3)} onComplete={vi.fn()} />);
    expect(screen.getByText(/Vráceno k opravě/)).toBeInTheDocument();
  });
});
