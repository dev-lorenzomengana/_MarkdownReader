// Esegui con: node src/layout.test.ts
import assert from "node:assert/strict";
import { openTab, closeTab, moveTab, resize, resizeRows, dropPath, parseLayout, groupsOf, emptyLayout } from "./layout.ts";

const tabs = (l: ReturnType<typeof openTab>) => l.cols.map((c) => c.groups.map((g) => g.tabs));

let l = openTab(openTab(emptyLayout, "a.md"), "b.md");
assert.deepEqual(groupsOf(l), [{ id: 0, tabs: ["a.md", "b.md"], active: "b.md" }]);
assert.equal(groupsOf(openTab(l, "a.md"))[0].tabs.length, 2, "riaprire non duplica");

// trascina b sul bordo destro → nuova colonna a metà larghezza
l = moveTab(l, 0, "b.md", { group: 0, side: "right" });
assert.deepEqual(tabs(l), [[["a.md"]], [["b.md"]]]);
assert.deepEqual(l.sizes, [0.5, 0.5]);
assert.equal(l.focus, 1);

// trascina a sul bordo sinistro della colonna di b: il gruppo sorgente si svuota e sparisce
const m = moveTab(l, 0, "a.md", { group: 1, side: "left" });
assert.deepEqual(tabs(m), [[["a.md"]], [["b.md"]]]);
assert.ok(Math.abs(m.sizes[0] + m.sizes[1] - 1) < 1e-9);

// sposta a dentro la colonna di b
const c = moveTab(l, 0, "a.md", { group: 1, side: "center" });
assert.deepEqual(groupsOf(c), [{ id: 1, tabs: ["b.md", "a.md"], active: "a.md" }]);
assert.deepEqual(c.sizes, [1]);
assert.equal(c.focus, 0);

// bordo inferiore → gruppo sotto, nella stessa colonna
const v = openTab(l, "c.md", { group: 0, side: "bottom" });
assert.deepEqual(tabs(v), [[["a.md"], ["c.md"]], [["b.md"]]]);
assert.deepEqual(v.cols[0].sizes, [0.5, 0.5]);
assert.equal(v.focus, 1, "indice piatto: colonna 0 riga 1");
assert.equal(groupsOf(v)[2].tabs[0], "b.md");
// sposta b sopra a: la colonna di b si svuota e sparisce
const up = moveTab(v, 2, "b.md", { group: 0, side: "top" });
assert.deepEqual(tabs(up), [[["b.md"], ["a.md"], ["c.md"]]]);
assert.equal(up.focus, 0);
assert.equal(new Set(groupsOf(up).map((g) => g.id)).size, 3, "id dei gruppi unici e stabili");
assert.ok(Math.abs(up.cols[0].sizes.reduce((a, b) => a + b) - 1) < 1e-9);
// chiudere il gruppo in mezzo ridistribuisce le altezze in proporzione (b 0.25, c 0.5 → 1/3, 2/3)
assert.deepEqual(closeTab(up, 1, "a.md").cols[0].sizes, [1 / 3, 2 / 3]);
assert.ok(Math.abs(resizeRows(v, 0, 0, 0.9).cols[0].sizes[1] - 0.1) < 1e-9, "nessun gruppo sotto il 10%");

// chiudere la scheda attiva attiva quella accanto
const x = closeTab(openTab(openTab(openTab(emptyLayout, "1"), "2"), "3"), 0, "3");
assert.equal(groupsOf(x)[0].active, "2");

assert.ok(Math.abs(resize(l, 0, 0.9).sizes[1] - 0.1) < 1e-9, "nessuna colonna sotto il 10%");
assert.deepEqual(groupsOf(dropPath(l, "b.md")), [{ id: 0, tabs: ["a.md"], active: "a.md" }]);
assert.deepEqual(closeTab(closeTab(l, 0, "a.md"), 0, "b.md"), emptyLayout);
assert.deepEqual(parseLayout({ groups: "rotto" }), emptyLayout);
assert.deepEqual(parseLayout(JSON.parse(JSON.stringify(v))), v);
// sessione salvata col vecchio formato (solo colonne)
const legacy = { groups: [{ tabs: ["a.md"], active: "a.md" }, { tabs: ["b.md"], active: "b.md" }], sizes: [0.3, 0.7], focus: 1 };
assert.deepEqual(parseLayout(legacy), { cols: [{ groups: [{ ...legacy.groups[0], id: 0 }], sizes: [1] }, { groups: [{ ...legacy.groups[1], id: 1 }], sizes: [1] }], sizes: [0.3, 0.7], focus: 1 });

console.log("layout ok");
