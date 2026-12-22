/* Resource and reserve tables (resources.html), drawn from data/resources.json */
(function () {
  "use strict";
  const { GROUPS, shapeSvg, esc, safeUrl, fmt, getJSON, scrollToHash } = window.GM;
  const longDate = d => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const link = s => `<a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener">${esc(s.title)}</a>`;
  const num = n => n.toLocaleString("en-US", { maximumFractionDigits: 3 });
  /* tonnages are stored in millions of tonnes; small ones read better in tonnes */
  const tonnage = t => Array.isArray(t) ? `${num(t[0])} to ${num(t[1])} Mt` : t < 1 && String(t).length > 3 ? `${fmt(Math.round(t * 1e6))} t` : `${num(t)} Mt`;

  function estimate(e, table) {
    const name = e.page || e.project ? `<a href="${esc(e.page || "index.html#project=" + encodeURIComponent(e.project))}">${esc(e.name)}</a>` : esc(e.name);
    const holder = e.company ? `<a href="company.html?id=${encodeURIComponent(e.company)}">${esc(e.holder)}</a>` : esc(e.holder);
    const span = e.rows.length > 1 ? ` rowspan="${e.rows.length}"` : "";
    const rows = e.rows.map(([cls, t, grades, part], i) => `<tr>${i ? "" : `<th scope="rowgroup" class="rs-name"${span}>${name}<small>${holder}</small></th>`}
      <td class="rs-class">${part ? `${esc(part)}, ${esc(cls.toLowerCase())}` : esc(cls)}</td><td class="num rs-t">${esc(tonnage(t))}</td>${grades.map((g, k) => `<td class="num" data-label="${esc(table.cols[k])}">${esc(g) || "<span class=\"rs-none\">–</span>"}</td>`).join("")}
      ${i ? "" : `<td class="rs-basis"${span}>${esc(e.date)}<small>${esc(e.code)}</small></td>`}</tr>`).join("");
    const more = (e.more || []).map(link).join(", ");
    return `<tbody id="${esc(e.id)}">${rows}<tr class="rs-notes"><td colspan="${table.cols.length + 4}"><b>Cut-off:</b> ${esc(e.cutoff)}. <b>Source:</b> ${link(e.source)}${more ? `. Also: ${more}` : ""}.${e.note ? `<br>${esc(e.note)}` : ""}</td></tr></tbody>`;
  }

  function section(t) {
    const g = GROUPS[t.group];
    const text = /^(historic|reserve)$/.test(t.list);
    return `<div class="rs-table${text ? " rs-text" : ""}">${g ? `<h3 id="${esc(t.id)}">${shapeSvg(g.shape, g.color, 20)}${esc(t.title)}</h3>` : ""}
      <table class="data keep"${g ? ` aria-labelledby="${esc(t.id)}"` : ` aria-label="${esc(t.title)}"`} style="--n:${t.cols.length}"><thead><tr><th scope="col">Deposit</th><th scope="col">Class</th><th scope="col" class="num">Tonnage</th>${t.cols.map(c => `<th scope="col" class="num">${esc(c)}</th>`).join("")}<th scope="col" class="rs-basis">Estimated</th></tr></thead>${t.estimates.map(e => estimate(e, t)).join("")}</table>
      ${t.note ? `<p class="rs-foot">${esc(t.note)}</p>` : ""}</div>`;
  }

  const LISTS = { current: "Resource", reserve: "Reserve", stopped: "Resource, stopped project", historic: "No reporting code" };
  function csv(data) {
    const cell = v => /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
    const out = [["Type", "Commodity", "Deposit", "Part", "Class", "Tonnage (Mt)", "Grade", "Company", "Estimated", "Code", "Cut-off", "Note", "Source", "Checked by Greenland Metals"]];
    data.tables.forEach(t => t.estimates.forEach(e => e.rows.forEach(([cls, tons, grades, part]) => out.push([
      LISTS[t.list], t.group ? t.title : "", e.name, part || "", cls, Array.isArray(tons) ? tons.join(" to ") : tons,
      grades.map((g, k) => g && (t.group ? `${g} ${t.cols[k]}` : g)).filter(Boolean).join("; "),
      e.holder, e.date, e.code, e.cutoff, e.note, e.source.url, data.checked]))));
    return "\ufeff" + out.map(r => r.map(cell).join(",")).join("\r\n");
  }

  getJSON("data/resources.json").then(data => {
    document.getElementById("rs-checked").textContent = `Checked against the sources on ${longDate(data.checked)}. Mt means million tonnes.`;
    document.querySelectorAll("[data-list]").forEach(el => { el.innerHTML = data.tables.filter(t => t.list === el.dataset.list).map(section).join(""); });
    const btn = document.getElementById("rs-csv");
    btn.disabled = false;
    btn.addEventListener("click", () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([csv(data)], { type: "text/csv;charset=utf-8" }));
      a.download = `greenland-resources-${data.checked}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    scrollToHash();
  }).catch(e => {
    console.error(e);
    document.getElementById("rs-checked").textContent = "The table could not be loaded. Please try again later.";
  });
})();
