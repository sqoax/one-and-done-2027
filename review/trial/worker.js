import { DurableObject } from "cloudflare:workers";
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import {
  event,
  open,
  player,
  roster,
  alg,
  signing,
  bytes,
  b64,
  decode,
  hash,
  validLock,
  envelopeHash,
  boundChallenge,
} from "./rules.js";
const reply = (obj, status = 200) =>
  Response.json(obj, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
class Problem extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
function must(ok, msg = "Invalid request.", code = 400) {
  if (!ok) throw new Problem(msg, code);
}
const config = (s) => JSON.parse(new TextDecoder().decode(decode(s)));
const token = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const fields = (obj, keys) =>
  obj &&
  typeof obj === "object" &&
  !Array.isArray(obj) &&
  Object.keys(obj).sort().join(",") === keys.split(" ").sort().join(",");
const isDigest = (s) => typeof s === "string" && /^[\w-]{43}$/.test(s);
export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (!u.pathname.startsWith("/api/")) return env.ASSETS.fetch(req);
    if (
      env.APP_ORIGIN !== "https://TRIAL_HOST.invalid" ||
      u.origin !== "http://127.0.0.1:18793" || req.headers.get("Origin") !== env.APP_ORIGIN
    )
      return reply({ error: "Open the approved practice address." }, 403);
    if (
      req.method !== "GET" &&
      (req.method !== "POST" ||
        req.headers.get("Origin") !== env.APP_ORIGIN ||
        req.headers.get("Content-Type") !== "application/json")
    )
      return reply({ error: "Request blocked." }, 403);
    return env.LEAGUE.getByName("practice-v1").fetch(req);
  },
};
export class PracticeLeague extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.store = ctx.storage;
    this.sql = this.store.sql;
    this.rp = new URL(env.APP_ORIGIN).hostname;
    this
      .exec(`CREATE TABLE IF NOT EXISTS members(member TEXT PRIMARY KEY, id TEXT UNIQUE, pub TEXT, counter INTEGER);
   CREATE TABLE IF NOT EXISTS challenges(key TEXT PRIMARY KEY, body TEXT, expires INTEGER);
   CREATE TABLE IF NOT EXISTS picks(slot INTEGER,member TEXT,revision INTEGER,digest TEXT UNIQUE,ct TEXT,receipt TEXT,proof TEXT,PRIMARY KEY(slot,member,revision));
   CREATE TABLE IF NOT EXISTS finals(slot INTEGER PRIMARY KEY, result TEXT);`);
  }
  exec(q, ...args) {
    return this.sql.exec(q, ...args).toArray();
  }
  one(q, ...args) {
    return this.exec(q, ...args)[0];
  }
  async sign(data) {
    this.signer ??= crypto.subtle.importKey(
      "jwk",
      config(this.env.SIGNER),
      alg,
      false,
      ["sign"],
    );
    return {
      data,
      signature: b64(
        await crypto.subtle.sign(
          signing,
          await this.signer,
          bytes(JSON.stringify(data)),
        ),
      ),
    };
  }
  items(slot) {
    return this.exec(
      "SELECT ct,receipt FROM picks WHERE slot=? AND (member,revision) IN (SELECT member,max(revision) FROM picks WHERE slot=? GROUP BY member) ORDER BY member",
      slot,
      slot,
    ).map((r) => ({ ct: r.ct, receipt: JSON.parse(r.receipt) }));
  }
  async finalize(e) {
    if (Date.now() < e.close) return null;
    const prev = () =>
      this.one("SELECT result FROM finals WHERE slot=?", e.slot)?.result;
    let stored = prev();
    if (!stored) {
      const items = this.items(e.slot);
      const digests = roster.map(
        (p) =>
          items.find((x) => x.receipt.data.member === p.id)?.receipt.data
            .digest ?? null,
      );
      const final = await this.sign({
        type: "od-close-v1",
        event: e.id,
        close: e.close,
        round: e.round,
        sealed: Date.now(),
        digests,
      });
      this.exec(
        "INSERT OR IGNORE INTO finals VALUES (?,?)",
        e.slot,
        JSON.stringify(final),
      );
      stored = prev();
    }
    return JSON.parse(stored);
  }
  async alarm() {
    for (const r of this.exec(
      "SELECT DISTINCT slot FROM picks WHERE slot NOT IN (SELECT slot FROM finals) ORDER BY slot",
    )) {
      const e = event(r.slot);
      if (Date.now() < e.close) {
        await this.store.setAlarm(e.close);
        break;
      }
      await this.finalize(e);
    }
  }
  challenge(info, options) {
    const key = token();
    this.exec("DELETE FROM challenges WHERE expires<=?", Date.now());
    must(
      this.one("SELECT COUNT(*) n FROM challenges").n < 200,
      "Please wait before trying again.",
      429,
    );
    this.exec(
      "INSERT INTO challenges VALUES(?,?,?)",
      key,
      JSON.stringify({ ...info, expected: options.challenge }),
      Date.now() + 90000,
    );
    return { key, options };
  }
  consume(key, type) {
    must(isDigest(key));
    const row = this.one(
      "DELETE FROM challenges WHERE key=? RETURNING body,expires",
      key,
    );
    must(row && row.expires > Date.now(), "Approval expired. Try again.", 409);
    const c = JSON.parse(row.body);
    must(c.type === type);
    return c;
  }
  member(id) {
    return this.one("SELECT * FROM members WHERE member=?", id);
  }
  rev(e, id) {
    return (
      this.one(
        "SELECT max(revision) n FROM picks WHERE slot=? AND member=?",
        e.slot,
        id,
      ).n || 0
    );
  }
  async request(path, b) {
    if (path === "enroll/options") {
      must(fields(b, "invite") && typeof b.invite === "string");
      const id = config(this.env.INVITES)[await hash(b.invite.trim())],
        p = player(id);
      must(
        p && !this.member(id),
        "Invalid or already used practice code.",
        403,
      );
      const options = await generateRegistrationOptions({
        rpID: this.rp,
        rpName: "One & Done Practice",
        userName: p.name + " · Practice",
        userDisplayName: p.name,
        userID: bytes("od-practice-" + id),
        attestationType: "none",
        supportedAlgorithmIDs: [-7, -257],
        authenticatorSelection: {
          residentKey: "required",
          userVerification: "required",
        },
      });
      return { ...this.challenge({ type: "enroll", id }, options), id };
    }
    if (path === "enroll") {
      must(fields(b, "key response"));
      const { id, expected } = this.consume(b.key, "enroll");
      const v = await verifyRegistrationResponse({
        response: b.response,
        expectedChallenge: expected,
        expectedOrigin: this.env.APP_ORIGIN,
        expectedRPID: this.rp,
        requireUserVerification: true,
      });
      must(
        v.verified && v.registrationInfo?.userVerified,
        "Passkey was not verified.",
        403,
      );
      const c = v.registrationInfo.credential;
      must(
        !this.member(id) &&
          !this.one("SELECT id FROM members WHERE id=?", c.id),
        "Already enrolled.",
        409,
      );
      this.exec(
        "INSERT INTO members VALUES(?,?,?,?)",
        id,
        c.id,
        b64(c.publicKey),
        c.counter,
      );
      return { id };
    }
    if (path === "login/options") {
      must(Object.keys(b).length === 0);
      return this.challenge(
        { type: "login" },
        await generateAuthenticationOptions({
          rpID: this.rp,
          userVerification: "required",
        }),
      );
    }
    if (path === "pick/options") {
      must(
        fields(b, "slot member revision digest") &&
          isDigest(b.digest) &&
          player(b.member),
      );
      const e = event();
      must(
        e.slot === b.slot && open(e),
        "This practice round has closed.",
        409,
      );
      const p = this.member(b.member);
      must(p, "Set up your passkey first.", 403);
      must(
        this.rev(e, b.member) + 1 === b.revision,
        "Your pick changed. Refresh and try again.",
        409,
      );
      const nonce = token(),
        challenge = decode(await boundChallenge(nonce, b.digest));
      const options = await generateAuthenticationOptions({
        rpID: this.rp,
        userVerification: "required",
        challenge,
        allowCredentials: [{ id: p.id }],
      });
      return {
        ...this.challenge({ type: "pick", ...b, nonce }, options),
        nonce,
      };
    }
    must(path === "pick" || path === "login", "Not found.", 404);
    const pick = path === "pick";
    must(
      fields(b, pick ? "key response ct" : "key response") &&
        typeof b.response?.id === "string",
    );
    const c = this.consume(b.key, path);
    const p = this.one("SELECT * FROM members WHERE id=?", b.response.id);
    must(
      p && (!pick || p.member === c.member),
      "Use your enrolled passkey.",
      403,
    );
    const e = pick ? event(c.slot) : null;
    if (pick) {
      must(open(e), "Round closed.", 409);
      must(
        validLock(b.ct, e) &&
          (await envelopeHash(e, p.member, c.revision, b.ct)) === c.digest,
        "Invalid sealed pick.",
      );
    }
    const v = await verifyAuthenticationResponse({
      response: b.response,
      credential: { id: p.id, publicKey: decode(p.pub), counter: p.counter },
      expectedChallenge: c.expected,
      expectedOrigin: this.env.APP_ORIGIN,
      expectedRPID: this.rp,
      requireUserVerification: true,
    });
    must(
      v.verified && v.authenticationInfo.userVerified,
      "Verification failed.",
      403,
    );
    let receipt;
    if (pick) {
      receipt = await this.sign({
        type: "od-receipt-v1",
        event: e.id,
        round: e.round,
        member: p.member,
        revision: c.revision,
        digest: c.digest,
        accepted: Date.now(),
      });
      await this.store.setAlarm(e.close);
    }
    this.store.transactionSync(() => {
      must(
        this.member(p.member).counter === p.counter,
        "Passkey used elsewhere. Try again.",
        409,
      );
      this.exec(
        "UPDATE members SET counter=? WHERE member=?",
        v.authenticationInfo.newCounter,
        p.member,
      );
      if (!pick) return;
      // Authorization and receipt signing await crypto. Enforce time and revision inside this single synchronous transaction.
      must(
        open(e) && !this.one("SELECT 1 FROM finals WHERE slot=?", e.slot),
        "Round closed.",
        409,
      );
      must(
        this.rev(e, p.member) + 1 === c.revision,
        "A newer revision was accepted.",
        409,
      );
      this.exec(
        "INSERT INTO picks VALUES(?,?,?,?,?,?,?)",
        e.slot,
        p.member,
        c.revision,
        c.digest,
        b.ct,
        JSON.stringify(receipt),
        JSON.stringify({ nonce: c.nonce, assertion: b.response }),
      );
    });
    return pick ? { receipt } : { id: p.member };
  }
  async fetch(req) {
    try {
      const url = new URL(req.url),
        path = url.pathname.slice(5);
      if (req.method === "GET") {
        must(path === "board", "Not found.", 404);
        const now = event(),
          slot = Number(url.searchParams.get("slot") ?? now.slot);
        must(
          Number.isSafeInteger(slot) &&
            slot > now.slot - 10000 &&
            slot <= now.slot,
        );
        const e = event(slot),
          final = await this.finalize(e);
        return reply({
          disposable: this.env.DISPOSABLE === "yes",
          slot,
          now: Date.now(),
          picks: this.items(slot),
          final,
          recent: this.exec(
            "SELECT DISTINCT slot FROM picks ORDER BY slot DESC LIMIT 12",
          ).map((x) => x.slot),
        });
      }
      const len = Number(req.headers.get("Content-Length"));
      must(len > 0 && len <= 24000, "Invalid request size.", 413);
      return reply(await this.request(path, await req.json()));
    } catch (error) {
      if (error instanceof Problem)
        return reply({ error: error.message }, error.status);
      return reply(
        { error: "Request unsuccessful. Check the board before retrying." },
        400,
      );
    }
  }
}
