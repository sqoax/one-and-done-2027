import test from "node:test";
import assert from "node:assert/strict";
import { compile } from "../src/calendar.js";
const input = ["03-10", "03-17", "11-03", "11-10"].map((d) => ({
  id: "event-" + d,
  title: "Example",
  wednesday: "2027-" + d,
}));
test("Wednesday 9pm Eastern follows both DST transitions", () => {
  const result = compile(input);
  assert.deepEqual(
    result.map((x) => x.round),
    [37309017, 37509417, 44162217, 44365017],
  );
  for (const e of result)
    assert.equal(Date.parse(e.revealUTC) - Date.parse(e.cutoffUTC), 15000);
});
test("calendar rejects duplicate IDs, invalid dates and unordered cutoffs", () => {
  assert.throws(() => compile([input[0], input[0]]));
  assert.throws(() => compile([...input].reverse()));
  for (const d of ["2027-02-30", "2027-03-11", "2027-14-15"])
    assert.throws(() => compile([{ ...input[0], wednesday: d }]));
});
