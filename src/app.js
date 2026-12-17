import {
  startRegistration,
  startAuthentication,
} from "@simplewebauthn/browser";
import { key } from "./key.js";
import {
  event,
  open,
  player,
  roster,
  checkBoard,
  envelopeHash,
  boundChallenge,
  period,
} from "./rules.js";
import { seal, unseal, relays, beacon } from "./seal.js";
import golfers from "./golfers.json";
const $ = (id) => document.getElementById(id);
const text = (id, t) => ($(id).textContent = t);
const show = (id, on) => ($(id).hidden = !on);
const note = (id, t = "") => {
  text(id, t);
  show(id, !!t);
};
const time = (n) =>
  new Date(n).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
const seconds = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
};
const name = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f.,’']/g, "")
    .toLowerCase()
    .trim();
const slotLabel = (s) =>
  new Date(s * period).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
const domain = "od-practice:" + key.x + ":";
let id = localStorage.getItem(domain + "member"),
  busy = false,
  loading = false,
  board = null,
  e = null,
  selected = null,
  golfer = "",
  revealed = {},
  releaseSlot = null,
  seq = 0,
  nextFetch = 0;
const record = () => board?.picks.find((p) => p.receipt.data.member === id);
const at = () => event(selected ?? Math.floor(Date.now() / period));
const receiptKey = (eventId, member) => domain + eventId + ":" + member;
function download(file, obj) {
  const a = document.createElement("a"),
    url = URL.createObjectURL(
      new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" }),
    );
  a.href = url;
  a.download = file + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
async function api(path, body) {
  const res = await fetch("/api/" + path, {
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  if (!res.headers.get("Content-Type")?.includes("application/json"))
    throw Error("Practice server unavailable.");
  const data = await res.json();
  if (!res.ok) throw Error(data.error || "Request failed.");
  return data;
}
async function fetchBoard(round) {
  const b = await api("board?slot=" + round.slot);
  if (b.slot !== round.slot || Math.abs(Date.now() - b.now) > 15000)
    throw Error("Check your clock and reconnect.");
  await checkBoard(key, round, b);
  if (b.final && Date.now() < round.close)
    throw Error("Unexpected early closing record.");
  return b;
}
function drawBoard() {
  if (!board) return;
  const count = board.picks.length;
  text("counter", count + " / " + roster.length);
  text(
    "boardTitle",
    Date.now() >= e.reveal
      ? "Results"
      : board.final
        ? "Picks closed"
        : "Who’s in?",
  );
  $("list").replaceChildren(
    ...roster.map((p) => {
      const line = document.createElement("div"),
        label = document.createElement("b"),
        value = document.createElement("span");
      line.className = "person";
      label.textContent = p.name + (p.id === id ? " (you)" : "");
      const entry = board.picks.find((x) => x.receipt.data.member === p.id);
      value.textContent = entry
        ? revealed[p.id] || (Date.now() >= e.reveal ? "Opening…" : "✓ Sealed")
        : board.final
          ? "No pick"
          : "Waiting";
      if (entry) value.className = "good";
      line.append(label, value);
      return line;
    }),
  );
  text(
    "status",
    board.final
      ? "✓ Final list verified"
      : count
        ? "✓ Receipts verified"
        : "No picks yet",
  );
  $("download").disabled = !board.final && !count;
  const own = record();
  show("mine", !!own);
  if (own) {
    const r = own.receipt.data;
    const div = document.createElement("div");
    div.textContent =
      "✓ Receipt verified · Revision " + r.revision + " · " + time(r.accepted);
    const btn = document.createElement("button");
    btn.className = "link";
    btn.textContent = "Save receipt ↓";
    btn.onclick = () =>
      download(r.event + "-" + r.member + "-v" + r.revision, {
        slot: e.slot,
        picks: [own],
      });
    $("mine").replaceChildren(div, btn);
  }
}
function render() {
  const live = !!e && open(e) && !board?.final,
    canPick = live && !!board;
  const p = player(id);
  text(
    "headline",
    !e
      ? "Make a pick"
      : live
        ? p
          ? "Hi, " + p.name
          : "Make a pick"
        : Date.now() < e.reveal
          ? "Picks are sealed"
          : "Round complete",
  );
  text(
    "hint",
    live
      ? p
        ? "Practice only. Your last accepted pick counts."
        : "Practice with your passkey. Your picks won’t affect the season."
      : selected
        ? "Choose Current to play again."
        : "Use the round menu to revisit your results.",
  );
  show("identity", !p);
  show("logout", !!p);
  show("submit", !!p && live);
  show("picker", live);
  $("golfer").disabled = busy || !canPick;
  $("submit").disabled = busy || !canPick || !golfer;
  $("submit").textContent = busy
    ? "Waiting for approval…"
    : record()
      ? "Replace pick with passkey"
      : "Seal pick with passkey";
  for (const x of [
    "login",
    "join",
    "create",
    "refresh",
    "logout",
    "round",
    "cancel",
  ])
    $(x).disabled = busy;
  drawBoard();
}
function tick() {
  if (!e) return;
  const now = Date.now();
  text(
    "timer",
    now < e.close
      ? "Picks close in " + seconds(e.close - now)
      : now < e.reveal
        ? "Unlock in " + seconds(e.reveal - now)
        : releaseSlot === e.slot
          ? "Reveal complete"
          : "Round closed",
  );
  if (!selected && now >= e.start + period && !busy) {
    if (board?.picks.length && releaseSlot !== e.slot) {
      selected = e.slot;
      nextFetch = 0;
    } else {
      resetRound();
      return;
    }
  }
  if (now >= e.close && !$("picker").hidden) render();
  if (!busy && !loading && now >= nextFetch) refresh();
}
function resetInput() {
  golfer = "";
  $("golfer").value = "";
  show("choices", false);
}
function resetRound() {
  seq++;
  e = at();
  board = null;
  revealed = {};
  releaseSlot = null;
  resetInput();
  $("list").replaceChildren();
  $("download").disabled = true;
  show("mine", false);
  text("boardTitle", "Who’s in?");
  text("status", "Checking receipts…");
  text("counter", "– / 10");
  note("message");
  note("error");
  text("times", "Close " + time(e.close) + " · Reveal " + time(e.reveal));
  render();
  nextFetch = Infinity;
  refresh();
}
async function reveal(round, b) {
  const answers = {};
  if (b.picks.length) {
    for (const host of relays) {
      try {
        const sig = await beacon(round, host);
        const pending = b.picks.filter((p) => !answers[p.receipt.data.member]);
        for (const item of pending) {
          try {
            answers[item.receipt.data.member] = await unseal(round, item, sig);
          } catch {}
        }
        if (Object.keys(answers).length === b.picks.length) break;
      } catch {}
    }
    if (!Object.keys(answers).length)
      throw Error("Waiting for verified decryption. Retrying automatically.");
    for (const item of b.picks)
      answers[item.receipt.data.member] ??= "Unable to verify";
  }
  return answers;
}
async function refresh() {
  const round = e,
    n = ++seq;
  loading = true;
  try {
    const b = await fetchBoard(round);
    if (n !== seq) return;
    board = b;
    const saved = localStorage.getItem(receiptKey(round.id, id));
    if (saved) {
      const r = JSON.parse(saved).data,
        d = record()?.receipt.data;
      if (
        !d ||
        d.revision < r.revision ||
        (d.revision === r.revision && r.digest !== d.digest)
      ) {
        board = null;
        render();
        throw Error("Receipt conflict. Keep your saved receipt for review.");
      }
    }
    const opts = [...new Set([event().slot - 1, ...b.recent, selected])]
      .filter((s) => s && s < event().slot)
      .sort((a, b) => b - a);
    const values = ["", ...opts.map(String)];
    if (
      JSON.stringify(Array.from($("round").options, (o) => o.value)) !==
      JSON.stringify(values)
    ) {
      $("round").replaceChildren(
        new Option("Current practice", ""),
        ...opts.map((s) => new Option(slotLabel(s), s)),
      );
    }
    $("round").value = selected || "";
    render();
    if (b.final && Date.now() >= round.reveal && releaseSlot !== round.slot) {
      const answers = await reveal(round, b);
      if (n !== seq) return;
      revealed = answers;
      releaseSlot = round.slot;
      drawBoard();
    }
    note("error");
  } catch (err) {
    if (n === seq) {
      note("error", err.message);
      if (!board) render();
    }
  } finally {
    if (n === seq) {
      loading = false;
      const now = Date.now();
      nextFetch =
        now +
        (releaseSlot === round.slot ? 30000 : now >= round.close ? 2500 : 8500);
      for (const t of [round.close, round.reveal])
        if (now < t) nextFetch = Math.min(nextFetch, t + 100);
    }
  }
}
$("round").onchange = () => {
  selected = Number($("round").value) || null;
  resetRound();
};
$("refresh").onclick = refresh;
$("download").onclick = () => {
  if (board) download(e.id, board);
};
$("import").onchange = async (ev) => {
  try {
    const file = ev.target.files[0];
    if (!file || file.size > 100000) throw Error();
    const doc = JSON.parse(await file.text()),
      round = event(doc.slot);
    if (
      !Array.isArray(doc.picks) ||
      doc.picks.length > roster.length ||
      (!doc.picks.length && !doc.final)
    )
      throw Error();
    await checkBoard(key, round, doc);
    text("verification", "Signature verified. Checking the stored round…");
    let remote;
    try {
      remote = await fetchBoard(round);
    } catch {
      text(
        "verification",
        "Signature verified. The stored round could not be checked.",
      );
      return;
    }
    const match = doc.picks.every((p) =>
      remote.picks.some((q) => q.receipt.data.digest === p.receipt.data.digest),
    );
    text(
      "verification",
      match
        ? "Verified. Matches the stored round."
        : "Valid signature, but an entry was replaced or is missing.",
    );
  } catch {
    text("verification", "Cannot verify this file against this installation.");
  }
};
const input = $("golfer");
function suggest() {
  const q = name(input.value),
    results = golfers
      .filter((g) => name(g).includes(q))
      .sort(
        (a, b) => Number(name(b).startsWith(q)) - Number(name(a).startsWith(q)),
      )
      .slice(0, 6);
  $("choices").replaceChildren(
    ...results.map((g) => {
      const b = document.createElement("button");
      b.textContent = g;
      b.onclick = () => {
        input.value = golfer = g;
        show("choices", false);
        render();
        $("submit").focus();
      };
      return b;
    }),
  );
  if (!results.length) text("choices", "No match in the practice field.");
  show("choices", true);
}
input.oninput = () => {
  golfer = golfers.find((g) => name(g) === name(input.value)) || "";
  suggest();
  render();
};
input.onfocus = suggest;
input.onkeydown = (ev) => {
  if (ev.key === "Escape") show("choices", false);
  if (ev.key === "Enter") $("choices").querySelector("button")?.click();
};
document.addEventListener("click", (ev) => {
  if (!ev.target.closest("#picker")) show("choices", false);
});
function identify(member) {
  if (!player(member)) throw Error("Unknown member.");
  localStorage.setItem(domain + "member", member);
  id = member;
  note("message", "Passkey ready for " + player(id).name + ".");
}
async function action(fn) {
  if (busy) return;
  busy = true;
  note("message");
  render();
  try {
    await fn();
  } catch (err) {
    const msg =
      err.name === "NotAllowedError"
        ? "Passkey approval canceled."
        : err.message || "Try again.";
    if ($("enroll").open) text("joinError", msg);
    else note("message", msg);
  } finally {
    busy = false;
    render();
    refresh();
  }
}
$("join").onclick = () => {
  text("joinError", "");
  $("enroll").showModal();
};
$("cancel").onclick = () => $("enroll").close();
$("enroll").onclose = () => {
  $("invite").value = "";
};
$("setup").onsubmit = (ev) => {
  ev.preventDefault();
  action(async () => {
    const o = await api("enroll/options", { invite: $("invite").value.trim() });
    const response = await startRegistration({ optionsJSON: o.options });
    const p = await api("enroll", { key: o.key, response });
    identify(p.id);
    $("enroll").close();
  });
};
$("login").onclick = () =>
  action(async () => {
    const o = await api("login/options", {});
    const response = await startAuthentication({ optionsJSON: o.options });
    identify((await api("login", { key: o.key, response })).id);
  });
$("logout").onclick = () => {
  localStorage.removeItem(domain + "member");
  id = null;
  resetInput();
  note("message");
  render();
};
$("submit").onclick = () =>
  action(async () => {
    const round = e,
      member = id,
      choice = golfer,
      revision = (record()?.receipt.data.revision || 0) + 1;
    if (!choice || !open(round))
      throw Error("Select a golfer in an open round.");
    const ct = await seal(round, member, revision, choice);
    const digest = await envelopeHash(round, member, revision, ct);
    const o = await api("pick/options", {
      slot: round.slot,
      member,
      revision,
      digest,
    });
    if (o.options.challenge !== (await boundChallenge(o.nonce, digest)))
      throw Error("Pick verification failed.");
    const response = await startAuthentication({ optionsJSON: o.options });
    let receipt;
    try {
      receipt = (await api("pick", { key: o.key, response, ct })).receipt;
    } catch (err) {
      const b = await fetchBoard(round).catch(() => null);
      receipt = b?.picks.find((x) => x.receipt.data.digest === digest)?.receipt;
      if (!receipt)
        throw Error("Pick unconfirmed. Check the board. " + err.message);
    }
    await checkBoard(key, round, { picks: [{ ct, receipt }] });
    if (receipt.data.digest !== digest) throw Error("Receipt mismatch.");
    localStorage.setItem(receiptKey(round.id, member), JSON.stringify(receipt));
    resetInput();
    note(
      "message",
      "Pick sealed. Revision " + revision + " is the one that counts.",
    );
  });
resetRound();
setInterval(tick, 300);
tick();
