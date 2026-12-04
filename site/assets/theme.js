// The reader's theme: Auto (the device's setting), Light or Dark, remembered in this browser.
// Loaded in <head> so the chosen theme applies before the page paints; the header's button
// (#theme) cycles through the three.
(function () {
  const KEY = "family-history-theme";
  const ORDER = ["auto", "light", "dark"];
  const LABEL = { auto: "Theme: auto", light: "Theme: light", dark: "Theme: dark" };
  const read = () => {
    try {
      const v = localStorage.getItem(KEY);
      return ORDER.includes(v) ? v : "auto";
    } catch {
      return "auto";
    }
  };
  const apply = (mode) => {
    if (mode === "auto") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.dataset.theme = mode;
  };
  apply(read());
  document.addEventListener("DOMContentLoaded", () => {
    const button = document.getElementById("theme");
    if (!button) return;
    const show = (mode) => {
      button.textContent = LABEL[mode];
      button.setAttribute("aria-label", LABEL[mode] + ". Change theme");
    };
    show(read());
    button.addEventListener("click", () => {
      const next = ORDER[(ORDER.indexOf(read()) + 1) % ORDER.length];
      try {
        localStorage.setItem(KEY, next);
      } catch {
        // Private windows can refuse storage; the choice then lasts for this page only.
      }
      apply(next);
      show(next);
    });
  });
})();
