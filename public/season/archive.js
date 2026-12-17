const SHEET_URL='scores.csv', GOLFERS_URL='golfers.csv', OWGR_URL='owgr.csv';
const MEMBERS = ["Hiatt", "Caden", "Bennett", "Ryan", "William", "Ian", "Mason", "Tim", "Drew", "Ben"];

const state = {
  sheetData: { tournaments: [], standings: { totals: {}, avgs: {} }, winner: { name: "", by: "" } },
  cfStatus: {},
  cfWeeks: [],
  currentWeekData: null,
  currentViewWeek: null,
  historyView: "tournaments",
  historySearch: "",
  historyMember: "All",
  historySort: "newest",
  lastFetchTime: null,

  golfers: [],
  owgrRanks: {},
  tournamentPurses: []
};

const $ = (id) => document.getElementById(id);
const qs = (selector, root = document) => root.querySelector(selector);
const qsa = (selector, root = document) => Array.from(root.querySelectorAll(selector));

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  }[ch]));
}

function parseCSV(text) {
  const rows = [];
  let current = "";
  let inQuotes = false;
  let row = [];

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === "\"" && text[i + 1] === "\"") {
        current += "\"";
        i++;
      } else if (ch === "\"") {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === "\"") {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(current.trim());
      current = "";
    } else if (ch === "\n" || (ch === "\r" && text[i + 1] === "\n")) {
      row.push(current.trim());
      current = "";
      if (ch === "\r") i++;
      rows.push(row);
      row = [];
    } else {
      current += ch;
    }
  }

  if (current || row.length) {
    row.push(current.trim());
    rows.push(row);
  }
  return rows;
}

function parseDollar(value) {
  if (!value) return 0;
  return parseFloat(String(value).replace(/[$,]/g, "")) || 0;
}

function fmtDollar(value) {
  return "$" + Math.round(value || 0).toLocaleString("en-US");
}

function fmtCompactDollar(value) {
  const n = Math.round(value || 0);
  if (Math.abs(n) >= 1000000) return `$${(n / 1000000).toFixed(1)}M`;
  if (Math.abs(n) >= 1000) return `$${Math.round(n / 1000)}K`;
  return fmtDollar(n);
}

function formatTime(iso) {
  if (!iso) return "Not submitted";
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
}

function weekStatusClass(data = {}) {
  if (data.revealed) return "revealed";
  if (data.locked) return "locked";
  return "open";
}

function weekStatusLabel(data = {}) {
  if (data.revealed) return "Revealed";
  if (data.locked) return "Locked";
  return "Open";
}

function showToast(message, type = "info") {
  const region = $("toastRegion");
  if (!region) return;
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  region.replaceChildren(toast);
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.remove(), 2800);
}

async function fetchSheetData() {
  const response = await fetch(SHEET_URL);
  const text = await response.text();
  const rows = parseCSV(text);
  if (rows.length < 2) return;

  const tournaments = [];
  const meta = { winner: "", by: "", totals: {}, avgs: {} };
  let section = null;

  rows.slice(1).forEach((row) => {
    const colA = (row[0] || "").trim();
    const colX = (row[23] || "").trim();
    const colY = (row[24] || "").trim();

    if (colX.startsWith("Winning")) {
      meta.winner = colY;
      section = null;
    } else if (colX.startsWith("By")) {
      meta.by = colY;
      section = null;
    } else if (colX.startsWith("Total")) {
      section = "totals";
    } else if (colX.startsWith("AVG Week")) {
      section = "avgs";
    } else if (section === "totals" && colX) {
      meta.totals[colX.replace(":", "").trim()] = parseDollar(colY);
    } else if (section === "avgs" && colX) {
      meta.avgs[colX.replace(":", "").trim()] = parseDollar(colY);
    }

    if (!colA) return;
    const skipLabels = ["winning:", "by:", "total:", "avg week $", "avg week"];
    if (skipLabels.some((label) => colA.toLowerCase().startsWith(label))) return;

    const picks = [];
    let hasPicks = false;
    for (let i = 0; i < 10; i++) {
      const pick = (row[2 + i] || "").trim();
      const earnings = parseDollar(row[12 + i]);
      if (pick) hasPicks = true;
      picks.push({ member: MEMBERS[i], pick, earnings });
    }

    if (hasPicks) {
      tournaments.push({
        name: colA,
        date: (row[1] || "").trim(),
        picks
      });
    }
  });

  state.sheetData = {
    tournaments,
    winner: { name: meta.winner, by: meta.by },
    standings: { totals: meta.totals, avgs: meta.avgs }
  };
  state.lastFetchTime = Date.now();
}

async function fetchGolfers() {
  try {
    const response = await fetch(GOLFERS_URL);
    const text = await response.text();
    const rows = parseCSV(text);
    state.golfers = rows
      .map((row) => (row[0] || "").trim())
      .filter((name) => name.length > 0);
  } catch (error) {
    state.golfers = [];
  }
}

function normalizeName(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[.,]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchOWGR() {
  try {
    const response = await fetch(OWGR_URL);
    const text = await response.text();
    const rows = parseCSV(text);
    const ranks = {};
    const purses = [];
    rows.forEach((row) => {
      const name = (row[0] || "").trim();
      const rank = parseInt((row[1] || "").trim(), 10);
      if (name && Number.isFinite(rank)) {
        ranks[normalizeName(name)] = rank;
      }
      const tournament = (row[3] || "").trim();
      const purse = parseDollar(row[4]);
      if (tournament && purse > 0) {
        purses.push({ tournament, purse });
      }
    });
    state.owgrRanks = ranks;
    state.tournamentPurses = purses;
  } catch (error) {
    state.owgrRanks = {};
    state.tournamentPurses = [];
  }
}

function getRankings() {
  const totals = state.sheetData.standings.totals || {};
  const avgs = state.sheetData.standings.avgs || {};
  return MEMBERS.map((name) => ({
    name,
    total: totals[name] || 0,
    avg: avgs[name] || 0
  })).sort((a, b) => b.total - a.total);
}

function renderBoard() {
  const container = $("boardContent");
  if (!container) return;
  const rankings = getRankings();
  const maxTotal = rankings[0]?.total || 1;
  container.innerHTML = `
    <div class="top-three">
      ${rankings.slice(0, 3).map((person, index) => leaderCard(person, index)).join("")}
    </div>
    <div class="card">
      <div class="card-header">
        <div>
          <p class="eyebrow">Full Ranking</p>
          <h2>Season Board</h2>
        </div>
      </div>
      <div class="mini-list">
        ${rankings.map((person, index) => rankRow(person, index, maxTotal)).join("")}
      </div>
    </div>
  `;
}

function leaderCard(person, index) {
  const label = ["Leader", "Second", "Third"][index] || `#${index + 1}`;
  return `
    <div class="leader-card ${index === 0 ? "primary" : ""}">
      <span class="place">${label}</span>
      <h3>${escapeHTML(person.name)}</h3>
      <div class="status-row">
        <span class="money ${index === 0 ? "gold" : ""}">${fmtDollar(person.total)}</span>
        <span class="row-subtitle">Avg ${fmtDollar(person.avg)}</span>
      </div>
    </div>
  `;
}

function rankRow(person, index, maxTotal) {
  const width = maxTotal > 0 ? Math.round((person.total / maxTotal) * 100) : 0;
  return `
    <div class="rank-row">
      <span class="rank-num ${index === 0 ? "gold" : ""}">${index + 1}</span>
      <div class="row-main">
        <span class="row-title">${escapeHTML(person.name)}</span>
        <span class="row-subtitle">Avg ${fmtDollar(person.avg)} / wk</span>
        <span class="progress-track"><span class="progress-fill ${index === 0 ? "gold" : ""}" style="width:${width}%"></span></span>
      </div>
      <span class="money">${fmtDollar(person.total)}</span>
    </div>
  `;
}

function renderHistory() {
  const container = $("historyContent");
  if (!container) return;
  container.innerHTML = `
    ${renderHistoryControls()}
    <div id="historyResults">${renderHistoryBody()}</div>
  `;
  bindHistoryControls(container);
  bindAccordions(container);
}

function historySearch() {
  return state.historySearch.trim().toLowerCase();
}

function historyMatches(values, term = historySearch()) {
  if (!term) return true;
  return values.some((value) => String(value ?? "").toLowerCase().includes(term));
}

function historySortOptions() {
  if (state.historyView === "players") {
    return [
      ["used", "Most used"],
      ["total", "Most earnings"],
      ["best", "Best pick"],
      ["missed", "Missed picks"],
      ["name", "Name"]
    ];
  }
  if (state.historyView === "golfers") {
    return [
      ["picked", "Most picked"],
      ["earnings", "Most earnings"],
      ["average", "Best average"],
      ["name", "Name"]
    ];
  }
  return [
    ["newest", "Newest first"],
    ["oldest", "Oldest first"],
    ["total", "Highest total"],
    ["top", "Best top pick"]
  ];
}

function activeHistorySort() {
  const options = historySortOptions();
  if (!options.some(([value]) => value === state.historySort)) {
    state.historySort = options[0][0];
  }
  return state.historySort;
}

function renderHistoryControls() {
  const sort = activeHistorySort();
  return `
    <div class="history-toolbar card">
      <div class="field-block">
        <label for="historySearchInput">Search history</label>
        <input id="historySearchInput" type="search" autocomplete="off" placeholder="Golfer, member, or tournament" value="${escapeHTML(state.historySearch)}">
      </div>
      <div class="history-filter-grid">
        <div class="field-block">
          <label for="historyMemberFilter">Member</label>
          <select id="historyMemberFilter">
            <option value="All" ${state.historyMember === "All" ? "selected" : ""}>All members</option>
            ${MEMBERS.map((member) => `<option value="${escapeHTML(member)}" ${state.historyMember === member ? "selected" : ""}>${escapeHTML(member)}</option>`).join("")}
          </select>
        </div>
        <div class="field-block">
          <label for="historySortSelect">Sort</label>
          <select id="historySortSelect">
            ${historySortOptions().map(([value, label]) => `<option value="${value}" ${sort === value ? "selected" : ""}>${label}</option>`).join("")}
          </select>
        </div>
      </div>
    </div>
  `;
}

function bindHistoryControls(root) {
  const refresh = () => refreshHistoryResults(root);
  $("historySearchInput")?.addEventListener("input", (event) => {
    state.historySearch = event.target.value;
    refresh();
  });
  $("historyMemberFilter")?.addEventListener("change", (event) => {
    state.historyMember = event.target.value;
    refresh();
  });
  $("historySortSelect")?.addEventListener("change", (event) => {
    state.historySort = event.target.value;
    refresh();
  });
}

function refreshHistoryResults(root = document) {
  const results = $("historyResults");
  if (!results) return;
  results.innerHTML = renderHistoryBody();
  bindAccordions(results);
  qsa("[data-history-member]", results).forEach((button) => {
    button.addEventListener("click", () => {
      state.historyMember = button.dataset.historyMember || "All";
      renderHistory();
    });
  });
}

function renderHistoryBody() {
  if (state.historyView === "players") return renderPlayersHTML();
  if (state.historyView === "golfers") return renderGolfersHTML();
  return renderTournamentHistoryHTML();
}

function getTournamentSummary(tournament) {
  const picks = tournament.picks || [];
  const valid = picks.filter((pick) => pick.pick && pick.pick.toUpperCase() !== "NO PICK");
  const sorted = [...picks].sort((a, b) => b.earnings - a.earnings);
  const top = sorted[0] || {};
  const total = picks.reduce((sum, pick) => sum + (pick.earnings || 0), 0);
  const noPicks = picks.filter((pick) => !pick.pick || pick.pick.toUpperCase() === "NO PICK").length;
  const popularity = {};
  valid.forEach((pick) => {
    const key = normalizeName(pick.pick);
    if (!popularity[key]) popularity[key] = { name: pick.pick, count: 0 };
    popularity[key].count++;
  });
  const popular = Object.values(popularity).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))[0] || null;
  return { top, total, noPicks, popular, validCount: valid.length };
}

function historyPicksForTournament(tournament) {
  const term = historySearch();
  const titleMatches = historyMatches([tournament.name, tournament.date], term);
  return (tournament.picks || [])
    .filter((pick) => state.historyMember === "All" || pick.member === state.historyMember)
    .filter((pick) => titleMatches || historyMatches([pick.member, pick.pick, fmtDollar(pick.earnings)], term))
    .sort((a, b) => b.earnings - a.earnings);
}

function tournamentMatchesHistory(tournament) {
  if (state.historyMember !== "All" && !(tournament.picks || []).some((pick) => pick.member === state.historyMember)) return false;
  const term = historySearch();
  if (!term) return true;
  return historyMatches([tournament.name, tournament.date], term) || historyPicksForTournament(tournament).length > 0;
}

function sortTournamentHistory(items) {
  const sort = activeHistorySort();
  return [...items].sort((a, b) => {
    if (sort === "oldest") return a.index - b.index;
    if (sort === "total") return b.summary.total - a.summary.total;
    if (sort === "top") return (b.summary.top.earnings || 0) - (a.summary.top.earnings || 0);
    return b.index - a.index;
  });
}

function renderTournamentHistoryHTML() {
  const items = (state.sheetData.tournaments || [])
    .map((tournament, index) => ({ tournament, index, summary: getTournamentSummary(tournament) }))
    .filter(({ tournament }) => tournamentMatchesHistory(tournament));
  if (!items.length) return `<div class="empty-state">No tournament history matches.</div>`;

  const sorted = sortTournamentHistory(items);
  return `
    ${renderSeasonTimeline(items)}
    ${sorted.map((item, index) => renderTournamentCard(item, index)).join("")}
  `;
}

function renderSeasonTimeline(items) {
  const ordered = [...items].sort((a, b) => a.index - b.index);
  return `
    <div class="history-timeline" aria-label="Season timeline">
      ${ordered.map(({ tournament, summary }) => `
        <div class="timeline-tile">
          <span>${escapeHTML(tournament.date || "TBD")}</span>
          <strong>${escapeHTML(tournament.name)}</strong>
          <small>${escapeHTML(summary.top.member || "-")} · ${fmtCompactDollar(summary.top.earnings || 0)}</small>
        </div>
      `).join("")}
    </div>
  `;
}

function renderTournamentCard({ tournament, summary }, index) {
  const picks = historyPicksForTournament(tournament);
  const topEarnings = summary.top.earnings || 0;
  return `
    <article class="accordion-card history-card ${index === 0 ? "open" : ""}">
      <button class="accordion-trigger" type="button" aria-expanded="${index === 0 ? "true" : "false"}">
        <span class="row-main">
          <strong>${escapeHTML(tournament.name)}</strong>
          <span>${escapeHTML(tournament.date || "Date TBD")} · ${fmtCompactDollar(summary.total)} total · Top: ${escapeHTML(summary.top.member || "-")} ${fmtCompactDollar(topEarnings)}</span>
        </span>
        <span class="chevron">⌄</span>
      </button>
      <div class="history-story-strip">
        <span class="story-chip">Best ${escapeHTML(summary.top.pick || "-")}</span>
        <span class="story-chip">Popular ${summary.popular ? `${escapeHTML(summary.popular.name)} (${summary.popular.count})` : "-"}</span>
        <span class="story-chip">${summary.noPicks} no pick${summary.noPicks === 1 ? "" : "s"}</span>
      </div>
      <div class="accordion-body">
        ${picks.map((pick, pickIndex) => historyPickRow(pick, pickIndex, topEarnings)).join("") || `<div class="empty-state">No matching picks in this tournament.</div>`}
      </div>
    </article>
  `;
}

function historyPickRow(pick, index, topEarnings = 0) {
  const noPick = !pick.pick || pick.pick.toUpperCase() === "NO PICK";
  const tags = [];
  if (pick.earnings > 0 && pick.earnings === topEarnings) tags.push("Top pick");
  if (noPick) tags.push("No pick");
  else if (!pick.earnings) tags.push("No cash");
  return `
    <div class="history-row">
      <span class="rank-num ${index === 0 && pick.earnings > 0 ? "gold" : ""}">${index + 1}</span>
      <div class="row-main">
        <span class="row-title">${escapeHTML(pick.member)}</span>
        <span class="row-subtitle">${noPick ? "No pick" : escapeHTML(pick.pick)}</span>
        ${tags.length ? `<span class="history-tags">${tags.map((tag) => `<span>${escapeHTML(tag)}</span>`).join("")}</span>` : ""}
      </div>
      <span class="money ${pick.earnings > 0 ? "positive" : ""}">${fmtDollar(pick.earnings)}</span>
    </div>
  `;
}

function getMemberHistory(member) {
  const entries = [];
  const used = [];
  let noPicks = 0;
  (state.sheetData.tournaments || []).forEach((tournament) => {
    const pick = tournament.picks.find((item) => item.member === member);
    if (!pick) return;
    const noPick = !pick.pick || pick.pick.toUpperCase() === "NO PICK";
    const entry = { tournament: tournament.name, date: tournament.date, golfer: pick.pick || "NO PICK", earnings: pick.earnings || 0, noPick };
    entries.push(entry);
    if (noPick) noPicks++;
    else used.push(entry);
  });
  const total = used.reduce((sum, item) => sum + item.earnings, 0);
  const best = [...used].sort((a, b) => b.earnings - a.earnings)[0] || null;
  return { member, entries, used, noPicks, total, best, uniqueUsed: new Set(used.map((item) => normalizeName(item.golfer))).size };
}

function topRemainingGolfers(usedEntries, limit = 5) {
  const used = new Set(usedEntries.map((item) => normalizeName(item.golfer)));
  const seen = new Set();
  return (state.golfers || [])
    .map((name) => ({ name, rank: state.owgrRanks[normalizeName(name)] }))
    .filter((item) => Number.isFinite(item.rank) && item.rank <= 50 && !used.has(normalizeName(item.name)))
    .filter((item) => {
      const key = normalizeName(item.name);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.rank - b.rank)
    .slice(0, limit);
}

function sortMemberSummaries(items) {
  const sort = activeHistorySort();
  return [...items].sort((a, b) => {
    if (sort === "total") return b.total - a.total;
    if (sort === "best") return (b.best?.earnings || 0) - (a.best?.earnings || 0);
    if (sort === "missed") return b.noPicks - a.noPicks;
    if (sort === "name") return a.member.localeCompare(b.member);
    return b.uniqueUsed - a.uniqueUsed;
  });
}

function renderPlayersHTML() {
  const memberItems = MEMBERS
    .map(getMemberHistory)
    .filter((summary) => state.historyMember === "All" || summary.member === state.historyMember)
    .filter((summary) => historyMatches([summary.member]) || summary.entries.some((item) => historyMatches([item.golfer, item.tournament, item.date, fmtDollar(item.earnings)])));
  const sortedMembers = sortMemberSummaries(memberItems);
  const golferList = buildGolferHistory(state.historyMember)
    .filter((golfer) => historyMatches([golfer.name, ...golfer.entries.flatMap((entry) => [entry.member, entry.tournament])]))
    .sort((a, b) => b.count - a.count || b.total - a.total)
    .slice(0, 8);

  return `
    <div class="card">
      <div class="card-header">
        <div>
          <p class="eyebrow">Most Picked</p>
          <h2>Golfers</h2>
        </div>
        <span class="status-pill neutral">${golferList.length}</span>
      </div>
      <div class="mini-list">
        ${golferList.map((golfer, index) => compactGolferRow(golfer, index)).join("") || `<div class="empty-state">No golfer matches.</div>`}
      </div>
    </div>
    <div class="history-spacer"></div>
    ${sortedMembers.map((summary, index) => memberAccordion(summary, index)).join("") || `<div class="empty-state">No member history matches.</div>`}
  `;
}

function memberAccordion(summary, index) {
  const term = historySearch();
  const visibleEntries = term && !historyMatches([summary.member])
    ? summary.entries.filter((item) => historyMatches([item.golfer, item.tournament, item.date, fmtDollar(item.earnings)], term))
    : summary.entries;
  const remaining = topRemainingGolfers(summary.used);
  return `
    <article class="accordion-card history-card ${index === 0 ? "open" : ""}">
      <button class="accordion-trigger" type="button" aria-expanded="${index === 0 ? "true" : "false"}">
        <span class="row-main">
          <strong>${escapeHTML(summary.member)}</strong>
          <span>${summary.uniqueUsed} used · ${fmtCompactDollar(summary.total)} total · Best: ${escapeHTML(summary.best?.golfer || "-")} ${fmtCompactDollar(summary.best?.earnings || 0)}</span>
        </span>
        <span class="chevron">⌄</span>
      </button>
      <div class="member-summary-grid">
        <div><span>Used</span><strong>${summary.uniqueUsed}</strong></div>
        <div><span>No picks</span><strong>${summary.noPicks}</strong></div>
        <div><span>Total</span><strong>${fmtCompactDollar(summary.total)}</strong></div>
      </div>
      <div class="accordion-body">
        <div class="history-section-label">Used / submitted</div>
        ${visibleEntries.map((item) => `
          <div class="player-row">
            <div class="row-main">
              <span class="row-title">${item.noPick ? "No pick" : escapeHTML(item.golfer)}</span>
              <span class="row-subtitle">${escapeHTML(item.tournament)}${item.date ? ` · ${escapeHTML(item.date)}` : ""}</span>
            </div>
            <span class="money ${item.earnings > 0 ? "positive" : ""}">${fmtDollar(item.earnings)}</span>
          </div>
        `).join("") || `<div class="empty-state">No matching picks.</div>`}
        <div class="history-section-label">Top remaining OWGR</div>
        <div class="remaining-row">
          ${remaining.map((item) => `<span class="pill">#${item.rank} ${escapeHTML(item.name)}</span>`).join("") || `<span class="help-text">OWGR data unavailable.</span>`}
        </div>
      </div>
    </article>
  `;
}

function buildGolferHistory(member = state.historyMember) {
  const groups = {};
  (state.sheetData.tournaments || []).forEach((tournament) => {
    tournament.picks.forEach((pick) => {
      if (member !== "All" && pick.member !== member) return;
      if (!pick.pick || pick.pick.toUpperCase() === "NO PICK") return;
      const key = normalizeName(pick.pick);
      if (!groups[key]) groups[key] = { name: pick.pick, count: 0, total: 0, entries: [] };
      groups[key].count++;
      groups[key].total += pick.earnings || 0;
      groups[key].entries.push({ member: pick.member, tournament: tournament.name, date: tournament.date, earnings: pick.earnings || 0 });
    });
  });
  return Object.values(groups).map((golfer) => ({
    ...golfer,
    avg: golfer.count ? golfer.total / golfer.count : 0,
    best: [...golfer.entries].sort((a, b) => b.earnings - a.earnings)[0] || null
  }));
}

function sortGolfers(items) {
  const sort = activeHistorySort();
  return [...items].sort((a, b) => {
    if (sort === "earnings") return b.total - a.total;
    if (sort === "average") return b.avg - a.avg;
    if (sort === "name") return a.name.localeCompare(b.name);
    return b.count - a.count || b.total - a.total;
  });
}

function renderGolfersHTML() {
  const golfers = sortGolfers(buildGolferHistory())
    .filter((golfer) => historyMatches([golfer.name, ...golfer.entries.flatMap((entry) => [entry.member, entry.tournament, entry.date, fmtDollar(entry.earnings)])]));
  if (!golfers.length) return `<div class="empty-state">No golfer history matches.</div>`;
  return golfers.map((golfer, index) => golferAccordion(golfer, index)).join("");
}

function compactGolferRow(golfer, index) {
  return `
    <div class="player-row">
      <span class="rank-num">${index + 1}</span>
      <div class="row-main">
        <span class="row-title">${escapeHTML(golfer.name)}</span>
        <span class="row-subtitle">${golfer.count} pick${golfer.count === 1 ? "" : "s"} · Avg ${fmtCompactDollar(golfer.avg)}</span>
      </div>
      <span class="money">${fmtCompactDollar(golfer.total)}</span>
    </div>
  `;
}

function golferAccordion(golfer, index) {
  const entries = [...golfer.entries].sort((a, b) => b.earnings - a.earnings);
  return `
    <article class="accordion-card history-card ${index === 0 ? "open" : ""}">
      <button class="accordion-trigger" type="button" aria-expanded="${index === 0 ? "true" : "false"}">
        <span class="row-main">
          <strong>${escapeHTML(golfer.name)}</strong>
          <span>${golfer.count} pick${golfer.count === 1 ? "" : "s"} · ${fmtCompactDollar(golfer.total)} total · Best: ${escapeHTML(golfer.best?.member || "-")} ${fmtCompactDollar(golfer.best?.earnings || 0)}</span>
        </span>
        <span class="chevron">⌄</span>
      </button>
      <div class="accordion-body">
        ${entries.map((entry) => `
          <div class="player-row">
            <div class="row-main">
              <span class="row-title">${escapeHTML(entry.member)}</span>
              <span class="row-subtitle">${escapeHTML(entry.tournament)}${entry.date ? ` · ${escapeHTML(entry.date)}` : ""}</span>
            </div>
            <span class="money ${entry.earnings > 0 ? "positive" : ""}">${fmtDollar(entry.earnings)}</span>
          </div>
        `).join("")}
      </div>
    </article>
  `;
}

function bindAccordions(root = document) {
  qsa(".accordion-trigger", root).forEach((button) => {
    button.addEventListener("click", () => {
      const card = button.closest(".accordion-card");
      const willOpen = !card.classList.contains("open");
      card.classList.toggle("open", willOpen);
      button.setAttribute("aria-expanded", String(willOpen));
    });
  });
}

function buildMemberStats() {
  const tournaments = state.sheetData.tournaments || [];
  const purses = state.tournamentPurses || [];
  const ranks = state.owgrRanks || {};

  const stats = {};
  MEMBERS.forEach((member) => {
    stats[member] = {
      ranksOfPicks: [],
      deepestCash: null,
      captureRates: [],
      bestCapture: null,
      pickOfWeekCount: 0,
      moneyLeftOnTable: 0,
      usedGolfers: new Set()
    };
  });

  tournaments.forEach((tournament, idx) => {
    const purse = purses[idx]?.purse || 0;
    let topEarnings = 0;
    tournament.picks.forEach((pick) => {
      if (pick.earnings > topEarnings) topEarnings = pick.earnings;
    });

    tournament.picks.forEach((pick) => {
      const member = pick.member;
      const bucket = stats[member];
      const golferName = (pick.pick || "").trim();
      const isPick = golferName && golferName.toUpperCase() !== "NO PICK";

      if (isPick) {
        bucket.usedGolfers.add(normalizeName(golferName));
        const rank = ranks[normalizeName(golferName)];
        if (Number.isFinite(rank)) {
          bucket.ranksOfPicks.push(rank);
          if (pick.earnings > 0 && (!bucket.deepestCash || rank > bucket.deepestCash.rank)) {
            bucket.deepestCash = { rank, name: golferName, earnings: pick.earnings, tournament: tournament.name };
          }
        }
      }

      if (purse > 0 && isPick) {
        const capturePct = (pick.earnings / purse) * 100;
        bucket.captureRates.push(capturePct);
        if (!bucket.bestCapture || capturePct > bucket.bestCapture.pct) {
          bucket.bestCapture = { pct: capturePct, tournament: tournament.name, golfer: golferName, earnings: pick.earnings };
        }
      }

      if (topEarnings > 0) {
        if (pick.earnings === topEarnings) bucket.pickOfWeekCount++;
        bucket.moneyLeftOnTable += (topEarnings - pick.earnings);
      }
    });
  });

  MEMBERS.forEach((member) => {
    const bucket = stats[member];
    bucket.avgRank = bucket.ranksOfPicks.length
      ? bucket.ranksOfPicks.reduce((sum, value) => sum + value, 0) / bucket.ranksOfPicks.length
      : null;
    bucket.avgCapture = bucket.captureRates.length
      ? bucket.captureRates.reduce((sum, value) => sum + value, 0) / bucket.captureRates.length
      : 0;
    bucket.totalEarnings = state.sheetData.standings.totals?.[member] || 0;
    bucket.valueRating = bucket.avgRank ? bucket.totalEarnings / bucket.avgRank : 0;
  });

  return stats;
}

function renderStats() {
  const container = $("statsContent");
  if (!container) return;

  const tournaments = state.sheetData.tournaments || [];
  if (!tournaments.length || !Object.keys(state.owgrRanks || {}).length) {
    container.innerHTML = `<div class="empty-state">Loading stats data...</div>`;
    return;
  }

  const stats = buildMemberStats();
  const ranks = state.owgrRanks || {};

  const pickQuality = MEMBERS
    .map((m) => ({ name: m, ...stats[m] }))
    .filter((m) => m.avgRank !== null)
    .sort((a, b) => a.avgRank - b.avgRank);

  const valueRating = MEMBERS
    .map((m) => ({ name: m, ...stats[m] }))
    .filter((m) => m.valueRating > 0)
    .sort((a, b) => b.valueRating - a.valueRating);

  const purseCapture = MEMBERS
    .map((m) => ({ name: m, ...stats[m] }))
    .filter((m) => m.captureRates.length)
    .sort((a, b) => b.avgCapture - a.avgCapture);
  const bestCaptureOverall = MEMBERS
    .map((m) => ({ name: m, ...stats[m].bestCapture, member: m }))
    .filter((entry) => entry.pct)
    .sort((a, b) => b.pct - a.pct)[0];

  const pickOfWeek = MEMBERS
    .map((m) => ({ name: m, ...stats[m] }))
    .sort((a, b) => b.pickOfWeekCount - a.pickOfWeekCount || a.moneyLeftOnTable - b.moneyLeftOnTable);

  const top50 = Object.entries(ranks)
    .filter(([, rank]) => rank <= 50)
    .map(([key]) => key);
  const remainingPool = MEMBERS.map((m) => {
    const used = stats[m].usedGolfers;
    const remainingTop50 = top50.filter((key) => !used.has(key));
    const allRemaining = Object.entries(ranks)
      .filter(([key, rank]) => !used.has(key) && rank <= 200)
      .sort((a, b) => a[1] - b[1])
      .slice(0, 10);
    const avgTop10 = allRemaining.length
      ? allRemaining.reduce((sum, [, rank]) => sum + rank, 0) / allRemaining.length
      : 0;
    return { name: m, top50Left: remainingTop50.length, avgTop10 };
  }).sort((a, b) => b.top50Left - a.top50Left || a.avgTop10 - b.avgTop10);

  container.innerHTML = `
    <div class="card stat-card">
      <div class="card-header">
        <div>
          <p class="eyebrow">Pick Quality</p>
          <h2>Avg OWGR of Picks</h2>
        </div>
        <span class="status-pill neutral">Lower = stars</span>
      </div>
      <p class="help-text" style="margin-top:6px;">Average world ranking of every golfer each member has picked.</p>
      <div class="mini-list" style="margin-top:14px;">
        ${pickQuality.map((m, i) => `
          <div class="stat-row">
            <span class="rank-num ${i === 0 ? "gold" : ""}">${i + 1}</span>
            <div class="row-main">
              <span class="row-title">${escapeHTML(m.name)}</span>
              <span class="row-subtitle">${m.deepestCash ? `Deepest cash: #${m.deepestCash.rank} ${escapeHTML(m.deepestCash.name)} · ${fmtDollar(m.deepestCash.earnings)}` : "No cashed picks yet"}</span>
            </div>
            <span class="stat-value">#${m.avgRank.toFixed(1)}</span>
          </div>
        `).join("")}
      </div>
    </div>

    <div class="card stat-card">
      <div class="card-header">
        <div>
          <p class="eyebrow">Value Rating</p>
          <h2>Earnings per OWGR Slot</h2>
        </div>
        <span class="status-pill neutral">Higher = savvy</span>
      </div>
      <p class="help-text" style="margin-top:6px;">Total earnings divided by avg pick rank. Rewards squeezing dollars out of lower-ranked golfers.</p>
      <div class="mini-list" style="margin-top:14px;">
        ${valueRating.map((m, i) => `
          <div class="stat-row">
            <span class="rank-num ${i === 0 ? "gold" : ""}">${i + 1}</span>
            <div class="row-main">
              <span class="row-title">${escapeHTML(m.name)}</span>
              <span class="row-subtitle">${fmtCompactDollar(m.totalEarnings)} total · avg pick #${m.avgRank.toFixed(1)}</span>
            </div>
            <span class="stat-value">${fmtCompactDollar(m.valueRating)}</span>
          </div>
        `).join("")}
      </div>
    </div>

    <div class="card stat-card">
      <div class="card-header">
        <div>
          <p class="eyebrow">Purse Capture</p>
          <h2>Avg % of Purse</h2>
        </div>
        <span class="status-pill neutral">Field-leveled</span>
      </div>
      <p class="help-text" style="margin-top:6px;">What share of each tournament's purse the member captured, averaged across the season.</p>
      ${bestCaptureOverall ? `
        <div class="callout-tile" style="margin-top:12px;">
          <span class="metric-label">Performance of the season</span>
          <strong>${escapeHTML(bestCaptureOverall.member)} · ${bestCaptureOverall.pct.toFixed(2)}%</strong>
          <span class="row-subtitle">${escapeHTML(bestCaptureOverall.golfer || "")} at ${escapeHTML(bestCaptureOverall.tournament || "")} · ${fmtDollar(bestCaptureOverall.earnings || 0)}</span>
        </div>` : ""}
      <div class="mini-list" style="margin-top:14px;">
        ${purseCapture.map((m, i) => `
          <div class="stat-row">
            <span class="rank-num ${i === 0 ? "gold" : ""}">${i + 1}</span>
            <div class="row-main">
              <span class="row-title">${escapeHTML(m.name)}</span>
              <span class="row-subtitle">${m.captureRates.length} weeks tracked</span>
            </div>
            <span class="stat-value">${m.avgCapture.toFixed(2)}%</span>
          </div>
        `).join("")}
      </div>
    </div>

    <div class="card stat-card">
      <div class="card-header">
        <div>
          <p class="eyebrow">Pick of the Week</p>
          <h2>Top Pick Among Members</h2>
        </div>
        <span class="status-pill neutral">Wins · gap</span>
      </div>
      <p class="help-text" style="margin-top:6px;">Weeks where the member had the highest-earning pick of the league. Gap = total dollars behind the weekly top pick.</p>
      <div class="mini-list" style="margin-top:14px;">
        ${pickOfWeek.map((m, i) => `
          <div class="stat-row">
            <span class="rank-num ${i === 0 ? "gold" : ""}">${i + 1}</span>
            <div class="row-main">
              <span class="row-title">${escapeHTML(m.name)}</span>
              <span class="row-subtitle">Gap behind top picks: ${fmtCompactDollar(m.moneyLeftOnTable)}</span>
            </div>
            <span class="stat-value">${m.pickOfWeekCount}</span>
          </div>
        `).join("")}
      </div>
    </div>

    <div class="card stat-card">
      <div class="card-header">
        <div>
          <p class="eyebrow">Remaining Pool Power</p>
          <h2>Stars Left in the Tank</h2>
        </div>
        <span class="status-pill neutral">Top 50</span>
      </div>
      <p class="help-text" style="margin-top:6px;">OWGR top-50 golfers each member can still pick (one-and-done removes used picks). Avg rank of their 10 best remaining options shown alongside.</p>
      <div class="mini-list" style="margin-top:14px;">
        ${remainingPool.map((m, i) => `
          <div class="stat-row">
            <span class="rank-num ${i === 0 ? "gold" : ""}">${i + 1}</span>
            <div class="row-main">
              <span class="row-title">${escapeHTML(m.name)}</span>
              <span class="row-subtitle">Avg rank of top-10 unused: #${m.avgTop10.toFixed(1)}</span>
            </div>
            <span class="stat-value">${m.top50Left}</span>
          </div>
        `).join("")}
      </div>
    </div>
  `;
}

function switchScreen(screen) {
  qsa(".screen").forEach((panel) => panel.classList.toggle("active", panel.id === `screen-${screen}`));
  qsa(".nav-item").forEach((button) => button.classList.toggle("active", button.dataset.screen === screen));
  window.scrollTo({ top: 0, behavior: "smooth" });
}

qsa('.nav-item').forEach(btn=>btn.onclick=()=>switchScreen(btn.dataset.screen));
qsa('[data-history-view]').forEach(btn=>btn.onclick=()=>{
 state.historyView=btn.dataset.historyView;
 qsa('[data-history-view]').forEach(item=>item.classList.toggle('active',item===btn));
 renderHistory();
});
Promise.all([fetchSheetData(),fetchGolfers(),fetchOWGR()]).then(()=>{
 renderBoard();renderHistory();renderStats();$('loadingState').classList.add('hidden');
}).catch(()=>{$('loadingState').textContent='Archive could not load.'});
