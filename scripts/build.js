import { build } from "esbuild";
await build({
  entryPoints: ["src/app.js"],
  bundle: true,
  outfile: "public/bundle.js",
  platform: "browser",
  target: "es2022",
  minify: true,
  legalComments: "external",
  drop: ["console"],
});
