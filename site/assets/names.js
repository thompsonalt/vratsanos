// Search keys for names, shared by the People filter and the family-view finder.
//
// Records spell one name many ways (Berg, Behrg, Beirg, Bergg, Bergd; Kvåle, Qvale;
// Hollm, Holm; Carlsen, Karlsen; Simpson, Simson), so both the names and what is typed
// are reduced to the same key before matching. The rules are coarse on purpose: a search that
// shows a few extra people beats one that misses the person in another spelling.
window.nameKey = function (text) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // å to a, ö to o, é to e
    .replace(/ø/g, "o")
    .replace(/æ/g, "e")
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((word) =>
      word
        .replace(/q/g, "k")
        .replace(/c/g, "k")
        .replace(/w/g, "v")
        .replace(/ph/g, "f")
        .replace(/(.)h/g, "$1") // a silent h after the first letter: Behrg, Thomas
        .replace(/ei/g, "e") // Beirg
        .replace(/mps/g, "ms") // Simpson
        .replace(/(.)\1+/g, "$1") // Bergg, Hollm
        .replace(/([ln])d$/, "$1"), // a final d after l or n: Vold, Vol
    )
    .join(" ");
};
