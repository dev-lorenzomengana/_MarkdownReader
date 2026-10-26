import { useRef } from "react";
import type { Layout, Zone } from "../layout";
import MarkdownView from "./MarkdownView";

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
  onResize: (divider: number, delta: number) => void;
  onFocus: (group: number) => void;
  onLink: (href: string, fromPath: string, group: number) => void;
};

const fileName = (p: string) => p.split(/[\\/]/).pop()!;

/** L'<article> visibile nella colonna `group` (per ricerca, indice, ancore). */
export const activeArticle = (group: number) =>
  document.querySelector<HTMLElement>(`[data-group="${group}"] [data-active] article`);

/**
 * Zona sotto il punto (x, y): sulla barra schede → dentro il gruppo; sul contenuto,
 * il quarto sinistro/destro crea una nuova colonna. Usato sia per le schede che per i file da Esplora risorse.
 */
export function zoneAt(x: number, y: number): Zone | null {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-group]");
  if (!el) return null;
  const group = Number(el.dataset.group);
  if ("tabbar" in el.dataset) return { group, side: "center" };
  const r = el.getBoundingClientRect();
  const f = (x - r.left) / r.width;
  return { group, side: f < 0.25 ? "left" : f > 0.75 ? "right" : "center" };
}

/** Trascinamento con pointer events: l'HTML5 drag&drop su Windows è intercettato da Tauri (serve per i file esterni). */
/** Divisore verticale trascinabile: 1px visibile, ~9px afferrabili (pseudo-elemento ::after). */
export const DIVIDER =
  "relative z-10 w-px shrink-0 cursor-col-resize bg-zinc-200 hover:bg-sky-500 after:absolute after:inset-y-0 after:-left-1 after:-right-1 after:content-[''] dark:bg-zinc-800";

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

  function startResize(e: React.PointerEvent, i: number) {
    const width = root.current!.clientWidth;
    let last = e.clientX;
    document.body.style.cursor = "col-resize";
    track(
      e,
      (ev) => {
        p.onResize(i, (ev.clientX - last) / width);
        last = ev.clientX;
      },
      () => {},
    );
  }

  return (
    <div ref={root} className="flex min-h-0 flex-1">
      {layout.groups.map((g, gi) => (
        <div key={gi} className="contents">
          {gi > 0 && (
            <div onPointerDown={(e) => startResize(e, gi - 1)} className={DIVIDER} />
          )}
          <section
            data-group={gi}
            onPointerDownCapture={() => p.onFocus(gi)}
            style={{ flex: `${layout.sizes[gi]} 1 0px` }}
            className="relative flex min-w-0 flex-col"
          >
            <div
              data-group={gi}
              data-tabbar
              className="flex shrink-0 overflow-x-auto border-b border-zinc-200 bg-zinc-50 text-sm dark:border-zinc-800 dark:bg-zinc-900"
            >
              {g.tabs.map((path) => {
                const on = path === g.active;
                return (
                  <div
                    key={path}
                    title={path}
                    onPointerDown={(e) => startTabDrag(e, gi, path)}
                    className={`group flex shrink-0 cursor-pointer select-none items-center gap-2 border-r border-zinc-200 py-1.5 pl-3 pr-1.5 dark:border-zinc-800 ${
                      on
                        ? "bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100" +
                          (gi === layout.focus ? " shadow-[inset_0_2px_0_var(--color-sky-500)]" : "")
                        : "text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    }`}
                  >
                    {fileName(path).replace(/\.(md|markdown)$/i, "")}
                    <button
                      aria-label={`Chiudi ${fileName(path)}`}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => p.onClose(gi, path)}
                      className={`w-5 rounded leading-none hover:bg-zinc-200 dark:hover:bg-zinc-700 ${
                        on || p.dirty(path) ? "" : "opacity-0 group-hover:opacity-100"
                      }`}
                    >
                      {/* come VS Code: pallino = modifiche non salvate, × al passaggio del mouse */}
                      {p.dirty(path) ? (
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
              {!g.tabs.length && (
                <div className="flex h-full items-center justify-center text-zinc-400">
                  Trascina qui un file .md o una cartella
                </div>
              )}
              {/* ponytail: tutte le schede restano montate (nascoste) → lo scroll di ognuna si conserva.
                  Se un giorno si aprono centinaia di file pesanti, montare solo l'attiva e salvare scrollTop. */}
              {g.tabs.map((path) => {
                const text = p.text(path);
                const view =
                  text === undefined ? (
                    <p className="p-8 text-zinc-400">Caricamento…</p>
                  ) : (
                    <MarkdownView content={text} path={path} onLink={(href) => p.onLink(href, path, gi)} />
                  );
                const active = path === g.active;
                return p.editing.includes(path) && text !== undefined ? (
                  // Modifica: sorgente a sinistra, anteprima live a destra
                  <div key={path} hidden={!active} data-active={active || undefined} className="grid h-full grid-cols-2">
                    <textarea
                      value={text}
                      onChange={(e) => p.onEdit(path, e.target.value)}
                      spellCheck={false}
                      aria-label={`Sorgente di ${fileName(path)}`}
                      className="h-full resize-none border-r border-zinc-200 bg-zinc-50 p-6 font-mono text-sm leading-relaxed outline-none dark:border-zinc-800 dark:bg-zinc-900"
                    />
                    <div className="overflow-y-auto">{view}</div>
                  </div>
                ) : (
                  <div key={path} hidden={!active} data-active={active || undefined} className="h-full overflow-y-auto">
                    {view}
                  </div>
                );
              })}
            </div>

            {zone?.group === gi && (
              <div
                className={`pointer-events-none absolute inset-y-0 z-50 rounded border-2 border-dashed border-sky-500 bg-sky-500/15 ${
                  zone.side === "left" ? "left-0 w-1/2" : zone.side === "right" ? "right-0 w-1/2" : "inset-x-0"
                }`}
              />
            )}
          </section>
        </div>
      ))}
    </div>
  );
}
