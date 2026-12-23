/* Greenland Metals: marks short courses that have already taken place */
document.querySelectorAll("tr[data-ends]").forEach(row => {
  if (new Date(row.dataset.ends + "T23:59:59") < new Date()) {
    row.classList.add("over");
    row.querySelector(".when").append(" (finished)");
  }
});
