import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import ParentToday, { childProgress } from "./ParentToday";

const today = new Date(2026, 11, 3, 19, 0);
const players = [
  { id: 9, username: "Filip" },
  { id: 10, username: "Adam" },
];
const tasks = [
  { id: 1, title: "Kuchyně", xp: 20, user_id: 9, parent_task_id: 5, due_date: "2026-12-03", is_completed: true, approved: false, requires_proof: true, proof_text: "Hotovo" },
  { id: 2, title: "Ranní rutina", xp: 15, user_id: 9, parent_task_id: 6, due_date: "2026-12-03", is_completed: true, approved: true },
  { id: 3, title: "Prádlo", xp: 20, user_id: 10, parent_task_id: 7, due_date: "2026-12-03", is_completed: false, approved: false },
  { id: 4, title: "Včerejšek", xp: 20, user_id: 10, parent_task_id: 7, due_date: "2026-12-02", is_completed: true, approved: true },
];

describe("ParentToday", () => {
  it("počítá dnešní postup dítěte", () => {
    expect(childProgress(tasks, 9, today)).toEqual({ total: 2, done: 2 });
    expect(childProgress(tasks, 10, today)).toEqual({ total: 1, done: 0 });
  });

  it("ukáže schránku a schválí úkol", async () => {
    const onApprove = vi.fn();
    render(
      <ParentToday
        parentName="Michal"
        players={players}
        tasks={tasks}
        pendingTasks={[tasks[0]]}
        wishCount={1}
        onApprove={onApprove}
        onApproveAll={vi.fn()}
        onOpenTasks={vi.fn()}
        today={today}
      />
    );
    expect(screen.getByText("Dobrý večer, Michal")).toBeInTheDocument();
    expect(screen.getByText("Čtvrtek 3. prosince")).toBeInTheDocument();
    expect(screen.getByText("ČEKÁ NA TEBE · 2")).toBeInTheDocument();
    expect(screen.getByText("„Hotovo“")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Postup dne: Filip" })).toHaveAttribute("aria-valuenow", "2");
    await userEvent.click(screen.getByRole("button", { name: "Schválit" }));
    expect(onApprove).toHaveBeenCalledWith(1);
  });

  it("bez čekajících věcí ukáže hotovo", () => {
    render(
      <ParentToday players={players} tasks={[]} pendingTasks={[]} onApprove={vi.fn()} onApproveAll={vi.fn()} onOpenTasks={vi.fn()} today={today} />
    );
    expect(screen.getByText(/nic na tebe nečeká/)).toBeInTheDocument();
  });

  it("vrátí úkol dítěti s důvodem", async () => {
    const onReturn = vi.fn().mockResolvedValue(undefined);
    render(
      <ParentToday
        parentName="Michal"
        players={players}
        tasks={tasks}
        pendingTasks={[tasks[0]]}
        onApprove={vi.fn()}
        onReturn={onReturn}
        onApproveAll={vi.fn()}
        onOpenTasks={vi.fn()}
        today={today}
      />
    );
    await userEvent.click(screen.getByRole("button", { name: "Vrátit" }));
    await userEvent.type(screen.getByRole("textbox", { name: /Proč vracíš/ }), "Chybí fotka");
    await userEvent.click(screen.getByRole("button", { name: "Vrátit dítěti" }));
    expect(onReturn).toHaveBeenCalledWith(1, "Chybí fotka");
  });
});

test("rodic muze dite pochvalit a posle pochvalu s textem", async () => {
  const user = userEvent.setup();
  const onGiveNote = vi.fn().mockResolvedValue(true);
  render(
    <ParentToday
      parentName="Máma"
      players={[{ id: 2, username: "Honza" }]}
      tasks={[]}
      pendingTasks={[]}
      onApprove={vi.fn()}
      onGiveNote={onGiveNote}
    />
  );
  await user.click(screen.getByRole("button", { name: "Pochvala: Honza" }));
  await user.type(screen.getByRole("textbox", { name: "Zpráva dítěti" }), "Skvělá pomoc");
  await user.click(screen.getByRole("button", { name: "Pochválit" }));
  expect(onGiveNote).toHaveBeenCalledWith(2, { kind: "praise", amount: 5, text: "Skvělá pomoc" });
});
