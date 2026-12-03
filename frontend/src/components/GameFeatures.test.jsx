import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import PlayerCard from "./PlayerCard";
import SavingsGoal from "./SavingsGoal";
import BadgeShelf from "./BadgeShelf";
import DailyChest from "./DailyChest";
import CelebrationPop from "./CelebrationPop";
import ParentNotes from "./ParentNotes";
import NewBadgePop from "./NewBadgePop";
import ParentNoteForm from "./ParentNoteForm";

beforeEach(() => {
  window.localStorage.clear();
});

test("karta hrace ukaze jmeno, level, XP, zlato a serii", () => {
  render(<PlayerCard name="Honza" avatar={<span>A</span>} level={4} levelXp={40} totalXp={340} gold={120} streak={5} leagueName="Zlatá liga" />);
  expect(screen.getByRole("heading", { name: "Honza" })).toBeInTheDocument();
  expect(screen.getByLabelText("Level 4")).toBeInTheDocument();
  expect(screen.getByText("do levelu 5 chybí 60")).toBeInTheDocument();
  expect(screen.getByText("🪙 120")).toBeInTheDocument();
  expect(screen.getByText(/🔥 5 dní/)).toBeInTheDocument();
  expect(screen.getByRole("progressbar", { name: "XP do dalšího levelu" })).toHaveAttribute("aria-valuenow", "40");
});

test("sporeni: vyber odmeny a ukaze kolik zlata chybi", async () => {
  const user = userEvent.setup();
  const rewards = [{ id: 1, name: "Kino", cost: 160 }];
  render(<SavingsGoal userId={7} rewards={rewards} gold={120} avgTaskGold={15} />);
  await user.click(screen.getByRole("button", { name: /Kino/ }));
  expect(screen.getByText("Chybí ti 40 zlata, to jsou asi 3 úkoly.")).toBeInTheDocument();
  expect(screen.getByRole("progressbar", { name: "Šetření na Kino" })).toHaveAttribute("aria-valuenow", "120");
});

test("odznaky ukazuji ziskane i zamcene", () => {
  render(
    <BadgeShelf
      achievements={[
        { id: "a", title: "První kroky", description: "Dokončit 1 misi.", unlocked: true, progress: 1, target: 1, icon: "⭐" },
        { id: "b", title: "Týdenní hrdina", description: "7denní série.", unlocked: false, progress: 3, target: 7, icon: "⚡" },
      ]}
    />
  );
  expect(screen.getByText("ODZNAKY · 1 Z 2")).toBeInTheDocument();
  expect(screen.getByText(/Další odznak/)).toBeInTheDocument();
  expect(screen.getByText("(3/7)", { exact: false })).toBeInTheDocument();
});

test("truhla se da otevrit az po splneni vseho", async () => {
  const user = userEvent.setup();
  const api = vi
    .fn()
    .mockResolvedValueOnce({ total: 2, done: 2, available: true, opened: false })
    .mockResolvedValueOnce({ detail: "x", gold: 12, user: { id: 1, gold: 22 } });
  const onOpened = vi.fn();
  render(<DailyChest api={api} onOpened={onOpened} />);
  await user.click(await screen.findByRole("button", { name: "Otevřít truhlu" }));
  expect(await screen.findByText("V truhle bylo 12 zlata!")).toBeInTheDocument();
  expect(api).toHaveBeenLastCalledWith("/game/open-chest", { method: "POST" });
  expect(onOpened).toHaveBeenCalled();
});

test("truhla zamcena ukaze postup dne", async () => {
  const api = vi.fn().mockResolvedValue({ total: 4, done: 1, available: false, opened: false });
  render(<DailyChest api={api} />);
  await waitFor(() => expect(screen.getByText(/\(1\/4\)/)).toBeInTheDocument());
  expect(screen.queryByRole("button", { name: "Otevřít truhlu" })).toBeNull();
});

test("oslava ukaze XP a zlato i konec dne", () => {
  render(<CelebrationPop celebration={{ xp: 15, gold: 5, dayDone: true }} onDone={() => {}} />);
  expect(screen.getByText("+15 XP · +5 zlata")).toBeInTheDocument();
  expect(screen.getByText(/Dnešek máš celý hotový/)).toBeInTheDocument();
});

test("zpravy od rodicu: ukaze pochvalu a po potvrzeni zmizi", async () => {
  const user = userEvent.setup();
  const api = vi.fn().mockResolvedValue([
    { id: 7, kind: "praise", amount: 5, text: "Skvělá pomoc" },
    { id: 6, kind: "penalty", amount: -3, text: "Hádka" },
  ]);
  render(<ParentNotes api={api} userId={2} />);
  expect(await screen.findByText(/Pochvala od rodičů · \+5 zlata/)).toBeInTheDocument();
  expect(screen.getByText("Skvělá pomoc")).toBeInTheDocument();
  expect(screen.getByText(/-3 zlata/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Rozumím" }));
  expect(screen.queryByText("Skvělá pomoc")).not.toBeInTheDocument();
  expect(window.localStorage.getItem("fq_notes_seen_2")).toBe("7");
});

test("zpravy od rodicu: uz potvrzene se neukazuji", async () => {
  window.localStorage.setItem("fq_notes_seen_2", "7");
  const api = vi.fn().mockResolvedValue([{ id: 7, kind: "praise", amount: 5, text: "Skvělá pomoc" }]);
  render(<ParentNotes api={api} userId={2} />);
  await waitFor(() => expect(api).toHaveBeenCalled());
  expect(screen.queryByText("Skvělá pomoc")).not.toBeInTheDocument();
});

test("novy odznak: ukaze nazev a zavre se tlacitkem", async () => {
  const user = userEvent.setup();
  const onDone = vi.fn();
  render(<NewBadgePop badges={[{ id: "a", title: "První kroky", description: "Dokončit 1 misi." }]} onDone={onDone} />);
  expect(screen.getByText("První kroky")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Super!" }));
  expect(onDone).toHaveBeenCalled();
});

test("formular pochvaly: bez zpravy a zlata se neodesle, jinak preda data", async () => {
  const user = userEvent.setup();
  const onSubmit = vi.fn();
  render(<ParentNoteForm childName="Honza" kind="penalty" onSubmit={onSubmit} onCancel={vi.fn()} />);
  await user.click(screen.getByRole("button", { name: "Udělit trest" }));
  expect(screen.getByRole("alert")).toBeInTheDocument();
  expect(onSubmit).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "−10" }));
  await user.type(screen.getByRole("textbox", { name: "Zpráva dítěti" }), "Hádka");
  await user.click(screen.getByRole("button", { name: "Udělit trest" }));
  expect(onSubmit).toHaveBeenCalledWith({ kind: "penalty", amount: 10, text: "Hádka" });
});
