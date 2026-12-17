import fs from "node:fs";
import { generateKeyPairSync, randomBytes, createHash } from "node:crypto";
import { roster } from "../src/rules.js";
const dir = ".private";
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
if (!fs.existsSync(".dev.vars")) {
  if (fs.existsSync(dir + "/invites.json") || fs.existsSync("src/key.js"))
    throw Error(
      "Existing keys or invites detected. Restore the matching local configuration.",
    );
  const pair = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const invites = Object.fromEntries(
    roster.map((p) => [p.id, randomBytes(18).toString("base64url")]),
  );
  const ids = Object.fromEntries(
    Object.entries(invites).map(([id, s]) => [
      createHash("sha256").update(s).digest("base64url"),
      id,
    ]),
  );
  const enc = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
  fs.writeFileSync(dir + "/invites.json", JSON.stringify(invites, null, 2), {
    mode: 0o600,
    flag: "wx",
  });
  fs.writeFileSync(
    ".dev.vars",
    "SIGNER=" +
      enc(pair.privateKey.export({ format: "jwk" })) +
      "\nINVITES=" +
      enc(ids) +
      "\n",
    { mode: 0o600, flag: "wx" },
  );
  fs.writeFileSync(
    "src/key.js",
    "export const key=" +
      JSON.stringify(pair.publicKey.export({ format: "jwk" })) +
      ";\n",
  );
  console.log(
    "Created private practice credentials. Run npm run invites to display one-use codes.",
  );
}
if (!fs.existsSync("src/key.js"))
  throw Error("Missing pinned public key. Restore the key matching .dev.vars.");
