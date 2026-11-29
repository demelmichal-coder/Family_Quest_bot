import { describe, expect, it } from "vitest";
import { choreRoutinesFor, CHORES, TRASH_CHORE, WEEKEND_CHORES } from "./routinePreset";

// Kontrola rotace pro 4 děti: každý den každý úkol dělá právě jedno dítě.
describe("rotace domácích prací", () => {
  const children = [0, 1, 2, 3];
  const perChild = children.map((index) => choreRoutinesFor(index));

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

  it("odpadky vynáší každé dítě jen jednou týdně, každé v jiný den", () => {
    const days = perChild.map((templates) => {
      const trash = templates.filter((t) => t.title === TRASH_CHORE.title);
      expect(trash).toHaveLength(1);
      expect(trash[0].recurrence_days.split(",")).toHaveLength(1);
      return trash[0].recurrence_days;
    });
    expect(new Set(days).size).toBe(4);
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
      for (const template of templates) {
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
