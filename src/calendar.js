import { roundFor, roundTime } from "./rules.js";
import { INFO } from "./chain.js";
// Input is the approved local Wednesday in New York, not the tournament's end date.
export function compile(events) {
  const ids = new Set();
  let prior = 0;
  if (!Array.isArray(events) || !events.length)
    throw Error("Provide at least one tournament.");
  return events.map(({ id, title, wednesday }) => {
    if (
      !/^[a-z0-9-]{1,40}$/.test(id || "") ||
      ids.has(id) ||
      !title?.trim() ||
      !/^2027-\d{2}-\d{2}$/.test(wednesday)
    )
      throw Error("Check event ID, title and Wednesday date.");
    ids.add(id);
    const ny = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      hourCycle: "h23",
      weekday: "short",
      hour: "2-digit",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const close = [4, 5]
      .map((h) => Date.parse(wednesday + "T21:00:00-0" + h + ":00"))
      .find((t) => {
        if (!Number.isFinite(t)) return false;
        const x = Object.fromEntries(
          ny.formatToParts(t).map((k) => [k.type, k.value]),
        );
        return (
          x.hour === "21" &&
          x.weekday === "Wed" &&
          [x.year, x.month, x.day].join("-") === wednesday
        );
      });
    if (!close || close <= prior)
      throw Error("Expected unique Wednesdays in order.");
    prior = close;
    const round = roundFor(close + 15000);
    return Object.freeze({
      id,
      title: title.trim(),
      wednesday,
      cutoffUTC: new Date(close).toISOString(),
      quicknet: INFO.hash,
      round,
      revealUTC: new Date(roundTime(round)).toISOString(),
    });
  });
}
