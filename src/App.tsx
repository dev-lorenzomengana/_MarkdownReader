import { useEffect, useRef, useState } from "react";
import { open, ask } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { listen } from "@tauri-apps/api/event";
import { dirname, resolve } from "@tauri-apps/api/path";
import { check } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";
import {
  listMarkdownFiles,
  readMarkdownFile,
  writeMarkdownFile,
  startupFiles,
  watchFiles,
  isMarkdownPath,
  type FileNode,
} from "./api";
import { openTab, closeTab, moveTab, activate, resize, resizeRows, dropPath, parseLayout, groupsOf, type Layout, type Zone } from "./layout";
import Sidebar, { type SidebarTab } from "./components/Sidebar";
import Workspace, { zoneAt, activeArticle, track, DIVIDER } from "./components/Workspace";
import FindBar from "./components/FindBar";
import QuickOpen from "./components/QuickOpen";
import { tr } from "./i18n";

// Sessione salvata ad ogni modifica e ripristinata all'avvio: cartella, schede, colonne,
// file in modifica e bozze non salvate (chiudere l'app non perde mai il lavoro).
// Il contenuto salvato si rilegge dal disco, così è sempre aggiornato.
type Drafts = Record<string, string>;
// bases: impronta del testo su disco quando è nata ogni bozza → al salvataggio si capisce se il file è cambiato nel frattempo
type Session = { root: string | null; layout: Layout; drafts: Drafts; bases: Record<string, string>; editing: string[] };
const hash = (s: string) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (h * 33) ^ s.charCodeAt(i);
  return `${s.length}:${h >>> 0}`;
};

function loadSession(): Session {
  try {
    const s = JSON.parse(localStorage.session ?? "null");
    return {
      root: typeof s?.root === "string" ? s.root : null,
      layout: parseLayout(s?.layout),
      drafts: s?.drafts && typeof s.drafts === "object" ? s.drafts : {},
      bases: s?.bases && typeof s.bases === "object" ? s.bases : {},
      editing: Array.isArray(s?.editing) ? s.editing : [],
    };
  } catch {
    return { root: null, layout: parseLayout(null), drafts: {}, bases: {}, editing: [] };
  }
}

const WIDTHS = { Stretta: "40rem", Normale: "48rem", Larga: "64rem", Piena: "100%" } as const;
type Width = keyof typeof WIDTHS;
// le chiavi restano in italiano: sono già salvate nelle preferenze di chi usa l'app
const WIDTH_EN: Record<Width, string> = { Stretta: "Narrow", Normale: "Normal", Larga: "Wide", Piena: "Full" };
// Preferenze di interfaccia: lettura + colonna sinistra.
type Ui = { size: number; width: Width; sidebar: boolean; sidebarWidth: number; sidebarTab: SidebarTab };
const defaultUi: Ui = { size: 16, width: "Normale", sidebar: true, sidebarWidth: 260, sidebarTab: "outline" };

function loadUi(): Ui {
  try {
    const u = { ...defaultUi, ...JSON.parse(localStorage.ui ?? "{}") };
    if (u.width in WIDTHS) return u;
  } catch {}
  return defaultUi;
}

// File e cartelle aperti di recente (più recenti prima): cartelle nella colonna File, file in Ctrl+P.
type Recent = { folders: string[]; files: string[] };
function loadRecent(): Recent {
  try {
    const r = JSON.parse(localStorage.recent ?? "{}");
    return { folders: Array.isArray(r.folders) ? r.folders : [], files: Array.isArray(r.files) ? r.files : [] };
  } catch {
    return { folders: [], files: [] };
  }
}
const bump = (list: string[], p: string, max: number) => [p, ...list.filter((x) => x !== p)].slice(0, max);

const initial = loadSession();
const flatten = (nodes: FileNode[]): string[] => nodes.flatMap((n) => (n.children ? flatten(n.children) : [n.path]));
const fileName = (p: string) => p.split(/[\\/]/).pop()!;
// slug stile GitHub, per i link interni "#titolo"
const slug = (s: string) =>
  s.toLowerCase().trim().replace(/[^\p{L}\p{N}\s-]/gu, "").replace(/\s/g, "-");

export default function App() {
  const [root, setRoot] = useState<string | null>(null);
  const [tree, setTree] = useState<FileNode[]>([]);
  const [contents, setContents] = useState<Record<string, string>>({}); // testo su disco
  const [drafts, setDrafts] = useState<Drafts>(initial.drafts); // testo modificato, non ancora salvato
  const [bases, setBases] = useState(initial.bases);
  const [editing, setEditing] = useState<string[]>(initial.editing);
  const [layout, setLayout] = useState(initial.layout);
  const [zone, setZone] = useState<Zone | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [ui, setUi] = useState(loadUi);
  const [recent, setRecent] = useState(loadRecent);
  const [dark, setDark] = useState(() =>
    localStorage.theme
      ? localStorage.theme === "dark"
      : matchMedia("(prefers-color-scheme: dark)").matches,
  );

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
    localStorage.theme = dark ? "dark" : "light";
  }, [dark]);

  useEffect(() => {
    try {
      localStorage.session = JSON.stringify({ root, layout, drafts, bases, editing } satisfies Session);
    } catch {
      // quota di localStorage superata (bozze molto grandi): l'app continua, ma va detto
      setError(tr(
          "Session too large to be stored: save your modified files (Ctrl+S) so you don't lose the drafts.",
          "Sessione troppo grande per essere salvata: salva i file modificati (Ctrl+S) per non perdere le bozze.",
        ));
    }
  }, [root, layout, drafts, bases, editing]);

  useEffect(() => {
    localStorage.ui = JSON.stringify(ui);
  }, [ui]);

  useEffect(() => {
    localStorage.recent = JSON.stringify(recent);
  }, [recent]);

  const zoom = (size: number) => setUi((u) => ({ ...u, size: Math.min(28, Math.max(12, size)) }));

  function startSidebarResize(e: React.PointerEvent) {
    const [x0, w0] = [e.clientX, ui.sidebarWidth];
    document.body.style.cursor = "col-resize";
    track(
      e,
      (ev) => setUi((u) => ({ ...u, sidebarWidth: Math.min(600, Math.max(160, w0 + ev.clientX - x0)) })),
      () => {},
    );
  }

  const text = (p: string) => drafts[p] ?? contents[p];
  const dirty = (p: string) => p in drafts && drafts[p] !== contents[p];
  const groups = groupsOf(layout);
  const focused = groups[layout.focus]?.active ?? null;

  async function openFolder(dir: string) {
    try {
      setTree(await listMarkdownFiles(dir));
      setRoot(dir);
      setError(null);
      setRecent((r) => ({ ...r, folders: bump(r.folders, dir, 8) }));
    } catch (e) {
      setError(String(e));
      setRecent((r) => ({ ...r, folders: r.folders.filter((f) => f !== dir) }));
    }
  }

  async function loadFile(path: string, quiet = false) {
    try {
      const t = await readMarkdownFile(path);
      setContents((c) => (c[path] === t ? c : { ...c, [path]: t }));
      if (!quiet) setRecent((r) => ({ ...r, files: bump(r.files, path, 30) }));
    } catch (e) {
      if (!quiet) setError(String(e));
      setLayout((l) => dropPath(l, path));
      setRecent((r) => ({ ...r, files: r.files.filter((f) => f !== path) }));
    }
  }

  // La scheda appare subito; il contenuto arriva appena letto (riaprire un file lo ricarica dal disco).
  function openFile(path: string, z?: Zone) {
    setError(null);
    setLayout((l) => openTab(l, path, z));
    loadFile(path);
  }

  async function closeFile(group: number, path: string) {
    const elsewhere = groups.some((g, i) => i !== group && g.tabs.includes(path));
    if (!elsewhere && dirty(path)) {
      const ok = await ask(tr(`"${fileName(path)}" has unsaved changes. Close it and lose them?`, `"${fileName(path)}" ha modifiche non salvate. Chiuderlo e perderle?`), {
        title: tr("Unsaved changes", "Modifiche non salvate"),
        kind: "warning",
      });
      if (!ok) return;
    }
    setLayout((l) => closeTab(l, group, path));
    if (elsewhere) return;
    setDrafts(({ [path]: _, ...rest }) => rest);
    setBases(({ [path]: _, ...rest }) => rest);
    setEditing((e) => e.filter((p) => p !== path));
  }

  async function save(path: string) {
    if (!(path in drafts)) return;
    try {
      // il file è cambiato su disco da quando è iniziata la modifica? Non lo si sovrascrive in silenzio.
      const disk = await readMarkdownFile(path).catch(() => null); // file sparito: lo si ricrea
      if (disk !== null && path in bases && hash(disk) !== bases[path] && disk !== drafts[path]) {
        const ok = await ask(
          tr(
            `"${fileName(path)}" was changed by another program after you started editing. Overwrite it with your version?\n\nTo keep the one on disk: cancel, then close the tab without saving.`,
            `"${fileName(path)}" è stato modificato da un altro programma dopo l'inizio delle tue modifiche. Sovrascriverlo con la tua versione?\n\nPer tenere quella su disco: annulla e chiudi la scheda senza salvare.`,
          ),
          { title: tr("File changed on disk", "File cambiato su disco"), kind: "warning" },
        );
        if (!ok) return;
      }
      await writeMarkdownFile(path, drafts[path]);
      setContents((c) => ({ ...c, [path]: drafts[path] }));
      setDrafts(({ [path]: _, ...rest }) => rest);
      setBases(({ [path]: _, ...rest }) => rest);
      setError(null);
    } catch (e) {
      setError(`${tr("Could not save", "Salvataggio non riuscito")}: ${e}`);
    }
  }

  function edit(path: string, t: string) {
    setDrafts((d) => ({ ...d, [path]: t }));
    setBases((b) => (path in b ? b : { ...b, [path]: hash(contents[path] ?? "") }));
  }

  function toggleEdit(path: string) {
    setEditing((e) => (e.includes(path) ? e.filter((p) => p !== path) : [...e, path]));
  }

  // Ripristino sessione + file passati all'avvio (doppio click su un .md in Esplora risorse).
  useEffect(() => {
    if (initial.root) openFolder(initial.root);
    new Set(groupsOf(initial.layout).flatMap((g) => g.tabs)).forEach((p) => loadFile(p, true));
    startupFiles().then((fs) => fs.forEach((f) => openFile(f)), () => {});
    // app già aperta + doppio click su un altro .md → arriva qui (plugin single-instance)
    const un = listen<string[]>("open-files", (e) => e.payload.forEach((f) => openFile(f)));
    if (import.meta.env.PROD) checkUpdate();
    return () => {
      un.then((f) => f());
    };
  }, []);

  // Aggiornamenti dalle GitHub Release (vedi .github/workflows/release.yml). Offline o in errore: silenzio.
  async function checkUpdate() {
    const u = await check().catch(() => null);
    if (!u) return;
    const ok = await ask(tr(`Version ${u.version} is available. Install it now? The app will restart.`, `È disponibile la versione ${u.version}. Installarla ora? L'app si riavvierà.`), {
      title: tr("Update available", "Aggiornamento disponibile"),
    });
    if (!ok) return;
    try {
      await u.downloadAndInstall(); // le bozze sono già in localStorage: il riavvio non perde nulla
      await relaunch();
    } catch (e) {
      setError(`${tr("Update failed", "Aggiornamento non riuscito")}: ${e}`);
    }
  }

  // Ricarica automatica: se un file aperto cambia su disco (es. salvato da un altro editor), l'anteprima si aggiorna.
  // Il watcher Rust avvisa ad ogni modifica; in più si rileggono tutti quando la finestra torna in primo piano
  // (cartelle di rete, dischi esterni: i casi in cui le notifiche del sistema possono mancare).
  const openPaths = [...new Set(groups.flatMap((g) => g.tabs))].sort().join("\n");
  useEffect(() => {
    watchFiles(openPaths ? openPaths.split("\n") : []).catch(() => {});
  }, [openPaths]);
  const openRef = useRef(openPaths);
  openRef.current = openPaths;
  const rootRef = useRef(root);
  rootRef.current = root;
  useEffect(() => {
    // errori ignorati: molti editor salvano con "scrivi temporaneo + rinomina", il file può mancare per un istante
    const reload = (p: string) =>
      readMarkdownFile(p).then((t) => setContents((c) => (c[p] === t ? c : { ...c, [p]: t })), () => {});
    const un = listen<string>("file-changed", (e) => reload(e.payload));
    const onFocus = () => {
      openRef.current.split("\n").filter(Boolean).forEach(reload);
      // anche l'albero: file creati o eliminati nella cartella mentre l'app era in secondo piano
      if (rootRef.current) listMarkdownFiles(rootRef.current).then(setTree, () => {});
    };
    window.addEventListener("focus", onFocus);
    return () => {
      un.then((f) => f());
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  async function pickFolder() {
    const dir = await open({ directory: true });
    if (dir) openFolder(dir);
  }

  async function handleLink(href: string, fromPath: string, group: number) {
    if (/^(https?:|mailto:)/i.test(href)) return openUrl(href);
    if (href.startsWith("#")) {
      // link interno al documento → elemento con quell'id (note a piè di pagina) o titolo con quello slug
      const raw = decodeURIComponent(href.slice(1));
      const article = activeArticle(group);
      // gli id del documento portano il prefisso "user-content-" (rehype-sanitize)
      const byId = article?.querySelector<HTMLElement>(`#${CSS.escape("user-content-" + raw)}, #${CSS.escape(raw)}`);
      if (byId) return byId.scrollIntoView({ block: "center" });
      const hs = article?.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6") ?? [];
      return [...hs].find((h) => slug(h.textContent ?? "") === slug(raw))?.scrollIntoView();
    }
    const target = decodeURIComponent(href.split("#")[0]);
    // link relativo ad un altro .md → aprilo nella stessa colonna; altro: ignorato
    if (isMarkdownPath(target)) {
      openFile(await resolve(await dirname(fromPath), target), { group, side: "center" });
    }
  }

  // Drag & drop nativo di Tauri (fornisce i path reali, a differenza dell'HTML5 drop).
  // La posizione decide la zona: rilasciare sul bordo di una colonna la divide, come le schede.
  useEffect(() => {
    const unlisten = getCurrentWebview().onDragDropEvent(({ payload }) => {
      if (payload.type === "leave") return setZone(null);
      // la posizione è in pixel fisici, il DOM ragiona in pixel CSS
      const z = zoneAt(payload.position.x / devicePixelRatio, payload.position.y / devicePixelRatio);
      if (payload.type !== "drop") return setZone(z);
      setZone(null);
      const mds = payload.paths.filter(isMarkdownPath);
      if (!mds.length) return payload.paths[0] && openFolder(payload.paths[0]);
      // il primo file crea l'eventuale colonna, gli altri gli finiscono accanto
      mds.forEach((p, i) => openFile(p, i === 0 ? (z ?? undefined) : undefined));
    });
    return () => {
      unlisten.then((f) => f());
    };
  }, []);

  // Stampa (e "Salva come PDF" dal dialogo di sistema) del documento con il focus: se ne stampa una copia
  // fuori dal layout a colonne, sempre in tema chiaro.
  // ponytail: i diagrammi Mermaid sono copiati come sono a schermo → in tema scuro escono con i colori scuri.
  function printDoc() {
    const article = activeArticle(layout.focus);
    if (!article) return;
    const box = document.createElement("div");
    box.id = "print";
    box.append(article.cloneNode(true));
    document.body.append(box);
    document.documentElement.classList.remove("dark");
    addEventListener(
      "afterprint",
      () => {
        box.remove();
        document.documentElement.classList.toggle("dark", dark);
      },
      { once: true },
    );
    print();
  }

  // Scorciatoie da tastiera, come in VS Code. Registrate ad ogni render → vedono sempre lo stato attuale.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "b") setUi((u) => ({ ...u, sidebar: !u.sidebar }));
      else if (k === "w") focused && closeFile(layout.focus, focused);
      else if (k === "s") focused && save(focused);
      else if (k === "p" && e.shiftKey) printDoc();
      else if (k === "p") setQuickOpen(true);
      else if (k === "f") setFinding(true);
      else if (k === "e") focused && toggleEdit(focused);
      else if (k === "=" || k === "+") zoom(ui.size + 1);
      else if (k === "-") zoom(ui.size - 1);
      else if (k === "0") zoom(16);
      else return;
      e.preventDefault(); // blocca anche le scorciatoie del browser (Ctrl+P = stampa, ecc.)
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const btn = "rounded-md px-2 py-1 hover:bg-zinc-100 dark:hover:bg-zinc-800";
  const docToken = `${layout.focus}|${focused}|${focused && text(focused)}|${focused && editing.includes(focused)}`;

  return (
    <div className="flex h-screen bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      {ui.sidebar && (
        <>
          <Sidebar
            root={root}
            tree={tree}
            activePath={focused}
            tab={ui.sidebarTab}
            width={ui.sidebarWidth}
            outlineRoot={() => activeArticle(layout.focus)}
            outlineToken={docToken}
            onTab={(t) => setUi((u) => ({ ...u, sidebarTab: t }))}
            recentFolders={recent.folders}
            onOpenRecent={openFolder}
            onOpenFolder={pickFolder}
            onSelect={(p) => openFile(p)}
          />
          <div onPointerDown={startSidebarResize} className={DIVIDER} />
        </>
      )}

      <main
        className="flex min-w-0 flex-1 flex-col overflow-hidden"
        style={{ "--reader-size": `${ui.size}px`, "--reader-width": WIDTHS[ui.width] } as React.CSSProperties}
      >
        <header className="flex items-center gap-1 border-b border-zinc-200 px-4 py-2 text-sm dark:border-zinc-800">
          <button
            onClick={() => setUi((u) => ({ ...u, sidebar: !u.sidebar }))}
            aria-label={tr("Show/hide sidebar", "Mostra/nascondi colonna laterale")}
            aria-pressed={ui.sidebar}
            title="Ctrl+B"
            className={btn}
          >
            ☰
          </button>
          <span className="mr-auto truncate text-zinc-500" title={focused ?? undefined}>
            {focused ?? tr("No file open", "Nessun file aperto")}
          </span>
          {focused && dirty(focused) && (
            <button onClick={() => save(focused)} className={`${btn} font-medium text-sky-600`} title="Ctrl+S">
              {tr("Save", "Salva")}
            </button>
          )}
          {focused && (
            <button onClick={() => toggleEdit(focused)} className={btn} title="Ctrl+E">
              {editing.includes(focused) ? `📖 ${tr("Read", "Leggi")}` : `✏️ ${tr("Edit", "Modifica")}`}
            </button>
          )}
          {focused && (
            <button onClick={printDoc} className={btn} aria-label={tr("Print or save PDF", "Stampa o salva PDF")} title={tr("Print / PDF (Ctrl+Shift+P)", "Stampa / PDF (Ctrl+Maiusc+P)")}>
              🖨️
            </button>
          )}
          <button onClick={() => zoom(ui.size - 1)} className={btn} aria-label={tr("Smaller text", "Testo più piccolo")} title="Ctrl+-">
            A−
          </button>
          <button onClick={() => zoom(ui.size + 1)} className={btn} aria-label={tr("Larger text", "Testo più grande")} title="Ctrl+=">
            A+
          </button>
          <select
            value={ui.width}
            onChange={(e) => setUi({ ...ui, width: e.target.value as Width })}
            aria-label={tr("Text width", "Larghezza del testo")}
            className="rounded-md bg-transparent px-1 py-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            {Object.keys(WIDTHS).map((w) => (
              <option key={w} value={w} className="bg-white dark:bg-zinc-900">
                {tr(WIDTH_EN[w as Width], w)}
              </option>
            ))}
          </select>
          <button onClick={() => setDark(!dark)} aria-label={tr("Toggle theme", "Cambia tema")} className={btn}>
            {dark ? "☀️" : "🌙"}
          </button>
        </header>

        {error && (
          <div className="bg-red-50 px-4 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
            {error}
          </div>
        )}

        <div className="relative flex min-h-0 flex-1">
          <Workspace
            layout={layout}
            text={text}
            dirty={dirty}
            editing={editing}
            onEdit={edit}
            zone={zone}
            setZone={setZone}
            onActivate={(g, p) => setLayout((l) => activate(l, g, p))}
            onClose={closeFile}
            onMove={(from, p, to) => setLayout((l) => moveTab(l, from, p, to))}
            onResize={(i, d, col) => setLayout((l) => (col === undefined ? resize(l, i, d) : resizeRows(l, col, i, d)))}
            onFocus={(g) => setLayout((l) => (l.focus === g ? l : { ...l, focus: g }))}
            onLink={handleLink}
          />
          {finding && <FindBar root={() => activeArticle(layout.focus)} token={docToken} onClose={() => setFinding(false)} />}
        </div>
      </main>

      {quickOpen && (
        <QuickOpen
          files={[...new Set([...groups.flatMap((g) => g.tabs), ...recent.files, ...flatten(tree)])]}
          root={root}
          onPick={(p) => openFile(p)}
          onClose={() => setQuickOpen(false)}
        />
      )}
    </div>
  );
}
