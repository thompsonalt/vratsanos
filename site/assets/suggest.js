// The site search: one index (search.json) of people, places and pages, used by the
// suggestions under every search box marked data-suggest and by the results page, so both find
// the same things. Matching is by search key (names.js), every typed word in the name.
// In a box, arrow keys move through the suggestions, Enter opens the highlighted one (or, with
// none highlighted, the results page), Escape closes the list.
(function () {
  const script = document.currentScript;
  const root = script ? script.dataset.root || "" : "";
  const KINDS = { p: "Person", l: "Place", g: "Page" };
  let index = null;
  const load = () =>
    (index ??= fetch(root + "search.json")
      .then((r) => r.json())
      .then((list) =>
        list.map((e) => [e, window.nameKey(e.n), e.k === "g" ? window.nameKey(e.s || "") : ""]),
      ));

  // Hits for a query: people with a page first, then by how early the match starts.
  function find(keyed, query) {
    const words = window.nameKey(query).split(" ").filter(Boolean);
    if (!words.length) return [];
    const rank = (e, key) =>
      (e.k === "p" && !e.u ? 1 : 0) * 2 + (key.startsWith(words[0]) || key.includes(" " + words[0]) ? 0 : 1);
    return keyed
      .filter(([, key, more]) => words.every((w) => key.includes(w) || more.includes(w)))
      .sort((a, b) => rank(a[0], a[1]) - rank(b[0], b[1]) || a[0].n.length - b[0].n.length || a[0].n.localeCompare(b[0].n))
      .map(([e]) => e);
  }
  window.siteSearch = (query) => load().then((keyed) => find(keyed, query));
  window.siteSearchRoot = root;

  function attach(input, n) {
    const list = document.createElement("ul");
    list.className = "suggest";
    list.id = `suggest-${n}`;
    list.setAttribute("role", "listbox");
    list.hidden = true;
    input.after(list);
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-controls", list.id);
    input.setAttribute("aria-expanded", "false");
    input.autocomplete = "off";
    input.form.classList.add("has-suggest");
    let active = -1;

    const close = () => {
      list.hidden = true;
      active = -1;
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
    };
    const highlight = (i) => {
      const items = list.querySelectorAll("a");
      items.forEach((a, j) => a.setAttribute("aria-selected", String(j === i)));
      active = i;
      if (items[i]) input.setAttribute("aria-activedescendant", items[i].id);
      else input.removeAttribute("aria-activedescendant");
    };
    const render = (keyed) => {
      list.replaceChildren();
      if (!input.value.trim()) return close();
      const hits = find(keyed, input.value);
      hits.slice(0, 8).forEach((e, i) => {
        const a = document.createElement("a");
        a.href = e.u ? root + e.u : `${root}search.html?q=${encodeURIComponent(e.n)}`;
        a.id = `${list.id}-${i}`;
        a.setAttribute("role", "option");
        const kind = document.createElement("span");
        kind.className = "suggest-kind";
        kind.textContent = KINDS[e.k];
        // The name, with years or the places around it underneath, wrapping inside the list.
        const main = document.createElement("span");
        main.className = "suggest-main";
        main.append(e.n);
        if (e.s && e.k !== "g") {
          const s = document.createElement("span");
          s.className = "suggest-detail";
          s.textContent = e.s;
          main.append(s);
        }
        a.append(kind, main);
        const li = document.createElement("li");
        li.append(a);
        list.append(li);
      });
      const more = document.createElement("li");
      more.className = "suggest-more";
      more.textContent = hits.length
        ? hits.length > 8
          ? `${hits.length - 8} more: press Enter for all`
          : "Press Enter for the results page"
        : "Nothing by that name";
      list.append(more);
      list.hidden = false;
      input.setAttribute("aria-expanded", "true");
      highlight(-1);
    };

    // Keep focus in the box while a suggestion is pressed, so the tap reaches the link.
    list.addEventListener("mousedown", (e) => e.preventDefault());
    input.addEventListener("focus", load, { once: true });
    input.addEventListener("input", () => load().then(render));
    input.addEventListener("keydown", (e) => {
      const items = list.querySelectorAll("a");
      if (e.key === "ArrowDown" && items.length) {
        e.preventDefault();
        if (list.hidden) list.hidden = false;
        highlight((active + 1) % items.length);
      } else if (e.key === "ArrowUp" && items.length) {
        e.preventDefault();
        highlight(active <= 0 ? items.length - 1 : active - 1);
      } else if (e.key === "Enter" && active >= 0 && items[active]) {
        e.preventDefault();
        location.href = items[active].href;
      } else if (e.key === "Escape") {
        close();
      }
    });
    // Close when focus leaves the box and its list (a click on a suggestion lands first).
    input.form.addEventListener("focusout", (e) => {
      if (!input.form.contains(e.relatedTarget)) close();
    });
  }

  // The header runs this before the page body exists, so wait for search boxes further down.
  const start = () => document.querySelectorAll("input[data-suggest]").forEach(attach);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
