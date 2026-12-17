import test from "node:test";
import assert from "node:assert/strict";
import {
  event,
  open,
  roundFor,
  roundTime,
  validLock,
  verify,
  signing,
  bytes,
  b64,
} from "../src/rules.js";
import { seal } from "../src/seal.js";
import { generateKeyPairSync, sign } from "node:crypto";
test("cutoff is exclusive and independent of the alarm", () => {
  const e = event();
  assert(open(e, e.close - 1));
  assert(!open(e, e.close));
  assert(!open(e, e.start - 1));
  assert.equal(e.reveal - e.close, 15000);
  for (const [utc, r] of [
    ["2027-03-11T02:00:15Z", 37309017],
    ["2027-03-18T01:00:15Z", 37509417],
  ]) {
    const t = Date.parse(utc);
    assert.equal(roundFor(t), r);
    assert.equal(roundTime(r), t);
    assert.equal(roundFor(t + 1), r + 1);
  }
});
test("hides name length, binds the expected round and version", async () => {
  const e = event(),
    a = await seal(e, "p01", 1, "A Li"),
    b = await seal(e, "p01", 1, "Joakim Åström");
  assert.equal(a.length, b.length);
  assert.notEqual(a, b);
  assert(validLock(a, e));
  assert(!validLock(a, event(e.slot + 1)));
  assert(!validLock(a + "x", e));
});
test("altered receipts fail signature checks", async () => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", {
    namedCurve: "P-256",
  });
  const data = { revision: 1 },
    signed = {
      data,
      signature: b64(
        sign("sha256", bytes(JSON.stringify(data)), {
          key: privateKey,
          dsaEncoding: "ieee-p1363",
        }),
      ),
    };
  const pub = publicKey.export({ format: "jwk" });
  assert(await verify(pub, signed));
  data.revision++;
  assert(!(await verify(pub, signed)));
});
