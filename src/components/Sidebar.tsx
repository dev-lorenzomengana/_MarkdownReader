import type { FileNode } from "../api";

type Props = {
  root: string | null;
  tree: FileNode[];
  activePath: string | null;
  onOpenFolder: () => void;
  onSelect: (path: string) => void;
};

export default function Sidebar({ root, tree, activePath, onOpenFolder, onSelect }: Props) {
  return (
    <aside className="flex w-72 shrink-0 flex-col border-r border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="border-b border-zinc-200 p-3 dark:border-zinc-800">
        <button
          onClick={onOpenFolder}
          className="w-full rounded-md bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
        >
          Apri cartella
        </button>
        {root && (
          <p className="mt-2 truncate text-xs text-zinc-500" title={root}>
            {root}
          </p>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto p-2 text-sm">
        {tree.length ? (
          <Tree nodes={tree} activePath={activePath} onSelect={onSelect} />
        ) : (
          <p className="p-3 text-zinc-500">
            Apri una cartella o trascina qui file / cartelle Markdown.
          </p>
        )}
      </nav>
    </aside>
  );
}

function Tree({ nodes, activePath, onSelect }: Omit<Props, "root" | "tree" | "onOpenFolder"> & { nodes: FileNode[] }) {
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
