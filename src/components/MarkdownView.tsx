import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import rehypeHighlight from "rehype-highlight";

type Props = {
  content: string;
  onLink: (href: string) => void;
};

// Componente puro: riceve testo, restituisce HTML. Non sa nulla di file o di Tauri.
export default function MarkdownView({ content, onLink }: Props) {
  return (
    <article className="prose prose-zinc mx-auto max-w-3xl px-8 py-10 dark:prose-invert prose-pre:p-0 prose-table:text-sm prose-th:bg-zinc-100 prose-th:px-3 prose-td:px-3 dark:prose-th:bg-zinc-800">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex, rehypeHighlight]}
        components={{
          // Un click su un link non deve mai far navigare via la webview dell'app.
          a: ({ href, children }) => (
            <a
              href={href}
              onClick={(e) => {
                e.preventDefault();
                if (href) onLink(href);
              }}
            >
              {children}
            </a>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto rounded-md border border-zinc-200 dark:border-zinc-800">
              <table className="my-0">{children}</table>
            </div>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </article>
  );
}
