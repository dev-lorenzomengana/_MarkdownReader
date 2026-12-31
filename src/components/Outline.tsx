import { useEffect, useState } from "react";
import { tr } from "../i18n";

type Props = {
  root: () => HTMLElement | null; // documento della scheda attiva
  token: unknown; // cambia quando cambia il documento → indice ricalcolato
};

type Item = { level: number; text: string; el: HTMLElement };

// L'indice si legge dal DOM già renderizzato: stessi titoli che vedi, senza riparsare il markdown.
export default function Outline({ root, token }: Props) {
  const [items, setItems] = useState<Item[]>([]);

  useEffect(() => {
    const el = root();
    const read = () => {
      const hs = el?.querySelectorAll<HTMLElement>("h1,h2,h3,h4") ?? [];
      setItems([...hs].map((h) => ({ level: Number(h.tagName[1]), text: h.textContent ?? "", el: h })));
    };
    read();
    if (!el) return;
    // l'anteprima si aggiorna in differita (useDeferredValue): rileggiamo quando il DOM cambia davvero
    const mo = new MutationObserver(read);
    mo.observe(el, { childList: true, subtree: true, characterData: true });
    return () => mo.disconnect();
  }, [token]);

  return items.length ? (
        <ul className="space-y-0.5">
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
        <p className="p-3 text-zinc-500">{tr("No headings in the open document.", "Nessun titolo nel documento aperto.")}</p>
      );
}
