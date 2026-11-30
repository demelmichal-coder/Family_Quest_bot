import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import DayPlan, { dayPartOf } from "./DayPlan";

const tasks = [
  { id: 1, title: "Ranní rutina (samostatnost)", xp: 15, is_completed: true, approved: true },
  { id: 2, title: "Domácí práce: Kuchyně", xp: 20, is_completed: false, approved: false, requires_proof: true, description: "Nádobí do myčky" },
  { id: 3, title: "Domácí práce: Odpadky", xp: 20, is_completed: false, approved: false, requires_proof: true, due_time: "18:00" },
  { id: 4, title: "Večerní rutina", xp: 10, is_completed: true, approved: false },
];

describe("DayPlan", () => {
  it("zařadí úkoly do části dne", () => {
    expect(dayPartOf(tasks[0])).toBe("morning");
    expect(dayPartOf(tasks[1])).toBe("day");
    expect(dayPartOf(tasks[2])).toBe("evening");
    expect(dayPartOf(tasks[3])).toBe("evening");
  });

  it("ukáže postup, fotku a splní úkol", async () => {
    const onComplete = vi.fn();
    render(<DayPlan tasks={tasks} date={new Date(2026, 11, 3)} onComplete={onComplete} />);

    expect(screen.getByRole("heading", { name: "Dnešní úkoly" })).toBeInTheDocument();
    expect(screen.getByText(/čtvrtek 3\. prosince · pracovní den/)).toBeInTheDocument();
    expect(screen.getByText("2 z 4 hotovo")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
    expect(screen.getByText("Čeká na schválení")).toBeInTheDocument();
    expect(screen.getByText("Nádobí do myčky")).toBeInTheDocument();
    expect(screen.getByText(/📷 s fotkou · 18:00/)).toBeInTheDocument();

    await userEvent.click(screen.getAllByRole("button", { name: "Vyfotit a splnit" })[0]);
    expect(onComplete).toHaveBeenCalledWith(2);
  });

  it("rodič nemá tlačítko u úkolů dětí", () => {
    render(
      <DayPlan
        tasks={[{ ...tasks[1], user_id: 9, assignee_name: "Filip" }]}
        isParent
        currentUserId={8}
        onComplete={vi.fn()}
      />
    );
    expect(screen.getByText("Filip")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("bez úkolů ukáže volno", () => {
    render(<DayPlan tasks={[]} onComplete={vi.fn()} />);
    expect(screen.getByText("Volno")).toBeInTheDocument();
  });
});
