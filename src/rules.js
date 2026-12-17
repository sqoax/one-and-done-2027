import { INFO } from "./chain.js";
export const roster = [
  "Hiatt",
  "Caden",
  "Bennett",
  "Ryan",
  "William",
  "Ian",
  "Mason",
  "Tim",
  "Drew",
  "Ben",
].map((name, i) => ({ id: "p" + String(i + 1).padStart(2, "0"), name }));
export const player = (id) => roster.find((x) => x.id === id);
export const bytes = (s) => new TextEncoder().encode(s);
export const b64 = (b) =>
  btoa(String.fromCharCode(...new Uint8Array(b)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
export const decode = (s) =>
  Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) =>
    c.charCodeAt(0),
  );
export const hash = async (s) =>
  b64(await crypto.subtle.digest("SHA-256", bytes(s)));
export const alg = { name: "ECDSA", namedCurve: "P-256" };
export const signing = { name: "ECDSA", hash: "SHA-256" };
export const roundFor = (ms) =>
  1 + Math.ceil((ms / 1000 - INFO.genesis_time) / INFO.period);
export const roundTime = (r) =>
  1000 * (INFO.genesis_time + (r - 1) * INFO.period);
export const period = 300000;
// Practice only. Each absolute UTC slot has a predetermined cutoff and release.
// Neither a response from /api nor a manual action can change them.
export function event(slot = Math.floor(Date.now() / period)) {
  if (!Number.isSafeInteger(slot) || slot < 5000000 || slot > 9000000)
    throw Error("Invalid practice slot");
  const start = slot * period,
    close = start + period - 30000,
    round = roundFor(close + 15000);
  return {
    id: "practice-" + slot,
    slot,
    start,
    close,
    round,
    reveal: roundTime(round),
  };
}
export function open(e, now = Date.now()) {
  return e.start <= now && now < e.close;
}
export function context(e, id, revision) {
  return ["od-practice-v1", e.id, id, revision, e.close, e.round, INFO.hash];
}
export const envelopeHash = (e, id, rev, ct) =>
  hash(JSON.stringify([...context(e, id, rev), ct]));
export const boundChallenge = (nonce, digest) =>
  hash(JSON.stringify(["authorize-pick-v1", nonce, digest]));
export function validLock(ct, e) {
  if (typeof ct !== "string" || ct.length > 1100) return false;
  try {
    const head = "-----BEGIN AGE ENCRYPTED FILE-----\n",
      tail = "-----END AGE ENCRYPTED FILE-----\n";
    const body = ct.slice(head.length, -tail.length).replaceAll("\n", "");
    if (ct !== head + body.match(/.{1,64}/g).join("\n") + "\n" + tail)
      return false;
    const raw = atob(body),
      line =
        "age-encryption.org/v1\n-> tlock " + e.round + " " + INFO.hash + "\n";
    return (
      btoa(raw) === body &&
      raw.startsWith(line) &&
      raw.length === line.length + 510 &&
      /^[A-Za-z0-9+/]{64}\n[A-Za-z0-9+/]{64}\n[A-Za-z0-9+/]{43}\n--- [A-Za-z0-9+/]{43}\n/.test(
        raw.slice(line.length),
      )
    );
  } catch {
    return false;
  }
}
export async function verify(key, signed) {
  const k = await crypto.subtle.importKey("jwk", key, alg, false, ["verify"]);
  return crypto.subtle.verify(
    signing,
    k,
    decode(signed.signature),
    bytes(JSON.stringify(signed.data)),
  );
}
export async function checkBoard(key, e, board) {
  const seen = new Set(),
    hashes = roster.map(() => null);
  for (const item of board.picks) {
    const d = item.receipt.data,
      i = roster.findIndex((p) => p.id === d.member);
    if (
      i < 0 ||
      seen.has(i) ||
      d.type !== "od-receipt-v1" ||
      !Number.isSafeInteger(d.revision) ||
      d.revision < 1 ||
      d.event !== e.id ||
      d.round !== e.round ||
      !open(e, d.accepted) ||
      !validLock(item.ct, e) ||
      d.digest !== (await envelopeHash(e, d.member, d.revision, item.ct)) ||
      !(await verify(key, item.receipt))
    )
      throw Error("Receipt verification failed.");
    hashes[i] = d.digest;
    seen.add(i);
  }
  if (board.final) {
    const m = board.final.data;
    if (
      !(await verify(key, board.final)) ||
      m.type !== "od-close-v1" ||
      m.event !== e.id ||
      m.close !== e.close ||
      m.round !== e.round ||
      m.sealed < e.close ||
      JSON.stringify(hashes) !== JSON.stringify(m.digests)
    )
      throw Error("Final list does not match its signature.");
  }
  return true;
}
