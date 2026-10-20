import { useEffect, useState } from "react";

type Props = {
  root: () => HTMLElement | null; // documento della scheda attiva
  token: unknown; // cambia quando cambia il documento → indice ricalcolato
};

type Item = { level: number; text: string; el: HTMLElement };

// L'indice si legge dal DOM già renderizzato: stessi titoli che vedi, senza riparsare il markdown.
export default function Outline({ root, token }: Props) {
  const [items, setItems] = useState<Item[]>([]);

  useEffect(() => {
    // un frame di attesa: React ha appena montato il nuovo contenuto
    const id = requestAnimationFrame(() => {
      const hs = root()?.querySelectorAll<HTMLElement>("h1,h2,h3,h4") ?? [];
      setItems([...hs].map((el) => ({ level: Number(el.tagName[1]), text: el.textContent ?? "", el })));
    });
    return () => cancelAnimationFrame(id);
  }, [token]);

  return (
    <aside className="w-60 shrink-0 overflow-y-auto border-l border-zinc-200 bg-zinc-50 p-3 text-sm dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="mb-2 px-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">Indice</h2>
      {items.length ? (
        <ul>
          {items.map((it, i) => (
            <li key={i}>
              <button
                onClick={() => it.el.scrollIntoView({ block: "start" })}
                style={{ paddingLeft: `${(it.level - 1) * 0.75 + 0.5}rem` }}
                className="w-full truncate rounded py-1 pr-2 text-left text-zinc-600 hover:bg-zinc-200 dark:text-zinc-400 dark:hover:bg-zinc-800"
                title={it.text}
              >
                {it.text}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-2 text-zinc-500">Nessun titolo</p>
      )}
    </aside>
  );
}
