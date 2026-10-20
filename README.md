# Markdown Reader

Lettore Markdown desktop, leggero e open source: Tauri v2 + Rust + React + TypeScript + Tailwind.

- Albero dei file `.md` di una cartella (pulsante o drag & drop)
- GFM (tabelle, task list), syntax highlighting, formule KaTeX (`$...$`, `$$...$$`)
- Tema chiaro/scuro

## Requisiti

- [Node.js](https://nodejs.org) ≥ 20
- [Rust](https://rustup.rs) (stable)
- Prerequisiti Tauri per il tuo OS: https://tauri.app/start/prerequisites/
  (Windows: Microsoft C++ Build Tools + WebView2, già presente su Win 10/11)

## Avvio

```sh
npm install
npm run tauri dev     # sviluppo
npm run tauri build   # installer in src-tauri/target/release/bundle
```

Test backend: `cd src-tauri && cargo test`

## Struttura

```
src-tauri/src/lib.rs          comandi Rust: list_markdown_files, read_markdown_file
src/api.ts                    wrapper tipizzati sui comandi (unico punto che usa invoke)
src/App.tsx                   stato app (cartella, documento, modalità read/edit, tema)
src/components/Sidebar.tsx    albero file
src/components/MarkdownView.tsx  rendering Markdown
```
