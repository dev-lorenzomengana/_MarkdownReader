// Layout stile VS Code: gruppi di schede affiancati, ognuno con la sua larghezza.
// Funzioni pure (niente React, niente Tauri) → testabili con `node src/layout.test.ts`.
// ponytail: solo split orizzontale (colonne). Per la griglia anche verticale serve un albero di split.

export type Group = { tabs: string[]; active: string | null };
export type Layout = { groups: Group[]; sizes: number[]; focus: number };
/** Dove cade un file trascinato: dentro un gruppo, o sul suo bordo sinistro/destro per creare una colonna. */
export type Zone = { group: number; side: "center" | "left" | "right" };

export const emptyLayout: Layout = { groups: [{ tabs: [], active: null }], sizes: [1], focus: 0 };
const MIN_SIZE = 0.1;

/** Apre `path` nella zona indicata (default: gruppo con il focus). Se è già lì, lo attiva. */
export function openTab(l: Layout, path: string, z: Zone = { group: l.focus, side: "center" }): Layout {
  const groups = l.groups.map((g) => ({ ...g, tabs: [...g.tabs] }));
  const sizes = [...l.sizes];
  let gi = z.group;
  if (z.side !== "center") {
    gi = z.side === "left" ? z.group : z.group + 1;
    sizes[z.group] /= 2;
    sizes.splice(gi, 0, sizes[z.group]);
    groups.splice(gi, 0, { tabs: [], active: null });
  }
  if (!groups[gi].tabs.includes(path)) groups[gi].tabs.push(path);
  groups[gi].active = path;
  return { groups, sizes, focus: gi };
}

export const activate = (l: Layout, gi: number, path: string): Layout => ({
  ...l,
  focus: gi,
  groups: l.groups.map((g, i) => (i === gi ? { ...g, active: path } : g)),
});

export function closeTab(l: Layout, gi: number, path: string): Layout {
  return prune({
    ...l,
    groups: l.groups.map((g, i) => (i === gi ? without(g, path) : g)),
  });
}

/** Toglie un file da tutti i gruppi (es. file sparito dal disco al riavvio). */
export const dropPath = (l: Layout, path: string): Layout =>
  prune({ ...l, groups: l.groups.map((g) => without(g, path)) });

/** Sposta una scheda dal gruppo `from` alla zona `z`. */
export function moveTab(l: Layout, from: number, path: string, z: Zone): Layout {
  if (z.side === "center" && z.group === from) return activate(l, from, path);
  const next = openTab(l, path, z);
  // se è nata una colonna prima del gruppo sorgente, il suo indice è scalato di uno
  const born = z.side === "left" ? z.group : z.group + 1;
  const src = z.side !== "center" && from >= born ? from + 1 : from;
  return closeTab(next, src, path);
}

/** Sposta il divisore tra il gruppo `i` e `i+1` di `delta` (frazione della larghezza totale). */
export function resize(l: Layout, i: number, delta: number): Layout {
  const sizes = [...l.sizes];
  const pair = sizes[i] + sizes[i + 1];
  sizes[i] = Math.min(pair - MIN_SIZE, Math.max(MIN_SIZE, sizes[i] + delta));
  sizes[i + 1] = pair - sizes[i];
  return { ...l, sizes };
}

function without(g: Group, path: string): Group {
  const idx = g.tabs.indexOf(path);
  if (idx < 0) return g;
  const tabs = g.tabs.filter((t) => t !== path);
  // come VS Code: chiudendo la scheda attiva si passa a quella accanto
  const active = g.active === path ? (tabs[Math.min(idx, tabs.length - 1)] ?? null) : g.active;
  return { tabs, active };
}

/** Elimina i gruppi vuoti (tenendone sempre almeno uno) e ridistribuisce lo spazio. */
function prune(l: Layout): Layout {
  const keep = l.groups.map((_, i) => i).filter((i) => l.groups[i].tabs.length > 0);
  if (keep.length === l.groups.length) return l;
  if (!keep.length) return emptyLayout;
  const total = keep.reduce((s, i) => s + l.sizes[i], 0);
  const focus = keep.indexOf(l.focus);
  return {
    groups: keep.map((i) => l.groups[i]),
    sizes: keep.map((i) => l.sizes[i] / total),
    focus: focus >= 0 ? focus : Math.max(0, keep.filter((i) => i < l.focus).length - 1),
  };
}

/** Valida un layout letto da localStorage: se è corrotto si riparte puliti. */
export function parseLayout(raw: unknown): Layout {
  const l = raw as Layout;
  const ok =
    Array.isArray(l?.groups) &&
    l.groups.length > 0 &&
    Array.isArray(l.sizes) &&
    l.sizes.length === l.groups.length &&
    l.groups.every((g) => Array.isArray(g.tabs) && g.tabs.every((t) => typeof t === "string"));
  return ok ? prune({ ...l, focus: Math.min(Math.max(0, l.focus | 0), l.groups.length - 1) }) : emptyLayout;
}
