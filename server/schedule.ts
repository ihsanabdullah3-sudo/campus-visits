import { addDays, mondayOf, weekday } from "../shared/dates.ts";
import type { Closure, Program, ProgramId, Visit } from "../shared/types.ts";

/** Fictional college, fictional data. Nothing here describes a real school. */
export const TIME_ZONE = "America/New_York";
export const WEEKS_AHEAD = 8;

export const programs: Program[] = [
  { id: "nursing", name: "Nursing" },
  { id: "welding", name: "Welding" },
  { id: "culinary", name: "Culinary arts" },
  { id: "hvac", name: "Heating and cooling" },
];

interface Slot {
  program: ProgramId;
  /** 1 = Monday. */
  day: number;
  time: string;
  minutes: number;
  title: string;
  place: string;
  seats: number;
}

/** The weekly pattern staff would edit. Everything a visitor can pick comes from here. */
const weekly: Slot[] = [
  { program: "welding", day: 1, time: "17:30", minutes: 60, title: "Strike an arc in the weld shop", place: "Foundry Hall, bay 2", seats: 8 },
  { program: "nursing", day: 1, time: "10:00", minutes: 75, title: "Skills lab and simulation ward", place: "Health Building, room 210", seats: 10 },
  { program: "culinary", day: 2, time: "09:15", minutes: 90, title: "Breakfast service from the kitchen side", place: "Market Street Kitchen", seats: 6 },
  { program: "hvac", day: 2, time: "18:00", minutes: 60, title: "Controls bench with second-year students", place: "Foundry Hall, room 118", seats: 8 },
  { program: "nursing", day: 3, time: "17:45", minutes: 60, title: "Evening program questions, then the lab", place: "Health Building, room 210", seats: 12 },
  { program: "welding", day: 4, time: "17:30", minutes: 60, title: "Strike an arc in the weld shop", place: "Foundry Hall, bay 2", seats: 8 },
  { program: "hvac", day: 5, time: "13:00", minutes: 60, title: "Rooftop unit walk-through", place: "Meet at Foundry Hall desk", seats: 5 },
  { program: "culinary", day: 6, time: "11:00", minutes: 90, title: "Saturday bread lab", place: "Market Street Kitchen", seats: 6 },
  { program: "nursing", day: 6, time: "10:00", minutes: 75, title: "Skills lab and simulation ward", place: "Health Building, room 210", seats: 10 },
];

const nth = (year: number, month: number, day: number, n: number) => {
  const first = `${year}-${String(month).padStart(2, "0")}-01`;
  return addDays(first, ((day - weekday(first) + 7) % 7) + (n - 1) * 7);
};

export function closureOn(date: string): string | null {
  const year = Number(date.slice(0, 4));
  const day = date.slice(5);
  if (day >= "12-24" || day <= "01-02") return "Winter break";
  if (date === nth(year, 1, 1, 3)) return "Martin Luther King Jr. Day";
  if (date === nth(year, 5, 1, 5) || (date === nth(year, 5, 1, 4) && nth(year, 5, 1, 5).slice(5, 7) !== "05")) return "Memorial Day";
  if (day === "07-04") return "Independence Day";
  if (date === nth(year, 9, 1, 1)) return "Labor Day";
  if (date === nth(year, 11, 4, 4) || date === addDays(nth(year, 11, 4, 4), 1)) return "Thanksgiving break";
  return null;
}

/** A repeatable stand-in for earlier bookings, so the sample always has some busy and some full visits. */
const alreadyTaken = (id: string, seats: number) => {
  let h = 7;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 9973;
  return h % (seats + 1);
};

export function weekOf(monday: string, today: string): { visits: Visit[]; closures: Closure[] } {
  const visits: Visit[] = [];
  const closures: Closure[] = [];
  for (let i = 0; i < 6; i++) {
    const date = addDays(monday, i);
    const reason = closureOn(date);
    if (reason) {
      closures.push({ date, reason });
      continue;
    }
    // Staff need a day to prepare, so tomorrow is the earliest visit.
    if (date <= today) continue;
    for (const s of weekly.filter((w) => w.day === i + 1)) {
      const id = `${s.program}-${date}-${s.time.replace(":", "")}`;
      visits.push({ id, program: s.program, title: s.title, date, time: s.time, minutes: s.minutes, place: s.place, seatsLeft: s.seats - alreadyTaken(id, s.seats) });
    }
  }
  visits.sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  return { visits, closures };
}

export const lastWeek = (today: string) => addDays(mondayOf(today), WEEKS_AHEAD * 7);
