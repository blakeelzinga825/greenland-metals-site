/* Greenland Metals: licence and project tracker (tracker.html) */
(function () {
  "use strict";
  const { STATUS, mineSvg, projectUrl, companyUrl, esc, fmt, getJSON } = window.GM;
  const DATA = "data/";
  const $ = id => document.getElementById(id);
  const fmtDate = d => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  const longDate = d => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const plural = (n, w) => `${fmt(n)} ${w}${n === 1 ? "" : "s"}`;
  const km2 = a => Number(a) ? `${Number(a) < 10 ? Number(a) : fmt(Math.round(a))} km²` : "";
  const mapUrl = codes => "index.html#licence=" + encodeURIComponent(codes.join("|"));
  const code = (c, onMap) => !c ? "No number yet" : onMap ? `<a href="${mapUrl([c])}" title="Show on the map">${esc(c)}</a>` : esc(c);

  const OUTCOME = {
    open:     { label: "Active, no new date yet",   color: "#7fa3ae" },
    passed:   { label: "Date passed, still active", color: "#d9b45a" },
    extended: { label: "Extended",                  color: "#3f7f5f" },
    expired:  { label: "Listed as expired",         color: "#a34a3a" },
    delisted: { label: "Off the active list",       color: "#a8a18a" }
  };
  const CHANGE = {
    granted:   { label: "Granted",             group: "new",    color: "#7fa3ae" },
    applied:   { label: "Application",         group: "new",    color: "#7fa3ae" },
    extended:  { label: "Extended",            group: "ext",    color: "#3f7f5f" },
    expired:   { label: "Listed as expired",   group: "end",    color: "#a34a3a" },
    delisted:  { label: "Off the active list", group: "end",    color: "#a8a18a" },
    "application-closed": { label: "Application gone", group: "end", color: "#a8a18a" },
    relisted:  { label: "Active again",        group: "other",  color: "#7fa3ae" },
    holder:    { label: "New holder",          group: "holder", color: "#7c6bb0" },
    shortened: { label: "Earlier end date",    group: "other",  color: "#d9b45a" },
    area:      { label: "Area changed",        group: "other",  color: "#d9b45a" }
  };
  const pill = o => `<span class="tr-pill" style="--s:${o.color}"><i></i>${esc(o.label)}</span>`;

  function start(tracker, lic, projects, companies) {
    const current = lic.features.map(f => f.properties);
    const byCode = new Map(current.filter(p => p.code).map(p => [p.code, p]));
    const checked = tracker.checked;

    /* the holder as the register writes it, linked to our company profile when we have one */
    function holder(owner, licCode) {
      if (!owner) return "Applicant not named";
      const c = companies.find(x => x.owners.includes(owner) || (x.codes || []).includes(licCode));
      if (!c) return esc(owner);
      const same = owner.toLowerCase().startsWith(c.name.toLowerCase());
      return `<a href="${companyUrl(c.id)}">${esc(owner)}</a>${same ? "" : `<small>${esc(c.name)}</small>`}`;
    }

    const count = k => current.filter(p => p.kind === k).length;
    $("tr-checked").textContent = `Register last checked ${longDate(checked)}: ${plural(count("exploitation"), "mining licence")}, ${plural(count("exploration"), "exploration licence")}, ${plural(count("small-scale"), "small-scale licence")} and ${plural(count("application"), "pending application")}.`;

    /* ---------------- ending soon ---------------- */
    const outcome = w => w.outcome === "listed" ? (w.end < checked ? "passed" : "open") : w.outcome;
    const ends = [...new Set(tracker.watch.map(w => w.end))].sort();
    $("tr-watch").innerHTML = ends.map(end => {
      const list = tracker.watch.filter(w => w.end === end).sort((a, b) => Number(b.area) - Number(a.area));
      const tally = Object.keys(OUTCOME).map(k => [k, list.filter(w => outcome(w) === k).length]).filter(x => x[1]);
      const area = Math.round(list.reduce((s, w) => s + Number(w.area || 0), 0));
      const over = end < checked;
      const onMap = list.map(w => w.code).filter(c => byCode.has(c));
      return `<section>
        <h2>${over ? "Due to end" : "Ending"} ${longDate(end)}</h2>
        <p class="tr-intro">${plural(list.length, "licence")} covering ${fmt(area)} km² ${over || tally.some(([k]) => k !== "open") ? "had" : list.length === 1 ? "has" : "have"} this end date in the register. An end date doesn't mean a licence is lost: many can be extended.</p>
        <div class="tr-bar" aria-hidden="true">${tally.map(([k, n]) => `<span style="flex:${n};background:${OUTCOME[k].color}"></span>`).join("")}</div>
        <ul class="tr-key">${tally.map(([k, n]) => `<li style="--s:${OUTCOME[k].color}"><b>${n}</b> ${esc(OUTCOME[k].label)}</li>`).join("")}</ul>
        <table class="tr-table"><thead><tr><th>Licence</th><th>Holder</th><th class="num">Area</th><th>In the register now</th></tr></thead><tbody>${list.map(w => {
          const p = projects.filter(x => (x.licenceCodes || []).includes(w.code));
          const k = outcome(w), o = OUTCOME[k];
          return `<tr><td class="tr-code">${code(w.code, byCode.has(w.code))}${p.map(x => `<small><a href="${esc(projectUrl(x))}">${esc(x.name)}</a></small>`).join("")}</td><td>${holder(w.owner, w.code)}</td><td class="num">${km2(w.area)}</td><td>${pill(k === "extended" ? { ...o, label: "Extended to " + fmtDate(w.newEnd) } : o)}</td></tr>`;
        }).join("")}</tbody></table>
        ${onMap.length ? `<a class="btn small" href="${mapUrl(onMap)}">See ${onMap.length === 1 ? "it" : "all " + onMap.length} on the map</a>` : ""}
      </section>`;
    }).join("");

    /* ---------------- what changed ---------------- */
    const yearAgo = (Number(checked.slice(0, 4)) - 1) + checked.slice(4);
    /* licences and applications the register itself dates within the past year */
    const dated = current.map(p => p.kind === "application"
      ? { change: "applied", date: p.applied, code: p.code, kind: p.kind, owner: p.owner, area: p.area }
      : { change: "granted", date: p.granted, code: p.code, kind: p.kind, owner: p.owner, area: p.area, end: p.expires }).filter(c => c.date > yearAgo);
    const have = new Set(dated.map(c => c.change + c.code));
    const events = tracker.changes.filter(c => !((c.change === "granted" || c.change === "applied") && have.has(c.change + c.code)))
      .concat(dated).sort((a, b) => b.date.localeCompare(a.date));

    function detail(c) {
      switch (c.change) {
        case "extended": case "shortened": return `End date moved from ${fmtDate(c.from)} to ${fmtDate(c.to)}`;
        case "holder": return `Previously ${esc(c.from)}`;
        case "area": return `${km2(c.from)} before, ${km2(c.to)} now`;
        case "granted": return [c.kind === "exploitation" ? "Mining licence" : c.kind === "small-scale" ? "Small-scale licence" : "Exploration licence", km2(c.area), c.end && "to " + fmtDate(c.end)].filter(Boolean).join(", ");
        case "applied": return ["Pending application", km2(c.area)].filter(Boolean).join(", ");
        default: return [km2(c.area), c.end && "end date was " + fmtDate(c.end)].filter(Boolean).join(", ");
      }
    }
    const extended = tracker.changes.some(c => c.change === "extended" || c.change === "expired" || c.change === "holder");
    $("tr-since").textContent = `Daily checks began ${longDate(tracker.since)}. ${extended ? "" : "No extensions, expiries or new holders have appeared since. "}Grants and applications go back 12 months, using the register's own dates.`;
    const GROUPS = [["all", "All"], ["new", "New"], ["ext", "Extended"], ["end", "Ended"], ["holder", "New holder"], ["other", "Other"]];
    const MAX = 8;
    let group = "all", all = false;
    const chips = (list, on, n) => list.map(([k, l]) => `<button type="button" class="chip" data-f="${k}" aria-pressed="${k === on}">${esc(l)} <span class="count">${n(k)}</span></button>`).join("");
    const inGroup = k => events.filter(c => k === "all" || CHANGE[c.change].group === k);
    function renderChanges() {
      $("tr-change-filters").innerHTML = chips(GROUPS.filter(([k]) => k === "all" || inGroup(k).length || k === "ext" || k === "end"), group, k => inGroup(k).length);
      const list = inGroup(group);
      $("tr-changes").innerHTML = list.slice(0, all ? list.length : MAX).map(c => `<li>
        <time datetime="${esc(c.date)}">${fmtDate(c.date)}</time>${pill(CHANGE[c.change])}
        <div><b>${code(c.code, byCode.has(c.code))}</b> <span class="tr-who">${holder(c.owner, c.code)}</span><div class="tr-detail">${detail(c)}</div></div></li>`).join("")
        + (!list.length ? `<li class="tr-empty">Nothing yet.</li>` : "")
        + (!all && list.length > MAX ? `<li class="tr-more"><button type="button" class="btn small" id="tr-all">Show ${list.length - MAX} more</button></li>` : "");
    }
    $("tr-change-filters").addEventListener("click", e => { const b = e.target.closest("[data-f]"); if (b) { group = b.dataset.f; all = false; renderChanges(); $("tr-change-filters").querySelector(`[data-f="${group}"]`).focus(); } });
    $("tr-changes").addEventListener("click", e => {
      if (e.target.id !== "tr-all") return;
      all = true; renderChanges();
      const next = $("tr-changes").children[MAX].querySelector("a"); if (next) next.focus();
    });
    renderChanges();

    /* ---------------- projects ---------------- */
    const stages = Object.keys(STATUS).filter(k => k !== "historic");
    const live = projects.filter(p => stages.includes(p.status)).sort((a, b) => stages.indexOf(a.status) - stages.indexOf(b.status));
    let stage = "all";
    function renderProjects() {
      $("tr-stage-filters").innerHTML = chips([["all", "All"]].concat(stages.map(k => [k, STATUS[k].label])), stage, k => k === "all" ? live.length : live.filter(p => p.status === k).length);
      $("tr-projects").innerHTML = `<table class="tr-table tr-proj"><thead><tr><th>Project</th><th>Stage</th><th>Licence holder</th><th>Licence</th><th>End date</th></tr></thead><tbody>${live.filter(p => stage === "all" || p.status === stage).map(p => {
        const codes = p.licenceCodes || [], L = codes.map(c => byCode.get(c)).filter(Boolean).sort((a, b) => a.expires.localeCompare(b.expires));
        const next = L[0], same = next ? L.filter(l => l.expires === next.expires).length : 0;
        return `<tr><td><a href="${esc(projectUrl(p))}">${esc(p.name)}</a><small>${esc(p.commodities.slice(0, 3).join(", "))}</small></td>
          <td><span class="tr-pill tr-stage">${mineSvg(p.status, 20)}${esc(STATUS[p.status].label)}</span></td>
          <td${next ? "" : ' class="tr-none"'}>${next ? holder(next.owner, next.code) : "–"}</td>
          <td${next ? "" : ' class="tr-why"'}>${!L.length ? (codes.length ? "Not on the active list" : esc(p.licence || "None linked")) : L.length === 1 ? code(next.code, true) : `<a href="${mapUrl(L.map(l => l.code))}">${L.length} licences</a>`}</td>
          <td${next ? "" : ' class="tr-none"'}>${next ? fmtDate(next.expires) + (L.length > 1 ? `<small>${same} of ${L.length}, others later</small>` : "") : "–"}</td></tr>`;
      }).join("")}</tbody></table>`;
    }
    $("tr-stage-filters").addEventListener("click", e => { const b = e.target.closest("[data-f]"); if (b) { stage = b.dataset.f; renderProjects(); $("tr-stage-filters").querySelector(`[data-f="${stage}"]`).focus(); } });
    renderProjects();
  }

  Promise.all(["licence-tracker.json", "licences.geojson", "projects.json", "companies.json"].map(f => getJSON(DATA + f)))
    .then(([t, l, p, c]) => start(t, l, p.projects, c.companies))
    .catch(err => { console.error(err); $("tr-checked").textContent = "Sorry, the licence data could not be loaded. Please refresh the page."; });
})();
