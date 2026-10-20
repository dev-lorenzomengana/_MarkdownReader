use serde::Serialize;
use std::{fs, path::Path};

/// Nodo dell'albero file. `children: None` = file, `Some` = cartella.
#[derive(Serialize)]
pub struct FileNode {
    name: String,
    path: String,
    children: Option<Vec<FileNode>>,
}

fn is_markdown(p: &Path) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("md") || e.eq_ignore_ascii_case("markdown"))
}

/// Visita ricorsiva: tiene solo file .md e cartelle che ne contengono.
/// I symlink non vengono seguiti (`file_type` non li risolve) → niente loop infiniti.
fn walk(dir: &Path) -> Vec<FileNode> {
    let Ok(entries) = fs::read_dir(dir) else { return vec![] };
    let mut nodes: Vec<FileNode> = entries
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().into_owned();
            if name.starts_with('.') || name == "node_modules" {
                return None;
            }
            let path = e.path();
            let children = if e.file_type().ok()?.is_dir() {
                let c = walk(&path);
                if c.is_empty() {
                    return None;
                }
                Some(c)
            } else if is_markdown(&path) {
                None
            } else {
                return None;
            };
            Some(FileNode { name, path: path.to_string_lossy().into_owned(), children })
        })
        .collect();
    // cartelle prima, poi ordine alfabetico case-insensitive
    nodes.sort_by(|a, b| {
        b.children.is_some().cmp(&a.children.is_some())
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    nodes
}

// Comandi `async` → girano fuori dal main thread, la UI non si blocca su cartelle grandi.
#[tauri::command]
async fn list_markdown_files(dir: String) -> Result<Vec<FileNode>, String> {
    let p = Path::new(&dir);
    if !p.is_dir() {
        return Err(format!("Non è una cartella: {dir}"));
    }
    Ok(walk(p))
}

#[tauri::command]
async fn read_markdown_file(path: String) -> Result<String, String> {
    let p = Path::new(&path);
    if !is_markdown(p) {
        return Err(format!("Non è un file Markdown: {path}"));
    }
    fs::read_to_string(p).map_err(|e| e.to_string())
}

// ponytail: quando arriva la modalità Modifica, aggiungere qui `write_markdown_file(path, content)`.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![list_markdown_files, read_markdown_file])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn walk_keeps_only_markdown() {
        let root = std::env::temp_dir().join("md_reader_walk_test");
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("docs")).unwrap();
        fs::create_dir_all(root.join("empty")).unwrap();
        fs::write(root.join("b.md"), "").unwrap();
        fs::write(root.join("a.txt"), "").unwrap();
        fs::write(root.join("docs/c.MD"), "").unwrap();

        let tree = walk(&root);
        let names: Vec<_> = tree.iter().map(|n| n.name.as_str()).collect();
        assert_eq!(names, ["docs", "b.md"]); // cartella prima, .txt e cartella vuota esclusi
        assert_eq!(tree[0].children.as_ref().unwrap()[0].name, "c.MD");
        fs::remove_dir_all(&root).unwrap();
    }
}
