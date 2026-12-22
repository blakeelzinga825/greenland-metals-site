/* Contact page: sends the form without leaving the page. Without JavaScript the form still posts normally. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const form = $("contact-form"), send = $("c-send"), status = $("c-status"), done = $("c-done"), title = $("form-title");

  function pickTopic(key) {
    const opt = [...$("c-topic").options].find(o => o.dataset.key === key);
    if (opt) opt.selected = true;
  }
  pickTopic(new URLSearchParams(location.search).get("topic"));

  document.querySelectorAll("[data-topic]").forEach(a => a.addEventListener("click", (e) => {
    e.preventDefault();
    showForm();
    pickTopic(a.dataset.topic);
    form.scrollIntoView({ block: "start" });
    $("c-name").focus({ preventScroll: true });
  }));

  function showForm() { done.hidden = true; form.hidden = false; title.hidden = false; }
  function showError(msg) { status.textContent = msg; status.hidden = false; }

  $("c-again").addEventListener("click", () => { showForm(); $("c-name").focus(); });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    status.hidden = true;
    send.disabled = true;
    send.textContent = "Sending…";
    try {
      const r = await fetch(form.action, { method: "POST", body: new FormData(form), headers: { Accept: "application/json" } });
      if (!r.ok) throw new Error("HTTP " + r.status);
      form.reset();
      form.hidden = title.hidden = true;
      done.hidden = false;
      done.focus();
    } catch (err) {
      showError("Your message could not be sent. Please try again in a few minutes, or get in touch on LinkedIn. Nothing you typed has been lost.");
    } finally {
      send.disabled = false;
      send.textContent = "Send message";
    }
  });
})();
