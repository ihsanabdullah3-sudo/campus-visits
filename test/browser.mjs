/**
 * Drives the built page in a real, headless Chrome through the DevTools protocol. No test framework.
 * Each scenario gets its own server and tab, so they run side by side without sharing bookings.
 * Set CHROME to the browser's path if it isn't found. Screenshots go to test/output.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { serve } from "../server/serve.ts";

const chromePath = [process.env.CHROME, "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((p) => p && existsSync(p));
assert(chromePath, "Set CHROME to your Chrome path");
const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const output = path.join(import.meta.dirname, "output");
mkdirSync(output, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WEEK = "?week=2027-01-11";

const profile = mkdtempSync(path.join(os.tmpdir(), "campus-visits-"));
const chrome = spawn(chromePath, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--hide-scrollbars", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
const wsUrl = await new Promise((resolve, reject) => {
  let text = "";
  const t = setTimeout(() => reject(new Error("Chrome did not start")), 15000);
  chrome.stderr.on("data", (d) => {
    text += d;
    const m = /ws:\/\/\S+/.exec(text);
    if (m) { clearTimeout(t); resolve(m[0]); }
  });
});
const ws = new WebSocket(wsUrl);
await new Promise((r) => (ws.onopen = r));
let nextId = 0;
const waiting = new Map();
const listeners = new Map();
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) {
    const { resolve, reject } = waiting.get(m.id);
    waiting.delete(m.id);
    m.error ? reject(new Error(m.error.message)) : resolve(m.result);
  } else listeners.get(m.sessionId)?.(m);
};
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  waiting.set(++nextId, { resolve, reject });
  ws.send(JSON.stringify({ id: nextId, method, params, sessionId }));
});

async function openTab(port) {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const c = (m, p) => send(m, p, sessionId);
  const page = { errors: [], outside: [], onPaused: null, c };
  listeners.set(sessionId, (m) => {
    if (m.method === "Runtime.exceptionThrown") page.errors.push(m.params.exceptionDetails.exception?.description ?? "exception");
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") page.errors.push(m.params.args.map((a) => a.value).join(" "));
    if (m.method === "Network.requestWillBeSent" && !/^(data:|http:\/\/127\.0\.0\.1:)/.test(m.params.request.url)) page.outside.push(m.params.request.url);
    if (m.method === "Fetch.requestPaused") page.onPaused?.(m.params);
  });
  for (const d of ["Page", "Runtime", "Network"]) await c(`${d}.enable`);
  page.js = async (expression) => {
    const r = await c("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? "page script failed");
    return r.result.value;
  };
  page.until = async (expression, what = expression, ms = 9000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(40)) if (await page.js(`!!(${expression})`)) return;
    throw new Error(`Timed out waiting for: ${what}\n${await page.js("document.body.innerText.slice(0, 600)")}`);
  };
  page.size = (width, height = 844) => c("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: width < 768 ? 2 : 1, mobile: width < 768 });
  page.go = async (q = WEEK) => {
    await c("Page.navigate", { url: `http://127.0.0.1:${port}/${q}` });
    await page.until("document.querySelector('h1') && document.querySelector('[aria-busy=false]')", "the list to load");
  };
  page.tap = async (selector) => {
    const p = await page.js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    assert(p, `nothing to tap at ${selector}`);
    for (const type of ["mousePressed", "mouseReleased"]) await c("Input.dispatchMouseEvent", { type, x: p[0], y: p[1], button: "left", clickCount: 1 });
  };
  page.type = async (selector, text) => {
    await page.js(`document.querySelector(${JSON.stringify(selector)}).focus()`);
    await c("Input.insertText", { text });
  };
  page.key = async (key, code) => {
    for (const type of ["rawKeyDown", "keyUp"]) await c("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: code });
  };
  page.pick = (selector, value) => page.js(`(() => { const s = document.querySelector(${JSON.stringify(selector)}); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(s, ${JSON.stringify(value)}); s.dispatchEvent(new Event("change", { bubbles: true })); })()`);
  page.shot = async (name) => writeFileSync(path.join(output, `${name}.png`), Buffer.from((await c("Page.captureScreenshot", { format: "png" })).data, "base64"));
  page.axe = async (where) => {
    if (!(await page.js("!!window.axe"))) await page.js(`${axeSource};0`);
    const found = await page.js(`axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] }).then((r) => r.violations.map((v) => v.id + ": " + v.nodes.map((n) => n.target + " " + (n.any[0]?.message ?? "")).join(" | ")))`);
    assert.deepEqual(found, [], `accessibility on ${where}`);
  };
  page.fit = async (where) => {
    const wide = await page.js(`(() => { const w = document.documentElement.clientWidth; if (document.documentElement.scrollWidth > w) return "page scrolls sideways"; const e = [...document.querySelectorAll("main *, footer *, header *")].find((e) => { const r = e.getBoundingClientRect(); return r.width && !e.closest(".sr") && (r.right > w + 1 || r.left < -1); }); return e ? e.tagName + " " + e.textContent.slice(0, 40) : ""; })()`);
    assert.equal(wide, "", `fits at ${where}`);
  };
  return page;
}

const OPEN = "li:not([data-full]) > button[id^=choose]";
const text = (s) => `document.body.innerText.includes(${JSON.stringify(s)})`;
const choose = async (p, selector = OPEN) => { await p.tap(selector); await p.until("document.querySelector('form')", "the details form"); };
const fill = async (p) => { await p.type("#name", "Dana Sample"); await p.type("#email", "dana@example.com"); };
const save = (p) => p.tap("form button[type=submit]");
const code = (p) => p.js("[...document.querySelectorAll('dl div')].find((d) => d.innerText.startsWith('Code'))?.querySelector('dd').innerText");

const scenarios = {
  async "every step fits from 320 to 1920 pixels wide"(p) {
    for (const w of [320, 360, 390, 430, 600, 768, 959, 960, 1280, 1920]) {
      await p.size(w, 800);
      await p.go();
      await p.fit(`${w} list`);
      await choose(p);
      await save(p);
      await p.fit(`${w} details with errors`);
    }
  },
  async "phone: book a visit from start to finish"(p) {
    await p.size(390);
    await p.go();
    await p.shot("phone-1-list");
    await p.axe("phone list");
    const small = await p.js(`[...document.querySelectorAll("button, select, .row label, input:not([type=radio])")].filter((e) => e.offsetParent).filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.textContent.slice(0, 30))`);
    assert.deepEqual(small, [], "every control is at least 44 pixels tall");
    await choose(p);
    assert.equal(await p.js("!!document.querySelector('[id^=choose]').offsetParent"), false, "the list steps aside on a phone");
    assert.equal(await p.js("document.activeElement.tagName"), "H2", "focus moves to the chosen time");
    assert.equal(await p.js("[...document.querySelectorAll('form input, form select, form textarea')].every((e) => parseFloat(getComputedStyle(e).fontSize) >= 16)"), true, "iPhones won't zoom into the fields");
    await save(p);
    assert.equal(await p.js("document.activeElement.id"), "name", "focus goes to the first problem");
    await p.shot("phone-2-errors");
    await p.axe("phone form with errors");
    await fill(p);
    await p.shot("phone-3-details");
    await save(p);
    await p.until(text("You’re on the list for"), "the confirmation");
    assert.match(await code(p), /^LK-\d+$/);
    await p.shot("phone-4-done");
    await p.axe("phone confirmation");
  },
  async "desktop: list and form side by side, keyboard only"(p) {
    await p.size(1280, 860);
    await p.go();
    await p.shot("desktop-1-list");
    await p.axe("desktop list");
    await p.js("document.querySelector('input[name=program]:checked').focus()");
    await p.key("ArrowRight", 39);
    await p.until("document.querySelector('input[value=nursing]').checked && document.querySelector('[aria-busy=false]')", "nursing chosen with the arrow key");
    await p.go();
    await choose(p);
    assert.equal(await p.js("!!document.querySelector('[id^=choose]').offsetParent"), true, "the list stays beside the form");
    await p.shot("desktop-2-details");
    await p.axe("desktop details");
  },
  async "phone: Back returns to the list and refresh keeps your place"(p) {
    await p.size(390);
    await p.go();
    await choose(p);
    const when = await p.js("document.querySelector('form h2').innerText");
    await p.c("Page.reload");
    await p.until("document.querySelector('form h2')", "the form after a refresh");
    assert.equal(await p.js("document.querySelector('form h2').innerText"), when);
    await p.js("history.back()");
    await p.until("!document.querySelector('form') && document.querySelector('[id^=choose]')?.offsetParent", "the list after Back");
  },
  async "first load shows placeholders, then the times"(p) {
    await p.size(390);
    await p.c("Network.emulateNetworkConditions", { offline: false, latency: 900, downloadThroughput: -1, uploadThroughput: -1 });
    await p.c("Page.navigate", { url: "about:blank" });
    p.c("Page.navigate", { url: (await p.js("''")) || p.base + WEEK });
    await p.until("document.querySelector('[aria-busy=true] [aria-hidden=true] span')", "placeholders");
    assert.equal(await p.js("document.querySelector('[role=status]').innerText"), "Loading visit times");
    await sleep(350);
    await p.shot("phone-loading");
    await p.until("document.querySelector('[id^=choose]')", "visit times");
  },
  async "server down: explain it and recover"(p) {
    await p.size(390);
    await p.go();
    await p.pick("#demo", "error");
    await p.until("document.querySelector('[role=alert]')", "the error");
    await p.js("document.querySelector('[role=alert]').scrollIntoView({ block: 'center' })");
    await p.shot("phone-server-down");
    await p.axe("error state");
    await p.tap("[role=alert] button");
    await p.until("document.querySelector('[id^=choose]') && !document.querySelector('[role=alert]')", "times after trying again");
  },
  async "seat taken while typing: keep the details, offer other times"(p) {
    await p.size(390);
    await p.go();
    await p.pick("#demo", "taken");
    await p.until("document.querySelector('[aria-busy=false]')");
    await choose(p);
    await fill(p);
    await save(p);
    await p.until(text("Someone just took the last seat"), "the full message");
    await p.js("document.querySelector('[role=alert]').scrollIntoView({ block: 'center' })");
    await p.shot("phone-seat-taken");
    await p.axe("seat taken");
    const before = await p.js("document.querySelector('form h2').innerText");
    await p.tap("[role=alert] li button");
    await p.until(`document.querySelector('form h2').innerText !== ${JSON.stringify(before)}`, "the new time");
    assert.equal(await p.js("document.querySelector('#name').value + document.querySelector('#email').value"), "Dana Sampledana@example.com", "typed details survive the switch");
    await sleep(300);
    assert.equal(await p.js("document.querySelector('#name')?.value"), "Dana Sample", "and survive the new week loading");
    await p.pick("#demo", "");
    await save(p);
    await p.until(text("You’re on the list for"), "the confirmation");
  },
  async "offline: say so, keep the details, then send"(p) {
    await p.size(390);
    await p.go();
    await choose(p);
    await fill(p);
    await p.c("Network.emulateNetworkConditions", { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await save(p);
    await p.until(text("You seem to be offline"), "the offline message");
    assert.equal(await p.js("document.querySelector('#name').value"), "Dana Sample");
    await p.c("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await save(p);
    await p.until(text("You’re on the list for"), "the confirmation");
  },
  async "reply lost after booking: trying again does not book twice"(p) {
    await p.size(390);
    await p.go();
    const seats = async (id) => (await (await fetch(`${p.base}api/visits?week=2027-01-11`)).json()).visits.find((v) => v.id === id).seatsLeft;
    const id = await p.js(`document.querySelector(${JSON.stringify(OPEN)}).id.replace("choose-", "")`);
    const start = await seats(id);
    await choose(p);
    await fill(p);
    let dropped = 0;
    p.onPaused = (e) => (dropped++ ? p.c("Fetch.continueRequest", { requestId: e.requestId }) : p.c("Fetch.failRequest", { requestId: e.requestId, errorReason: "ConnectionReset" }));
    await p.c("Fetch.enable", { patterns: [{ urlPattern: "*/api/reservations", requestStage: "Response" }] });
    await save(p);
    await p.until("document.querySelector('form [role=alert]')", "the failed reply");
    assert.equal(await seats(id), start - 1, "the server did save the first one");
    await save(p);
    await p.until(text("You’re on the list for"), "the confirmation");
    assert.equal(await seats(id), start - 1, "still one seat, not two");
  },
  async "a slow old reply never replaces a newer choice"(p) {
    await p.size(390);
    await p.go();
    p.onPaused = async (e) => {
      if (e.request.url.includes("program=welding")) await sleep(700);
      p.c("Fetch.continueRequest", { requestId: e.requestId }).catch(() => {});
    };
    await p.c("Fetch.enable", { patterns: [{ urlPattern: "*/api/visits*" }] });
    await p.js("document.querySelector('input[value=welding]').click()");
    await sleep(60);
    await p.js("document.querySelector('input[value=culinary]').click()");
    await p.until("document.querySelector('[aria-busy=false]')");
    await sleep(900);
    const rows = await p.js("[...document.querySelectorAll('li > button > span:nth-child(2) > span')].map((e) => e.innerText)");
    assert(rows.length > 0 && rows.every((r) => r.startsWith("Culinary arts")), rows.join("; "));
  },
  async "closed week and reduced motion"(p) {
    await p.size(390);
    await p.c("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
    await p.go("?week=2027-01-18");
    assert(await p.js(text("No visits. Martin Luther King Jr. Day")));
    assert.equal(await p.js("document.getAnimations().length"), 0);
    await p.shot("phone-closed-day");
  },
};

const only = process.argv[2];
let failed = 0;
const begun = Date.now();
await Promise.all(Object.entries(scenarios).filter(([n]) => !only || n.includes(only)).map(async ([name, run]) => {
  const server = await serve(0, { now: () => new Date("2026-12-22T23:00:00Z") });
  try {
    const port = server.address().port;
    const p = await openTab(port);
    p.base = `http://127.0.0.1:${port}/`;
    await run(p);
    assert.deepEqual(p.errors, [], "no script errors");
    assert.deepEqual(p.outside, [], "no requests to other sites");
    console.log(`ok    ${name}`);
  } catch (error) {
    failed++;
    console.log(`FAIL  ${name}\n      ${String(error.message).slice(0, 900)}`);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}));
console.log(`${failed ? `${failed} failed` : "All passed"} in ${((Date.now() - begun) / 1000).toFixed(1)} s`);
await send("Browser.close").catch(() => {});
await new Promise((r) => (chrome.exitCode === null ? chrome.once("exit", r) : r()));
try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
process.exit(failed ? 1 : 0);
