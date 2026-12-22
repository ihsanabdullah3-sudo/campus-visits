import assert from "node:assert/strict";
import test from "node:test";
import { closureOn } from "../server/schedule.ts";
import { addDays, clock, isIsoDate, longDay, mondayOf, todayIn } from "../shared/dates.ts";
import { ApiError, getVisits, reserve } from "../src/api/client.ts";

test("dates stay on the college's day", () => {
  assert.equal(longDay("2027-01-14"), "Thursday, January 14");
  assert.equal(mondayOf("2027-01-17"), "2027-01-11", "Sunday belongs to the week before");
  assert.equal(addDays("2027-03-13", 2), "2027-03-15", "clock change weekend");
  assert.equal(todayIn("America/New_York", new Date("2026-12-23T03:00:00Z")), "2026-12-22");
  assert.equal(isIsoDate("2027-02-29"), false);
  assert.equal(clock("12:05") + clock("00:30") + clock("17:30"), "12:05 PM12:30 AM5:30 PM");
});

test("holidays land on the right dates", () => {
  assert.equal(closureOn("2027-01-18"), "Martin Luther King Jr. Day");
  assert.equal(closureOn("2027-05-31"), "Memorial Day");
  assert.equal(closureOn("2027-05-24"), null);
  assert.equal(closureOn("2028-05-29"), "Memorial Day");
  assert.equal(closureOn("2027-09-06"), "Labor Day");
  assert.equal(closureOn("2027-11-25"), "Thanksgiving break");
  assert.equal(closureOn("2027-11-26"), "Thanksgiving break");
  assert.equal(closureOn("2026-12-25"), "Winter break");
});

const withFetch = async (fake: typeof fetch, run: () => Promise<void>) => {
  const real = globalThis.fetch;
  globalThis.fetch = fake;
  try {
    await run();
  } finally {
    globalThis.fetch = real;
  }
};
const kind = (k: string) => (e: unknown) => e instanceof ApiError && e.failure.kind === k;
const input = { visitId: "v", name: "Dana", email: "d@example.com", guests: 0, access: "" };

test("the client names each failure by what to do next", async () => {
  await withFetch(async () => { throw new TypeError("Failed to fetch"); }, () => assert.rejects(getVisits({ program: "", week: "" }, {}), kind("offline")));
  await withFetch(async () => new Response("<h1>Bad gateway</h1>", { status: 502 }), () => assert.rejects(getVisits({ program: "", week: "" }, {}), kind("server")));
  await withFetch(async () => Response.json({ error: "visit_full", seatsLeft: 0, alternatives: [] }, { status: 409 }), () => assert.rejects(reserve(input, "k", ""), kind("full")));
  await withFetch(async () => Response.json({ error: "invalid", fields: { name: "Enter your name." } }, { status: 422 }), () => assert.rejects(reserve(input, "k", ""), kind("invalid")));
});

test("a cancelled request is not reported as a failure", async () => {
  const cancel = new AbortController();
  const hang: typeof fetch = (_url, init) => new Promise((_, no) => init?.signal?.addEventListener("abort", () => no(init.signal?.reason)));
  await withFetch(hang, async () => {
    const p = getVisits({ program: "", week: "" }, { signal: cancel.signal });
    cancel.abort();
    await assert.rejects(p, (e) => !(e instanceof ApiError));
  });
});
