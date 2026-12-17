import { key } from "./key.js";
import { roster, event, checkBoard } from "./rules.js";
import { beacon, unseal, relays } from "./seal.js";
const get = (id) => document.getElementById(id);
const result = get("result");
get("read").onclick = async () => {
  const file = get("file").files[0];
  result.textContent = "";
  if (!file || file.size > 100000) {
    result.textContent = "Select a saved board or receipt under 100 KB.";
    return;
  }
  get("read").disabled = true;
  try {
    const b = JSON.parse(await file.text());
    if (
      !Array.isArray(b.picks) ||
      b.picks.length > roster.length ||
      (!b.final && !b.picks.length)
    )
      throw Error();
    const e = event(b.slot);
    await checkBoard(key, e, b);
    result.textContent =
      (b.final
        ? "Signed final list verified."
        : "Receipt signatures verified. This file does not prove which picks counted.") +
      "\nQuicknet round " +
      e.round +
      " · " +
      new Date(e.reveal).toLocaleString() +
      "\n";
    if (Date.now() < e.reveal) {
      result.textContent += "Still sealed. Check again after the reveal.";
      return;
    }
    const opened = new Map();
    if (b.picks.length) {
      for (const host of relays) {
        try {
          const sig = await beacon(e, host);
          for (const p of b.picks) {
            try {
              opened.set(p.receipt.data.member, await unseal(e, p, sig));
            } catch {}
          }
          if (opened.size === b.picks.length) break;
        } catch {}
      }
    }
    for (const p of roster) {
      const entry = b.picks.find((x) => x.receipt.data.member === p.id);
      if (!entry && !b.final) continue;
      result.textContent +=
        "\n" +
        p.name +
        "   ·   " +
        (entry
          ? opened.get(p.id) || "Could not verify the pick or reach the round"
          : "No pick");
    }
  } catch {
    result.textContent =
      "Verification failed. Check the file and use the verifier from the same installation.";
  } finally {
    get("read").disabled = false;
  }
};
