import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { checkBoard, event, validLock } from "../src/rules.js";
import { seal, unseal } from "../src/seal.js";
import { key } from "../review/fixture/public-key.js";
const json = (path) =>
  JSON.parse(
    readFileSync(new URL("../review/fixture/" + path, import.meta.url)),
  );
const board = json("board.json"),
  beacon = json("beacon.json"),
  e = event(board.slot);
const expected = [
  "Chris Gotterup",
  "Rory McIlroy",
  "Cameron Young",
  "Matt Fitzpatrick",
  "Ludvig Aberg",
  "Collin Morikawa",
  "Tommy Fleetwood",
  "Russell Henley",
  "J.J. Spaun",
  "Si Woo Kim",
];
test("practice rehearsal: authenticate ten receipts, signed final list, revisions and real Quicknet beacon", async () => {
  assert.equal(e.round, 34908307);
  assert.equal(beacon.round, e.round);
  assert.equal(board.final.data.round, e.round);
  assert.equal(board.picks.length, 10);
  assert.deepEqual(
    board.picks.map((p) => p.receipt.data.revision),
    [2, 1, 1, 1, 2, 1, 1, 1, 1, 2],
  );
  assert.deepEqual(Object.keys(key).sort(), ["crv", "kty", "x", "y"]);
  await checkBoard(key, e, board);
  for (const [i, p] of board.picks.entries()) {
    assert.equal(p.receipt.data.member, "p" + String(i + 1).padStart(2, "0"));
    assert.equal(await unseal(e, p, beacon), expected[i]);
  }
});
test("deletion, replacement and altered final lists fail verification", async () => {
  for (const edit of [
    (b) => b.picks.pop(),
    (b) => (b.picks[0].ct = b.picks[1].ct),
    (b) => b.picks[1].receipt.data.revision++,
    (b) => b.final.data.digests.reverse(),
    (b) => b.final.data.sealed++,
  ]) {
    const b = structuredClone(board);
    edit(b);
    await assert.rejects(() => checkBoard(key, e, b));
  }
});
test("the same golfer is sealed differently each time", async () => {
  const future = event(event().slot + 1);
  const a = await seal(future, "p01", 1, "Test Golfer"),
    b = await seal(future, "p01", 1, "Test Golfer");
  assert.notEqual(a, b);
  assert.equal(a.length, b.length);
  assert(validLock(a, future) && validLock(b, future));
  assert(!validLock(a, e));
});
test("setting a later device time does not turn an older beacon into the release signature", async () => {
  const future = event(event().slot + 1);
  const ct = await seal(future, "p01", 1, "Test Golfer");
  const pick = { ct, receipt: { data: { member: "p01", revision: 1 } } };
  const now = Date.now;
  try {
    Date.now = () => future.reveal + 60000;
    await assert.rejects(() => unseal(future, pick, beacon), /not valid/);
    await assert.rejects(
      () => unseal(future, pick, { ...beacon, round: future.round }),
      /not valid/,
    );
  } finally {
    Date.now = now;
  }
});
