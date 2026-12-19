import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  checkConfig,
  files,
  manifest,
  digest,
  verify,
} from "../scripts/cloudflare-verify.js";

const config = readFileSync("review/wrangler.json", "utf8");

test("the 2027 review Worker has no public route or live bindings", () => {
  const original = JSON.parse(config);
  checkConfig(original);
  for (const patch of [
    { name: "other-worker" },
    { workers_dev: true },
    { preview_urls: true },
    { routes: ["example.org/*"] },
    { route: "example.org/*" },
    { vars: { APP_ORIGIN: "https://example.org" } },
    { assets: { directory: "../" } },
    { kv_namespaces: [] },
    { build: { command: "exit 0" } },
    { main: "other.mjs" },
  ])
    assert.throws(() => checkConfig({ ...original, ...patch }));
});

test("review package rejects changes, replacement manifests and extra files", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "league-review-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const file of files) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), file === "wrangler.json" ? config : file);
  }
  const original = manifest(dir);
  const sums = join(dir, "SHA256SUMS");
  writeFileSync(sums, original);
  const check = () => verify(dir, digest(original));
  check();
  const bundle = join(dir, "public/bundle.js");
  writeFileSync(bundle, "changed");
  assert.throws(check, /Package content/);
  writeFileSync(sums, manifest(dir));
  assert.throws(check, /Manifest differs/);
  writeFileSync(bundle, "public/bundle.js");
  writeFileSync(sums, original);
  check();
  writeFileSync(join(dir, "public/invites.json"), "unexpected");
  assert.throws(check);
});
