// Layout stile VS Code: colonne affiancate, ognuna con uno o più gruppi di schede impilati.
// Funzioni pure (niente React, niente Tauri) → testabili con `node src/layout.test.ts`.
// I gruppi si indicano con un indice "piatto" (colonna per colonna, dall'alto in basso): focus, zone e DOM usano quello.
// ponytail: due livelli (colonne → righe), non un albero di split arbitrario. Copre i casi reali; dividere
// in colonne dentro una riga richiederebbe l'albero.

// id: identità stabile del gruppo (l'indice piatto cambia quando se ne chiude uno) → chiavi React e scroll.
export type Group = { id: number; tabs: string[]; active: string | null };
export type Column = { groups: Group[]; sizes: number[] }; // sizes = altezze relative dei gruppi
export type Layout = { cols: Column[]; sizes: number[]; focus: number }; // sizes = larghezze relative delle colonne
/** Dove cade un file trascinato: dentro un gruppo, o su un suo bordo per crearne uno nuovo accanto. */
export type Zone = { group: number; side: "center" | "left" | "right" | "top" | "bottom" };

export const emptyLayout: Layout = { cols: [{ groups: [{ id: 0, tabs: [], active: null }], sizes: [1] }], sizes: [1], focus: 0 };
const MIN_SIZE = 0.1;

/** Tutti i gruppi in ordine piatto. */
export const groupsOf = (l: Layout): Group[] => l.cols.flatMap((c) => c.groups);

const newGroup = (l: Layout): Group => ({ id: Math.max(...groupsOf(l).map((g) => g.id)) + 1, tabs: [], active: null });

/** Indice piatto → [colonna, riga]. */
function at(l: Layout, gi: number): [number, number] {
  for (let c = 0; c < l.cols.length; c++) {
    if (gi < l.cols[c].groups.length) return [c, gi];
    gi -= l.cols[c].groups.length;
  }
  throw new RangeError("gruppo inesistente");
}

/** [colonna, riga] → indice piatto. */
const flat = (l: Layout, c: number, r: number) => l.cols.slice(0, c).reduce((n, col) => n + col.groups.length, r);

const clone = (l: Layout): Layout => ({
  ...l,
  sizes: [...l.sizes],
  cols: l.cols.map((c) => ({ sizes: [...c.sizes], groups: c.groups.map((g) => ({ ...g, tabs: [...g.tabs] })) })),
});

/** Apre `path` nella zona indicata (default: gruppo con il focus). Se è già lì, lo attiva. */
export function openTab(l: Layout, path: string, z: Zone = { group: l.focus, side: "center" }): Layout {
  const n = clone(l);
  let [c, r] = at(n, z.group);
  if (z.side === "left" || z.side === "right") {
    const nc = z.side === "left" ? c : c + 1;
    n.sizes[c] /= 2;
    n.sizes.splice(nc, 0, n.sizes[c]);
    n.cols.splice(nc, 0, { groups: [newGroup(n)], sizes: [1] });
    [c, r] = [nc, 0];
  } else if (z.side === "top" || z.side === "bottom") {
    const col = n.cols[c];
    const nr = z.side === "top" ? r : r + 1;
    col.sizes[r] /= 2;
    col.sizes.splice(nr, 0, col.sizes[r]);
    col.groups.splice(nr, 0, newGroup(n));
    r = nr;
  }
  const g = n.cols[c].groups[r];
  if (!g.tabs.includes(path)) g.tabs.push(path);
  g.active = path;
  n.focus = flat(n, c, r);
  return n;
}

const mapGroups = (l: Layout, f: (g: Group, gi: number) => Group): Layout => {
  let gi = 0;
  return { ...l, cols: l.cols.map((c) => ({ ...c, groups: c.groups.map((g) => f(g, gi++)) })) };
};

export const activate = (l: Layout, gi: number, path: string): Layout => ({
  ...mapGroups(l, (g, i) => (i === gi ? { ...g, active: path } : g)),
  focus: gi,
});

export const closeTab = (l: Layout, gi: number, path: string): Layout =>
  prune(mapGroups(l, (g, i) => (i === gi ? without(g, path) : g)));

/** Toglie un file da tutti i gruppi (es. file sparito dal disco al riavvio). */
export const dropPath = (l: Layout, path: string): Layout => prune(mapGroups(l, (g) => without(g, path)));

/** Sposta una scheda dal gruppo `from` alla zona `z`. */
export function moveTab(l: Layout, from: number, path: string, z: Zone): Layout {
  if (z.side === "center" && z.group === from) return activate(l, from, path);
  // tolta dalla sorgente senza potare → gli indici restano validi per openTab; si pota alla fine
  const removed = mapGroups(l, (g, i) => (i === from ? without(g, path) : g));
  return prune(openTab(removed, path, z));
}

function shift(sizes: number[], i: number, delta: number): number[] {
  const s = [...sizes];
  const pair = s[i] + s[i + 1];
  s[i] = Math.min(pair - MIN_SIZE, Math.max(MIN_SIZE, s[i] + delta));
  s[i + 1] = pair - s[i];
  return s;
}

/** Sposta il divisore tra la colonna `i` e `i+1` di `delta` (frazione della larghezza totale). */
export const resize = (l: Layout, i: number, delta: number): Layout => ({ ...l, sizes: shift(l.sizes, i, delta) });

/** Sposta il divisore tra il gruppo `i` e `i+1` della colonna `col` (frazione dell'altezza della colonna). */
export const resizeRows = (l: Layout, col: number, i: number, delta: number): Layout => ({
  ...l,
  cols: l.cols.map((c, ci) => (ci === col ? { ...c, sizes: shift(c.sizes, i, delta) } : c)),
});

function without(g: Group, path: string): Group {
  const idx = g.tabs.indexOf(path);
  if (idx < 0) return g;
  const tabs = g.tabs.filter((t) => t !== path);
  // come VS Code: chiudendo la scheda attiva si passa a quella accanto
  const active = g.active === path ? (tabs[Math.min(idx, tabs.length - 1)] ?? null) : g.active;
  return { ...g, tabs, active };
}

const normalize = (s: number[]) => {
  const total = s.reduce((a, b) => a + b, 0);
  return s.map((x) => x / total);
};

/** Elimina gruppi e colonne vuoti (tenendone sempre almeno uno) e ridistribuisce lo spazio. */
function prune(l: Layout): Layout {
  const all = groupsOf(l);
  if (all.every((g) => g.tabs.length)) return l;
  // il focus resta sul gruppo che lo aveva, o passa all'ultimo rimasto prima di lui
  let focus = 0;
  let k = 0;
  all.forEach((g, i) => {
    if (!g.tabs.length) return;
    if (i <= l.focus) focus = k;
    k++;
  });
  const kept = l.cols
    .map((c, ci) => {
      const rows = c.groups.map((_, r) => r).filter((r) => c.groups[r].tabs.length);
      return { ci, col: { groups: rows.map((r) => c.groups[r]), sizes: normalize(rows.map((r) => c.sizes[r])) } };
    })
    .filter((x) => x.col.groups.length);
  if (!kept.length) return emptyLayout;
  return { cols: kept.map((x) => x.col), sizes: normalize(kept.map((x) => l.sizes[x.ci])), focus };
}

const isGroup = (g: Group) => Array.isArray(g?.tabs) && g.tabs.every((t) => typeof t === "string");
const sized = (xs: unknown[], s: unknown) => xs.length > 0 && Array.isArray(s) && s.length === xs.length;

/** Valida un layout letto da localStorage: se è corrotto si riparte puliti. Accetta anche il vecchio formato a sole colonne. */
export function parseLayout(raw: unknown): Layout {
  const old = raw as { groups: Group[]; sizes: number[]; focus: number };
  const l: Layout = Array.isArray(old?.groups)
    ? { cols: old.groups.map((g) => ({ groups: [g], sizes: [1] })), sizes: old.sizes, focus: old.focus }
    : (raw as Layout);
  const ok =
    Array.isArray(l?.cols) &&
    sized(l.cols, l.sizes) &&
    l.cols.every((c) => Array.isArray(c?.groups) && sized(c.groups, c.sizes) && c.groups.every(isGroup));
  if (!ok) return emptyLayout;
  // sessioni salvate prima degli id (o con id rovinati): si rinumerano
  const ids = groupsOf(l).map((g) => g.id);
  if (!ids.every(Number.isInteger) || new Set(ids).size !== ids.length) return parseLayout(mapGroups(l, (g, i) => ({ ...g, id: i })));
  return prune({ ...l, focus: Math.min(Math.max(0, l.focus | 0), groupsOf(l).length - 1) });
}
