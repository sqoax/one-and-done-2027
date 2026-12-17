import { build } from "esbuild";
import { writeFileSync } from "node:fs";
const code = (
  await build({
    entryPoints: ["src/review.js"],
    platform: "browser",
    bundle: true,
    write: false,
    target: "es2022",
    minify: true,
    drop: ["console"],
  })
).outputFiles[0].text;
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src https://api.drand.sh https://api2.drand.sh https://api3.drand.sh; base-uri 'none'; form-action 'none'"><title>One &amp; Done · Verify results</title><style>body{background:#f7f6ef;color:#113d33;font:17px/1.55 system-ui;max-width:600px;margin:8vh auto;padding:20px}h1{font:42px Georgia;letter-spacing:-1px}small{letter-spacing:2px;font-weight:700}button,input{font:inherit;padding:10px 0;max-width:100%}button{color:white;background:#165e43;border:0;padding:12px 22px;border-radius:12px;display:block;margin-top:14px}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}</style></head><body><small>ONE &amp; DONE · PRACTICE</small><h1>Verify a saved round</h1><p>Select a receipt or board saved from this copy of the practice app. Signatures are checked here on your device. Opening picks after release requires an internet connection to drand. The league server can be offline.</p><input type="file" id="file" aria-label="Saved practice JSON" accept=".json,application/json"><button id="read">Check signatures &amp; open</button><pre id="result" role="status"></pre><script>${code.replaceAll("</script", "<\\/script")}</script></body></html>`;
writeFileSync(".private/Verify-Practice.html", html);
