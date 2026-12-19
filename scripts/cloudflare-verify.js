import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const assets = [
  "_headers",
  "course.svg",
  "index.html",
  "style.css",
  "season/archive.js",
  "season/golfers.csv",
  "season/index.html",
  "season/owgr.csv",
  "season/scores.csv",
  "season/styles.css",
];
export const generated = ["bundle.js", "bundle.js.LEGAL.txt"];
export const files = [
  "worker/index.mjs",
  "wrangler.json",
  ...[...assets, ...generated].map((name) => "public/" + name),
].sort();

export function checkConfig(config) {
  assert.equal(config.name, "one-done-2027-review");
  assert.equal(config.main, "worker/index.mjs");
  assert.equal(config.workers_dev, false);
  assert.equal(config.preview_urls, false);
  assert.equal(config.upload_source_maps, false);
  assert.deepEqual(config.routes, []);
  assert.deepEqual(config.vars, { APP_ORIGIN: "http://localhost:8787" });
  assert.deepEqual(config.assets, {
    directory: "./public",
    binding: "ASSETS",
    run_worker_first: ["/api/*"],
  });
  assert.deepEqual(config.durable_objects, {
    bindings: [{ name: "LEAGUE", class_name: "PracticeLeague" }],
  });
  assert.deepEqual(config.migrations, [
    { tag: "v1", new_sqlite_classes: ["PracticeLeague"] },
  ]);
  assert.deepEqual(
    Object.keys(config).sort(),
    [
      "name",
      "main",
      "workers_dev",
      "preview_urls",
      "routes",
      "vars",
      "assets",
      "upload_source_maps",
      "durable_objects",
      "migrations",
      "compatibility_date",
      "compatibility_flags",
    ].sort(),
  );
}

export const digest = (data) => createHash("sha256").update(data).digest("hex");
export function manifest(dir) {
  return files
    .map((name) => digest(readFileSync(join(dir, name))) + "  " + name + "\n")
    .join("");
}

export function verify(dir, expected) {
  const actual = [];
  function walk(path) {
    for (const name of readdirSync(join(dir, path))) {
      const file = path + name;
      const stat = lstatSync(join(dir, file));
      if (stat.isDirectory()) walk(file + "/");
      else {
        assert(stat.isFile(), "Unexpected link or special file");
        actual.push(file);
      }
    }
  }
  walk("");
  assert.deepEqual(actual.sort(), [...files, "SHA256SUMS"].sort());
  const config = readFileSync(join(dir, "wrangler.json"), "utf8");
  checkConfig(JSON.parse(config));
  assert.equal(config, readFileSync("review/wrangler.json", "utf8"));
  const sums = readFileSync(join(dir, "SHA256SUMS"), "utf8");
  assert.equal(digest(sums), expected, "Manifest differs from the build job");
  assert.equal(
    manifest(dir),
    sums,
    "Package content differs from the manifest",
  );
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  verify("review-dist", process.argv[2]);
  console.log("Verified 2027 review package and Cloudflare target.");
}
