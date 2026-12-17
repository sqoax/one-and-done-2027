import fs from "node:fs";
import { roster } from "../src/rules.js";
const codes = JSON.parse(fs.readFileSync(".private/invites.json"));
console.log("Practice only. Each code enrolls one member once. Keep private.");
for (const { id, name } of roster) console.log(name.padEnd(10), codes[id]);
