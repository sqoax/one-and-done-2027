import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { key } from "../review/trial/public-key.js";

const read = (file) => readFileSync(file);
const trial = (name) => read("review/trial/" + name);
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const expected = JSON.parse(trial("hashes.json"));
assert.deepEqual(Object.keys(key).sort(), ["crv", "kty", "x", "y"]);
assert.equal(key.crv, "P-256");
assert.equal(key.kty, "EC");
mkdirSync(".private", { recursive: true, mode: 0o700 });
const dir = mkdtempSync(".private/rebuild-");
process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
for (const path of ["scripts", "src", "public"]) mkdirSync(join(dir, path));
for (const path of [
  "scripts/build.js",
  "src/app.js",
  "src/rules.js",
  "src/chain.js",
  "src/seal.js",
  "src/golfers.json",
])
  copyFileSync(path, join(dir, path));
copyFileSync("review/trial/public-key.js", join(dir, "src/key.js"));
execFileSync(process.execPath, ["scripts/build.js"], { cwd: dir });
const files = {
  "gate.html": trial("gate.html"),
  "enter.js": trial("enter.js"),
  "index.html": trial("index.html"),
  "bundle.js": read(join(dir, "public/bundle.js")),
  "style.css": read("public/style.css"),
  "course.svg": read("public/course.svg"),
};
assert.deepEqual(Object.keys(expected).sort(), Object.keys(files).sort());
const gate = trial("gate.mjs").toString();
for (const name of ["gate.html", "enter.js"])
  assert(
    gate.includes(files[name].toString()),
    name + " differs from gateway source",
  );
for (const [name, bytes] of Object.entries(files)) {
  const hash = sha(bytes);
  assert.equal(hash, expected[name], "Trial hash mismatch for " + name);
  console.log(hash + "  " + name);
}
console.log(
  "All six browser files match the captured phone-trial response hashes.",
);
console.log(
  "This is an offline comparison to a recorded sample. It does not attest to every browser session.",
);
