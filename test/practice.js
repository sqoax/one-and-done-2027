// Only run this test against an isolated disposable local Wrangler state.
import fs from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { roster, event, checkBoard } from "../src/rules.js";
import { key } from "../src/key.js";
import golfers from "../src/golfers.json" with { type: "json" };
const base = "http://localhost:8787";
if (process.env.DISPOSABLE_TEST !== "yes")
  throw Error("Use a throwaway test database and set DISPOSABLE_TEST=yes");
const codes = JSON.parse(fs.readFileSync(".private/invites.json"));
const c = await chromium.launch({ headless: true });
const contexts = [],
  sent = [],
  errors = [];
const shot = (p, n) =>
  p.screenshot({ path: ".private/" + n + ".png", fullPage: true });
async function create(i) {
  const mobile = i === 0,
    ctx = await c.newContext({
      viewport: mobile
        ? { width: 393, height: 852 }
        : { width: 1280, height: 850 },
      locale: "en-US",
    });
  const p = await ctx.newPage();
  contexts[i] = p;
  p.setDefaultTimeout(9000);
  p.on("pageerror", (err) => {
    errors.push(err.message);
    console.log("JS", err.message);
  });
  p.on("request", (r) => {
    if (r.method() === "POST") sent.push(r.postData());
  });
  p.on("response", async (r) => {
    if (!r.ok() && r.url().includes("/api/"))
      console.log("HTTP", r.status(), r.url(), (await r.text()).slice(0, 140));
  });
  const cdp = await ctx.newCDPSession(p);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await p.goto(base);
  await p.locator("#golfer:enabled").waitFor();
  if (i < 2) await shot(p, "start" + i);
  await p.click("#join");
  await p.fill("#invite", codes[roster[i].id]);
  await p.click("#create");
  await p.locator("#logout:visible").waitFor();
  if (i === 0) {
    await p.click("#logout");
    await p.click("#login");
    await p.locator("#logout:visible").waitFor();
  }
}
async function submit(i, g, revision) {
  const p = contexts[i];
  await p.fill("#golfer", g);
  await p.locator("#choices button").first().click();
  await p.click("#submit");
  await p
    .getByText("Pick sealed. Revision " + revision, { exact: false })
    .waitFor();
}
async function board(slot) {
  return (await fetch(base + "/api/board?slot=" + slot)).json();
}
try {
  const e = event();
  console.log("Testing", e.slot, "release", new Date(e.reveal));
  if (e.close < Date.now() + 30000)
    throw Error("Start at the beginning of a practice round.");
  assert.equal(
    (await board(e.slot)).disposable,
    true,
    "Use npm run test:server with isolated storage.",
  );
  await create(0);
  console.log("Registration and returning passkey OK");
  await submit(0, golfers[0], 1);
  console.log("First entry OK");
  for (let i = 1; i < 10; i += 3)
    await Promise.all([i, i + 1, i + 2].map(create));
  await Promise.all(
    contexts.slice(1).map((p, j) => submit(j + 1, golfers[j + 1], 1)),
  );
  await Promise.all([0, 4, 9].map((i) => submit(i, golfers[i + 10], 2)));
  const b = await board(e.slot);
  await checkBoard(key, e, b);
  assert.equal(b.picks.length, 10);
  assert.deepEqual(
    b.picks.map((p) => p.receipt.data.revision),
    [2, 1, 1, 1, 2, 1, 1, 1, 1, 2],
  );
  for (const g of golfers.slice(0, 20)) assert(!sent.join("").includes(g));
  console.log(
    "10 players and 3 revisions verified. No golfer plaintext in POST bodies.",
  );
  const p = contexts[0];
  await p.click("#refresh");
  await p.getByText("10 / 10").waitFor();
  await shot(p, "sealed");
  const req = sent.map((t) => JSON.parse(t)).find((b) => b.ct);
  const replay = await fetch(base + "/api/pick", {
    method: "POST",
    body: JSON.stringify(req),
    headers: { Origin: base, "Content-Type": "application/json" },
  });
  assert.equal(replay.status, 409);
  console.log("Replay rejected.");
  const archive = contexts[1];
  await archive.goto(base + "/season/");
  await archive
    .locator("#boardContent")
    .getByText("Hiatt", { exact: false })
    .first()
    .waitFor();
  for (const name of ["history", "stats"]) {
    await archive.click('[data-screen="' + name + '"]');
    await archive
      .locator("#" + name + "Content > *")
      .first()
      .waitFor();
  }
  console.log("Archive loaded; waiting for live reveal.");
  for (const x of contexts.slice(1)) await x.close();
  await p
    .getByText("Reveal complete", { exact: true })
    .waitFor({ timeout: Math.max(12000, e.reveal - Date.now() + 14000) });
  const final = await board(e.slot);
  await checkBoard(key, e, final);
  assert(final.final);
  for (const [i, row] of (
    await p.locator(".person").allTextContents()
  ).entries()) {
    assert(
      row.includes(golfers[[0, 4, 9].includes(i) ? i + 10 : i]),
      "Unexpected result in slot " + i,
    );
  }
  await shot(p, "open");
  console.log(
    "Real release",
    e.round,
    "verified for all 10 players. Manifest delay (ms)",
    final.final.data.sealed - e.close,
  );
  assert.deepEqual(errors, []);
} catch (err) {
  for (const [i, p] of contexts.entries())
    if (p && !p.isClosed()) {
      console.log(
        "page",
        i,
        (await p.locator("#error,#joinError,#message").allTextContents()).join(
          " ",
        ),
      );
    }
  throw err;
} finally {
  await c.close();
}
