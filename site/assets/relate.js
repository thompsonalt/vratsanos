// "How are you related?" on person pages. Reads people/people.json, asks who the reader is
// (remembered in this browser only), finds the closest common ancestors through both parents,
// and says the relationship in words with a chart of the two lines down from them. Each step
// shows its link label, and the sentence names the weakest link on the way (#54).

(function () {
  const script = document.currentScript;
  const root = script.dataset.root || "";
  const box = document.getElementById("kin");
  if (!box) return;
  const target = box.dataset.person;
  const KEY = "family-history-me";
  const STRENGTH = { proven: 3, supported: 2, traditional: 1, open: 0 };

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function fold(s) {
    return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ø/g, "o").replace(/æ/g, "ae").toLowerCase();
  }

  // Every ancestor of `id` by the fewest generations, with the child it was reached through
  // and the label of that link.
  function up(people, id) {
    const out = new Map([[id, { d: 0 }]]);
    const queue = [id];
    while (queue.length) {
      const c = queue.shift();
      const p = people.get(c);
      if (!p) continue;
      for (const k of ["f", "m"]) {
        if (!p[k]) continue;
        const [pid, label] = p[k];
        if (out.has(pid)) continue;
        out.set(pid, { d: out.get(c).d + 1, child: c, label });
        queue.push(pid);
      }
    }
    return out;
  }

  // The line from an ancestor down to `id`: [{id, label of the link to the person above}].
  function line(ups, ancestor) {
    const out = [{ id: ancestor }];
    let at = ancestor;
    while (ups.get(at).child) {
      const step = ups.get(at);
      out.push({ id: step.child, label: step.label });
      at = step.child;
    }
    return out;
  }

  function ordinal(n) {
    const s = ["th", "st", "nd", "rd"];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  function greats(n, word) {
    if (n <= 0) return word;
    if (n === 1) return "great-" + word;
    return ordinal(n) + " great-" + word;
  }

  function sexed(p, male, female, either) {
    return p && p.g === "M" ? male : p && p.g === "F" ? female : either;
  }

  // What B is to A, from the generations each is below the common ancestor.
  function words(b, dA, dB, half) {
    const h = half ? "half-" : "";
    if (dB === 0) {
      const base = sexed(b, "father", "mother", "parent");
      if (dA === 1) return base;
      return greats(dA - 2, "grand" + base);
    }
    if (dA === 0) {
      const base = sexed(b, "son", "daughter", "child");
      if (dB === 1) return base;
      return greats(dB - 2, "grand" + base);
    }
    if (dA === 1 && dB === 1) return h + sexed(b, "brother", "sister", "sibling");
    if (dA === 1) {
      const base = sexed(b, "nephew", "niece", "nephew or niece");
      if (dB === 2) return h + base;
      return h + greats(dB - 3, "grand" + base);
    }
    if (dB === 1) {
      const base = sexed(b, "uncle", "aunt", "uncle or aunt");
      if (dA === 2) return h + base;
      return h + greats(dA - 2, base);
    }
    const degree = Math.min(dA, dB) - 1;
    const removed = Math.abs(dA - dB);
    const times = ["", " once removed", " twice removed"][removed] || " " + removed + " times removed";
    return h + ordinal(degree) + " cousin" + times;
  }

  // The closest blood relationship, or null.
  function blood(people, a, b) {
    const ua = up(people, a);
    const ub = up(people, b);
    let best = null;
    for (const [id, sa] of ua) {
      const sb = ub.get(id);
      if (!sb) continue;
      const key = [sa.d + sb.d, Math.max(sa.d, sb.d)];
      if (!best || key[0] < best.key[0] || (key[0] === best.key[0] && key[1] < best.key[1])) {
        best = { key, ids: [id], dA: sa.d, dB: sb.d };
      } else if (key[0] === best.key[0] && key[1] === best.key[1]) {
        best.ids.push(id);
      }
    }
    if (!best) return null;
    const top = best.ids[0];
    const spouse = best.ids.length > 1 ? best.ids[1] : null;
    const lineA = line(ua, top);
    const lineB = line(ub, top);
    // Two common ancestors at the same distance are a couple. With one, the two lines are
    // half-relatives only when the other parents below them are both known and differ.
    let half = false;
    if (!spouse && best.dA > 0 && best.dB > 0) {
      const other = (id) => {
        const p = people.get(id);
        const k = p && p.f && p.f[0] === top ? "m" : "f";
        return p && p[k] ? p[k][0] : null;
      };
      const oa = other(lineA[1].id);
      const ob = other(lineB[1].id);
      half = oa !== null && ob !== null && oa !== ob;
    }
    return {
      top,
      spouse,
      dA: best.dA,
      dB: best.dB,
      half,
      lineA,
      lineB,
    };
  }

  function weakest(steps) {
    let w = "proven";
    for (const s of steps) if (s.label && STRENGTH[s.label] < STRENGTH[w]) w = s.label;
    return w;
  }

  function card(people, id, label, you) {
    const p = people.get(id);
    const c = el(p && p.pg ? "a" : "span", "kin-card" + (you ? " kin-you" : ""));
    if (p && p.pg) c.href = id + ".html";
    c.appendChild(el("span", "fname", p ? p.n : "Unknown"));
    const yrs = p ? p.y || (p.lv ? "living" : "") : "";
    if (yrs) c.appendChild(el("span", "fyears", yrs));
    const wrap = el("div", "kin-step");
    if (label) {
      const l = el("span", "label label-" + label, label);
      wrap.appendChild(el("div", "kin-link")).appendChild(l);
    }
    wrap.appendChild(c);
    return wrap;
  }

  function chart(people, r, me) {
    const out = el("div", "kin-chart");
    const top = el("div", "kin-top");
    top.appendChild(card(people, r.top, null, r.top === me));
    if (r.spouse) {
      top.appendChild(el("span", "kin-and", "and"));
      top.appendChild(card(people, r.spouse, null, false));
    }
    out.appendChild(top);
    const cols = el("div", "kin-cols");
    for (const [steps, isMe] of [[r.lineA, true], [r.lineB, false]]) {
      if (steps.length < 2) continue;
      const col = el("div", "kin-col");
      col.appendChild(el("div", "kin-col-head", isMe ? "Your line" : "Their line"));
      for (const s of steps.slice(1)) col.appendChild(card(people, s.id, s.label, s.id === me));
      cols.appendChild(col);
    }
    out.appendChild(cols);
    return out;
  }

  function explain(people, me) {
    const them = people.get(target);
    const out = el("div", "kin-result");
    if (me === target) {
      out.appendChild(el("p", null, "This is you."));
      return out;
    }
    let r = blood(people, me, target);
    let via = null;
    if (!r) {
      // Not by blood: perhaps the spouse of a relative.
      for (const f of them.fams || []) {
        if (!f.sp) continue;
        const s = blood(people, me, f.sp);
        if (s) {
          r = s;
          via = f.sp;
          break;
        }
      }
    }
    let mine = null;
    if (!r) {
      // Or a blood relative of your own spouse.
      for (const f of people.get(me).fams || []) {
        if (!f.sp) continue;
        const s = blood(people, f.sp, target);
        if (s) {
          r = s;
          mine = f.sp;
          break;
        }
      }
    }
    if (!r) {
      out.appendChild(el("p", null, "No connection found in this tree yet, by blood or by marriage."));
      return out;
    }
    const spouseOf = via ? people.get(via) : null;
    const rel = via ? words(spouseOf, r.dA, r.dB, r.half) : words(them, r.dA, r.dB, r.half);
    const p = el("p", "kin-sentence");
    p.appendChild(el("b", null, them.n));
    if (mine) {
      const sp = people.get(mine);
      p.appendChild(document.createTextNode(" is the " + rel + " of your " + sexed(sp, "husband", "wife", "spouse") + ", "));
      p.appendChild(el("b", null, sp.n));
      p.appendChild(document.createTextNode("."));
    } else if (via) {
      p.appendChild(document.createTextNode(" is the " + sexed(them, "husband", "wife", "spouse") + " of your " + rel + ", "));
      p.appendChild(el("b", null, spouseOf.n));
      p.appendChild(document.createTextNode("."));
    } else {
      p.appendChild(document.createTextNode(" is your " + rel + "."));
    }
    out.appendChild(p);
    const steps = r.lineA.concat(r.lineB);
    const w = weakest(steps);
    const note = el("p", "hatnote");
    const topP = people.get(r.top);
    if (r.dA > 0 && r.dB > 0) {
      note.textContent =
        "Closest common ancestor" + (r.spouse ? "s: " : ": ") + topP.n + (r.spouse ? " and " + people.get(r.spouse).n : "") +
        ", " + r.dA + (r.dA === 1 ? " generation" : " generations") + " above " + (mine ? people.get(mine).n : "you") + ". ";
    }
    note.appendChild(document.createTextNode("Weakest link on the way: "));
    note.appendChild(el("span", "label label-" + w, w));
    note.appendChild(document.createTextNode("."));
    out.appendChild(note);
    out.appendChild(chart(people, r, mine || me));
    return out;
  }

  function picker(people, onPick) {
    const wrap = el("div", "kin-pick");
    const label = el("label", null, "Who are you? Type your name, or a relative's.");
    const input = el("input");
    input.type = "search";
    input.id = "kin-input";
    input.autocomplete = "off";
    input.placeholder = "Your name";
    label.htmlFor = "kin-input";
    const list = el("ul", "kin-options");
    const all = [...people.values()].map((p) => [fold(p.n), p]);
    input.addEventListener("input", () => {
      list.textContent = "";
      const q = fold(input.value.trim());
      if (q.length < 2) return;
      const words = q.split(/\s+/);
      const hits = all.filter(([n]) => words.every((w) => n.includes(w))).slice(0, 8);
      for (const [, p] of hits) {
        const li = el("li");
        const b = el("button", null, p.n);
        b.type = "button";
        b.appendChild(el("span", "fyears", " " + (p.y || (p.lv ? "living" : ""))));
        b.addEventListener("click", () => onPick(p.id));
        li.appendChild(b);
        list.appendChild(li);
      }
      if (!hits.length) list.appendChild(el("li", "kin-none", "No one by that name."));
    });
    wrap.append(label, input, list);
    return wrap;
  }

  function store(id) {
    try {
      if (id) localStorage.setItem(KEY, id);
      else localStorage.removeItem(KEY);
    } catch (e) {
      // Private windows refuse storage; the finder still works for this visit.
    }
  }

  function saved() {
    try {
      return localStorage.getItem(KEY);
    } catch (e) {
      return null;
    }
  }

  function render(people, me) {
    box.textContent = "";
    if (!me || !people.has(me)) {
      box.appendChild(picker(people, (id) => {
        store(id);
        render(people, id);
      }));
      return;
    }
    const head = el("p", "kin-me");
    head.appendChild(document.createTextNode("You: "));
    head.appendChild(el("b", null, people.get(me).n));
    const change = el("button", "kin-change", "Change");
    change.type = "button";
    change.addEventListener("click", () => {
      store(null);
      render(people, null);
      const i = document.getElementById("kin-input");
      if (i) i.focus();
    });
    head.appendChild(document.createTextNode(" "));
    head.appendChild(change);
    box.appendChild(head);
    box.appendChild(explain(people, me));
  }

  fetch(root + "people/people.json")
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
    .then((list) => render(new Map(list.map((p) => [p.id, p])), saved()))
    .catch(() => {
      box.textContent = "The relationship finder could not load.";
    });
})();
