// The Places page: a filter that opens every place whose name matches, and opens the place a
// link points at (places.html#pl-...), with the places around it.
(function () {
  const input = document.getElementById("place-filter");
  const count = document.getElementById("place-count");
  const places = [...document.querySelectorAll("details.place")];
  const key = (t) => (window.nameKey ? window.nameKey(t) : t.toLowerCase());
  const named = places.map((d) => [d, key(d.querySelector(".place-name").textContent)]);

  function openTo(el) {
    for (let d = el; d; d = d.parentElement.closest("details.place")) d.open = true;
  }
  function fromHash() {
    const target = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (target) {
      openTo(target);
      target.scrollIntoView();
    }
  }
  window.addEventListener("hashchange", fromHash);
  fromHash();

  if (!input) return;
  input.addEventListener("input", () => {
    const words = key(input.value).split(" ").filter(Boolean);
    if (!words.length) {
      places.forEach((d) => {
        d.hidden = false;
        d.open = false;
      });
      count.hidden = true;
      return;
    }
    const hits = named.filter(([, k]) => words.every((w) => k.includes(w))).map(([d]) => d);
    const keep = new Set();
    for (const d of hits) {
      for (let a = d; a; a = a.parentElement.closest("details.place")) keep.add(a);
      d.querySelectorAll("details.place").forEach((c) => keep.add(c));
    }
    places.forEach((d) => {
      d.hidden = !keep.has(d);
      d.open = keep.has(d) && !hits.includes(d) ? true : hits.includes(d);
    });
    count.textContent = hits.length ? `${hits.length} place${hits.length === 1 ? "" : "s"}` : "No place by that name";
    count.hidden = false;
  });
})();
