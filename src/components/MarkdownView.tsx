import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkFrontmatter from "remark-frontmatter";
import rehypeKatex from "rehype-katex";
import rehypeHighlight from "rehype-highlight";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import { convertFileSrc } from "@tauri-apps/api/core";
import { tr } from "../i18n";

type Props = {
  content: string;
  path: string; // serve per risolvere le immagini relative
  onLink: (href: string) => void;
};

/** Immagine relativa al file .md → URL del protocollo asset di Tauri. Web e data: restano come sono. */
function imageSrc(src: string | undefined, path: string) {
  if (!src) return src;
  const winAbs = /^[a-z]:[\\/]/i.test(src); // "C:\…" sembrerebbe uno schema "c:"
  if (!winAbs && /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(src)) return src; // https:, data:, …
  const abs = winAbs || /^[\\/]/.test(src) ? src : path.replace(/[^\\/]*$/, "") + decodeURI(src);
  return convertFileSrc(abs);
}

const yamlBlock = (value: string) => ({
  type: "element" as const,
  tagName: "pre",
  properties: {},
  children: [{ type: "element" as const, tagName: "code", properties: { className: ["language-yaml"] }, children: [{ type: "text" as const, value }] }],
});

// Componente puro: riceve testo, restituisce HTML. Non sa nulla di schede o di stato dell'app.
export default function MarkdownView({ content, path, onLink }: Props) {
  // onLink cambia ad ogni render del genitore: lo leggiamo da un ref così non invalida la memo sotto.
  const link = useRef(onLink);
  link.current = onLink;
  // In modifica il testo cambia ad ogni tasto: l'anteprima si aggiorna quando React ha tempo, la digitazione resta fluida.
  const text = useDeferredValue(content);

  // Il parsing Markdown è la parte costosa: rifatto solo quando cambia il testo, non ad ogni render
  // dell'app (drag, resize, scorciatoie…). Elemento identico → React salta anche la riconciliazione.
  const rendered = useMemo(
    () => (
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath, remarkFrontmatter]}
        // HTML nel markdown (<img>, <details>, <kbd>…): interpretato e poi ripulito (niente script né handler),
        // prima di KaTeX e highlight così il loro output non viene toccato.
        rehypePlugins={[rehypeRaw, rehypeSanitize, rehypeKatex, [rehypeHighlight, { plainText: ["mermaid"] }]]}
        // frontmatter YAML (--- in cima) → blocco di codice YAML evidenziato, invece di riga + testo
        remarkRehypeOptions={{
          handlers: { yaml: (_: unknown, node: { value: string }) => yamlBlock(node.value) },
          clobberPrefix: "", // il prefisso "user-content-" sugli id lo mette già rehype-sanitize
          footnoteLabel: tr("Footnotes", "Note"),
          footnoteBackLabel: (i: number) => `${tr("Back to reference", "Torna al riferimento")} ${i + 1}`,
        }}
        components={{
          // Un click su un link non deve mai far navigare via la webview dell'app.
          a: ({ href, children }) => (
            <a
              href={href}
              onClick={(e) => {
                e.preventDefault();
                if (href) link.current(href);
              }}
            >
              {children}
            </a>
          ),
          img: ({ src, alt }) => <img src={imageSrc(src as string | undefined, path)} alt={alt ?? ""} />,
          pre: ({ node, children }) => {
            const code = node?.children[0];
            if (code?.type === "element" && String(code.properties.className).includes("language-mermaid")) {
              const text = code.children.map((c) => (c.type === "text" ? c.value : "")).join("");
              return <Mermaid code={text} />;
            }
            return <pre>{children}</pre>;
          },
          table: ({ children }) => (
            <div className="overflow-x-auto rounded-md border border-zinc-200 dark:border-zinc-800">
              <table className="my-0">{children}</table>
            </div>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    ),
    [text, path],
  );

  return (
    // dimensione e larghezza arrivano da variabili CSS impostate in App (impostazioni di lettura)
    <article className="prose prose-zinc mx-auto max-w-[var(--reader-width,48rem)] px-8 py-10 text-[length:var(--reader-size,16px)] dark:prose-invert prose-pre:p-0 prose-table:text-sm prose-th:bg-zinc-100 prose-th:px-3 prose-td:px-3 dark:prose-th:bg-zinc-800">
      {rendered}
    </article>
  );
}

let mermaidSeq = 0;

const isDark = () => document.documentElement.classList.contains("dark");

// Mermaid pesa ~1MB: viene caricato solo quando un documento contiene davvero un diagramma.
// Il tema segue la classe "dark" di <html>: cambiando tema il diagramma si ridisegna.
function Mermaid({ code }: { code: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [dark, setDark] = useState(isDark);

  useEffect(() => {
    const obs = new MutationObserver(() => setDark(isDark()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    let alive = true;
    import("mermaid").then(async ({ default: mermaid }) => {
      mermaid.initialize({ startOnLoad: false, theme: dark ? "dark" : "default" });
      try {
        const { svg } = await mermaid.render(`mermaid-${++mermaidSeq}`, code);
        if (alive && ref.current) ref.current.innerHTML = svg; // svg già sanificato (securityLevel "strict")
        if (alive) setError(null);
      } catch (e) {
        if (alive) setError(String(e));
      }
    });
    return () => {
      alive = false;
    };
  }, [code, dark]);

  return error ? (
    <pre className="whitespace-pre-wrap p-4 text-sm text-red-600">{error}</pre>
  ) : (
    <div ref={ref} className="not-prose my-6 flex justify-center overflow-x-auto" />
  );
}
