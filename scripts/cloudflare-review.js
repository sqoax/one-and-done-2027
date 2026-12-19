// Build only the allowlisted 2027 review files. Never reuse a local practice
// bundle, signing key, .dev.vars, invitation list or Wrangler state.
import { execFileSync } from "node:child_process";
import {
  assets,
  generated,
  files,
  manifest,
  digest,
  verify,
  checkConfig,
} from "./cloudflare-verify.js";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve, dirname } from "node:path";
import assert from "node:assert/strict";
import { key } from "../review/fixture/public-key.js";

const wrangler = resolve("node_modules/.bin/wrangler");
const temp = mkdtempSync(".review-build-");
const out = join(temp, "package");
function copy(from, to) {
  assert(lstatSync(from).isFile(), "Expected a regular file: " + from);
  mkdirSync(dirname(to), { recursive: true });
  copyFileSync(from, to);
}
function dryRun(cwd, ...extra) {
  execFileSync(wrangler, ["deploy", "--dry-run", "--no-autoconfig", ...extra], {
    cwd,
    stdio: "inherit",
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
  });
}

try {
  assert(
    !existsSync("review-dist"),
    "Use a clean checkout or move review-dist before rebuilding.",
  );
  for (const file of [
    "scripts/build.js",
    "src/app.js",
    "src/worker.js",
    "src/rules.js",
    "src/chain.js",
    "src/seal.js",
    "src/golfers.json",
    "wrangler.jsonc",
  ])
    copy(file, join(temp, file));
  assert.deepEqual(Object.keys(key).sort(), ["crv", "kty", "x", "y"]);
  writeFileSync(
    join(temp, "src/key.js"),
    "export const key=" + JSON.stringify(key) + ";\n",
  );
  mkdirSync(join(temp, "public"));
  execFileSync(process.execPath, ["scripts/build.js"], {
    cwd: temp,
    stdio: "inherit",
  });
  dryRun(temp, "--outdir", "bundle");

  copy("review/wrangler.json", join(out, "wrangler.json"));
  mkdirSync(join(out, "worker"));
  const worker = readFileSync(join(temp, "bundle/worker.js"), "utf8");
  writeFileSync(
    join(out, "worker/index.mjs"),
    worker.replace(/^\/\/# sourceMappingURL=worker\.js\.map$/m, ""),
  );
  for (const name of assets)
    copy(join("public", name), join(out, "public", name));

  for (const name of generated)
    copy(join(temp, "public", name), join(out, "public", name));
  checkConfig(JSON.parse(readFileSync(join(out, "wrangler.json"), "utf8")));
  dryRun(out, "--no-bundle");

  const sums = manifest(out);
  // Move only the declared payload. Wrangler may have created local caches.
  mkdirSync("review-dist");
  for (const file of files) copy(join(out, file), join("review-dist", file));
  writeFileSync("review-dist/SHA256SUMS", sums);
  verify("review-dist", digest(sums));
  console.log(sums + "Manifest SHA-256: " + digest(sums));
} finally {
  rmSync(temp, { recursive: true, force: true });
}
