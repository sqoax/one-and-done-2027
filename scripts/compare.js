// Compare only already-saved public asset bytes. No cookies, requests or QR codes.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

const dir = process.argv[2];
if (!dir) throw Error("Provide the directory containing six saved response bodies.");
const manifest = JSON.parse(
  readFileSync(new URL("../review/trial/hashes.json", import.meta.url)),
);
const filenames = ["gate.html", "enter.js", "index.html", "bundle.js", "style.css", "course.svg"];
assert.deepEqual(Object.keys(manifest).sort(), [...filenames].sort());
for (const file of filenames) {
  const body = readFileSync(join(dir, file));
  const actual = createHash("sha256").update(body).digest("hex");
  assert.equal(actual, manifest[file], "Unexpected bytes in " + file);
  console.log(actual, file);
}
console.log("All six saved files match. Inspect headers and other network requests separately.");
