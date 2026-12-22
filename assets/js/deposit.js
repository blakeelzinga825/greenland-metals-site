/* Deposit profile pages: photos with their credits. <div data-photo="key in data/images.json" data-prefix="Figure 2."> */
(function () {
  "use strict";
  const { getJSON, photo } = window.GM;
  const slots = document.querySelectorAll("[data-photo]");
  if (slots.length) getJSON("data/images.json").then(images => slots.forEach(el => {
    el.innerHTML = photo(images, el.dataset.photo, "p-photo", el.dataset.prefix);
  })).catch(e => console.error(e));
})();
