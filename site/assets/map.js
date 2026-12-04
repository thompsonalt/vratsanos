// The map on the Places page: MapLibre GL with open tiles and no key, flat (no tilt, no turn),
// starting on the globe since the families are spread across the world. Countries, states and
// counties are shaded areas; towns and farms are dots sized by how much happened there, and
// gather into larger dots when zoomed out. Data comes from people/places.json, which
// gedcheck writes from the privacy-filtered tree; the list below the map holds the same places.
(function () {
  const mount = document.getElementById("map");
  if (!mount || !window.maplibregl) return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const el = (tag, attrs, ...children) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v) node.setAttribute(k, v);
    node.append(...children);
    return node;
  };
  const ACCENT = "#8a5a2b";

  const style = {
    version: 8,
    projection: { type: "globe" },
    sources: {
      osm: {
        type: "raster",
        tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
        tileSize: 256,
        maxzoom: 19,
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      },
      topo: {
        type: "raster",
        tiles: ["https://cache.kartverket.no/v1/wmts/1.0.0/topo/default/webmercator/{z}/{y}/{x}.png"],
        tileSize: 256,
        minzoom: 6,
        maxzoom: 18,
        bounds: [4.0, 57.8, 31.5, 71.3],
        attribution: '© <a href="https://www.kartverket.no/">Kartverket</a> (CC BY 4.0)',
      },
    },
    layers: [
      { id: "osm", type: "raster", source: "osm" },
      { id: "topo", type: "raster", source: "topo", minzoom: 6 },
    ],
  };

  let map;
  try {
    map = new maplibregl.Map({
      container: mount,
      style,
      center: [-35, 50],
      zoom: 1.6,
      maxPitch: 0,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      cooperativeGestures: true,
    });
  } catch (e) {
    mount.replaceWith(el("p", { class: "hatnote" }, "The map needs WebGL, which this browser does not offer. The places are listed below."));
    return;
  }
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  // Bottom left, so the zoom buttons never sit over a popup's close button.
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-left");

  const byId = new Map();

  // Find an address or place: the reader's words go from their browser to OpenStreetMap's
  // Nominatim and nowhere else; the site keeps nothing. A pin marks what was found.
  let found = null;
  const finder = el("form", { class: "map-find", role: "search" });
  const query = el("input", { type: "search", placeholder: "Find an address or place", "aria-label": "Find an address or place", autocomplete: "off" });
  const status = el("span", { class: "map-find-status", "aria-live": "polite" });
  finder.append(query, el("button", { type: "submit" }, "Find"), status);
  mount.before(finder);
  finder.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = query.value.trim();
    if (!q) return;
    status.textContent = "Looking...";
    fetch("https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" + encodeURIComponent(q))
      .then((r) => r.json())
      .then((hits) => {
        if (!hits.length) {
          status.textContent = "Not found.";
          return;
        }
        status.textContent = "";
        const at = [Number(hits[0].lon), Number(hits[0].lat)];
        if (found) found.remove();
        found = new maplibregl.Marker({ color: "#1d4f91" }).setLngLat(at).addTo(map);
        const view = { center: at, zoom: 15 };
        if (reduce) map.jumpTo(view);
        else map.flyTo({ ...view, duration: 2000, essential: false });
      })
      .catch(() => {
        status.textContent = "The search could not be reached.";
      });
  });

  function popupFor(place) {
    const box = el("div", { class: "map-popup" });
    box.append(el("span", { class: "map-kind" }, place.g ? "Area" : "Place"));
    box.append(el("b", {}, place.n));
    if (place.w) box.append(el("div", { class: "map-within" }, place.w));
    if (place.e.length) {
      const list = el("ul");
      // Entries are list items gedcheck wrote: a linked name and what happened there.
      list.innerHTML = place.e.join("");
      box.append(list);
    }
    const inside = place.c - place.e.length;
    const more = el("a", { href: "#" + place.id, class: "map-more" }, inside > 0 ? `${inside} more inside, in the list` : "In the list");
    more.addEventListener("click", () => {
      const d = document.getElementById(place.id);
      for (let p = d; p; p = p.parentElement && p.parentElement.closest("details")) p.open = true;
    });
    box.append(more);
    return box;
  }

  let popup = null;
  // The picked place stands out: an area outlined and filled darker, a dot ringed.
  const NONE = "";
  function highlight(id) {
    if (!map.getLayer("region-picked-fill")) return;
    for (const layer of ["region-picked-fill", "region-picked-line", "point-picked", "parcel-picked"]) {
      if (map.getLayer(layer)) map.setFilter(layer, ["==", ["get", "id"], id || NONE]);
    }
  }
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && popup) popup.remove();
  });
  function open(place, at, content) {
    if (popup) popup.remove();
    const mine = new maplibregl.Popup({ maxWidth: "22em", closeOnClick: false, closeButton: true })
      .setLngLat(at || [place.lon, place.lat])
      .setDOMContent(content || popupFor(place))
      .addTo(map);
    mine.on("close", () => {
      if (popup === mine) {
        popup = null;
        highlight(null);
      }
    });
    popup = mine;
    highlight(place.id);
  }

  function zoomFor(place) {
    if (!place.g) return 11;
    // A region: zoom to fit its outline.
    return null;
  }

  function go(place) {
    const z = zoomFor(place);
    if (z === null) {
      const b = new maplibregl.LngLatBounds();
      const walk = (c) => (typeof c[0] === "number" ? b.extend(c) : c.forEach(walk));
      walk(place.g.coordinates);
      map.fitBounds(b, { padding: 30, maxZoom: 9, animate: !reduce, duration: 1500 });
    } else if (reduce) map.jumpTo({ center: [place.lon, place.lat], zoom: z });
    else map.flyTo({ center: [place.lon, place.lat], zoom: z, duration: 2000, essential: false });
    open(place);
  }

  map.on("load", () => {
    fetch("places.json")
      .then((r) => r.json())
      .then((data) => {
        const regions = [];
        const points = [];
        for (const p of data.places) {
          byId.set(p.id, p);
          const props = { id: p.id, c: p.c };
          if (p.g) regions.push({ type: "Feature", geometry: p.g, properties: props });
          else points.push({ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: props });
        }
        map.addSource("regions", { type: "geojson", data: { type: "FeatureCollection", features: regions } });
        map.addSource("points", {
          type: "geojson",
          data: { type: "FeatureCollection", features: points },
          cluster: true,
          clusterRadius: 40,
          clusterMaxZoom: 10,
          clusterProperties: { total: ["+", ["get", "c"]] },
        });
        map.addLayer({ id: "region-fill", type: "fill", source: "regions", paint: { "fill-color": ACCENT, "fill-opacity": 0.09 } });
        map.addLayer({ id: "region-line", type: "line", source: "regions", paint: { "line-color": ACCENT, "line-opacity": 0.45, "line-width": 1 } });
        map.addLayer({
          id: "clusters",
          type: "circle",
          source: "points",
          filter: ["has", "point_count"],
          paint: {
            "circle-color": ACCENT,
            "circle-opacity": 0.85,
            "circle-stroke-color": "#fff",
            "circle-stroke-width": 1.5,
            "circle-radius": ["interpolate", ["linear"], ["get", "total"], 1, 10, 50, 16, 500, 26],
          },
        });
        map.addLayer({
          id: "point",
          type: "circle",
          source: "points",
          filter: ["!", ["has", "point_count"]],
          paint: {
            "circle-color": ACCENT,
            "circle-stroke-color": "#fff",
            "circle-stroke-width": 1.5,
            "circle-radius": ["interpolate", ["linear"], ["get", "c"], 1, 5, 10, 8, 100, 13],
          },
        });

        map.addLayer({
          id: "region-picked-fill",
          type: "fill",
          source: "regions",
          filter: ["==", ["get", "id"], NONE],
          paint: { "fill-color": ACCENT, "fill-opacity": 0.28 },
        }, "clusters");
        map.addLayer({
          id: "region-picked-line",
          type: "line",
          source: "regions",
          filter: ["==", ["get", "id"], NONE],
          paint: { "line-color": "#5a3510", "line-width": 3 },
        }, "clusters");
        map.addLayer({
          id: "point-picked",
          type: "circle",
          source: "points",
          filter: ["==", ["get", "id"], NONE],
          paint: {
            "circle-color": "rgba(0,0,0,0)",
            "circle-stroke-color": "#5a3510",
            "circle-stroke-width": 3,
            "circle-radius": ["+", 5, ["interpolate", ["linear"], ["get", "c"], 1, 5, 10, 8, 100, 13]],
          },
        });
        map.on("click", "clusters", (e) => {
          const f = e.features[0];
          map.getSource("points").getClusterExpansionZoom(f.properties.cluster_id).then((zoom) => {
            map.easeTo({ center: f.geometry.coordinates, zoom, duration: reduce ? 0 : 600 });
          });
        });
        map.on("click", (e) => {
          // With a popup open, a tap on the map closes it rather than opening another, so a
          // tap anywhere (most of the globe is a shaded country) gets the reader out.
          if (popup && popup.isOpen()) {
            popup.remove();
            return;
          }
          // A dot wins over the family land around it, and the land over the area.
          const hit = map.queryRenderedFeatures(e.point, { layers: ["point", "clusters"] });
          if (hit.length) {
            if (hit[0].layer.id === "point") open(byId.get(hit[0].properties.id));
            return;
          }
          if (map.getLayer("site-dot")) {
            const mark = map.queryRenderedFeatures(e.point, { layers: ["site-dot"] });
            if (mark.length) {
              const site = sites.get(mark[0].properties.site);
              open({ id: "site-" + site.id, lon: site.lon, lat: site.lat }, null, sitePopup(site));
              return;
            }
          }
          if (map.getLayer("parcel-fill")) {
            const lot = map.queryRenderedFeatures(e.point, { layers: ["parcel-dot", "parcel-fill"] });
            if (lot.length) {
              const parcel = parcels.get(lot[0].properties.id);
              open(parcel, e.lngLat, parcelPopup(parcel));
              return;
            }
          }
          // The smallest area under the tap: the county before the state before the country.
          const areas = map.queryRenderedFeatures(e.point, { layers: ["region-fill"] });
          const smallest = areas
            .map((f) => byId.get(f.properties.id))
            .filter(Boolean)
            .sort((a, b) => a.c - b.c || b.id.length - a.id.length)[0];
          if (smallest) open(smallest, e.lngLat);
        });
        for (const layer of ["point", "clusters", "region-fill"]) {
          map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
          map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
        }

        // "map" buttons in the list below fly to that place.
        for (const b of document.querySelectorAll("button.maplink")) {
          b.addEventListener("click", (ev) => {
            ev.preventDefault();
            const place = byId.get(b.dataset.place);
            if (!place) return;
            mount.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
            go(place);
          });
        }

        fetch("land.json")
          .then((r) => (r.ok ? r.json() : null))
          .then((land) => land && addLand(land))
          .catch(() => {});
      })
      .catch(() => {
        mount.after(el("p", { class: "hatnote" }, "The places could not be loaded onto the map; they are listed below."));
      });
  });

  // Family land (#57): each holding outlined in its family's colour for the years the records
  // show it, and the old county plats laid over the ground they map. A slider picks the year.
  const parcels = new Map();
  const sites = new Map();
  const FAMILY_COLOURS = ["#b5452b", "#2b6cb5", "#3c8a3a", "#8a3a8a", "#b58a1e", "#1e8a8a"];

  // The land panel's words, set when the land loads.
  let words = null;
  function parcelPopup(p) {
    const box = el("div", { class: "map-popup" });
    box.append(el("span", { class: "map-kind" }, words.kind));
    box.append(el("b", {}, p.who));
    box.append(el("div", { class: "map-within" }, p.legal.join("; ")));
    const years = p.from === p.to ? String(p.from) : `${p.from} to ${p.to}`;
    box.append(el("p", {}, `${p.how}. Records: ${years}. `, el("span", { class: "label label-" + p.label }, p.label)));
    const src = p.page ? el("a", { href: p.page }, p.source) : el("span", {}, p.source);
    box.append(el("p", { class: "map-source" }, "Source: ", src));
    return box;
  }

  function sitePopup(p) {
    const box = el("div", { class: "map-popup" });
    box.append(el("span", { class: "map-kind" }, "Heritage site"));
    box.append(el("b", {}, p.name));
    box.append(el("p", {}, p.what));
    box.append(el("p", { class: "map-source" }, "Source: ", el("a", { href: p.url }, "Kulturminnesøk"), ", Riksantikvaren"));
    return box;
  }

  // Heritage sites on or near family land: always shown, a small diamond-like square.
  function addSites(list) {
    if (!list || !list.length) return;
    for (const p of list) sites.set(p.id, p);
    map.addSource("sites", {
      type: "geojson",
      data: { type: "FeatureCollection", features: list.map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: { id: "site-" + p.id, site: p.id } })) },
    });
    map.addLayer({
      id: "site-dot",
      type: "circle",
      source: "sites",
      minzoom: 9,
      paint: { "circle-color": "#2f5d3a", "circle-radius": 5, "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 },
    }, "clusters");
    map.on("mouseenter", "site-dot", () => (map.getCanvas().style.cursor = "pointer"));
    map.on("mouseleave", "site-dot", () => (map.getCanvas().style.cursor = ""));
  }

  function addLand(land) {
    words = land.words;
    addSites(land.sites);
    if (!land.parcels.length && !land.plats.length) return;
    const families = [...new Set(land.parcels.map((p) => p.family))];
    const colour = ["match", ["get", "family"]];
    families.forEach((f, i) => colour.push(f, FAMILY_COLOURS[i % FAMILY_COLOURS.length]));
    colour.push(ACCENT);
    const fills = [];
    const lines = [];
    const dots = [];
    for (const p of land.parcels) {
      parcels.set(p.id, p);
      const props = { id: p.id, family: p.family, from: p.from, to: p.to };
      fills.push({ type: "Feature", geometry: { type: "MultiPolygon", coordinates: p.fill }, properties: props });
      lines.push({ type: "Feature", geometry: { type: "MultiLineString", coordinates: p.line }, properties: props });

      // The middle of the holding, for its dot when zoomed out and for its popup.
      const pts = p.line.flat();
      p.lon = pts.reduce((a, c) => a + c[0], 0) / pts.length;
      p.lat = pts.reduce((a, c) => a + c[1], 0) / pts.length;
      dots.push({ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: props });
    }
    // A plat's image loads the first time its year is picked; it lies under every other layer
    // drawn from the family's data.
    function platLayer(i) {
      const id = "plat-" + i;
      if (!map.getLayer(id)) {
        const plat = land.plats[i];
        map.addSource(id, { type: "image", url: plat.url, coordinates: plat.corners });
        map.addLayer({ id, type: "raster", source: id, paint: { "raster-opacity": 0.85, "raster-fade-duration": 0 } }, "region-fill");
      }
      return id;
    }
    map.addSource("parcels", { type: "geojson", data: { type: "FeatureCollection", features: fills } });
    map.addSource("parcel-edges", { type: "geojson", data: { type: "FeatureCollection", features: lines } });
    map.addLayer({ id: "parcel-fill", type: "fill", source: "parcels", paint: { "fill-color": colour, "fill-opacity": 0.35 } }, "clusters");
    map.addLayer({ id: "parcel-line", type: "line", source: "parcel-edges", paint: { "line-color": colour, "line-width": 2.5 } }, "clusters");
    map.addSource("parcel-dots", { type: "geojson", data: { type: "FeatureCollection", features: dots } });
    // Zoomed out a holding is too small to see; a dot in its family's colour stands in.
    map.addLayer({
      id: "parcel-dot",
      type: "circle",
      source: "parcel-dots",
      maxzoom: 11,
      paint: { "circle-color": colour, "circle-radius": 6, "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 },
    }, "clusters");
    map.addLayer({
      id: "parcel-picked",
      type: "line",
      source: "parcel-edges",
      filter: ["==", ["get", "id"], NONE],
      paint: { "line-color": "#000", "line-width": 4 },
    }, "clusters");
    for (const layer of ["parcel-fill", "parcel-dot"]) {
      map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
    }

    // The years the slider stops at: every year a record or a plat shows.
    const years = [...new Set([...land.parcels.flatMap((p) => [p.from, p.to]), ...land.plats.flatMap((p) => [p.year, p.to])])].sort((a, b) => a - b);
    const count = (y) => land.parcels.filter((p) => p.from <= y && y <= p.to).length;
    let start = years.reduce((best, y) => (count(y) > count(best) ? y : best), years[0]);

    const panel = el("div", { class: "land-panel" });
    const head = el("p", { class: "land-head" }, el("b", {}, words.heading + " "));
    const show = el("button", { type: "button", class: "land-go" }, words.show);
    head.append(show);
    const slider = el("input", { type: "range", min: "0", max: String(years.length - 1), step: "1", id: "land-year", "aria-label": "Year" });
    slider.value = String(years.indexOf(start));
    const out = el("output", { for: "land-year", class: "land-year" });
    const platBox = el("input", { type: "checkbox", id: "land-plats" });
    platBox.checked = true;
    const platLabel = el("label", { for: "land-plats" }, " " + words.plats);
    const note = el("p", { class: "land-note" });
    const held = el("ul", { class: "land-held" });
    const key = el("ul", { class: "land-key" });
    families.forEach((f, i) => {
      const sw = el("span", { class: "land-swatch" });
      sw.style.background = FAMILY_COLOURS[i % FAMILY_COLOURS.length];
      key.append(el("li", {}, sw, f));
    });
    panel.append(head, el("div", { class: "land-row" }, slider, out), el("div", { class: "land-row" }, platBox, platLabel), key, held, note);
    mount.after(panel);

    // fitBounds leaves maxZoom to the camera it flies to, which ignores it, so a small place
    // filled the screen. The zoom is capped here: 17 shows a town block with its streets.
    function fitLand(b, padding) {
      const cam = map.cameraForBounds(b, { padding });
      if (!cam) return;
      map.flyTo({ ...cam, zoom: Math.min(cam.zoom, 17), animate: !reduce, duration: 1500 });
    }
    function inYearOf(y) {
      return land.parcels.filter((p) => p.from <= y && y <= p.to);
    }
    function fly(p) {
      mount.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
      const b = new maplibregl.LngLatBounds();
      for (const seg of p.line) for (const c of seg) b.extend(c);
      fitLand(b, 60);
      open(p, [p.lon, p.lat], parcelPopup(p));
    }
    let current = null;
    function setYear(y) {
      current = y;
      out.textContent = String(y);
      // Each holding of the year by name and place; a tap flies to it.
      held.replaceChildren(
        ...inYearOf(y).map((p) => {
          const sw = el("span", { class: "land-swatch" });
          sw.style.background = FAMILY_COLOURS[families.indexOf(p.family) % FAMILY_COLOURS.length];
          const b = el("button", { type: "button", class: "land-item" }, sw, `${p.who}: ${p.legal.join("; ")}`);
          b.addEventListener("click", () => fly(p));
          return el("li", {}, b);
        }),
      );
      const inYear = ["all", ["<=", ["get", "from"], y], [">=", ["get", "to"], y]];
      for (const id of ["parcel-fill", "parcel-line", "parcel-dot"]) map.setFilter(id, inYear);
      // A plat stands from its year to its last year.
      const shows = (p) => p.year <= y && y <= p.to;
      const plats = land.plats.filter(shows);
      land.plats.forEach((p, i) => {
        const on = shows(p) && platBox.checked;
        if (on) map.setLayoutProperty(platLayer(i), "visibility", "visible");
        else if (map.getLayer("plat-" + i)) map.setLayoutProperty("plat-" + i, "visibility", "none");
      });
      const n = count(y);
      note.replaceChildren(`${y}: ${n === 0 ? words.none : n === 1 ? words.one : `${n} ${words.many}`}.`);
      if (plats.length && platBox.checked) {
        // Each plat named and credited, linked to its source page.
        const list = el("ul", { class: "land-plats" });
        for (const p of plats) {
          const name = p.page ? el("a", { href: p.page }, p.title) : el("span", {}, p.title);
          list.append(el("li", {}, name, p.credit ? `. ${p.credit}` : ""));
        }
        note.append(el("span", {}, " " + (plats.length > 1 ? words.shown_many : words.shown_one)), list);
      }
    }
    slider.addEventListener("input", () => setYear(years[Number(slider.value)]));
    platBox.addEventListener("change", () => setYear(years[Number(slider.value)]));
    // The year's holdings, or every holding when the year has none.
    show.addEventListener("click", () => {
      const list = inYearOf(current);
      if (list.length === 1) return fly(list[0]);
      const b = new maplibregl.LngLatBounds();
      for (const p of list.length ? list : land.parcels) for (const seg of p.line) for (const c of seg) b.extend(c);
      mount.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
      fitLand(b, 40);
    });
    setYear(start);
  }

})();
