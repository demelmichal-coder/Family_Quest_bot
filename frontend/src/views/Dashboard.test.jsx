import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Dashboard from "./Dashboard";

const apiMock = vi.fn();
const setUserMock = vi.fn();

vi.mock("../components/ConfettiReward", () => ({
  default: ({ show }) => <div data-testid="confetti">{show ? "on" : "off"}</div>,
}));

vi.mock("../context/UserContext", () => ({
  useUser: () => ({
    api: apiMock,
    setUser: setUserMock,
  }),
}));

const user = {
  id: 1,
  username: "Kid",
  xp: 135,
  gold: 12,
};

const tasks = [
  {
    id: 1,
    title: "Uklidit pokoj",
    description: "Police i podlaha",
    xp: 20,
    gold: 3,
    is_daily: true,
    is_completed: false,
    approved: true,
    due_time: "07:00",
  },
  {
    id: 2,
    title: "Precist knihu",
    description: "",
    xp: 15,
    gold: 2,
    is_daily: false,
    is_completed: true,
    approved: true,
  },
  {
    id: 3,
    title: "Uklid odpoledne",
    description: "Stul a lego",
    xp: 12,
    gold: 1,
    is_daily: false,
    is_completed: false,
    approved: false,
  },
];

const rewards = [
  { id: 1, name: "Filmovy vecer", description: "Vyber filmu", cost: 8 },
];

const purchases = [{ id: 1, reward_name: "Zmrzlina", cost: 5 }];

beforeEach(() => {
  apiMock.mockReset();
  setUserMock.mockReset();
});

test("zobrazi denni a mimoradne ukoly oddelene", () => {
  render(
    <Dashboard
      user={user}
      tasks={tasks}
      rewards={rewards}
      purchases={purchases}
      onCompleteTask={vi.fn()}
      onBuyReward={vi.fn()}
    />
  );

  expect(screen.getByRole("heading", { name: "Kid" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: /Mimořádné/ })).toBeInTheDocument();
  expect(screen.getByText("do levelu 3 chybí 65")).toBeInTheDocument();
  expect(screen.getByText("⚡ 35/100 XP")).toBeInTheDocument();
  expect(screen.getByText("🪙 12")).toBeInTheDocument();
  expect(screen.getAllByText("Uklidit pokoj").length).toBeGreaterThan(0);
  expect(screen.getAllByText("Uklid odpoledne").length).toBeGreaterThan(0);
  expect(screen.getByText("Hotovo")).toBeInTheDocument();
});

test("dokonci ukol a ukaze potvrzeni", async () => {
  const appUser = userEvent.setup();
  const onCompleteTask = vi.fn().mockResolvedValue({
    detail: "Ukol byl odeslan rodici ke schvaleni.",
    task: { approved: false },
  });

  render(
    <Dashboard
      user={user}
      tasks={tasks}
      rewards={rewards}
      purchases={purchases}
      onCompleteTask={onCompleteTask}
      onBuyReward={vi.fn()}
    />
  );

  await appUser.click(screen.getByRole("button", { name: /Uklid odpoledne/, expanded: false }));
  expect(screen.getByText("Stul a lego")).toBeInTheDocument();
  await appUser.click(screen.getByRole("button", { name: "Splnit" }));

  expect(onCompleteTask).toHaveBeenCalledWith(3);
  expect(await screen.findByText("Ukol byl odeslan rodici ke schvaleni.")).toBeInTheDocument();
  expect(screen.getByTestId("confetti")).toHaveTextContent("off");
});

test("prepne se do shopu", async () => {
  const appUser = userEvent.setup();

  render(
    <Dashboard
      user={user}
      tasks={tasks}
      rewards={rewards}
      purchases={purchases}
      onCompleteTask={vi.fn()}
      onBuyReward={vi.fn()}
    />
  );

  await appUser.click(screen.getByRole("button", { name: "Záložka Obchod" }));

  await waitFor(() => {
    expect(screen.getByText("Obchod s odměnami")).toBeInTheDocument();
  });
  expect(screen.getByText("Filmovy vecer")).toBeInTheDocument();
});

test("u ukolu s dukazem umozni odeslat text dukazu a dokoncit ukol", async () => {
  const appUser = userEvent.setup();
  const onCompleteTask = vi.fn();
  const onDataChanged = vi.fn().mockResolvedValue(undefined);
  apiMock.mockResolvedValue({
    id: 4,
    is_completed: true,
    proof_submitted_at: "2026-05-27T19:00:00Z",
  });

  const tasksWithProof = [
    ...tasks,
    {
      id: 4,
      title: "Uklidit pokoj dukaz",
      description: "Vyfotit vysledek",
      xp: 18,
      gold: 3,
      is_daily: false,
      is_completed: false,
      approved: false,
      requires_proof: true,
    },
  ];

  render(
    <Dashboard
      user={user}
      tasks={tasksWithProof}
      rewards={rewards}
      purchases={purchases}
      onCompleteTask={onCompleteTask}
      onDataChanged={onDataChanged}
      onBuyReward={vi.fn()}
    />
  );

  await appUser.click(screen.getByRole("button", { name: /Uklidit pokoj dukaz/, expanded: false }));
  await appUser.click(screen.getByRole("button", { name: "Vyfotit a splnit" }));

  expect(await screen.findByText("Důkaz splnění úkolu")).toBeInTheDocument();
  await appUser.type(screen.getByRole("textbox", { name: "Co jsi splnil/a" }), "Pokoj je uklizeny a stul je cisty.");
  await appUser.click(screen.getByRole("button", { name: "Odeslat důkaz a dokončit úkol" }));

  await waitFor(() => {
    expect(apiMock).toHaveBeenCalledWith("/game/submit-proof/4", {
      method: "POST",
      body: {
        proof_text: "Pokoj je uklizeny a stul je cisty.",
        proof_media_url: null,
      },
    });
  });
  // Důkaz už úkol označí jako splněný, takže se nevolá complete-task a data se jen obnoví.
  expect(onCompleteTask).not.toHaveBeenCalled();
  expect(await screen.findByText("Důkaz byl odeslán. Úkol čeká na schválení rodičem.")).toBeInTheDocument();
  expect(onDataChanged).toHaveBeenCalled();
});
