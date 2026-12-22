import { addDays, isIsoDate, mondayOf, todayIn } from "../shared/dates.ts";
import type { ApiErrorBody, Reservation, ReservationInput, Visit, VisitsResponse } from "../shared/types.ts";
import { validateReservation } from "../shared/validate.ts";
import { lastWeek, programs, TIME_ZONE, weekOf } from "./schedule.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
const fail = (body: ApiErrorBody, status: number) => json(body, status);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The whole API as one function from Request to Response.
 * No framework: the dev server, the Node server and the tests all call the same code.
 * Bookings live in memory and disappear on restart. A real college would use a database here.
 */
export function createApi({ now = () => new Date(), slowMs = 2500 } = {}) {
  const booked = new Map<string, number>();
  const finished = new Map<string, Reservation>();
  const today = () => todayIn(TIME_ZONE, now());

  const live = (v: Visit): Visit => ({ ...v, seatsLeft: Math.max(0, v.seatsLeft - (booked.get(v.id) ?? 0)) });
  const week = (monday: string) => {
    const w = weekOf(monday, today());
    return { closures: w.closures, visits: w.visits.map(live) };
  };
  const matches = (program: string | null) => (v: Visit) => !program || v.program === program;

  function* weeksFrom(monday: string) {
    for (let m = monday; m <= lastWeek(today()); m = addDays(m, 7)) yield m;
  }

  function getVisits(url: URL) {
    const program = url.searchParams.get("program");
    const asked = url.searchParams.get("week");
    if (program && !programs.some((p) => p.id === program)) return fail({ error: "bad_request" }, 400);
    if (asked && !isIsoDate(asked)) return fail({ error: "bad_request" }, 400);

    const thisWeek = mondayOf(today());
    const open = (m: string) => week(m).visits.filter(matches(program)).filter((v) => v.seatsLeft > 0);
    // With no week in the request, start at the first one that has something to book.
    let monday = asked ? mondayOf(asked) : [...weeksFrom(thisWeek)].find((m) => open(m).length) ?? thisWeek;
    if (monday < thisWeek) monday = thisWeek;
    if (monday > lastWeek(today())) monday = lastWeek(today());

    const { visits, closures } = week(monday);
    const shown = visits.filter(matches(program));
    let next: VisitsResponse["next"] = null;
    if (!shown.some((v) => v.seatsLeft > 0)) {
      for (const m of weeksFrom(addDays(monday, 7))) {
        const first = open(m)[0];
        if (first) {
          next = { week: m, date: first.date };
          break;
        }
      }
    }
    return json({ week: monday, visits: shown, closures, hasEarlier: monday > thisWeek, hasLater: monday < lastWeek(today()), next } satisfies VisitsResponse);
  }

  const findVisit = (id: string) => {
    const date = /\d{4}-\d{2}-\d{2}/.exec(id)?.[0];
    if (!date || !isIsoDate(date) || date > addDays(lastWeek(today()), 6)) return null;
    return week(mondayOf(date)).visits.find((v) => v.id === id) ?? null;
  };

  function alternativesTo(visit: Visit, seats: number) {
    const daysAway = (v: Visit) => Math.abs(Date.parse(v.date) - Date.parse(visit.date));
    return [...weeksFrom(mondayOf(today()))]
      .flatMap((m) => week(m).visits)
      .filter((v) => v.program === visit.program && v.id !== visit.id && v.seatsLeft >= seats)
      .sort((a, b) => daysAway(a) - daysAway(b))
      .slice(0, 3)
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  async function postReservation(req: Request, demo: string) {
    // The same key means the same attempt. A retry after a dropped reply returns the first booking.
    const key = req.headers.get("idempotency-key");
    if (!key || key.length > 100) return fail({ error: "bad_request" }, 400);
    const repeat = finished.get(key);
    if (repeat) return json(repeat, 200);

    let raw: Record<string, unknown>;
    try {
      raw = (await req.json()) as Record<string, unknown>;
      if (typeof raw !== "object" || raw === null) throw new Error("not an object");
    } catch {
      return fail({ error: "bad_request" }, 400);
    }
    const text = (v: unknown) => (typeof v === "string" ? v : "");
    const input: ReservationInput = {
      visitId: text(raw.visitId),
      name: text(raw.name),
      email: text(raw.email),
      guests: typeof raw.guests === "number" ? raw.guests : NaN,
      access: text(raw.access),
    };
    const fields = validateReservation(input);
    if (Object.keys(fields).length) return fail({ error: "invalid", fields }, 422);

    const visit = findVisit(input.visitId);
    if (!visit) return fail({ error: "not_found" }, 404);
    // Sample control: pretend someone else took the last seats a moment ago.
    if (demo === "taken") {
      booked.set(visit.id, (booked.get(visit.id) ?? 0) + visit.seatsLeft);
      visit.seatsLeft = 0;
    }
    const seats = 1 + input.guests;
    if (visit.seatsLeft < seats) return fail({ error: "visit_full", seatsLeft: visit.seatsLeft, alternatives: alternativesTo(visit, seats) }, 409);

    booked.set(visit.id, (booked.get(visit.id) ?? 0) + seats);
    const reservation: Reservation = {
      code: `LK-${String(1000 + finished.size)}`,
      visit: { ...visit, seatsLeft: visit.seatsLeft - seats },
      name: input.name.trim(),
      email: input.email.trim(),
      guests: input.guests,
    };
    finished.set(key, reservation);
    return json(reservation, 201);
  }

  return async function api(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const demo = req.headers.get("x-demo") ?? "";
    if (demo === "slow") await wait(slowMs);
    if (demo === "error") return fail({ error: "unavailable" }, 503);

    if (url.pathname === "/api/programs") return req.method === "GET" ? json(programs) : new Response(null, { status: 405, headers: { Allow: "GET" } });
    if (url.pathname === "/api/visits") return req.method === "GET" ? getVisits(url) : new Response(null, { status: 405, headers: { Allow: "GET" } });
    if (url.pathname === "/api/reservations")
      return req.method === "POST" ? postReservation(req, demo) : new Response(null, { status: 405, headers: { Allow: "POST" } });
    return fail({ error: "not_found" }, 404);
  };
}
