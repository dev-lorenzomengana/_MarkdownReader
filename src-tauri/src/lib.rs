use notify::{RecursiveMode, Watcher};
use serde::Serialize;
use std::{collections::HashSet, fs, path::{Path, PathBuf}, sync::Mutex};
use tauri::{AppHandle, Emitter, Manager, State};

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

#[tauri::command]
async fn write_markdown_file(path: String, content: String) -> Result<(), String> {
    let p = Path::new(&path);
    if !is_markdown(p) {
        return Err(format!("Non è un file Markdown: {path}"));
    }
    fs::write(p, content).map_err(|e| e.to_string())
}

/// File .md passati da riga di comando (doppio click in Esplora risorse → "app.exe C:\…\file.md").
fn markdown_args(args: impl IntoIterator<Item = String>) -> Vec<String> {
    args.into_iter().skip(1).filter(|a| is_markdown(Path::new(a))).collect()
}

#[tauri::command]
fn startup_files() -> Vec<String> {
    markdown_args(std::env::args())
}

/// Watcher attivo sui file aperti: sostituito ad ogni chiamata di `watch_files`.
#[derive(Default)]
struct Watch(Mutex<Option<notify::RecommendedWatcher>>);

/// Osserva i file aperti ed emette "file-changed" quando uno cambia su disco.
/// Si osservano le cartelle, non i file: molti editor salvano con "scrivi temporaneo + rinomina"
/// e un watch sul file stesso andrebbe perso alla prima rinomina.
#[tauri::command]
fn watch_files(app: AppHandle, state: State<Watch>, paths: Vec<String>) -> Result<(), String> {
    let files: HashSet<PathBuf> = paths.iter().map(PathBuf::from).collect();
    let dirs: HashSet<PathBuf> = files.iter().filter_map(|p| p.parent().map(Path::to_path_buf)).collect();
    let mut w = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
        let Ok(ev) = res else { return };
        for p in ev.paths.iter().filter(|p| files.contains(*p)) {
            let _ = app.emit("file-changed", p.to_string_lossy());
        }
    })
    .map_err(|e| e.to_string())?;
    for d in dirs {
        let _ = w.watch(&d, RecursiveMode::NonRecursive); // cartella sparita: la scheda verrà chiusa altrove
    }
    *state.0.lock().unwrap() = Some(w); // il watcher precedente viene chiuso qui (drop)
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Deve essere il primo plugin: se l'app è già aperta, il doppio click su un .md
        // non apre una seconda finestra ma manda il file a quella esistente.
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let _ = app.emit("open-files", markdown_args(argv));
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .manage(Watch::default())
        .invoke_handler(tauri::generate_handler![
            list_markdown_files,
            read_markdown_file,
            write_markdown_file,
            startup_files,
            watch_files
        ])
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

    #[test]
    fn markdown_args_skips_exe_and_non_markdown() {
        let args = ["app.exe", "C:\\a.md", "--flag", "b.txt", "C:\\c.Markdown"].map(String::from);
        assert_eq!(markdown_args(args), ["C:\\a.md", "C:\\c.Markdown"]);
    }
}
