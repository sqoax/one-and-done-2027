import { readFileSync } from "node:fs";
import { compile } from "../src/calendar.js";
import { hash } from "../src/rules.js";
if (!process.argv[2])
  throw Error("Usage: npm run calendar -- calendar.example.json");
const events = compile(JSON.parse(readFileSync(process.argv[2], "utf8")));
console.log(
  JSON.stringify(
    {
      version: 1,
      season: 2027,
      digest: await hash(JSON.stringify(events)),
      events,
    },
    null,
    2,
  ),
);
