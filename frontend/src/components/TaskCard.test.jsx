import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import TaskCard from "./TaskCard";

test("zobrazi nazev, odmeny a stav k plneni u mimoradneho ukolu", () => {
  render(
    <TaskCard
      title="Uklidit pokoj"
      description="Uklid cele patro"
      xp={30}
      gold={4}
      isDaily={false}
      isCompleted={false}
      approved={false}
      onComplete={() => {}}
    />
  );

  expect(screen.getByText("Uklidit pokoj")).toBeInTheDocument();
  expect(screen.getByText("30 XP")).toBeInTheDocument();
  expect(screen.getByText("4 zlata")).toBeInTheDocument();
  expect(screen.getByText("K plnění")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Označit jako splněné" })).toBeEnabled();
});

test("spusti dokonceni ukolu, kdyz je pripraveny", async () => {
  const user = userEvent.setup();
  const onComplete = vi.fn();

  render(
    <TaskCard
      title="Vynest kos"
      description=""
      xp={10}
      gold={2}
      isDaily={true}
      isCompleted={false}
      approved={false}
      onComplete={onComplete}
    />
  );

  await user.click(screen.getByRole("button", { name: "Označit jako splněné" }));

  expect(onComplete).toHaveBeenCalledTimes(1);
});

test("cizí úkol v rodičovském pohledu nemá tlačítko ke splnění a ukáže jméno dítěte", () => {
  render(
    <TaskCard
      title="Domácí práce: Kuchyně"
      xp={20}
      gold={10}
      isDaily
      isCompleted={false}
      approved={false}
      assigneeName="Adam"
      readOnly
      onComplete={() => {}}
    />
  );

  expect(screen.getByText("Adam")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Označit jako splněné" })).not.toBeInTheDocument();
});
