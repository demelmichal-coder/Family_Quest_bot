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

const WEEKDAY_DAYS = [0, 1, 2, 3, 4];
const WEEKEND_DAYS = [5, 6];

// Domácí práce o pracovních dnech: 4 úkoly, každý den jiné dítě.
export const CHORES = [
  {
    title: "Domácí práce: Kuchyně",
    description: "Vyklidit nebo naskládat nádobí do myčky, případně utřít jídelní stůl po večeři.",
  },
  {
    title: "Domácí práce: Odpadky",
    description: "Vynést koš (tříděný i směsný odpad).",
  },
  {
    title: "Domácí práce: Péče o mazlíčky",
    description: "Nasypat krmení, vyměnit vodu nebo vyvenčit psa.",
  },
  {
    title: "Domácí práce: Prádlo",
    description: "Roztřídit své špinavé prádlo do koše, nebo si uklidit vyprané a složené oblečení do skříně.",
  },
];

// Víkendový úklid: stejné střídání, jen o sobotě a neděli.
export const WEEKEND_CHORES = [
  {
    title: "Víkend: Vysávání a luxování",
    description: "Vysát nebo vyluxovat svůj pokoj a společné místo, kde je potřeba.",
  },
  {
    title: "Víkend: Utírání prachu",
    description: "Setřít prach z polic, parapetů a nábytku, případně vytřít podlahu v místnosti.",
  },
  {
    title: "Víkend: Koupelna a WC",
    description: "Vyčistit umyvadlo, vanu nebo sprchu a WC, s dospělým na dohled podle věku.",
  },
  {
    title: "Víkend: Pomoc s vařením a úklidem",
    description: "Pomoci dospělému s přípravou jídla nebo s uklízením kuchyně po obědě.",
  },
];

// Rotace: dítě s indexem k dělá v den d úkol (k + d) mod počet úkolů.
// Každý den tak má každý úkol jiné dítě a úkol se u dítěte střídá.
function rotatedTemplates(chores, days, childIndex) {
  return chores.flatMap((chore, choreIndex) => {
    const active = days.filter((day) => (childIndex + day) % chores.length === choreIndex);
    if (active.length === 0) return [];
    return [
      {
        title: chore.title,
        description: chore.description,
        xp: 20,
        requires_proof: true,
        gold: 10,
        recurrence: "custom",
        recurrence_days: active.join(","),
      },
    ];
  });
}

export function choreRoutinesFor(childIndex) {
  return [
    ...rotatedTemplates(CHORES, WEEKDAY_DAYS, childIndex),
    ...rotatedTemplates(WEEKEND_CHORES, WEEKEND_DAYS, childIndex),
  ];
}

// Celá předvolba pro jedno dítě (pořadí v rodině určuje, který úkol kdy dělá).
export function routinesFor(childIndex) {
  return [...ROUTINE_PRESET, ...choreRoutinesFor(childIndex)];
}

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
