import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import UpcomingPlan from "./UpcomingPlan";

describe("UpcomingPlan", () => {
  it("ukáže další dny bez dneška a označí úklid s dokladem", async () => {
    const api = vi.fn(async () => [
      { date: "2026-11-28", is_weekend: false, tasks: [{ title: "Dnes", xp: 1, requires_proof: false }] },
      {
        date: "2026-11-29",
        is_weekend: true,
        tasks: [{ title: "Víkend: Vysávání a luxování", xp: 20, requires_proof: true }],
      },
    ]);
    render(<UpcomingPlan api={api} />);

    expect(await screen.findByText("Další dny")).toBeInTheDocument();
    expect(screen.queryByText("Dnes")).not.toBeInTheDocument();
    expect(screen.getByText("Víkend: Vysávání a luxování")).toBeInTheDocument();
    expect(screen.getByText(/s fotkou/)).toBeInTheDocument();
    expect(api).toHaveBeenCalledWith("/tasks/schedule?days=7");
  });

  it("když plán nejde načíst, nic nerozbije", async () => {
    const api = vi.fn(async () => {
      throw new Error("offline");
    });
    const { container } = render(<UpcomingPlan api={api} />);
    await vi.waitFor(() => expect(api).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
