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
