# Markdown Reader

A lightweight, open source desktop Markdown reader built with Tauri v2, Rust, React, TypeScript and Tailwind.

> The interface is in English, and in Italian on Italian systems. Other languages are welcome: the texts go through `tr()` in `src/i18n.ts`.

## Features

- File tree of the `.md` files in a folder (button or drag & drop)
- VS Code-style tabs and groups: drag a tab (or a file from your file manager) onto the left/right edge of a group to create a column, or onto the top/bottom edge to stack a new group; drag the dividers to resize
- Session restored on reopen: folder, tabs, layout, unsaved drafts
- Live reload when a file changes on disk (native OS file watcher)
- Double-click a `.md` file in Explorer (once installed) → it opens in the running window
- GFM (tables, task lists, footnotes), YAML frontmatter, syntax highlighting, KaTeX math, Mermaid diagrams, relative images
- Heading outline, find in document, quick file open (including recent files), recent folders
- Print / Save as PDF
- Edit mode with live preview
- Light/dark theme, adjustable text size and width
- Automatic updates from GitHub Releases

## Install

Download the installer from the [latest release](https://github.com/dev-lorenzomengana/_MarkdownReader/releases/latest).

Installers are not code-signed with a Windows certificate yet, so SmartScreen may show a warning on first run ("More info" → "Run anyway").

## Keyboard shortcuts

| Keys | Action |
|---|---|
| Ctrl+P | Open file by name |
| Ctrl+Shift+P | Print / PDF |
| Ctrl+F | Find in document (Enter / Shift+Enter to step) |
| Ctrl+E | Toggle edit / read |
| Ctrl+S | Save |
| Ctrl+W | Close tab (also middle click) |
| Ctrl+B | Toggle sidebar |
| Ctrl+= / Ctrl+- / Ctrl+0 | Larger / smaller / default text |

## Building from source

Requirements:

- [Node.js](https://nodejs.org) ≥ 20
- [Rust](https://rustup.rs) (stable)
- Tauri prerequisites for your OS: https://tauri.app/start/prerequisites/
  (Windows: Microsoft C++ Build Tools + WebView2, already present on Windows 10/11)

```sh
npm install
npm run tauri dev     # development
```

Tests:

```sh
cd src-tauri && cargo test     # backend
node src/layout.test.ts        # tabs / groups layout
node src/find.test.ts          # find in document
```

A release build (`npm run tauri build`) also produces signed update artifacts, so it needs the updater signing key (see below). To build an installer without it, set `"createUpdaterArtifacts": false` in `src-tauri/tauri.conf.json` locally.

## Project structure

```
src-tauri/src/lib.rs             Rust commands: list, read, write files, startup files, single instance, file watcher
src/api.ts                       typed wrappers around the commands (the only place that calls invoke)
src/layout.ts                    pure logic for tabs, columns and stacked groups (+ layout.test.ts)
src/find.ts                      search across text split into several DOM nodes (+ find.test.ts)
src/App.tsx                      app state, session, shortcuts, drag & drop, live reload, print, updates
src/components/Workspace.tsx     columns, groups, tabs, dividers, editor
src/components/MarkdownView.tsx  Markdown rendering (+ Mermaid, images, frontmatter)
src/components/Sidebar.tsx       file tree, recent folders
src/components/Outline.tsx       heading outline
src/components/FindBar.tsx       find in document
src/components/QuickOpen.tsx     Ctrl+P
```

## Contributing

Issues and pull requests are welcome.

- Keep it lightweight: prefer the platform and the dependencies already in use over adding new ones.
- Pure logic goes in plain `.ts` files with a small `*.test.ts` next to it, runnable with `node`.
- Before opening a PR: `npx tsc --noEmit`, the tests above, and a quick manual check with `npm run tauri dev`. CI runs the same checks.

## Releasing (maintainers)

Updates are signed with a key kept outside the repository (`~/.tauri/markdown-reader.key`); the public key is in `src-tauri/tauri.conf.json`.

One-time setup: in the GitHub repository, *Settings → Secrets and variables → Actions*, add

- `TAURI_SIGNING_PRIVATE_KEY`: the contents of `~/.tauri/markdown-reader.key`
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: empty

For each release: bump `version` in `src-tauri/tauri.conf.json`, then `git tag v0.2.0 && git push --tags`.
The workflow in `.github/workflows/release.yml` publishes the installers and `latest.json`; installed apps offer the update on next start.

## License

[MIT](LICENSE)
