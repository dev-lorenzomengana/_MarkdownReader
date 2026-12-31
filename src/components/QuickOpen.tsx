import { useMemo, useState } from "react";
import { tr } from "../i18n";

type Props = {
  files: string[];
  root: string | null; // per mostrare percorsi relativi
  onPick: (path: string) => void;
  onClose: () => void;
};

/** Ricerca "fuzzy" stile VS Code: le lettere della query devono comparire in ordine. Più basso = meglio. */
export function score(path: string, q: string): number | null {
  const s = path.toLowerCase();
  let pos = -1;
  let gaps = 0;
  for (const ch of q.toLowerCase()) {
    const next = s.indexOf(ch, pos + 1);
    if (next < 0) return null;
    gaps += next - pos - 1;
    pos = next;
  }
  const name = s.slice(s.search(/[^\\/]*$/));
  return name.includes(q.toLowerCase()) ? gaps - 1000 : gaps; // match nel nome del file in cima
}

export default function QuickOpen({ files, root, onPick, onClose }: Props) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const rel = (p: string) => (root && p.startsWith(root) ? p.slice(root.length + 1) : p);

  const results = useMemo(
    () =>
      files
        .map((f) => ({ f, s: score(rel(f), q) }))
        .filter((r) => r.s !== null)
        .sort((a, b) => a.s! - b.s!)
        .slice(0, 50)
        .map((r) => r.f),
    [files, q],
  );

  const pick = (p?: string) => {
    if (p) onPick(p);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-center bg-black/20 pt-[12vh]" onPointerDown={onClose}>
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="h-fit w-[min(36rem,90vw)] overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900"
      >
        <input
          autoFocus
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setSel(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") setSel(Math.min(sel + 1, results.length - 1));
            else if (e.key === "ArrowUp") setSel(Math.max(sel - 1, 0));
            else if (e.key === "Enter") pick(results[sel]);
            else if (e.key === "Escape") onClose();
            else return;
            e.preventDefault();
          }}
          placeholder={files.length ? tr("Find a file by name…", "Cerca un file per nome…") : tr("Open a folder first", "Apri prima una cartella")}
          aria-label={tr("Find file", "Cerca file")}
          className="w-full border-b border-zinc-200 bg-transparent px-4 py-3 outline-none dark:border-zinc-700"
        />
        <ul className="max-h-[50vh] overflow-y-auto py-1 text-sm">
          {results.map((f, i) => (
            <li key={f}>
              <button
                onClick={() => pick(f)}
                onMouseMove={() => setSel(i)}
                className={`flex w-full gap-3 px-4 py-1.5 text-left ${i === sel ? "bg-sky-100 dark:bg-sky-900/40" : ""}`}
              >
                <span className="shrink-0 font-medium">{f.split(/[\\/]/).pop()}</span>
                <span className="truncate text-zinc-500">{rel(f)}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
