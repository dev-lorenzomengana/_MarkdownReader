# Markdown Reader

Lettore Markdown desktop, leggero e open source: Tauri v2 + Rust + React + TypeScript + Tailwind.

- Albero dei file `.md` di una cartella (pulsante o drag & drop)
- Schede e colonne affiancate stile VS Code: trascina una scheda (o un file da Esplora risorse) sul bordo di una colonna per dividerla, trascina il divisore per ridimensionare
- Sessione ripristinata alla riapertura: cartella, schede, colonne, bozze non salvate
- Ricarica automatica quando il file cambia su disco
- Doppio click su un `.md` in Esplora risorse (dopo l'installazione) → si apre nell'app già aperta
- GFM (tabelle, task list), syntax highlighting, formule KaTeX, diagrammi Mermaid, immagini relative
- Indice dei titoli, ricerca nel documento, ricerca rapida dei file
- Modalità modifica con anteprima live
- Tema chiaro/scuro, dimensione e larghezza del testo regolabili

## Scorciatoie

| Tasti | Azione |
|---|---|
| Ctrl+P | Apri file per nome |
| Ctrl+F | Cerca nel documento (Invio / Maiusc+Invio per scorrere) |
| Ctrl+E | Modifica / Leggi |
| Ctrl+S | Salva |
| Ctrl+W | Chiudi scheda (anche click centrale) |
| Ctrl+= / Ctrl+- / Ctrl+0 | Testo più grande / più piccolo / normale |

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

Test: `cd src-tauri && cargo test` (backend) · `node src/layout.test.ts` (schede/colonne)

## Struttura

```
src-tauri/src/lib.rs             comandi Rust: lista, lettura, scrittura file, file d'avvio, istanza singola
src/api.ts                       wrapper tipizzati sui comandi (unico punto che usa invoke)
src/layout.ts                    logica pura di schede e colonne (+ layout.test.ts)
src/App.tsx                      stato app, sessione, scorciatoie, drag & drop, ricarica automatica
src/components/Workspace.tsx     colonne, schede, divisori, editor
src/components/MarkdownView.tsx  rendering Markdown (+ Mermaid, immagini)
src/components/Sidebar.tsx       albero file
src/components/Outline.tsx       indice dei titoli
src/components/FindBar.tsx       ricerca nel documento
src/components/QuickOpen.tsx     Ctrl+P
```
