import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import RecurringTasksPanel from "./RecurringTasksPanel";

const players = [
  { id: 9, username: "Filip", role: "child" },
  { id: 10, username: "Adam", role: "child" },
];

const existing = [
  {
    id: 1,
    title: "Večerní rutina (klid a příprava na další den)",
    user_id: 9,
    xp: 10,
    gold: 5,
    recurrence: "daily",
    recurrence_days: null,
  },
];

describe("RecurringTasksPanel", () => {
  it("zobrazí šablony a přepne plán", async () => {
    const api = vi.fn(async (path, options) => {
      if (path === "/tasks/recurring") return existing;
      return {};
    });
    const user = userEvent.setup();
    render(<RecurringTasksPanel api={api} players={players} onChanged={vi.fn()} />);

    expect(await screen.findByText("Večerní rutina (klid a příprava na další den)")).toBeInTheDocument();
    expect(screen.getByText(/Filip • 10 XP/)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText(/Plán úkolu Večerní rutina/), "weekdays");

    await waitFor(() =>
      expect(api).toHaveBeenCalledWith("/tasks/1", {
        method: "PUT",
        body: { recurrence: "custom", recurrence_days: "0,1,2,3,4" },
      })
    );
  });

  it("vytvoří předvolbu pro všechny děti a přeskočí už existující úkol", async () => {
    const api = vi.fn(async (path) => {
      if (path === "/tasks/recurring") return existing;
      return {};
    });
    const user = userEvent.setup();
    render(<RecurringTasksPanel api={api} players={players} onChanged={vi.fn()} />);
    await screen.findByText("Večerní rutina (klid a příprava na další den)");

    await user.click(screen.getByRole("button", { name: "Vytvořit rutinu pro všechny děti" }));

    // 2 děti × 8 šablon (3 rutiny + 2 střídané + odpadky + 2 víkendové), minus Filipova večerní (už existuje) = 15 POSTů
    await waitFor(() => {
      const posts = api.mock.calls.filter(([path, opts]) => path === "/tasks/recurring" && opts?.method === "POST");
      expect(posts).toHaveLength(15);
    });
    expect(await screen.findByText("Rutina vytvořena (15 úkolů).")).toBeInTheDocument();
  });

  it("smazání jde potvrdit a provést", async () => {
    const api = vi.fn(async (path) => {
      if (path === "/tasks/recurring") return existing;
      return {};
    });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const user = userEvent.setup();
    render(<RecurringTasksPanel api={api} players={players} onChanged={vi.fn()} />);
    await screen.findByText("Večerní rutina (klid a příprava na další den)");

    await user.click(screen.getByRole("button", { name: "Smazat" }));

    await waitFor(() => expect(api).toHaveBeenCalledWith("/tasks/1", { method: "DELETE" }));
    window.confirm.mockRestore();
  });
});
