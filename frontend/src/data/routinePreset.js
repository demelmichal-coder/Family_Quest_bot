// Předvolba rutiny pro děti. Opakované úkoly se u dítěte vytvoří jako šablony; instance se generují automaticky.
export const WEEKDAYS = "0,1,2,3,4";

export const ROUTINE_PRESET = [
  {
    title: "Ranní rutina (samostatnost před odchodem)",
    description:
      "Osobní hygiena: Vyčistit si zuby, umýt obličej, učesat se.\n" +
      "Úprava pokoje: Ustlat si postel a vyvětrat.\n" +
      "Příprava na odchod: Zkontrolovat si sbalenou aktovku, vzít si svačinu a láhev s pitím.",
    xp: 15,
    gold: 8,
    recurrence: "custom",
    recurrence_days: WEEKDAYS,
  },
  {
    title: "Odpoledne po škole (reset a povinnosti)",
    description:
      "Péče o vlastní věci: Vybalit si svačinový box a láhev (dát do dřezu/myčky), uklidit si boty a bundu na své místo.\n" +
      "Školní příprava: Napsat domácí úkoly a projít si rozvrh na další den (včetně pomůcek na tělocvik nebo výtvarku).\n" +
      "15minutový úklid: Srovnat si psací stůl a sebrat ze země oblečení nebo poházené věci.",
    xp: 15,
    gold: 8,
    recurrence: "custom",
    recurrence_days: WEEKDAYS,
  },
  {
    title: "Domácí práce (stálý denní úkol)",
    description:
      "Jedna jasná denní zodpovědnost, 10–15 minut, přispívá celé rodině. Vyber jednu až dvě (případně je po týdnu střídej):\n" +
      "Kuchyně: Vyklidit nebo naskládat nádobí do myčky, případně utřít jídelní stůl po večeři.\n" +
      "Odpadky: Vynést koš (tříděný i směsný odpad).\n" +
      "Péče o mazlíčky: Nasypat krmení, vyměnit vodu nebo vyvenčit psa.\n" +
      "Prádlo: Roztřídit své špinavé prádlo do koše, nebo si uklidit vyprané a složené oblečení do skříně.",
    xp: 20,
    gold: 10,
    recurrence: "daily",
    recurrence_days: null,
  },
  {
    title: "Večerní rutina (klid a příprava na další den)",
    description:
      "Příprava do školy: Nachystat si aktovku na zítra (ideálně nejpozději do 19:00).\n" +
      "Výběr oblečení: Připravit si oblečení na další den.\n" +
      "Večerní hygiena: Sprcha, vyčištění zubů, uložení špinavého prádla do koše.\n" +
      "Digitální večerka: Odložit telefon/tablet mimo ložnici (alespoň 30–60 minut před spaním).",
    xp: 10,
    gold: 5,
    recurrence: "daily",
    recurrence_days: null,
  },
];

// Plán se volí jedním výběrem; „Vypnuto“ = vlastní plán bez dnů.
export const SCHEDULE_OPTIONS = [
  { key: "weekdays", label: "Po–Pá" },
  { key: "daily", label: "Každý den" },
  { key: "paused", label: "Vypnuto" },
];

export function scheduleKeyOf(template) {
  if (template.recurrence === "daily") return "daily";
  if (template.recurrence === "custom" && template.recurrence_days === WEEKDAYS) return "weekdays";
  if (template.recurrence === "custom" && !template.recurrence_days) return "paused";
  return "custom";
}

export function scheduleBody(key) {
  if (key === "daily") return { recurrence: "daily", recurrence_days: null };
  if (key === "weekdays") return { recurrence: "custom", recurrence_days: WEEKDAYS };
  return { recurrence: "custom", recurrence_days: "" };
}
