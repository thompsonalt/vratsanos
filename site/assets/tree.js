// The family chart (tree.html): a left-to-right pedigree around one person, read from
// people/people.json. Parents open to the right and children to the left. A click shows a
// short card about the person, a double click opens or closes their branch. The address holds
// the whole state (person, open branches, zoom and position), so a link reproduces the chart:
//   #<id>~o=<keys>~v=<x>,<y>,<zoom>~all~r=<id>
(() => {
  const BOX_W = 236;
  const BOX_H = 66;
  const COL = 296; // column step: box width plus the gap the connectors use
  const ROW = 80; // row step
  const FIRST_ANCESTORS = 5; // generations of parents open on arrival
  const MAX_DEPTH = 40; // guards "open everything" against loops in bad data
  const DASH = { proven: "", supported: "7 4", traditional: "2 4", open: "2 6" };

  const $ = (id) => document.getElementById(id);
  const el = (tag, attrs = {}, ...kids) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") node.className = v;
      else if (k === "text") node.textContent = v;
      else node.setAttribute(k, v);
    }
    node.append(...kids.filter((k) => k !== null && k !== undefined && k !== ""));
    return node;
  };
  const svgEl = (tag, attrs) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  };

  let people = new Map();
  const state = { focus: null, flips: new Set(), all: false, related: null, from: null, view: null };
  const view = { x: 0, y: 0, k: 1 };
  let path = new Set(); // people on the relationship path, highlighted
  let selected = null;

  // ---- Family data --------------------------------------------------------------------

  const childrenOf = (p) => {
    const out = [];
    for (const fam of p.fams || []) {
      for (const c of fam.ch || []) if (people.has(c) && !out.includes(c)) out.push(c);
    }
    return out;
  };
  const parentsOf = (p) =>
    [p.f, p.m].filter((x) => x && people.has(x[0])).map(([id, conf]) => ({ id, conf }));
  const spousesOf = (p) => (p.fams || []).map((f) => people.get(f.sp)).filter(Boolean);
  // Brothers and sisters: the other children of either parent, eldest first as the data lists them.
  const siblingsOf = (p) => {
    const out = [];
    for (const par of parentsOf(p)) {
      for (const c of childrenOf(people.get(par.id))) if (c !== p.id && !out.includes(c)) out.push(c);
    }
    return out;
  };
  const confOf = (childId, parentId) => {
    const c = people.get(childId);
    if (c.f && c.f[0] === parentId) return c.f[1];
    if (c.m && c.m[0] === parentId) return c.m[1];
    return "open";
  };

  // ---- The address --------------------------------------------------------------------

  function readHash() {
    const [id, ...parts] = decodeURIComponent(location.hash.slice(1)).split("~");
    const out = { focus: people.has(id) ? id : null, flips: new Set(), all: false, related: null, from: null, view: null };
    for (const part of parts) {
      if (part === "all") out.all = true;
      else if (part.startsWith("o=")) {
        for (const k of part.slice(2).split(",")) if (k) out.flips.add(k);
      }
      else if (part.startsWith("r=") && people.has(part.slice(2))) out.related = part.slice(2);
      else if (part.startsWith("f=") && people.has(part.slice(2))) out.from = part.slice(2);
      else if (part.startsWith("v=")) {
        const [x, y, k] = part.slice(2).split(",").map(Number);
        if ([x, y, k].every(Number.isFinite)) out.view = { x, y, k };
      }
    }
    return out;
  }

  function hashFor(s) {
    const parts = [s.focus];
    if (s.flips.size) parts.push(`o=${[...s.flips].join(",")}`);
    if (s.all) parts.push("all");
    if (s.related) parts.push(`r=${s.related}`);
    if (s.related && s.from) parts.push(`f=${s.from}`);
    if (s.view) parts.push(`v=${s.view.x},${s.view.y},${s.view.k}`);
    return `#${parts.join("~")}`;
  }

  // The view is saved as the chart point at the frame's centre, so it suits any screen size.
  function saveView() {
    const frame = $("chart-frame");
    state.view = {
      x: Math.round((frame.clientWidth / 2 - view.x) / view.k),
      y: Math.round((frame.clientHeight / 2 - view.y) / view.k),
      k: Math.round(view.k * 100) / 100,
    };
    history.replaceState(null, "", hashFor(state));
  }
  let saveTimer = 0;
  const saveSoon = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveView, 250);
  };

  // A new person or relationship is a new history entry; other changes replace the current one.
  function go(next) {
    history.pushState(null, "", hashFor(next));
    route();
  }

  // ---- Layout -------------------------------------------------------------------------

  const startsOpen = (side, depth) => state.all || (side > 0 ? depth < FIRST_ANCESTORS : depth === 0);
  const isOpen = (side, depth, key) => startsOpen(side, depth) !== state.flips.has(key);

  // One side as a tidy tree; `side` is 1 for parents (right) and -1 for children (left).
  function layoutSide(side) {
    const boxes = [];
    const links = [];
    let slot = 0;
    const place = (id, key, depth, conf, seen) => {
      const p = people.get(id);
      const next =
        side > 0
          ? parentsOf(p)
          : childrenOf(p).map((c) => ({ id: c, conf: confOf(c, id) }));
      const open = depth < MAX_DEPTH && !seen.has(id) && isOpen(side, depth, key);
      // On the parents side, brothers and sisters can be opened in the same column: below the
      // person, or above the centre person, whose husbands or wives stand below.
      const sibsAll = side > 0 && !seen.has(id) ? siblingsOf(p) : [];
      const sibs = state.flips.has(`${key}.b`) ? sibsAll : [];
      const below = depth > 0 ? sibs.length : 0;
      const box = { id, key, depth: depth * side, conf, more: next.length && depth > 0 ? open : null, sibs: sibsAll.length ? sibs.length > 0 : null };
      // Among descendants, each person's husbands or wives stand just below them in the same column.
      const spouses = side < 0 ? spousesOf(p) : [];
      if (!open || next.length === 0) {
        box.y = slot;
        slot += 1 + spouses.length + below;
      } else {
        const inner = new Set(seen).add(id);
        const placed = next.map((k, i) => place(k.id, `${key}.${i}`, depth + 1, k.conf, inner));
        box.y = (placed[0].y + placed[placed.length - 1].y) / 2;
        for (const child of placed) links.push({ from: box, to: child, conf: child.conf });
        slot = Math.max(slot, Math.ceil(box.y + spouses.length + below + 1));
      }
      boxes.push(box);
      let prev = box;
      sibs.forEach((sid, i) => {
        const y = depth > 0 ? box.y + i + 1 : box.y - i - 1;
        const sib = { id: sid, key: `${key}.b${i}`, depth: depth * side, conf: null, more: null, y, sibling: true };
        boxes.push(sib);
        links.push({ from: prev, to: sib, marriage: true, sibling: true });
        prev = sib;
      });
      spouses.forEach((sp, i) => {
        const wed = { id: sp.id, key: `${key}.s${i}`, depth: depth * side, conf: null, more: null, y: box.y + i + 1, spouse: true };
        boxes.push(wed);
        links.push({ from: i ? boxes[boxes.length - 2] : box, to: wed, marriage: true });
      });
      return box;
    };
    const root = place(state.focus, side > 0 ? "a" : "d", 0, null, new Set());
    const top = root.y;
    for (const b of boxes) b.y -= top;
    return { boxes, links, root };
  }

  function layout() {
    const anc = layoutSide(1);
    const desc = layoutSide(-1);
    for (const l of desc.links) if (l.from === desc.root) l.from = anc.root;
    return { boxes: anc.boxes.concat(desc.boxes.filter((b) => b !== desc.root)), links: anc.links.concat(desc.links) };
  }

  function toggle(key) {
    if (state.flips.has(key)) state.flips.delete(key);
    else state.flips.add(key);
    draw(false);
    saveView();
  }

  // ---- Drawing ------------------------------------------------------------------------

  // The person's portrait from their page, or a plain figure.
  function avatar(p) {
    if (p.p) return el("img", { class: "chart-pic", src: p.p, alt: "", loading: "lazy" });
    const s = svgEl("svg", { class: `chart-pic chart-pic-${p.g || "U"}`, viewBox: "0 0 40 40", "aria-hidden": "true" });
    s.append(svgEl("circle", { cx: 20, cy: 15, r: 7 }));
    if (p.g === "F") s.append(svgEl("path", { d: "M12 17c0-9 16-9 16 0v6h-3v-5c0-6-10-6-10 0v5h-3z" }));
    s.append(svgEl("path", { d: p.g === "F" ? "M7 38c1-9 6-13 13-13s12 4 13 13z" : "M6 38c1-9 7-13 14-13s13 4 14 13z" }));
    return s;
  }

  function boxNode(b) {
    const p = people.get(b.id);
    const card = el("div", {
      class: `chart-box${b.spouse ? " is-spouse" : ""}${b.sibling ? " is-sibling" : ""}${b.id === state.focus ? " is-focus" : ""}${path.has(b.id) ? " is-path" : ""}${b.id === selected ? " is-selected" : ""}`,
      style: `left:${b.depth * COL - BOX_W / 2}px;top:${b.y * ROW - BOX_H / 2}px;width:${BOX_W}px;height:${BOX_H}px`,
      tabindex: "0",
      role: "button",
      "aria-label": `${p.n}${p.y ? `, ${p.y}` : ""}`,
    });
    const text = el("span", { class: "chart-text" }, el("span", { class: "chart-name", text: p.n }));
    const detail = [p.y, p.b].filter(Boolean).join(" · ");
    if (detail) text.append(el("span", { class: "chart-yrs", text: detail }));
    if (b.spouse) text.prepend(el("span", { class: "chart-yrs", text: "married" }));
    if (b.sibling) text.prepend(el("span", { class: "chart-yrs", text: p.g === "M" ? "brother" : p.g === "F" ? "sister" : "sibling" }));
    card.append(avatar(p), text);
    card.addEventListener("click", () => {
      if (!dragged) showCard(b.id);
    });
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter") showCard(b.id);
    });
    if (b.more !== null) {
      const parents = b.depth > 0;
      const label = parents ? (b.more ? "Hide parents" : "Show parents") : b.more ? "Hide children" : "Show children";
      const btn = el("button", { class: `chart-more ${parents ? "right" : "left"}`, type: "button", title: label, "aria-label": `${label} of ${p.n}` }, parents === b.more ? "‹" : "›");
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggle(b.key);
      });
      card.addEventListener("dblclick", (e) => {
        e.preventDefault();
        toggle(b.key);
      });
      card.append(btn);
    }
    if (b.sibs != null) {
      const n = siblingsOf(p).length;
      const label = b.sibs ? "Hide brothers and sisters" : `Show ${n} ${n === 1 ? "brother or sister" : "brothers and sisters"}`;
      const btn = el("button", { class: `chart-sibs${b.depth === 0 ? " up" : ""}`, type: "button", title: label, "aria-label": `${label} of ${p.n}` }, b.sibs ? "−" : `+${n}`);
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggle(`${b.key}.b`);
      });
      card.append(btn);
    }
    return card;
  }

  function draw(fit) {
    const { boxes, links } = layout();
    const lines = svgEl("svg", { class: "chart-lines", width: 1, height: 1 });
    for (const l of links) {
      if (l.marriage) {
        const x = l.from.depth * COL;
        const [ya, yb] = l.to.y > l.from.y ? [l.from.y, l.to.y] : [l.to.y, l.from.y];
        lines.append(svgEl("path", { d: `M${x} ${ya * ROW + BOX_H / 2}V${yb * ROW - BOX_H / 2}`, class: `chart-link ${l.sibling ? "link-sibling" : "link-marriage"}` }));
        continue;
      }
      const side = Math.sign(l.to.depth - l.from.depth);
      const x1 = l.from.depth * COL + (side * BOX_W) / 2;
      const x2 = l.to.depth * COL - (side * BOX_W) / 2;
      const xm = (x1 + x2) / 2;
      const onPath = path.has(l.from.id) && path.has(l.to.id);
      lines.append(
        svgEl("path", {
          d: `M${x1} ${l.from.y * ROW}H${xm}V${l.to.y * ROW}H${x2}`,
          class: `chart-link link-${l.conf || "open"}${onPath ? " is-path" : ""}`,
          "stroke-dasharray": DASH[l.conf] ?? DASH.open,
        }),
      );
    }
    $("chart-stage").replaceChildren(lines, ...boxes.map(boxNode));
    const frame = $("chart-frame");
    if (fit && state.view) {
      view.k = state.view.k;
      view.x = frame.clientWidth / 2 - state.view.x * view.k;
      view.y = frame.clientHeight / 2 - state.view.y * view.k;
    } else if (fit && path.size) {
      // A relationship: fit the two lines that join the people, whatever the scale.
      const on = boxes.filter((b) => path.has(b.id) && !b.spouse && !b.sibling);
      const xs = on.map((b) => b.depth * COL);
      const ys = on.map((b) => b.y * ROW);
      const [x0, x1] = [Math.min(...xs) - BOX_W / 2 - 30, Math.max(...xs) + BOX_W / 2 + 30];
      const [y0, y1] = [Math.min(...ys) - BOX_H / 2 - 30, Math.max(...ys) + BOX_H / 2 + 30];
      view.k = Math.max(0.1, Math.min(1, frame.clientWidth / (x1 - x0), frame.clientHeight / (y1 - y0)));
      view.x = frame.clientWidth / 2 - ((x0 + x1) / 2) * view.k;
      view.y = frame.clientHeight / 2 - ((y0 + y1) / 2) * view.k;
    } else if (fit) {
      // Fit what is shown, never larger than life; on a phone, the person at a readable size.
      const xs = boxes.map((b) => b.depth * COL);
      const ys = boxes.map((b) => b.y * ROW);
      const [x0, x1] = [Math.min(...xs) - BOX_W / 2 - 30, Math.max(...xs) + BOX_W / 2 + 30];
      const [y0, y1] = [Math.min(...ys) - BOX_H / 2 - 30, Math.max(...ys) + BOX_H / 2 + 30];
      const scale = Math.min(1, frame.clientWidth / (x1 - x0), frame.clientHeight / (y1 - y0));
      const small = scale < 0.55;
      view.k = small ? 0.75 : scale;
      const [cx, cy] = small ? [0, 0] : [(x0 + x1) / 2, (y0 + y1) / 2];
      view.x = frame.clientWidth / 2 - cx * view.k;
      view.y = frame.clientHeight / 2 - cy * view.k;
    }
    apply();
    $("chart-all").textContent = state.all ? "Close all" : "Open everything";
  }

  function apply() {
    $("chart-stage").style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.k})`;
  }

  function zoomAt(factor, cx, cy) {
    const k = Math.max(0.1, Math.min(2.5, view.k * factor));
    view.x = cx - ((cx - view.x) * k) / view.k;
    view.y = cy - ((cy - view.y) * k) / view.k;
    view.k = k;
    apply();
    saveSoon();
  }

  // ---- The person card ----------------------------------------------------------------

  function personLink(id) {
    const p = people.get(id);
    const a = el("a", { href: hashFor({ ...state, focus: id, flips: new Set(), related: null, view: null }), text: p.n });
    return el("span", {}, a, p.y ? ` (${p.y})` : "");
  }

  function showCard(id) {
    selected = id;
    const p = people.get(id);
    const rows = [];
    const row = (label, items) => {
      if (items.length) rows.push(el("p", {}, el("b", { text: `${label}: ` }), ...items.flatMap((x, i) => (i ? [", ", x] : [x]))));
    };
    if (p.b) row("Born", [p.b]);
    row("Parents", parentsOf(p).map((x) => personLink(x.id)));
    row("Spouse", spousesOf(p).map((s) => personLink(s.id)));
    row("Children", childrenOf(p).map(personLink));
    const actions = el("p", { class: "chart-card-actions" });
    if (p.pg) actions.append(el("a", { href: `people/${p.id}.html`, text: "Open their page" }));
    if (id !== state.focus) {
      const centre = el("button", { type: "button", text: "Centre the chart here" });
      centre.addEventListener("click", () => go({ focus: id, flips: new Set(), all: state.all, related: null, view: null }));
      actions.append(centre);
    }
    const close = el("button", { type: "button", class: "chart-card-close", "aria-label": "Close", text: "×" });
    close.addEventListener("click", () => {
      selected = null;
      $("chart-card").hidden = true;
      draw(false);
    });
    $("chart-card").replaceChildren(
      close,
      el("div", { class: "chart-card-head" }, avatar(p), el("div", {}, el("b", { text: p.n }), p.y ? el("div", { class: "chart-yrs", text: p.y }) : null)),
      ...rows,
      actions,
    );
    $("chart-card").hidden = false;
    draw(false);
  }

  // ---- Relationships ------------------------------------------------------------------

  // Every ancestor of `id` (and `id` itself) with its distance and the next step back down.
  function ancestry(id) {
    const out = new Map([[id, { d: 0, down: null }]]);
    const queue = [id];
    while (queue.length) {
      const cur = queue.shift();
      for (const par of parentsOf(people.get(cur))) {
        if (!out.has(par.id)) {
          out.set(par.id, { d: out.get(cur).d + 1, down: cur });
          queue.push(par.id);
        }
      }
    }
    return out;
  }

  const ordinal = (n) => ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"][n - 1] || `${n}th`;
  const times = (n) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
  const greats = (n) => "great-".repeat(Math.max(0, n));

  // What X is to Y, given X is `a` generations below the shared ancestor and Y is `b`.
  function relationWord(a, b, sex) {
    const pick = (m, f, u) => (sex === "M" ? m : sex === "F" ? f : u);
    if (a === 0 && b === 0) return "the same person";
    if (a === 0) return b === 1 ? pick("father", "mother", "parent") : `${greats(b - 2)}${pick("grandfather", "grandmother", "grandparent")}`;
    if (b === 0) return a === 1 ? pick("son", "daughter", "child") : `${greats(a - 2)}${pick("grandson", "granddaughter", "grandchild")}`;
    if (a === 1 && b === 1) return pick("brother", "sister", "sibling");
    if (a === 1) return `${greats(b - 2)}${pick("uncle", "aunt", "aunt or uncle")}`;
    if (b === 1) return `${greats(a - 2)}${pick("nephew", "niece", "niece or nephew")}`;
    const removed = Math.abs(a - b);
    return `${ordinal(Math.min(a, b) - 1)} cousin${removed ? ` ${times(removed)} removed` : ""}`;
  }

  // Every descendant of `id` (and `id` itself) with its distance and the next step back up.
  function descent(id) {
    const out = new Map([[id, { d: 0, up: null }]]);
    const queue = [id];
    while (queue.length) {
      const cur = queue.shift();
      for (const c of childrenOf(people.get(cur))) {
        if (!out.has(c)) {
          out.set(c, { d: out.get(cur).d + 1, up: cur });
          queue.push(c);
        }
      }
    }
    return out;
  }

  // How two people connect. Blood relatives: centre on the closest shared ancestor and open
  // both lines down. Otherwise, people on different sides of a family: centre on the closest
  // shared descendant and open both lines up. Returns null when nothing joins them.
  function relate(x, y) {
    const closest = (mx, my) => {
      let best = null;
      for (const [id, vx] of mx) {
        const vy = my.get(id);
        if (vy && (!best || vx.d + vy.d < best.a + best.b)) best = { id, a: vx.d, b: vy.d };
      }
      return best;
    };
    const ax = ancestry(x);
    const ay = ancestry(y);
    const up = closest(ax, ay);
    if (up) {
      const flips = new Set();
      const path = new Set([up.id]);
      for (const [start, anc] of [[x, ax], [y, ay]]) {
        let node = up.id;
        let key = "d";
        for (let depth = 0; node !== start; depth += 1) {
          const child = anc.get(node).down;
          if (depth > 0) flips.add(key);
          key = `${key}.${childrenOf(people.get(node)).indexOf(child)}`;
          node = child;
          path.add(node);
        }
      }
      return { kind: "ancestor", ...up, flips, path };
    }
    const dx = descent(x);
    const dy = descent(y);
    const down = closest(dx, dy);
    if (!down) return null;
    const flips = new Set();
    const path = new Set([down.id]);
    for (const [start, desc] of [[x, dx], [y, dy]]) {
      let node = down.id;
      let key = "a";
      for (let depth = 0; node !== start; depth += 1) {
        const parent = desc.get(node).up;
        // Parents near the focus are open already; open the rest.
        if (depth >= FIRST_ANCESTORS) flips.add(key);
        key = `${key}.${parentsOf(people.get(node)).findIndex((q) => q.id === parent)}`;
        node = parent;
        path.add(node);
      }
    }
    return { kind: "descendant", ...down, flips, path };
  }

  function showRelation() {
    const out = $("chart-relation");
    path = new Set();
    if (!state.related) {
      out.hidden = true;
      return;
    }
    const x = state.related;
    const from = state.from;
    out.hidden = false;
    const r = from ? relate(from, x) : null;
    const px = people.get(x);
    if (!from || !r) {
      out.textContent = `Nothing in the tree joins ${people.get(from || state.focus).n} and ${px.n}.`;
      return;
    }
    path = r.path;
    const pf = people.get(from);
    if (r.kind === "ancestor") {
      const via = r.a && r.b ? `, through ${people.get(r.id).n}` : "";
      out.textContent = `${pf.n} is ${px.n}'s ${relationWord(r.a, r.b, pf.g)}${via}.`;
    } else {
      const d = people.get(r.id).n;
      out.textContent = `${pf.n} and ${px.n} share no ancestor; both are ancestors of ${d}: ${pf.n} is ${d}'s ${relationWord(0, r.a, pf.g)} and ${px.n} is ${d}'s ${relationWord(0, r.b, px.g)}.`;
    }
  }

  // ---- Search boxes -------------------------------------------------------------------

  function wireSearch(input, list, onPick) {
    const named = [...people.values()].filter((p) => p.n);
    const fold = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    for (const p of named) p.fold ??= fold(p.n);
    let hits = [];
    const pick = (p) => {
      input.value = "";
      list.replaceChildren();
      onPick(p.id);
    };
    input.addEventListener("input", () => {
      const words = fold(input.value).split(/\s+/).filter(Boolean);
      hits = words.length ? named.filter((p) => words.every((w) => p.fold.includes(w))).slice(0, 10) : [];
      list.replaceChildren(
        ...hits.map((p) => {
          const b = el("button", { type: "button" }, p.n, p.y ? el("span", { class: "yrs", text: ` ${p.y}` }) : null);
          b.addEventListener("click", () => pick(p));
          return el("li", {}, b);
        }),
      );
    });
    input.form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (hits[0]) pick(hits[0]);
    });
  }

  function wireControls() {
    wireSearch($("chart-pick-input"), $("chart-pick-list"), (id) => go({ focus: id, flips: new Set(), all: false, related: null, view: null }));
    wireSearch($("chart-rel-input"), $("chart-rel-list"), (id) => {
      const from = state.focus;
      const r = relate(from, id);
      go({ focus: r ? r.id : from, flips: r ? r.flips : new Set(), all: false, related: id, from, view: null });
    });
    $("chart-lucky").addEventListener("click", () => {
      const pool = [...people.values()].filter((p) => p.pg && (p.f || p.m));
      go({ focus: pool[Math.floor(Math.random() * pool.length)].id, flips: new Set(), all: false, related: null, view: null });
    });
    $("chart-all").addEventListener("click", () => {
      state.all = !state.all;
      state.flips = new Set();
      state.view = null;
      history.replaceState(null, "", hashFor(state));
      draw(true);
      saveView();
    });
    $("chart-home").addEventListener("click", () => {
      state.view = null;
      draw(true);
      saveView();
    });
    const frame = $("chart-frame");
    const mid = () => [frame.clientWidth / 2, frame.clientHeight / 2];
    $("chart-in").addEventListener("click", () => zoomAt(1.25, ...mid()));
    $("chart-out").addEventListener("click", () => zoomAt(0.8, ...mid()));
  }

  // ---- Pan and zoom -------------------------------------------------------------------

  let dragged = false;
  function wirePanZoom() {
    const frame = $("chart-frame");
    const pointers = new Map();
    let pinch = null;
    let travel = 0;
    frame.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button, a, .chart-card")) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      travel = 0;
      dragged = false;
    });
    frame.addEventListener("pointermove", (e) => {
      const last = pointers.get(e.pointerId);
      if (!last) return;
      const now = { x: e.clientX, y: e.clientY };
      pointers.set(e.pointerId, now);
      travel += Math.abs(now.x - last.x) + Math.abs(now.y - last.y);
      if (travel > 5 && !dragged) {
        dragged = true;
        frame.setPointerCapture(e.pointerId);
        frame.classList.add("is-dragging");
      }
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const r = frame.getBoundingClientRect();
        if (pinch) zoomAt(dist / pinch, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
        pinch = dist;
        return;
      }
      if (!dragged) return;
      view.x += now.x - last.x;
      view.y += now.y - last.y;
      apply();
    });
    const end = (e) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      if (pointers.size === 0) {
        frame.classList.remove("is-dragging");
        if (dragged) saveSoon();
        // Let the click that ends a drag pass without opening a card.
        setTimeout(() => (dragged = false), 0);
      }
    };
    frame.addEventListener("pointerup", end);
    frame.addEventListener("pointercancel", end);
    frame.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const r = frame.getBoundingClientRect();
        zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top);
      },
      { passive: false },
    );
  }

  // ---- Routing ------------------------------------------------------------------------

  function route() {
    const next = readHash();
    // With no person in the address, centre on the page's own start person, if it names one.
    const start = document.querySelector("[data-chart-start]")?.dataset.chartStart;
    if (!next.focus && start && people.has(start)) next.focus = start;
    $("chart-view").hidden = !next.focus;
    if (!next.focus) {
      $("chart-pick-input").focus();
      return;
    }
    const newPerson = next.focus !== state.focus;
    Object.assign(state, next);
    if (newPerson) {
      selected = null;
      $("chart-card").hidden = true;
    }
    showRelation();
    const p = people.get(state.focus);
    $("chart-who").replaceChildren(
      "Centred on ",
      p.pg ? el("a", { href: `people/${p.id}.html`, text: p.n }) : p.n,
      p.y ? ` (${p.y})` : "",
      ".",
    );
    draw(true);
  }

  async function main() {
    const status = $("chart-status");
    const response = await fetch("people/people.json");
    if (!response.ok) {
      status.textContent = "The family data could not be loaded.";
      return;
    }
    people = new Map((await response.json()).map((p) => [p.id, p]));
    status.hidden = true;
    $("chart-pick").hidden = false;
    wireControls();
    wirePanZoom();
    window.addEventListener("hashchange", route);
    window.addEventListener("popstate", route);
    route();
  }

  main();
})();
