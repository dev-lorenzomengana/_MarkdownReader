// Ricerca su testo spezzato in più nodi (es. "foo **bar**" = nodi "foo " e "bar").
// Funzione pura → testabile con `node src/find.test.ts`.

/** Inizio e fine di ogni occorrenza come [nodo, offset, nodo, offset] (case-insensitive). */
export function findSpans(texts: string[], q: string): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  if (!q) return out;
  const hay = texts.join("").toLowerCase();
  const needle = q.toLowerCase();
  const starts: number[] = [];
  texts.reduce((pos, t) => (starts.push(pos), pos + t.length), 0);
  let n = 0;
  for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + needle.length)) {
    while (n + 1 < texts.length && starts[n + 1] <= i) n++; // nodo che contiene il primo carattere
    const end = i + needle.length;
    let m = n;
    while (starts[m] + texts[m].length < end) m++; // nodo che contiene l'ultimo
    out.push([n, i - starts[n], m, end - starts[m]]);
  }
  return out;
}
