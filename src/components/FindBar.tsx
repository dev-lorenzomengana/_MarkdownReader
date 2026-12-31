import { useEffect, useRef, useState } from "react";
import { findSpans } from "../find";
import { tr } from "../i18n";

type Props = {
  root: () => HTMLElement | null; // documento in cui cercare (scheda attiva)
  token: unknown; // cambia quando cambia il documento → ricerca rifatta
  onClose: () => void;
};

/** Range di tutte le occorrenze (case-insensitive) nel testo di `root`, anche a cavallo di più nodi. */
function findRanges(root: HTMLElement, q: string): Range[] {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
  // ponytail: i nodi sono concatenati senza separatori → una parola a fine titolo + inizio paragrafo
  // può dare un falso positivo. Raro; servirebbe inserire "\n" tra elementi blocco.
  return findSpans(nodes.map((n) => n.data), q).map(([a, i, b, j]) => {
    const r = document.createRange();
    r.setStart(nodes[a], i);
    r.setEnd(nodes[b], j);
    return r;
  });
}

// Evidenziazione con la CSS Custom Highlight API: nessuna modifica al DOM renderizzato da React.
const clear = () => {
  CSS.highlights.delete("find");
  CSS.highlights.delete("find-current");
};

export default function FindBar({ root, token, onClose }: Props) {
  const [q, setQ] = useState("");
  const [ranges, setRanges] = useState<Range[]>([]);
  const [i, setI] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.select();
    return clear;
  }, []);

  useEffect(() => {
    const el = root();
    setRanges(el && q ? findRanges(el, q) : []);
    setI(0);
  }, [q, token]);

  useEffect(() => {
    clear();
    if (!ranges.length) return;
    CSS.highlights.set("find", new Highlight(...ranges));
    CSS.highlights.set("find-current", new Highlight(ranges[i]));
    ranges[i].startContainer.parentElement?.scrollIntoView({ block: "center" });
  }, [ranges, i]);

  const step = (d: number) => ranges.length && setI((i + d + ranges.length) % ranges.length);

  return (
    <div className="absolute right-4 top-2 z-40 flex items-center gap-2 rounded-md border border-zinc-200 bg-white px-2 py-1 text-sm shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
      <input
        ref={input}
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") step(e.shiftKey ? -1 : 1);
          if (e.key === "Escape") onClose();
        }}
        placeholder={tr("Find in document", "Cerca nel documento")}
        aria-label={tr("Find in document", "Cerca nel documento")}
        className="w-56 bg-transparent px-1 py-0.5 outline-none"
      />
      <span className="w-14 text-right tabular-nums text-zinc-500">
        {q ? `${ranges.length ? i + 1 : 0}/${ranges.length}` : ""}
      </span>
      <button onClick={() => step(-1)} aria-label={tr("Previous", "Precedente")} className="rounded px-1 hover:bg-zinc-100 dark:hover:bg-zinc-800">↑</button>
      <button onClick={() => step(1)} aria-label={tr("Next", "Successivo")} className="rounded px-1 hover:bg-zinc-100 dark:hover:bg-zinc-800">↓</button>
      <button onClick={onClose} aria-label={tr("Close search", "Chiudi ricerca")} className="rounded px-1 hover:bg-zinc-100 dark:hover:bg-zinc-800">×</button>
    </div>
  );
}
