import { useEffect, useState } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { dirname, resolve } from "@tauri-apps/api/path";
import { listMarkdownFiles, readMarkdownFile, isMarkdownPath, type FileNode } from "./api";
import { openTab, closeTab, moveTab, activate, resize, dropPath, parseLayout, type Layout, type Zone } from "./layout";
import Sidebar from "./components/Sidebar";
import Workspace, { zoneAt } from "./components/Workspace";

// Sessione (cartella + schede + divisioni) salvata ad ogni modifica e ripristinata all'avvio.
// Si salvano solo i percorsi: il contenuto si rilegge dal disco, così è sempre aggiornato.
type Session = { root: string | null; layout: Layout };

function loadSession(): Session {
  try {
    const s = JSON.parse(localStorage.session ?? "null");
    return { root: typeof s?.root === "string" ? s.root : null, layout: parseLayout(s?.layout) };
  } catch {
    return { root: null, layout: parseLayout(null) };
  }
}

const initial = loadSession();

export default function App() {
  const [root, setRoot] = useState<string | null>(null);
  const [tree, setTree] = useState<FileNode[]>([]);
  // `contents` è il buffer di ogni file aperto: quando arriverà la modalità Modifica, l'editor lavorerà qui.
  const [contents, setContents] = useState<Record<string, string>>({});
  const [layout, setLayout] = useState(initial.layout);
  const [zone, setZone] = useState<Zone | null>(null);
  const [error, setError] = useState<string | null>(null);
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
    localStorage.session = JSON.stringify({ root, layout } satisfies Session);
  }, [root, layout]);

  async function openFolder(dir: string) {
    try {
      setTree(await listMarkdownFiles(dir));
      setRoot(dir);
      setError(null);
    } catch (e) {
      setError(String(e));
    }
  }

  async function loadFile(path: string) {
    try {
      const text = await readMarkdownFile(path);
      setContents((c) => ({ ...c, [path]: text }));
      return true;
    } catch (e) {
      setError(String(e));
      setLayout((l) => dropPath(l, path));
      return false;
    }
  }

  // La scheda appare subito; il contenuto arriva appena letto (riaprire un file lo ricarica dal disco).
  function openFile(path: string, z?: Zone) {
    setError(null);
    setLayout((l) => openTab(l, path, z));
    loadFile(path);
  }

  // Ripristino sessione: cartella + contenuto delle schede. I file spariti dal disco vengono tolti.
  useEffect(() => {
    if (initial.root) openFolder(initial.root);
    const paths = new Set(initial.layout.groups.flatMap((g) => g.tabs));
    paths.forEach(async (p) => {
      if (!(await loadFile(p))) setError(null); // file sparito: niente banner, sparisce e basta
    });
  }, []);

  async function pickFolder() {
    const dir = await open({ directory: true });
    if (dir) openFolder(dir);
  }

  async function handleLink(href: string, fromPath: string, group: number) {
    if (/^(https?:|mailto:)/i.test(href)) return openUrl(href);
    const target = decodeURIComponent(href.split("#")[0]);
    // link relativo ad un altro .md → aprilo nella stessa colonna; ancore e altro: ignorati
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

  // Ctrl+W chiude la scheda attiva, come in VS Code e nei browser.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey && e.key.toLowerCase() === "w")) return;
      e.preventDefault();
      setLayout((l) => {
        const active = l.groups[l.focus].active;
        return active ? closeTab(l, l.focus, active) : l;
      });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const focused = layout.groups[layout.focus]?.active ?? null;

  return (
    <div className="flex h-screen bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <Sidebar
        root={root}
        tree={tree}
        activePath={focused}
        onOpenFolder={pickFolder}
        onSelect={(p) => openFile(p)}
      />

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex items-center justify-between border-b border-zinc-200 px-4 py-2 text-sm dark:border-zinc-800">
          <span className="truncate text-zinc-500">{focused ?? "Nessun file aperto"}</span>
          <button
            onClick={() => setDark(!dark)}
            aria-label="Cambia tema"
            className="rounded-md px-2 py-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            {dark ? "☀️ Light" : "🌙 Dark"}
          </button>
        </header>

        {error && (
          <div className="bg-red-50 px-4 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
            {error}
          </div>
        )}

        <Workspace
          layout={layout}
          contents={contents}
          zone={zone}
          setZone={setZone}
          onActivate={(g, p) => setLayout((l) => activate(l, g, p))}
          onClose={(g, p) => setLayout((l) => closeTab(l, g, p))}
          onMove={(from, p, to) => setLayout((l) => moveTab(l, from, p, to))}
          onResize={(i, d) => setLayout((l) => resize(l, i, d))}
          onFocus={(g) => setLayout((l) => (l.focus === g ? l : { ...l, focus: g }))}
          onLink={handleLink}
        />
      </main>
    </div>
  );
}
