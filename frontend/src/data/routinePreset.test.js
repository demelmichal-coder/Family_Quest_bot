import { describe, expect, it } from "vitest";
import { choreRoutinesFor, CHORES, rotationRunsOn, TRASH_CHORE, WEEKEND_CHORES } from "./routinePreset";

// Kontrola rotace pro 4 děti: každý den každý úkol dělá právě jedno dítě.
describe("rotace domácích prací", () => {
  const children = [0, 1, 2, 3];
  const today = new Date(2026, 10, 29); // neděle
  const perChild = children.map((index) => choreRoutinesFor(index, 4, today));

  function assignedOn(day, titles) {
    const found = [];
    perChild.forEach((templates, childIndex) => {
      templates.forEach((template) => {
        const days = template.recurrence_days.split(",").map(Number);
        if (titles.includes(template.title) && days.includes(day)) found.push({ child: childIndex, title: template.title });
      });
    });
    return found;
  }

  it("pracovní dny: každý úkol má každý den přesně jedno dítě (ostatní děti mají volno)", () => {
    const titles = CHORES.map((c) => c.title);
    for (const day of [0, 1, 2, 3, 4]) {
      const assigned = assignedOn(day, titles);
      expect(assigned).toHaveLength(2);
      expect(new Set(assigned.map((a) => a.title))).toEqual(new Set(titles));
    }
  });

  it("odpadky: každý čtvrtek večer právě jedno dítě, děti se střídají po týdnech", () => {
    const thursdays = Array.from({ length: 8 }, (_, week) => new Date(2026, 11, 3 + week * 7));
    const owners = thursdays.map((date) => {
      const who = perChild
        .map((templates, childIndex) => ({ childIndex, trash: templates.find((t) => t.title === TRASH_CHORE.title) }))
        .filter(({ trash }) => rotationRunsOn(trash.recurrence_days, date));
      expect(who).toHaveLength(1);
      expect(who[0].trash.due_time).toBe("18:00");
      return who[0].childIndex;
    });
    expect(owners.slice(0, 4)).toEqual([0, 1, 2, 3]);
    expect(owners.slice(4)).toEqual([0, 1, 2, 3]);
  });

  it("odpadky: pro dvě děti se střídají Adam a Filip (první dítě začíná příští čtvrtek)", () => {
    const two = [0, 1].map((index) => choreRoutinesFor(index, 2, new Date(2026, 10, 29)));
    const trash = two.map((templates) => templates.find((t) => t.title === TRASH_CHORE.title));
    expect(rotationRunsOn(trash[0].recurrence_days, new Date(2026, 11, 3))).toBe(true);
    expect(rotationRunsOn(trash[1].recurrence_days, new Date(2026, 11, 3))).toBe(false);
    expect(rotationRunsOn(trash[1].recurrence_days, new Date(2026, 11, 10))).toBe(true);
    expect(rotationRunsOn(trash[0].recurrence_days, new Date(2026, 11, 17))).toBe(true);
  });

  it("víkend: sobota a neděle jsou pokryté stejně", () => {
    const titles = WEEKEND_CHORES.map((c) => c.title);
    for (const day of [5, 6]) {
      const assigned = assignedOn(day, titles);
      expect(assigned).toHaveLength(4);
      expect(new Set(assigned.map((a) => a.title))).toEqual(new Set(titles));
    }
  });

  it("žádná šablona nemá prázdné dny a víkend nemá úkoly v pracovní dny", () => {
    for (const templates of perChild) {
      for (const template of templates.filter((item) => item.recurrence !== "rotation")) {
        const days = template.recurrence_days.split(",").map(Number);
        expect(days.length).toBeGreaterThan(0);
        if (template.title.startsWith("Víkend")) {
          expect(days.every((d) => d >= 5)).toBe(true);
        } else {
          expect(days.every((d) => d <= 4)).toBe(true);
        }
      }
    }
  });
});
