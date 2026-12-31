import { Component, useRef, type ReactNode } from "react";
import type { Group, Layout, Zone } from "../layout";
import MarkdownView from "./MarkdownView";
import { tr } from "../i18n";

type Props = {
  layout: Layout;
  text: (path: string) => string | undefined; // bozza se in modifica, altrimenti contenuto su disco
  dirty: (path: string) => boolean;
  editing: string[]; // file aperti in modalità Modifica
  onEdit: (path: string, text: string) => void;
  zone: Zone | null; // anteprima della zona di rilascio durante un trascinamento
  setZone: (z: Zone | null) => void;
  onActivate: (group: number, path: string) => void;
  onClose: (group: number, path: string) => void;
  onMove: (from: number, path: string, to: Zone) => void;
  onResize: (divider: number, delta: number, col?: number) => void; // col: divisore tra gruppi impilati di quella colonna
  onFocus: (group: number) => void;
  onLink: (href: string, fromPath: string, group: number) => void;
};

const fileName = (p: string) => p.split(/[\\/]/).pop()!;

/** L'<article> visibile nella colonna `group` (per ricerca, indice, ancore). */
export const activeArticle = (group: number) =>
  document.querySelector<HTMLElement>(`[data-group="${group}"] [data-active] article`);

/**
 * Zona sotto il punto (x, y): sulla barra schede → dentro il gruppo; sul contenuto, il quarto
 * sinistro/destro crea una nuova colonna, quello in alto/in basso un nuovo gruppo impilato.
 * Usato sia per le schede che per i file da Esplora risorse.
 */
export function zoneAt(x: number, y: number): Zone | null {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-group]");
  if (!el) return null;
  const group = Number(el.dataset.group);
  if ("tabbar" in el.dataset) return { group, side: "center" };
  const r = el.getBoundingClientRect();
  const fx = (x - r.left) / r.width;
  const fy = (y - r.top) / r.height;
  const side = fx < 0.25 ? "left" : fx > 0.75 ? "right" : fy < 0.25 ? "top" : fy > 0.75 ? "bottom" : "center";
  return { group, side };
}

/** Trascinamento con pointer events: l'HTML5 drag&drop su Windows è intercettato da Tauri (serve per i file esterni). */
/** Divisore verticale trascinabile: 1px visibile, ~9px afferrabili (pseudo-elemento ::after). */
export const DIVIDER =
  "relative z-10 w-px shrink-0 cursor-col-resize bg-zinc-200 hover:bg-sky-500 after:absolute after:inset-y-0 after:-left-1 after:-right-1 after:content-[''] dark:bg-zinc-800";
/** Lo stesso, orizzontale: tra gruppi impilati. */
const HDIVIDER =
  "relative z-10 h-px shrink-0 cursor-row-resize bg-zinc-200 hover:bg-sky-500 after:absolute after:inset-x-0 after:-top-1 after:-bottom-1 after:content-[''] dark:bg-zinc-800";

const OVERLAY: Record<Zone["side"], string> = {
  center: "inset-0",
  left: "inset-y-0 left-0 w-1/2",
  right: "inset-y-0 right-0 w-1/2",
  top: "inset-x-0 top-0 h-1/2",
  bottom: "inset-x-0 bottom-0 h-1/2",
};

// Si monta solo la scheda attiva di ogni gruppo: le altre non pesano sul DOM.
// Lo scroll di ognuna si ricorda qui e si ripristina quando torna attiva.
const scrolls = new Map<string, number>();
const keepScroll = (key: string) => ({
  ref: (el: HTMLElement | null) => {
    if (el) el.scrollTop = scrolls.get(key) ?? 0;
  },
  onScroll: (e: React.UIEvent<HTMLElement>) => scrolls.set(key, e.currentTarget.scrollTop),
});

/** Un documento che manda in errore il rendering mostra l'errore nella sua scheda, non una finestra bianca. */
class Boundary extends Component<{ token: string; children: ReactNode }, { error: string | null; token: string }> {
  state = { error: null as string | null, token: this.props.token };
  static getDerivedStateFromError = (e: unknown) => ({ error: String(e) });
  // il testo cambia (modifica, ricarica da disco) → si riprova
  static getDerivedStateFromProps = (p: { token: string }, s: { token: string }) =>
    p.token === s.token ? null : { error: null, token: p.token };
  render() {
    return this.state.error === null ? (
      this.props.children
    ) : (
      <pre className="whitespace-pre-wrap p-8 text-sm text-red-600">{tr("Cannot display the document", "Impossibile mostrare il documento")}: {this.state.error}</pre>
    );
  }
}

export function track(e: React.PointerEvent, onMove: (ev: PointerEvent) => void, onUp: (ev: PointerEvent) => void) {
  const move = (ev: PointerEvent) => onMove(ev);
  const up = (ev: PointerEvent) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    document.body.style.cursor = "";
    onUp(ev);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  e.preventDefault(); // niente selezione di testo durante il drag
}

export default function Workspace(p: Props) {
  const { layout, zone } = p;
  const root = useRef<HTMLDivElement>(null);

  function startTabDrag(e: React.PointerEvent, gi: number, path: string) {
    if (e.button === 1) return p.onClose(gi, path); // click centrale = chiudi, come nei browser
    if (e.button !== 0) return;
    const [x0, y0] = [e.clientX, e.clientY];
    let dragging = false;
    let target: Zone | null = null;
    track(
      e,
      (ev) => {
        if (!dragging && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
        dragging = true;
        document.body.style.cursor = "grabbing";
        target = zoneAt(ev.clientX, ev.clientY);
        p.setZone(target);
      },
      () => {
        p.setZone(null);
        if (!dragging) p.onActivate(gi, path);
        else if (target) p.onMove(gi, path, target);
      },
    );
  }

  // col assente = divisore tra colonne, altrimenti tra gruppi impilati della colonna `col`
  function startResize(e: React.PointerEvent, i: number, col?: number) {
    const vertical = col !== undefined;
    const box = vertical ? e.currentTarget.parentElement! : root.current!;
    const total = vertical ? box.clientHeight : box.clientWidth;
    const pos = (ev: { clientX: number; clientY: number }) => (vertical ? ev.clientY : ev.clientX);
    let last = pos(e);
    document.body.style.cursor = vertical ? "row-resize" : "col-resize";
    track(
      e,
      (ev) => {
        p.onResize(i, (pos(ev) - last) / total, col);
        last = pos(ev);
      },
      () => {},
    );
  }

  function renderGroup(g: Group, gi: number, size: number) {
    const path = g.active;
    const text = path === null ? undefined : p.text(path);
    const key = `${g.id}|${path}`; // id del gruppo, non l'indice: chiudere un altro gruppo non rimonta questo
    const view =
      text === undefined ? (
        <p className="p-8 text-zinc-400">{tr("Loading…", "Caricamento…")}</p>
      ) : (
        <Boundary token={text}>
          <MarkdownView content={text} path={path!} onLink={(href) => p.onLink(href, path!, gi)} />
        </Boundary>
      );

    return (
      <section
        data-group={gi}
        onPointerDownCapture={() => p.onFocus(gi)}
        style={{ flex: `${size} 1 0px` }}
        className="relative flex min-h-0 min-w-0 flex-col"
      >
        <div
          data-group={gi}
          data-tabbar
          className="flex shrink-0 overflow-x-auto border-b border-zinc-200 bg-zinc-50 text-sm dark:border-zinc-800 dark:bg-zinc-900"
        >
          {g.tabs.map((t) => {
            const on = t === g.active;
            return (
              <div
                key={t}
                title={t}
                onPointerDown={(e) => startTabDrag(e, gi, t)}
                className={`group flex shrink-0 cursor-pointer select-none items-center gap-2 border-r border-zinc-200 py-1.5 pl-3 pr-1.5 dark:border-zinc-800 ${
                  on
                    ? "bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100" +
                      (gi === layout.focus ? " shadow-[inset_0_2px_0_var(--color-sky-500)]" : "")
                    : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                }`}
              >
                {fileName(t).replace(/\.(md|markdown)$/i, "")}
                <button
                  aria-label={`${tr("Close", "Chiudi")} ${fileName(t)}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => p.onClose(gi, t)}
                  className={`w-5 rounded leading-none hover:bg-zinc-200 dark:hover:bg-zinc-700 ${
                    on || p.dirty(t) ? "" : "opacity-0 group-hover:opacity-100"
                  }`}
                >
                  {/* come VS Code: pallino = modifiche non salvate, × al passaggio del mouse */}
                  {p.dirty(t) ? (
                    <>
                      <span className="group-hover:hidden">●</span>
                      <span className="hidden group-hover:inline">×</span>
                    </>
                  ) : (
                    "×"
                  )}
                </button>
              </div>
            );
          })}
        </div>

        <div className="relative min-h-0 flex-1 overflow-hidden">
          {path === null ? (
            <div className="flex h-full items-center justify-center text-zinc-400">
              {tr("Drop a .md file or a folder here", "Trascina qui un file .md o una cartella")}
            </div>
          ) : p.editing.includes(path) && text !== undefined ? (
            // Modifica: sorgente a sinistra, anteprima live a destra
            <div key={key} data-active className="grid h-full grid-cols-2">
              <textarea
                {...keepScroll(key + "|src")}
                value={text}
                onChange={(e) => p.onEdit(path, e.target.value)}
                spellCheck={false}
                aria-label={`${tr("Source of", "Sorgente di")} ${fileName(path)}`}
                className="h-full resize-none border-r border-zinc-200 bg-zinc-50 p-6 font-mono text-sm leading-relaxed outline-none dark:border-zinc-800 dark:bg-zinc-900"
              />
              <div {...keepScroll(key)} className="overflow-y-auto">
                {view}
              </div>
            </div>
          ) : (
            <div key={key} {...keepScroll(key)} data-active className="h-full overflow-y-auto">
              {view}
            </div>
          )}
        </div>

        {zone?.group === gi && (
          <div
            className={`pointer-events-none absolute z-50 rounded border-2 border-dashed border-sky-500 bg-sky-500/15 ${OVERLAY[zone.side]}`}
          />
        )}
      </section>
    );
  }

  let gi = 0; // indice piatto del gruppo, come in layout.ts
  return (
    <div ref={root} className="flex min-h-0 flex-1">
      {layout.cols.map((col, ci) => (
        <div key={col.groups[0].id} className="contents">
          {ci > 0 && <div onPointerDown={(e) => startResize(e, ci - 1)} className={DIVIDER} />}
          <div style={{ flex: `${layout.sizes[ci]} 1 0px` }} className="flex min-w-0 flex-col">
            {col.groups.map((g, r) => (
              <div key={g.id} className="contents">
                {r > 0 && <div onPointerDown={(e) => startResize(e, r - 1, ci)} className={HDIVIDER} />}
                {renderGroup(g, gi++, col.sizes[r])}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
