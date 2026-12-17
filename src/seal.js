import { timelockEncrypt, timelockDecrypt, Buffer } from "tlock-js";
import { INFO } from "./chain.js";
import { bytes, context, validLock, b64 } from "./rules.js";
const client = (get) => ({
  chain: () => ({ info: async () => INFO }),
  options: { disableBeaconVerification: false },
  get,
});
export async function seal(e, id, rev, golfer) {
  const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
  const text = bytes(JSON.stringify([...context(e, id, rev), golfer, salt]));
  if (text.length > 256) throw Error("This golfer name is too long.");
  const block = new Uint8Array(256).fill(32);
  block.set(text);
  const ct = await timelockEncrypt(
    e.round,
    Buffer.from(block),
    client(() => {
      throw Error("Unexpected network request.");
    }),
  );
  if (!validLock(ct, e))
    throw Error("Could not confirm encryption. Pick was not sent.");
  return ct;
}
export const relays = ["api.drand.sh", "api2.drand.sh", "api3.drand.sh"];
export async function beacon(e, host) {
  const url = "https://" + host + "/" + INFO.hash + "/public/" + e.round;
  const res = await fetch(url, {
    credentials: "omit",
    cache: "no-store",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(5500),
  });
  if (!res.ok) throw Error("Round not yet available.");
  return res.json();
}
export async function unseal(e, item, signature) {
  const { member, revision } = item.receipt.data;
  if (!validLock(item.ct, e)) throw Error("Invalid round");
  const raw = await timelockDecrypt(
    item.ct,
    client(async () => signature),
  );
  const payload = JSON.parse(raw.toString());
  const prefix = context(e, member, revision);
  if (
    !Array.isArray(payload) ||
    raw.length !== 256 ||
    payload.length !== prefix.length + 2 ||
    !prefix.every((v, i) => payload[i] === v) ||
    typeof payload.at(-2) !== "string" ||
    !payload.at(-2).trim() ||
    !/^[A-Za-z0-9_-]{22}$/.test(payload.at(-1))
  )
    throw Error("Invalid pick");
  return payload.at(-2);
}
