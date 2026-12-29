/* Greenland Mining in the News */
(function () {
  "use strict";
  const { esc, safeUrl, fmt, timeAgo, getJSON } = window.GM;

  const TOPICS = [
    { id: "all", label: "All stories" },
    { id: "rare-earths", label: "Rare earths", re: /rare.earths?|\bree\b|neodymium|dysprosium|terbium|tanbreez|kvanefjeld|sarfartoq|magnet/i },
    { id: "critical-minerals", label: "Critical minerals", re: /critical.(raw.)?(minerals?|materials?|metals?)|graphite|molybdenum|titanium|germanium|gallium|zinc|nickel|lithium|supply.chain|battery/i },
    { id: "gold-precious", label: "Gold, PGMs & gems", re: /\bgold\b|nalunaq|palladium|platinum|\bpgm\b|silver|ruby|rubies|gem/i },
    { id: "uranium", label: "Uranium", re: /uranium|nuclear|radioactive/i },
    { id: "geopolitics", label: "Geopolitics", re: /trump|united states|\bu\.s\.|washington|china|chinese|denmark|danish|\beu\b|european union|europe|\bnato\b|security|annex|\bdeals?\b|agreement|white house/i },
    { id: "policy", label: "Licences & policy", re: /licen[cs]e|permit|approv|government|minister|parliament|\blaws?\b|\bban(s|ned|ning)?\b|arbitration|\bcourt|regulat|royalt|election/i },
    { id: "companies", label: "Companies & markets", re: /amaroq|critical metals|energy transition minerals|greenland resources|greenland mines|greenroc|80 mile|lumina|shares|stock|investor|financing|funding|acquisition|acquire|offtake|feasibility|drilling|results|resource estimate/i },
    { id: "environment", label: "Environment & communities", re: /environment|climate|\bice\b|melting|communit|indigenous|inuit|protest|pollution|consultation|hearing/i }
  ];
  const PROJECTS = {
    tanbreez: { name: "Tanbreez", re: /tanbreez|kringlerne|killavaat/i },
    kvanefjeld: { name: "Kvanefjeld", re: /kvanefjeld|kuannersuit|energy transition minerals/i },
    nalunaq: { name: "Nalunaq", re: /nalunaq|amaroq/i },
    "black-angel": { name: "Black Angel", re: /black angel|maarmorilik/i },
    malmbjerg: { name: "Malmbjerg", re: /malmbjerg|greenland resources/i },
    amitsoq: { name: "Amitsoq", re: /amitsoq|greenroc/i },
    skaergaard: { name: "Skaergaard", re: /skaergaard|sk\u00e6rg\u00e5rd/i },
    sarfartoq: { name: "Sarfartoq", re: /sarfartoq/i },
    dundas: { name: "Dundas", re: /dundas|80 mile/i },
    disko: { name: "Disko–Nuussuaq", re: /disko|nuussuaq/i },
    "white-mountain": { name: "White Mountain", re: /white mountain|qaqortorsuaq|lumina sustainable/i },
    "gam-anorthosite": { name: "Fiskenaesset anorthosite", re: /greenland anorthosite mining|anortech/i },
    citronen: { name: "Citronen", re: /citronen|ironbark/i },
    aappaluttoq: { name: "Aappaluttoq ruby", re: /aappaluttoq|greenland ruby/i },
    isua: { name: "Isua", re: /\bisua\b/i }
  };
  const TOPIC_LABEL = Object.fromEntries(TOPICS.map(t => [t.id, t.label]));
  const RELEVANT_MINING = /min(e|es|ing|er|ers|eral|erals)\b|rare.earths?|critical.(raw.)?(minerals?|materials?)|uranium|graphite|\bgold\b|zinc|molybdenum|titanium|ilmenite|nickel|copper|ruby|anorthosite|deposit|exploration|metals?\b|platinum|palladium|germanium|gallium|natural resources/i;

  const state = { all: [], topic: "all", project: null, q: "", range: 365, sort: "new", shown: 24, liveCount: 0 };

  function classify(a) {
    const t = a.title + " " + (a.desc || "");
    if (!a.topics || !a.topics.length) a.topics = TOPICS.filter(x => x.re && x.re.test(t)).map(x => x.id);
    if (!a.topics.length) a.topics = ["general"];
    if (!a.projects) a.projects = Object.keys(PROJECTS).filter(k => PROJECTS[k].re.test(t));
    a._d = new Date(a.date);
    return a;
  }
  function relevant(a) {
    const t = a.title;
    if (Object.values(PROJECTS).some(p => p.re.test(t))) return true;
    return /greenland|gr\u00f8nland/i.test(t) && RELEVANT_MINING.test(t);
  }
  function normKey(t) { return t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 90); }
  function cleanTitle(t) {
    return String(t || "").replace(/\s+/g, " ").replace(/\b([A-Z]) \. ([A-Z]) \./g, "$1.$2.").replace(/\s+([,.:;!?%)\]])/g, "$1").replace(/([(\[$])\s+/g, "$1").replace(/(\d), (\d{3})\b/g, "$1,$2").replace(/\s+'\s*s\b/g, "'s").trim();
  }

  function merge(list, live) {
    const byUrl = new Map(state.all.map(a => [a.url, a])), byTitle = new Map(state.all.map(a => [normKey(a.title), a]));
    let added = 0;
    list.forEach(a => {
      if (!a.url || !a.title || !/^https?:/.test(a.url)) return;
      a.title = cleanTitle(a.title);
      if (byUrl.has(a.url) || byTitle.has(normKey(a.title))) return;
      classify(a);
      if (live) a.live = true;
      state.all.push(a); byUrl.set(a.url, a); byTitle.set(normKey(a.title), a); added++;
    });
    state.all.sort((x, y) => y._d - x._d);
    return added;
  }

  /* ---------- filtering + rendering ---------- */
  function filtered() {
    const now = Date.now(), q = state.q.toLowerCase();
    let out = state.all.filter(a => {
      if (state.range && (now - a._d) / 864e5 > state.range) return false;
      if (state.topic !== "all" && !a.topics.includes(state.topic)) return false;
      if (state.project && !a.projects.includes(state.project)) return false;
      if (q && !(a.title + " " + a.source).toLowerCase().includes(q)) return false;
      return true;
    });
    if (state.sort === "key") out = out.slice().sort((a, b) => (b.key ? 1 : 0) - (a.key ? 1 : 0) || b._d - a._d);
    return out;
  }

  /* A publisher's picture joins its story once it has loaded. Stories without one are text only. */
  const MIN_PHOTO = 120;   // px: anything smaller is a tracking pixel or an icon
  function addPhoto(box, a, cls) {
    if (!/^https:\/\//.test(a.image || "")) return;
    const img = new Image();
    img.alt = ""; img.referrerPolicy = "no-referrer";
    img.onload = () => {
      if (img.naturalWidth < MIN_PHOTO || img.naturalHeight < MIN_PHOTO / 2) return;
      const pic = document.createElement("div");
      pic.className = cls; pic.append(img);
      if (cls === "img") box.prepend(pic); else box.append(pic);
      box.classList.add("has-img");
    };
    img.src = a.image;
  }
  function tagsHtml(a) {
    const t = a.topics.filter(x => TOPIC_LABEL[x]).slice(0, 2).map(x => `<button type="button" class="tag" data-topic="${x}">${esc(TOPIC_LABEL[x])}</button>`);
    const p = a.projects.slice(0, 2).map(k => `<a class="tag" href="index.html#project=${encodeURIComponent(k)}" title="Open ${esc(PROJECTS[k] ? PROJECTS[k].name : k)} on the map">${esc(PROJECTS[k] ? PROJECTS[k].name : k)} on the map</a>`);
    return t.concat(p).join("");
  }
  function metaHtml(a) {
    return `<div class="meta">${a.live ? '<span class="badge-live">New</span>' : ""}${a.key ? '<span class="key">Key story</span>' : ""}<span class="src">${esc(a.source)}</span><time datetime="${esc(a.date)}" title="${esc(a._d.toLocaleString())}">${esc(timeAgo(a._d))}</time>${a.also && a.also.length ? `<span title="${esc(a.also.join(", "))}">+${a.also.length} more outlets</span>` : ""}</div>`;
  }

  function noteHtml(a) {
    return a.note ? `<p class="news-note"><b>Our note:</b> ${esc(a.note.text)} <a href="${esc(a.note.link)}">${esc(a.note.label)}</a></p>` : "";
  }

  function render() {
    const list = filtered();
    const lead = document.getElementById("lead"), grid = document.getElementById("grid");
    if (!list.length) {
      lead.innerHTML = "";
      grid.innerHTML = `<div class="empty" >${state.all.length ? "No headlines match these filters. Try a longer time range or a different topic." : "The headlines could not be loaded. Please refresh the page."}</div>`;
      document.getElementById("result-line").textContent = "";
      document.getElementById("more").hidden = true;
      return;
    }
    const leadA = list[0];
    lead.innerHTML = `<article class="lead-inner"><div class="body">
      <h2><a href="${esc(safeUrl(leadA.url))}" target="_blank" rel="noopener">${esc(leadA.title)}</a></h2>${metaHtml(leadA)}${noteHtml(leadA)}<div class="tags">${tagsHtml(leadA)}</div></div></article>`;
    const rest = list.slice(1);
    grid.innerHTML = rest.slice(0, state.shown).map(a => `<article class="ncard"><div class="nbody">${metaHtml(a)}<h3><a href="${esc(safeUrl(a.url))}" target="_blank" rel="noopener">${esc(a.title)}</a></h3>${noteHtml(a)}<div class="tags">${tagsHtml(a)}</div></div></article>`).join("");
    document.getElementById("result-line").textContent = `${fmt(list.length)} headline${list.length === 1 ? "" : "s"}${state.project ? " mentioning " + PROJECTS[state.project].name : ""}${state.topic !== "all" ? " in " + TOPIC_LABEL[state.topic] : ""}`;
    document.getElementById("more").hidden = rest.length <= state.shown;
    // each pass gets a new inner box, so a slow picture from an earlier pass can't join the wrong story
    addPhoto(lead.firstElementChild, leadA, "img");
    rest.slice(0, state.shown).forEach((a, i) => addPhoto(grid.children[i], a, "thumb"));
  }

  function renderTopics() {
    const now = Date.now();
    const inRange = state.all.filter(a => !state.range || (now - a._d) / 864e5 <= state.range);
    document.getElementById("topics").innerHTML = TOPICS.map(t => {
      const n = t.id === "all" ? inRange.length : inRange.filter(a => a.topics.includes(t.id)).length;
      return `<button type="button" class="chip" data-t="${t.id}" aria-pressed="${state.topic === t.id}">${esc(t.label)} <span class="count">${fmt(n)}</span></button>`;
    }).join("") + (state.project ? `<button type="button" class="chip" data-clear-project aria-pressed="true">${esc(PROJECTS[state.project].name)}, clear</button>` : "");
  }

  function renderSide() {
    // monthly coverage, last 12 months
    const months = [];
    const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0);
    for (let i = 11; i >= 0; i--) { const m = new Date(d); m.setMonth(d.getMonth() - i); months.push(m); }
    const counts = months.map((m, i) => { const end = i < 11 ? months[i + 1] : new Date(8.64e15); return state.all.filter(a => a._d >= m && a._d < end).length; });
    const max = Math.max(1, ...counts);
    document.getElementById("spark").innerHTML = counts.map((c, i) => `<div class="b" style="height:${(c / max * 100).toFixed(1)}%" title="${months[i].toLocaleDateString("en-GB", { month: "long", year: "numeric" })}: ${c} headline${c === 1 ? "" : "s"}"></div>`).join("");
      const ax = document.querySelector(".spark-axis") || document.createElement("div");
    ax.className = "spark-axis";
    ax.innerHTML = `<span>${months[0].toLocaleDateString("en-GB", { month: "short", year: "2-digit" })}</span><span>${months[11].toLocaleDateString("en-GB", { month: "short", year: "2-digit" })}</span>`;
    document.getElementById("spark").after(ax);
    document.getElementById("spark-note").textContent = "Headlines in the archive per month. The archive grows with every automatic update.";
    const pc = Object.keys(PROJECTS).map(k => ({ k, n: state.all.filter(a => a.projects.includes(k)).length })).filter(x => x.n).sort((a, b) => b.n - a.n).slice(0, 10);
    document.getElementById("proj-mentions").innerHTML = pc.length ? pc.map(x => `<div class="pm"><button type="button" data-p="${x.k}">${esc(PROJECTS[x.k].name)}</button><span class="n">${x.n}</span><a href="index.html#project=${encodeURIComponent(x.k)}">Map</a></div>`).join("") : `<span class="muted small">No project mentions yet.</span>`;
  }

  async function renderMilestones() {
    try {
      const tl = await getJSON("data/timeline.json");
      const recent = tl.filter(t => t.sort >= 2019).sort((a, b) => b.sort - a.sort).slice(0, 5);
      document.getElementById("milestones").innerHTML = recent.map(t => `<li><b>${esc(t.year)}. ${esc(t.title)}</b>${esc(t.text)}</li>`).join("");
    } catch (e) { /* optional */ }
  }

  function heroMeta(updated) {
    const srcs = new Set(state.all.map(a => a.source)).size;
    const newest = state.all[0];
    document.getElementById("hero-meta").innerHTML =
      `<span><b>${fmt(state.all.length)}</b> headlines from <b>${fmt(srcs)}</b> outlets</span>` +
      (updated ? `<span>Archive updated <b>${esc(timeAgo(new Date(updated)))}</b></span>` : "") +
      (newest ? `<span>Latest story <b>${esc(timeAgo(newest._d))}</b></span>` : "") +
      (state.liveCount ? `<span class="fresh">${state.liveCount} new since the last update</span>` : "");
  }

  /* ---------- live check (GDELT, from the visitor's browser) ---------- */
  async function liveCheck(updated) {
    const q = 'greenland (mining OR minerals OR "rare earth" OR "rare earths" OR uranium OR graphite OR gold OR "critical minerals") sourcelang:english';
    const url = "https://api.gdeltproject.org/api/v2/doc/doc?" + new URLSearchParams({ query: q, mode: "artlist", format: "json", maxrecords: "75", sort: "datedesc", timespan: "7d" });
    try {
      const ctl = new AbortController(); setTimeout(() => ctl.abort(), 12000);
      const r = await fetch(url, { signal: ctl.signal });
      const text = await r.text();
      if (!text.trim().startsWith("{")) return;
      const data = JSON.parse(text);
      const items = (data.articles || []).map(a => {
        const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(a.seendate || "");
        return m ? { title: cleanTitle(a.title), url: a.url, source: a.domain, image: a.socialimage || "", date: `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z` } : null;
      }).filter(a => a && relevant(a));
      const added = merge(items, true);
      if (added) { state.liveCount = added; renderAll(updated); }
    } catch (e) { /* offline or rate-limited: archive still shows */ }
  }

  function renderAll(updated) { renderTopics(); render(); renderSide(); heroMeta(updated); }

  /* ---------- events ---------- */
  document.getElementById("topics").addEventListener("click", e => {
    const b = e.target.closest("[data-t]");
    if (b) { state.topic = b.dataset.t; state.shown = 24; renderTopics(); render(); return; }
    if (e.target.closest("[data-clear-project]")) { state.project = null; renderTopics(); render(); }
  });
  document.getElementById("grid").addEventListener("click", e => { const b = e.target.closest("[data-topic]"); if (b) { state.topic = b.dataset.topic; renderTopics(); render(); window.scrollTo({ top: document.querySelector(".toolbar").offsetTop - 90, behavior: "smooth" }); } });
  document.getElementById("lead").addEventListener("click", e => { const b = e.target.closest("[data-topic]"); if (b) { state.topic = b.dataset.topic; renderTopics(); render(); } });
  document.getElementById("proj-mentions").addEventListener("click", e => { const b = e.target.closest("[data-p]"); if (b) { state.project = b.dataset.p; state.range = 0; document.getElementById("range").value = "0"; renderTopics(); render(); window.scrollTo({ top: document.querySelector(".toolbar").offsetTop - 90, behavior: "smooth" }); } });
  let qt;
  document.getElementById("q").addEventListener("input", e => { clearTimeout(qt); qt = setTimeout(() => { state.q = e.target.value.trim(); state.shown = 24; render(); }, 150); });
  document.getElementById("range").addEventListener("change", e => { state.range = Number(e.target.value); state.shown = 24; renderTopics(); render(); });
  document.getElementById("sort").addEventListener("change", e => { state.sort = e.target.value; render(); });
  document.getElementById("more").addEventListener("click", () => { state.shown += 24; render(); });

  const params = new URLSearchParams(location.search);
  if (params.get("project") && PROJECTS[params.get("project")]) { state.project = params.get("project"); state.range = 0; document.getElementById("range").value = "0"; }
  if (params.get("topic") && TOPIC_LABEL[params.get("topic")]) state.topic = params.get("topic");

  /* ---------- boot ---------- */
  document.getElementById("grid").innerHTML = '<div class="skeleton"></div>';
  renderMilestones();
  // without the place data the maps are simply left unmarked
  getJSON("data/news.json").then(d => {
    merge(d.articles || [], false);
    if (state.all.length && (Date.now() - state.all[0]._d) / 864e5 > 30 && state.range < 90) state.range = 365;
    renderAll(d.updated);
    liveCheck(d.updated);
  }).catch(() => {
    renderAll(null);
    liveCheck(null);
  });
})();
