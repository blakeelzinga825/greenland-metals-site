/* Greenland Metals: filters on the company list, and long licence tables on company and project pages.
   The rows themselves are written into the pages by scripts/build_pages.py. */
(function () {
  "use strict";
  const { esc } = window.GM;
  const $ = id => document.getElementById(id);

  if ($("co-grid")) {
    const FILTERS = [["all", "All companies"], ["operating", "Producing"], ["development", "Mining licence"], ["advanced", "Exploring"], ["dormant", "Suspended"]];
    const rows = [...document.querySelectorAll("#co-grid tr[data-stage]")];
    let filter = "all", q = "";
    const render = () => {
      $("co-filters").innerHTML = FILTERS.map(([k, l]) => `<button type="button" class="chip" data-f="${k}" aria-pressed="${k === filter}">${esc(l)} <span class="count">${k === "all" ? rows.length : rows.filter(r => r.dataset.stage === k).length}</span></button>`).join("");
      rows.forEach(r => { r.hidden = !((filter === "all" || r.dataset.stage === filter) && r.dataset.text.includes(q)); });
      const none = rows.every(r => r.hidden);
      $("co-none").hidden = !none;
      $("co-table").hidden = none;
    };
    $("co-filters").addEventListener("click", e => { const b = e.target.closest("[data-f]"); if (b) { filter = b.dataset.f; render(); $("co-filters").querySelector(`[data-f="${filter}"]`).focus(); } });
    $("co-q").addEventListener("input", e => { q = e.target.value.trim().toLowerCase(); render(); });
    render();
  }

  const MAX = 6, more = document.querySelector("[data-all-lic]");
  const extra = [...document.querySelectorAll(".co-lic tbody tr")].slice(MAX);
  if (more && extra.length) {
    extra.forEach(r => { r.hidden = true; });
    more.textContent = `Show ${extra.length} more`;
    more.parentElement.hidden = false;
    more.addEventListener("click", () => { extra.forEach(r => { r.hidden = false; }); more.parentElement.remove(); });
  }
})();
