// Unico punto di contatto con i comandi Rust: i componenti non chiamano mai `invoke` direttamente.
import { invoke } from "@tauri-apps/api/core";

export type FileNode = {
  name: string;
  path: string;
  children: FileNode[] | null; // null = file, array = cartella
};

export const listMarkdownFiles = (dir: string) =>
  invoke<FileNode[]>("list_markdown_files", { dir });

export const readMarkdownFile = (path: string) =>
  invoke<string>("read_markdown_file", { path });

export const isMarkdownPath = (p: string) => /\.(md|markdown)$/i.test(p);

export const writeMarkdownFile = (path: string, content: string) =>
  invoke<void>("write_markdown_file", { path, content });

/** Sostituisce l'insieme dei file osservati: ogni modifica su disco arriva come evento "file-changed". */
export const watchFiles = (paths: string[]) => invoke<void>("watch_files", { paths });

/** File .md con cui è stata lanciata l'app (doppio click in Esplora risorse). */
export const startupFiles = () => invoke<string[]>("startup_files");
