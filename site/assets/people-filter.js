// The filter box on people/index.html. Matches every typed word against each entry by its
// search key (names.js), so other spellings of a name match too; "?q=name" from the site's
// search box fills it in, and a single match opens that person's page.
(function () {
  const input = document.getElementById("filter");
  const count = document.getElementById("filter-count");
  const letters = document.querySelector("main p.toc");
  const norm = window.nameKey;
  const items = [...document.querySelectorAll("main ul li")].map((li) => [li, norm(li.textContent)]);
  const heads = [...document.querySelectorAll("main h2")];

  function run() {
    const words = norm(input.value).split(" ").filter(Boolean);
    let shown = [];
    for (const [li, text] of items) {
      const hit = words.every((w) => text.includes(w));
      li.hidden = !hit;
      if (hit) shown.push(li);
    }
    for (const h of heads) {
      const list = h.nextElementSibling;
      const empty = list && [...list.children].every((li) => li.hidden);
      h.hidden = empty;
      if (list) list.hidden = empty;
    }
    if (letters) letters.hidden = words.length > 0;
    count.hidden = words.length === 0;
    count.textContent = shown.length === 1 ? "1 person found" : shown.length + " people found";
    return shown;
  }

  input.addEventListener("input", run);
  const q = new URLSearchParams(location.search).get("q");
  if (q) {
    input.value = q;
    const shown = run();
    const link = shown.length === 1 && shown[0].querySelector("a");
    if (link) location.replace(link.href);
  }
})();
