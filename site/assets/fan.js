// The home page fan: every known ancestor of the root person on a
// half-circle, father's side on the left. Generations 1-8 are wedges coloured by how the link to
// the child is proven; older generations continue outward as thin lines ("tendrils"). Each
// ancestor with a page links to it. Data: people/people.json (already privacy-filtered).
//
// Kept light: tendrils are one path per colour, the animation runs on a handful of groups, and a
// single pointer handler finds the ancestor under the cursor from its angle and radius.
(function () {
  const svg = document.getElementById("fan");
  if (!svg) return;
  const ROOT = svg.dataset.root;
  const RINGS = 8; // generations drawn as wedges
  const NS = "http://www.w3.org/2000/svg";
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const info = document.getElementById("fan-info");
  const words = { proven: "proven", supported: "supported", traditional: "family tradition", open: "not yet proven" };
  const LABELS = ["proven", "supported", "traditional", "open"];

  fetch("people/people.json")
    .then((r) => (r.ok ? r.json() : []))
    .then((list) => draw(new Map(list.map((p) => [p.id, p]))));

  function el(name, attrs, parent) {
    const node = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (parent) parent.appendChild(node);
    return node;
  }

  function draw(people) {
    if (!people.get(ROOT)) return;
    // One entry per Ahnentafel slot (a person reached by two paths appears twice).
    const slots = [];
    const bySlot = new Map();
    const stack = [[ROOT, 0, 0, null, new Set()]];
    while (stack.length) {
      const [id, gen, index, label, onPath] = stack.pop();
      const p = people.get(id);
      if (!p || onPath.has(id) || gen > 30) continue;
      const s = { p, gen, index, label: label || "open" };
      slots.push(s);
      bySlot.set(`${gen}:${index}`, s);
      const next = new Set(onPath).add(id);
      if (p.f) stack.push([p.f[0], gen + 1, index * 2, p.f[1], next]);
      if (p.m) stack.push([p.m[0], gen + 1, index * 2 + 1, p.m[1], next]);
    }

    const W = 1000, H = 520, cx = W / 2, cy = H - 10, R = 500;
    const r0 = 52, ringEnd = 330, step = (ringEnd - r0) / RINGS;
    const maxGen = Math.max(...slots.map((s) => s.gen));
    const tendrilStep = (R - ringEnd) / Math.max(1, maxGen - RINGS);
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    const angle = (gen, index, frac) => Math.PI - ((index + frac) / 2 ** gen) * Math.PI;
    const radius = (g) => (g <= RINGS ? r0 + g * step : ringEnd + (g - RINGS) * tendrilStep);
    const xy = (r, a) => [cx + r * Math.cos(a), cy - r * Math.sin(a)];
    let top = cy - r0;
    const pt = (r, a) => {
      const [x, y] = xy(r, a);
      if (y < top) top = y;
      return `${x.toFixed(1)} ${y.toFixed(1)}`;
    };

    // Tendrils: one path per colour, revealed by a growing circular mask.
    const lines = Object.fromEntries(LABELS.map((l) => [l, []]));
    for (const s of slots) {
      if (s.gen <= RINGS) continue;
      const a = angle(s.gen, s.index, 0.5), from = angle(s.gen - 1, s.index >> 1, 0.5);
      lines[s.label].push(`M${pt(radius(s.gen - 1), from)}L${pt(radius(s.gen), a)}`);
    }
    const defs = el("defs", {}, svg);
    const clip = el("clipPath", { id: "fan-reach" }, defs);
    const reach = el("circle", { cx, cy, r: R + 4, class: "fan-reach" }, clip);
    const tendrils = el("g", { class: "fan-tendrils", "clip-path": "url(#fan-reach)" }, svg);
    for (const l of LABELS) if (lines[l].length) el("path", { d: lines[l].join(""), class: `fan-tendril fan-${l}` }, tendrils);

    // Wedges: one group per generation, so the animation touches nine elements, not hundreds.
    const rings = el("g", { class: "fan-rings" }, svg);
    el("path", { d: `M ${pt(r0, Math.PI)} A ${r0} ${r0} 0 0 1 ${pt(r0, 0)} Z`, class: "fan-root" }, rings);
    const genGroups = [];
    for (let g = 1; g <= RINGS; g++) {
      const group = el("g", { class: "fan-gen" }, rings);
      group.style.animationDelay = `${g * 110}ms`;
      genGroups.push(group);
    }
    for (const s of slots) {
      if (s.gen === 0 || s.gen > RINGS) continue;
      const a1 = angle(s.gen, s.index, 0), a2 = angle(s.gen, s.index, 1);
      const r1 = radius(s.gen - 1), r2 = radius(s.gen);
      const parent = s.p.pg ? el("a", { href: `people/${s.p.id}.html`, "aria-label": s.p.n }, genGroups[s.gen - 1]) : genGroups[s.gen - 1];
      el("path", {
        d: `M ${pt(r1, a1)} L ${pt(r2, a1)} A ${r2} ${r2} 0 0 1 ${pt(r2, a2)} L ${pt(r1, a2)} A ${r1} ${r1} 0 0 0 ${pt(r1, a1)} Z`,
        class: `fan-wedge fan-${s.label}`,
        "data-slot": `${s.gen}:${s.index}`,
      }, parent);
    }
    // Crop the empty sky above the furthest line.
    const y0 = Math.max(0, Math.floor(top) - 12);
    svg.setAttribute("viewBox", `0 ${y0} ${W} ${H - y0}`);
    if (!still) {
      svg.classList.add("fan-animate");
      reach.style.animationDelay = `${(RINGS + 1) * 110}ms`;
    }

    // Pointer: find the slot from angle and radius; a tendril slot is matched to the nearest line.
    const hit = el("circle", { cx, cy, r: 0, class: "fan-hit" }, svg);
    let shown = null;
    const show = (s) => {
      if (s === shown) return;
      shown = s;
      if (!s) {
        hit.setAttribute("r", 0);
        svg.style.cursor = "";
        return;
      }
      if (info) info.textContent = `${s.p.n}${s.p.y ? " (" + s.p.y + ")" : ""}: ${s.gen} generation${s.gen > 1 ? "s" : ""} back; link ${words[s.label]}.`;
      svg.style.cursor = s.p.pg ? "pointer" : "";
      if (s.gen > RINGS) {
        const [x, y] = xy(radius(s.gen), angle(s.gen, s.index, 0.5));
        hit.setAttribute("cx", x.toFixed(1));
        hit.setAttribute("cy", y.toFixed(1));
        hit.setAttribute("r", 4);
      } else hit.setAttribute("r", 0);
    };
    const find = (evt) => {
      const box = svg.getBoundingClientRect();
      const vb = svg.viewBox.baseVal;
      const x = vb.x + ((evt.clientX - box.left) / box.width) * vb.width - cx;
      const y = cy - (vb.y + ((evt.clientY - box.top) / box.height) * vb.height);
      const r = Math.hypot(x, y), a = Math.atan2(y, x);
      if (y < -4 || r < r0 || r > R + 6) return null;
      const t = (Math.PI - Math.max(0, Math.min(Math.PI, a))) / Math.PI; // 0 at left, 1 at right
      let gen = r <= ringEnd ? Math.ceil((r - r0) / step) : RINGS + Math.round((r - ringEnd) / tendrilStep);
      gen = Math.max(1, Math.min(gen, maxGen));
      if (gen <= RINGS) return bySlot.get(`${gen}:${Math.min(2 ** gen - 1, Math.floor(t * 2 ** gen))}`) || null;
      // Beyond the rings slots are thinner than a pixel: take the nearest drawn ancestor in this generation.
      let best = null, bestD = 0.02;
      for (const s of slots) {
        if (s.gen !== gen) continue;
        const d = Math.abs((s.index + 0.5) / 2 ** gen - t);
        if (d < bestD) { best = s; bestD = d; }
      }
      return best;
    };
    svg.addEventListener("pointermove", (evt) => show(find(evt)));
    svg.addEventListener("pointerleave", () => show(null));
    svg.addEventListener("click", (evt) => {
      if (evt.target.closest("a")) return; // wedges are real links
      const s = find(evt);
      if (s && s.p.pg) location.href = `people/${s.p.id}.html`;
    });
    svg.addEventListener("focusin", (evt) => {
      const w = evt.target.querySelector && evt.target.querySelector(".fan-wedge");
      if (w) show(bySlot.get(w.dataset.slot));
    });

    const named = new Set(slots.slice(1).map((s) => s.p.id)).size;
    const proven = new Set(slots.filter((s) => s.label === "proven").map((s) => s.p.id)).size;
    const count = document.getElementById("fan-count");
    if (count) {
      count.textContent = `${named.toLocaleString("en-US")} ancestors named, as far as ${maxGen} generations back; ${proven} of those links proven from original records.`;
    }
  }
})();
