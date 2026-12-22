import assert from "node:assert/strict";
import test from "node:test";
import { createApi } from "../server/api.ts";
import type { Reservation, Visit, VisitsResponse } from "../shared/types.ts";

/** Tuesday, December 22, 2026, 6 PM in Ohio. */
const now = () => new Date("2026-12-22T23:00:00Z");
const setup = () => createApi({ now, slowMs: 20 });
type Api = ReturnType<typeof setup>;

const get = async (api: Api, q = "") => (await api(new Request(`http://x/api/visits${q}`))).json() as Promise<VisitsResponse>;
const post = (api: Api, body: unknown, key: string | null = crypto.randomUUID(), demo = "") =>
  api(new Request("http://x/api/reservations", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { ...(key ? { "Idempotency-Key": key } : {}), ...(demo ? { "X-Demo": demo } : {}) } }));
const person = (visit: Visit, more = {}) => ({ visitId: visit.id, name: "Dana Sample", email: "dana@example.com", guests: 0, access: "", ...more });
const openVisit = async (api: Api, seats = 1) => {
  for (const week of ["2027-01-04", "2027-01-11", "2027-01-18"]) {
    const v = (await get(api, `?week=${week}`)).visits.find((x) => x.seatsLeft >= seats);
    if (v) return v;
  }
  throw new Error("no open visit in the sample");
};

test("a closed holiday is listed as closed and has nothing to book", async () => {
  const w = await get(setup(), "?week=2027-01-18");
  assert.deepEqual(w.closures, [{ date: "2027-01-18", reason: "Martin Luther King Jr. Day" }]);
  assert.ok(w.visits.length > 0 && w.visits.every((v) => v.date !== "2027-01-18"));
});

test("winter break has no visits and points to the next open one", async () => {
  const w = await get(setup(), "?week=2026-12-28");
  assert.equal(w.visits.filter((v) => v.date < "2027-01-03").length, 0);
  assert.ok(w.next && w.next.date >= "2027-01-03");
});

test("nothing can be booked for today or the past", async () => {
  const w = await get(setup(), "?week=2026-12-21");
  assert.ok(w.visits.every((v) => v.date > "2026-12-22"));
  assert.equal(w.hasEarlier, false);
});

test("an old or far-off week is pulled back into range", async () => {
  const api = setup();
  assert.equal((await get(api, "?week=2020-01-01")).week, "2026-12-21");
  const last = await get(api, "?week=2031-01-01");
  assert.equal(last.hasLater, false);
});

test("the program filter returns only that program, and an unknown one is refused", async () => {
  const api = setup();
  const w = await get(api, "?program=welding&week=2027-01-11");
  assert.ok(w.visits.length > 0 && w.visits.every((v) => v.program === "welding"));
  assert.equal((await api(new Request("http://x/api/visits?program=law"))).status, 400);
  assert.equal((await api(new Request("http://x/api/visits?week=2027-02-31"))).status, 400);
});

test("a booking takes the right number of seats", async () => {
  const api = setup();
  const v = await openVisit(api, 3);
  const res = await post(api, person(v, { guests: 2 }));
  assert.equal(res.status, 201);
  const after = (await get(api, `?week=${v.date}`)).visits.find((x) => x.id === v.id);
  assert.equal(after?.seatsLeft, v.seatsLeft - 3);
});

test("sending the same attempt twice books once", async () => {
  const api = setup();
  const v = await openVisit(api, 2);
  const key = "same-attempt";
  const first = (await (await post(api, person(v), key)).json()) as Reservation;
  const again = await post(api, person(v), key);
  assert.equal(again.status, 200);
  assert.equal(((await again.json()) as Reservation).code, first.code);
  const after = (await get(api, `?week=${v.date}`)).visits.find((x) => x.id === v.id);
  assert.equal(after?.seatsLeft, v.seatsLeft - 1);
});

test("a visit never goes below zero seats, even with bookings at the same moment", async () => {
  const api = setup();
  const v = await openVisit(api, 1);
  const results = await Promise.all(Array.from({ length: v.seatsLeft + 4 }, () => post(api, person(v))));
  assert.equal(results.filter((r) => r.status === 201).length, v.seatsLeft);
  assert.equal(results.filter((r) => r.status === 409).length, 4);
});

test("a full visit offers open times in the same program that fit the group", async () => {
  const api = setup();
  const v = await openVisit(api, 1);
  const res = await post(api, person(v, { guests: 1 }), undefined, "taken");
  assert.equal(res.status, 409);
  const body = (await res.json()) as { alternatives: Visit[] };
  assert.ok(body.alternatives.length > 0);
  assert.ok(body.alternatives.every((a) => a.program === v.program && a.id !== v.id && a.seatsLeft >= 2));
  const gap = (d: string) => Math.abs(Date.parse(d) - Date.parse(v.date)) / 86_400_000;
  assert.ok(body.alternatives.every((a) => gap(a.date) <= 21), "close to the day they wanted");
});

test("bad input is refused field by field", async () => {
  const api = setup();
  const v = await openVisit(api);
  const res = await post(api, person(v, { name: " ", email: "dana@", guests: 9 }));
  assert.equal(res.status, 422);
  assert.deepEqual(Object.keys(((await res.json()) as { fields: object }).fields).sort(), ["email", "guests", "name"]);
  assert.equal((await post(api, "not json")).status, 400);
  assert.equal((await post(api, "null")).status, 400);
  assert.equal((await post(api, person(v), null)).status, 400);
  assert.equal((await post(api, { ...person(v), visitId: "welding-2027-01-18-1730" })).status, 404, "closed day");
  assert.equal((await post(api, { ...person(v), visitId: "welding-2026-12-21-1730" })).status, 404, "past day");
});

test("wrong methods and paths get the right status", async () => {
  const api = setup();
  assert.equal((await api(new Request("http://x/api/reservations"))).status, 405);
  assert.equal((await api(new Request("http://x/api/visits", { method: "DELETE" }))).status, 405);
  assert.equal((await api(new Request("http://x/api/nope"))).status, 404);
  assert.equal((await api(new Request("http://x/api/visits", { headers: { "X-Demo": "error" } }))).status, 503);
});
