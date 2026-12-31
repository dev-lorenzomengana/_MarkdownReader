import { memo } from "react";
import type { FileNode } from "../api";
import Outline from "./Outline";
import { tr } from "../i18n";

export type SidebarTab = "outline" | "files";

type Props = {
  root: string | null;
  tree: FileNode[];
  activePath: string | null;
  tab: SidebarTab;
  width: number;
  outlineRoot: () => HTMLElement | null; // documento attivo, per l'indice
  outlineToken: string; // cambia quando cambia il documento attivo
  onTab: (t: SidebarTab) => void;
  recentFolders: string[];
  onOpenRecent: (dir: string) => void;
  onOpenFolder: () => void;
  onSelect: (path: string) => void;
};

function Sidebar(p: Props) {
  const tabBtn = (t: SidebarTab, label: string) => (
    <button
      onClick={() => p.onTab(t)}
      aria-pressed={p.tab === t}
      className={`flex-1 border-b-2 py-2 text-xs font-semibold uppercase tracking-wide ${
        p.tab === t
          ? "border-sky-500 text-zinc-900 dark:text-zinc-100"
          : "border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-300"
      }`}
    >
      {label}
    </button>
  );

  return (
    <aside
      style={{ width: p.width }}
      className="flex shrink-0 flex-col bg-zinc-50 dark:bg-zinc-900"
    >
      <div className="flex border-b border-zinc-200 dark:border-zinc-800">
        {tabBtn("outline", tr("Outline", "Indice"))}
        {tabBtn("files", tr("Files", "File"))}
      </div>

      {p.tab === "outline" ? (
        <nav className="flex-1 overflow-y-auto p-2 text-sm">
          <Outline root={p.outlineRoot} token={p.outlineToken} />
        </nav>
      ) : (
        <>
          <div className="border-b border-zinc-200 p-3 dark:border-zinc-800">
            <button
              onClick={p.onOpenFolder}
              className="w-full rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
            >
              {tr("Open folder", "Apri cartella")}
            </button>
            {p.root && (
              <p className="mt-2 truncate text-xs text-zinc-500" title={p.root}>
                {p.root}
              </p>
            )}
            {p.recentFolders.some((f) => f !== p.root) && (
              // ponytail: <details> nativo, chiuso di default per non rubare spazio all'albero
              <details className="mt-2 text-xs">
                <summary className="cursor-pointer select-none text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-300">
                  {tr("Recent", "Recenti")}
                </summary>
                <ul className="mt-1 space-y-0.5">
                  {p.recentFolders
                    .filter((f) => f !== p.root)
                    .map((f) => (
                      <li key={f}>
                        <button
                          onClick={() => p.onOpenRecent(f)}
                          title={f}
                          className="w-full truncate rounded px-2 py-1 text-left text-zinc-600 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-800"
                        >
                          {f.split(/[\\/]/).pop()}
                        </button>
                      </li>
                    ))}
                </ul>
              </details>
            )}
          </div>
          <nav className="flex-1 overflow-y-auto p-2 text-sm">
            {p.tree.length ? (
              <Tree nodes={p.tree} activePath={p.activePath} onSelect={p.onSelect} />
            ) : (
              <p className="p-3 text-zinc-500">
                {tr("Open a folder, or drop Markdown files / folders here.", "Apri una cartella o trascina qui file / cartelle Markdown.")}
              </p>
            )}
          </nav>
        </>
      )}
    </aside>
  );
}

// Con cartelle grandi l'albero è costoso: si ridisegna solo se cambia qualcosa di visibile.
// ponytail: i callback sono esclusi dal confronto perché in App usano solo setter di stato (sempre validi).
export default memo(
  Sidebar,
  (a, b) =>
    a.root === b.root &&
    a.tree === b.tree &&
    a.activePath === b.activePath &&
    a.tab === b.tab &&
    a.width === b.width &&
    a.recentFolders === b.recentFolders &&
    a.outlineToken === b.outlineToken,
);

function Tree({ nodes, activePath, onSelect }: { nodes: FileNode[]; activePath: string | null; onSelect: (p: string) => void }) {
  return (
    <ul className="space-y-0.5">
      {nodes.map((n) => (
        <li key={n.path}>
          {n.children ? (
            // ponytail: <details> nativo per aprire/chiudere le cartelle, nessuno stato React
            <details open>
              <summary className="cursor-pointer select-none rounded px-2 py-1 font-medium text-zinc-700 hover:bg-zinc-200 dark:text-zinc-300 dark:hover:bg-zinc-800">
                {n.name}
              </summary>
              <div className="ml-3 border-l border-zinc-200 pl-1 dark:border-zinc-800">
                <Tree nodes={n.children} activePath={activePath} onSelect={onSelect} />
              </div>
            </details>
          ) : (
            <button
              onClick={() => onSelect(n.path)}
              title={n.path}
              className={`w-full truncate rounded px-2 py-1 text-left ${
                n.path === activePath
                  ? "bg-blue-100 text-blue-900 dark:bg-blue-900/40 dark:text-blue-100"
                  : "text-zinc-600 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-800"
              }`}
            >
              {n.name.replace(/\.(md|markdown)$/i, "")}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
