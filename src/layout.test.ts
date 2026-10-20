// Esegui con: node src/layout.test.ts
import assert from "node:assert/strict";
import { openTab, closeTab, moveTab, resize, dropPath, parseLayout, emptyLayout } from "./layout.ts";

let l = openTab(openTab(emptyLayout, "a.md"), "b.md");
assert.deepEqual(l.groups, [{ tabs: ["a.md", "b.md"], active: "b.md" }]);
assert.equal(openTab(l, "a.md").groups[0].tabs.length, 2, "riaprire non duplica");

// trascina b sul bordo destro → nuova colonna a metà larghezza
l = moveTab(l, 0, "b.md", { group: 0, side: "right" });
assert.deepEqual(l.groups.map((g) => g.tabs), [["a.md"], ["b.md"]]);
assert.deepEqual(l.sizes, [0.5, 0.5]);
assert.equal(l.focus, 1);

// trascina a sul bordo sinistro della colonna di b: il gruppo sorgente si svuota e sparisce
const m = moveTab(l, 0, "a.md", { group: 1, side: "left" });
assert.deepEqual(m.groups.map((g) => g.tabs), [["a.md"], ["b.md"]]);
assert.ok(Math.abs(m.sizes[0] + m.sizes[1] - 1) < 1e-9);

// sposta a dentro la colonna di b
const c = moveTab(l, 0, "a.md", { group: 1, side: "center" });
assert.deepEqual(c.groups, [{ tabs: ["b.md", "a.md"], active: "a.md" }]);
assert.deepEqual(c.sizes, [1]);
assert.equal(c.focus, 0);

// chiudere la scheda attiva attiva quella accanto
const x = closeTab(openTab(openTab(openTab(emptyLayout, "1"), "2"), "3"), 0, "3");
assert.equal(x.groups[0].active, "2");

assert.ok(Math.abs(resize(l, 0, 0.9).sizes[1] - 0.1) < 1e-9, "nessuna colonna sotto il 10%");
assert.deepEqual(dropPath(l, "b.md").groups, [{ tabs: ["a.md"], active: "a.md" }]);
assert.deepEqual(closeTab(closeTab(l, 0, "a.md"), 0, "b.md"), emptyLayout);
assert.deepEqual(parseLayout({ groups: "rotto" }), emptyLayout);
assert.deepEqual(parseLayout(JSON.parse(JSON.stringify(l))), l);

console.log("layout ok");
