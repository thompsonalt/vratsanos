// The fan chart of ancestors and the sunburst of descendants on person pages. Reads people/people.json, which gedcheck writes
// from the privacy-filtered master: living people have a name and relationships only.
// Five generations to start, each segment coloured by the weakest link label on the way to it.
// Each chart has its own toolbar: more or fewer generations, zoom, and full screen. Drag pans a
// zoomed chart; ctrl + scroll (or a trackpad pinch) zooms at the pointer.

(function () {
  const root = document.currentScript.dataset.root || "";
  const GENERATIONS = 5;
  const MAX_GENERATIONS = 9;
  const STRENGTH = { proven: 3, supported: 2, traditional: 1, open: 0 };

  function svg(tag, attrs) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, v);
    return node;
  }

  function load() {
    return fetch(root + "people/people.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
      .then((list) => new Map(list.map((p) => [p.id, p])));
  }

  // --- Fan chart ---------------------------------------------------------------------------

  // Ancestors by Ahnentafel number (1 = the person), with the weakest label on the path.
  function ancestors(people, id, gens) {
    const out = new Map([[1, { id, label: "proven" }]]);
    for (let n = 1; n < 2 ** gens; n++) {
      const here = out.get(n);
      const p = here && people.get(here.id);
      if (!p) continue;
      for (const [key, k] of [["f", 0], ["m", 1]]) {
        if (!p[key]) continue;
        const [pid, label] = p[key];
        const weakest = STRENGTH[label] < STRENGTH[here.label] ? label : here.label;
        out.set(2 * n + k, { id: pid, label: n === 1 ? label : weakest });
      }
    }
    return out;
  }

  function arc(cx, cy, r0, r1, a0, a1) {
    const pt = (r, a) => [cx + r * Math.cos(a), cy - r * Math.sin(a)];
    const [x0, y0] = pt(r1, a0);
    const [x1, y1] = pt(r1, a1);
    const [x2, y2] = pt(r0, a1);
    const [x3, y3] = pt(r0, a0);
    const large = a0 - a1 > Math.PI ? 1 : 0;
    return `M${x0},${y0} A${r1},${r1} 0 ${large} 1 ${x1},${y1} L${x2},${y2} A${r0},${r0} 0 ${large} 0 ${x3},${y3} Z`;
  }

  // Ring widths from the centre out. Outer rings are wider so two lines of name fit.
  const CENTRE = 60;
  const RINGS = [64, 64, 72, 80, 84];
  const MAX_FONT = [15, 14, 13, 12, 11, 10];
  const MIN_FONT = 6;
  // Beyond the fifth generation names get small; they are kept (down to DEEP_FONT) so zooming in
  // makes them readable.
  const DEEP_FONT = 2;
  const ringWidth = (rings, g) => rings[g - 1] || rings[rings.length - 1];
  const maxFont = (g) => MAX_FONT[g] || MAX_FONT[MAX_FONT.length - 1];
  const minFont = (g) => (g > 5 ? DEEP_FONT : MIN_FONT);

  // Two lines: given names, then surname. A one-word name is one line.
  function nameLines(name) {
    const words = name.split(" ");
    return words.length > 1 ? [words.slice(0, -1).join(" "), words[words.length - 1]] : [name];
  }

  function drawLines(text, lines, size) {
    text.replaceChildren();
    text.style.fontSize = size + "px";
    lines.forEach((line, i) => {
      const dy = i === 0 ? `${-(lines.length - 1) * 0.55}em` : "1.1em";
      const span = svg("tspan", { x: text.getAttribute("x"), dy });
      span.textContent = line;
      text.append(span);
    });
  }

  // The largest size, up to max, at which the lines fit the room along the text and across it.
  function bestSize(text, lines, room, max, min = MIN_FONT) {
    for (let size = max; size > min; size -= size > 6 ? 0.5 : 0.25) {
      drawLines(text, lines, size);
      const widest = Math.max(...[...text.children].map((t) => t.getComputedTextLength()));
      if (widest <= room.along && lines.length * size * 1.1 <= room.across) return size;
    }
    return min;
  }

  // Each name at the largest size it fits (full name, else given name and surname); a name that
  // does not fit even at the smallest size is left off and stays in the segment's tooltip.
  function setEach(items, max, min) {
    for (const it of items) {
      const short = it.lines.length > 1 ? [it.lines[0].split(" ")[0], it.lines[1]] : it.lines;
      const full = bestSize(it.text, it.lines, it.room, max, min);
      const size = bestSize(it.text, short, it.room, max, min);
      if (full >= size && full > min) drawLines(it.text, it.lines, full);
      else if (size > min) drawLines(it.text, short, size);
      else it.text.remove();
    }
  }

  // Every name in a ring gets the same size: the largest at which each name fits, given name
  // and surname at least. A name whose middle names do not fit at that size drops them;
  // nothing is cut mid-word.
  function setRing(items, max) {
    const short = (lines) => (lines.length > 1 ? [lines[0].split(" ")[0], lines[1]] : lines);
    const size = Math.min(max, ...items.map((it) => bestSize(it.text, short(it.lines), it.room, max)));
    for (const it of items) {
      const full = bestSize(it.text, it.lines, it.room, size) >= size;
      drawLines(it.text, full ? it.lines : short(it.lines), size);
    }
  }

  function fanChart(people, id, mount, linkFor, gens) {
    const edge = (g) => {
      let r = CENTRE;
      for (let i = 1; i <= g; i++) r += ringWidth(RINGS, i);
      return r;
    };
    const radius = edge(gens);
    const width = 2 * radius + 4;
    const height = radius + 8;
    const cx = width / 2;
    const cy = radius + 2;
    const chart = svg("svg", {
      viewBox: `0 0 ${width} ${height}`,
      class: "fan",
      role: "img",
      "aria-label": `Fan chart of ${gens} generations of ancestors`,
    });
    mount.replaceChildren(chart); // in the page first, so text can be measured
    const found = ancestors(people, id, gens);
    for (let g = 0; g <= gens; g++) {
      const count = 2 ** g;
      const ring = [];
      for (let k = 0; k < count; k++) {
        const n = count + k;
        const a0 = Math.PI - (k * Math.PI) / count;
        const a1 = Math.PI - ((k + 1) * Math.PI) / count;
        const r0 = g === 0 ? 0 : edge(g - 1);
        const r1 = edge(g);
        const who = found.get(n);
        const p = who && people.get(who.id);
        const shape = svg("path", {
          d: g === 0 ? arc(cx, cy, 0.01, CENTRE, Math.PI, 0) : arc(cx, cy, r0, r1, a0, a1),
          class: p ? "fan-" + who.label : "fan-empty",
        });
        if (!p) {
          // A gap is drawn only above someone known: the missing parent of a known person.
          if (g === 0 || found.has(n >> 1)) chart.append(shape);
          continue;
        }
        const link = svg("a", { href: linkFor(who.id) });
        if (!link.getAttribute("href")) link.removeAttribute("href");
        const title = svg("title");
        title.textContent = p.n + (p.y ? " (" + p.y + ")" : "") + (g ? ", " + who.label : "");
        link.append(title, shape);
        chart.append(link);
        // The centre name sits level; every ring's names run along the radius, turned so they
        // always read left to right.
        const mid = (a0 + a1) / 2;
        const rm = g === 0 ? CENTRE * 0.5 : (r0 + r1) / 2;
        const tx = cx + rm * Math.cos(mid);
        const ty = cy - rm * Math.sin(mid);
        const deg = (mid * 180) / Math.PI;
        const turn = g === 0 ? 0 : mid > Math.PI / 2 ? 180 - deg : -deg;
        const text = svg("text", {
          x: tx,
          y: ty,
          class: g === 0 ? "fan-text fan-centre" : "fan-text",
          transform: `rotate(${turn} ${tx} ${ty})`,
        });
        link.append(text);
        const room =
          g === 0
            ? { along: CENTRE * 1.5, across: CENTRE * 0.8 }
            : { along: r1 - r0 - 8, across: r0 * (a0 - a1) - 4 };
        ring.push({ text, lines: nameLines(p.n), room });
      }
      if (g <= 5) setRing(ring, maxFont(g));
      else setEach(ring, maxFont(g), minFont(g));
    }
    return chart;
  }

  // --- Descendant sunburst ------------------------------------------------------------------

  // The mirror of the fan: the person at the hub, children in the first ring below, and each
  // arc as wide as the share of descendants under it, so a large family takes more room and a
  // childless one a thin end arc. A living person is shown by name and not followed further.
  const DESC_GENERATIONS = 4;
  const MAX_DESC_GENERATIONS = 8;
  const DESC_RINGS = [70, 70, 76, 80];

  function descendants(people, id, depth, path, gens) {
    const p = people.get(id);
    const node = { id, label: path, kids: [] };
    if (!p || p.lv || depth === gens) return node;
    for (const fam of p.fams || []) {
      for (const cid of fam.ch) {
        const c = people.get(cid);
        if (!c) continue;
        const link = (c.f && c.f[0] === id ? c.f : c.m && c.m[0] === id ? c.m : [id, "open"])[1];
        const label = depth === 0 ? link : STRENGTH[link] < STRENGTH[path] ? link : path;
        node.kids.push(descendants(people, cid, depth + 1, label, gens));
      }
    }
    return node;
  }

  const weight = (n) => (n.kids.length ? n.kids.reduce((a, k) => a + weight(k), 0) : 1);

  function descChart(people, id, mount, page, gens) {
    const edge = (g) => {
      let r = CENTRE;
      for (let i = 1; i <= g; i++) r += ringWidth(DESC_RINGS, i);
      return r;
    };
    const radius = edge(gens);
    const width = 2 * radius + 4;
    const height = radius + 8;
    const cx = width / 2;
    const cy = 4;
    const chart = svg("svg", {
      viewBox: `0 0 ${width} ${height}`,
      class: "fan",
      role: "img",
      "aria-label": "Sunburst chart of descendants; the list below gives the same people",
    });
    mount.replaceChildren(chart);
    const tree = descendants(people, id, 0, "proven", gens);
    // Angles run from -pi (left) to 0 (right) below the hub; the arc helper wants a0 > a1.
    const place = (node, g, t0, t1) => {
      const p = people.get(node.id);
      const a1 = -Math.PI + Math.PI * t0;
      const a0 = -Math.PI + Math.PI * t1;
      const r0 = g === 0 ? 0 : edge(g - 1);
      const r1 = edge(g);
      const shape = svg("path", {
        d: g === 0 ? arc(cx, cy, 0.01, CENTRE, 0, -Math.PI) : arc(cx, cy, r0, r1, a0, a1),
        class: "fan-" + node.label,
      });
      const href = page(node.id);
      const link = svg("a", href ? { href } : {});
      const title = svg("title");
      title.textContent =
        p.n + (p.y ? " (" + p.y + ")" : "") + (p.lv ? ", living" : "") + (g ? ", " + node.label : "");
      link.append(title, shape);
      chart.append(link);
      const mid = (a0 + a1) / 2;
      const rm = g === 0 ? CENTRE * 0.5 : (r0 + r1) / 2;
      const tx = cx + rm * Math.cos(mid);
      const ty = cy - rm * Math.sin(mid);
      const deg = (mid * 180) / Math.PI;
      const turn = g === 0 ? 0 : Math.abs(mid) > Math.PI / 2 ? -deg - 180 : -deg;
      const room =
        g === 0
          ? { along: CENTRE * 1.5, across: CENTRE * 0.8 }
          : { along: r1 - r0 - 8, across: r0 * (a0 - a1) - 2 };
      if (room.across >= minFont(g)) {
        const text = svg("text", {
          x: tx,
          y: ty,
          class: g === 0 ? "fan-text fan-centre" : "fan-text",
          transform: `rotate(${turn} ${tx} ${ty})`,
        });
        link.append(text);
        const lines = nameLines(p.n);
        const short = lines.length > 1 ? [lines[0].split(" ")[0], lines[1]] : lines;
        const max = maxFont(g);
        const min = minFont(g);
        const full = bestSize(text, lines, room, max, min);
        const size = bestSize(text, short, room, max, min);
        if (full >= size && full > min) drawLines(text, lines, full);
        else if (size > min) drawLines(text, short, size);
        else text.remove();
      }
      if (g === gens) return;
      const total = weight(node);
      let t = t0;
      for (const k of node.kids) {
        const share = ((t1 - t0) * weight(k)) / total;
        place(k, g + 1, t, t + share);
        t += share;
      }
    };
    place(tree, 0, 0, 1);
    // Only as tall as the deepest generation drawn, so a short line leaves no empty band.
    const depth = (n) => (n.kids.length ? 1 + Math.max(...n.kids.map(depth)) : 0);
    chart.setAttribute("viewBox", `0 0 ${width} ${edge(Math.min(depth(tree), gens)) + 8}`);
    return chart;
  }

  // --- Toolbar, zoom and pan ----------------------------------------------------------------

  // Zoom by changing the chart's viewBox. Returns a reset function for redraws.
  function zoomable(chart, frame) {
    const base = chart.getAttribute("viewBox").split(" ").map(Number);
    let [x, y, w, h] = base;
    const apply = () => {
      chart.setAttribute("viewBox", `${x} ${y} ${w} ${h}`);
      const zoomed = w < base[2] - 0.5;
      chart.style.touchAction = zoomed ? "none" : "pan-y";
      chart.classList.toggle("fan-zoomed", zoomed);
    };
    const clamp = () => {
      w = Math.min(base[2], Math.max(base[2] / 12, w));
      h = (w * base[3]) / base[2];
      x = Math.min(base[0] + base[2] - w, Math.max(base[0], x));
      y = Math.min(base[1] + base[3] - h, Math.max(base[1], y));
    };
    // Zoom by a factor around a point given as fractions of the visible box.
    const zoom = (factor, fx = 0.5, fy = 0.5) => {
      const nw = w / factor;
      x += (w - nw) * fx;
      y += (h - nw * (base[3] / base[2])) * fy;
      w = nw;
      clamp();
      apply();
    };
    const frac = (e) => {
      const r = chart.getBoundingClientRect();
      return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
    };
    chart.addEventListener(
      "wheel",
      (e) => {
        if (!e.ctrlKey && !e.metaKey) return; // plain scrolling still scrolls the page
        e.preventDefault();
        zoom(Math.exp(-e.deltaY * 0.01), ...frac(e));
      },
      { passive: false }
    );
    // Drag to pan; two pointers pinch to zoom.
    const down = new Map();
    let moved = 0;
    let pinch = 0;
    chart.addEventListener("pointerdown", (e) => {
      down.set(e.pointerId, [e.clientX, e.clientY]);
      if (down.size === 1) moved = 0;
      if (down.size === 2) {
        const [a, b] = [...down.values()];
        pinch = Math.hypot(a[0] - b[0], a[1] - b[1]);
      }
    });
    chart.addEventListener("pointermove", (e) => {
      const last = down.get(e.pointerId);
      if (!last) return;
      const r = chart.getBoundingClientRect();
      if (down.size === 2) {
        down.set(e.pointerId, [e.clientX, e.clientY]);
        const [a, b] = [...down.values()];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) zoom(d / pinch, ((a[0] + b[0]) / 2 - r.left) / r.width, ((a[1] + b[1]) / 2 - r.top) / r.height);
        pinch = d;
        moved += 10;
        return;
      }
      const dx = e.clientX - last[0];
      const dy = e.clientY - last[1];
      down.set(e.pointerId, [e.clientX, e.clientY]);
      if (w >= base[2] - 0.5) return; // nothing to pan at full size
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved > 4 && !chart.hasPointerCapture(e.pointerId)) chart.setPointerCapture(e.pointerId);
      x -= (dx * w) / r.width;
      y -= (dy * h) / r.height;
      clamp();
      apply();
    });
    const up = (e) => {
      down.delete(e.pointerId);
      if (down.size < 2) pinch = 0;
    };
    chart.addEventListener("pointerup", up);
    chart.addEventListener("pointercancel", up);
    // A drag is not a click on the ancestor under the pointer.
    chart.addEventListener(
      "click",
      (e) => {
        if (moved > 4) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true
    );
    apply();
    return {
      zoom,
      reset() {
        [x, y, w, h] = base;
        apply();
      },
    };
  }

  // Remembered per chart kind in this browser; the page works the same without it.
  const remember = {
    get(key, fallback) {
      try {
        const v = parseInt(localStorage.getItem("fan-gens-" + key), 10);
        return Number.isFinite(v) ? v : fallback;
      } catch {
        return fallback;
      }
    },
    set(key, v) {
      try {
        localStorage.setItem("fan-gens-" + key, String(v));
      } catch {}
    },
  };

  function button(label, title, onClick) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "fan-button";
    b.textContent = label;
    b.title = title;
    b.setAttribute("aria-label", title);
    b.addEventListener("click", onClick);
    return b;
  }

  // Wrap a chart in a toolbar. draw(holder, gens) draws into holder and returns the svg.
  function withTools(mount, key, start, min, max, draw) {
    let gens = Math.min(max, Math.max(min, remember.get(key, start)));
    const bar = document.createElement("div");
    bar.className = "fan-tools";
    const holder = document.createElement("div");
    holder.className = "fan-holder";
    mount.replaceChildren(bar, holder);
    const count = document.createElement("span");
    count.className = "fan-count";
    let view;
    const redraw = () => {
      count.textContent = gens + (gens === 1 ? " generation" : " generations");
      fewer.disabled = gens <= min;
      more.disabled = gens >= max;
      view = zoomable(draw(holder, gens), holder);
    };
    const fewer = button("\u2212", "Show one generation fewer", () => {
      gens -= 1;
      remember.set(key, gens);
      redraw();
    });
    const more = button("+", "Show one generation more", () => {
      gens += 1;
      remember.set(key, gens);
      redraw();
    });
    const group = (...nodes) => {
      const s = document.createElement("span");
      s.className = "fan-group";
      s.append(...nodes);
      return s;
    };
    bar.append(
      group(fewer, count, more),
      group(
        button("Zoom in", "Zoom in", () => view.zoom(1.5)),
        button("Zoom out", "Zoom out", () => view.zoom(1 / 1.5)),
        button("Reset", "Show the whole chart", () => view.reset())
      )
    );
    if (mount.requestFullscreen) {
      bar.append(
        group(
          button("Full screen", "Show the chart full screen", () => {
            if (document.fullscreenElement) document.exitFullscreen();
            else mount.requestFullscreen().catch(() => {});
          })
        )
      );
    }
    redraw();
  }

  // --- Pages -------------------------------------------------------------------------------

  const fanMount = document.getElementById("fan");
  const descMount = document.getElementById("desc");
  if (!fanMount && !descMount) return;
  load()
    .then((people) => {
      // People with a page link to it; living people and those without a page do not link.
      const page = (a) => (people.get(a) && people.get(a).pg ? root + "people/" + a + ".html" : null);
      if (fanMount && people.has(fanMount.dataset.person)) {
        const id = fanMount.dataset.person;
        withTools(fanMount, "anc", GENERATIONS, 2, MAX_GENERATIONS, (holder, gens) =>
          fanChart(people, id, holder, page, gens)
        );
      }
      if (!descMount) return;
      const id = descMount.dataset.person;
      if (people.has(id)) {
        withTools(descMount, "desc", DESC_GENERATIONS, 1, MAX_DESC_GENERATIONS, (holder, gens) =>
          descChart(people, id, holder, page, gens)
        );
      }
    })
    .catch(() => {
      for (const m of [fanMount, descMount]) if (m) m.textContent = "The family data could not be loaded.";
    });
})();
