/* The settings file. Its directory comes from the platform rather than from a
path written down here, so Windows needs no special case later.

Reading a file that is not there is not a failure — it is the first start,
and the app then runs on its defaults. Anything unreadable is handed up as
text so the window can say what happened rather than quietly resetting
somebody's settings. */
use std::fs;

use tauri::Manager;

pub fn settings_file(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    Ok(folder(app)?.join("settings.json"))
}

/* The folder the settings and the page's own files live in. On the iPhone
it is the one the app shares with its translation sheet (an App Group),
which reads the same settings and word memory and writes the same answers;
what lay in the app's own folder is copied over once, and stays where it
was. Where the system gives no shared folder, the app's own. */
fn folder(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    let own = app.path().app_config_dir().map_err(|e| e.to_string())?;
    #[cfg(target_os = "ios")]
    if let Some(shared) = crate::mobile::shared_folder() {
        move_in(&own, &shared);
        fs::create_dir_all(&shared).map_err(|e| e.to_string())?;
        return Ok(shared);
    }
    fs::create_dir_all(&own).map_err(|e| e.to_string())?;
    Ok(own)
}

/* Everything under `from` copied to `to`, the first time only: a mark left
in `to` says it was done, so a reader's settings reset later are not
brought back. A file already in `to` is never written over. A copy that
fails leaves no mark, and is tried again at the next start. */
#[cfg_attr(not(target_os = "ios"), allow(dead_code))]
fn move_in(from: &std::path::Path, to: &std::path::Path) {
    let mark = to.join(".moved-in");
    if mark.exists() || fs::create_dir_all(to).is_err() {
        return;
    }
    if !from.exists() || copy_missing(from, to).is_ok() {
        let _ = fs::write(mark, "");
    }
}

fn copy_missing(from: &std::path::Path, to: &std::path::Path) -> std::io::Result<()> {
    for entry in fs::read_dir(from)? {
        let entry = entry?;
        let target = to.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            fs::create_dir_all(&target)?;
            copy_missing(&entry.path(), &target)?;
        } else if !target.exists() {
            fs::copy(entry.path(), &target)?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn read_settings(app: tauri::AppHandle) -> Result<String, String> {
    read_text(&settings_file(&app)?)
}

#[tauri::command]
pub fn write_settings(app: tauri::AppHandle, contents: String) -> Result<(), String> {
    write_settings_at(&settings_file(&app)?, &contents)
}

pub fn write_settings_at(path: &std::path::Path, contents: &str) -> Result<(), String> {
    keep_unreadable(path);
    write_whole(path, contents)
}

/* A file of the app's as text, "" where there is none. A mark some editors
put in front of a file's text (the byte order mark of Windows' Notepad and
PowerShell) is no part of it: left in, the page could not read the file and
went on with the defaults. */
pub fn read_text(path: &std::path::Path) -> Result<String, String> {
    if !path.exists() {
        return Ok(String::new());
    }
    let text = fs::read_to_string(path).map_err(|e| e.to_string())?;
    Ok(text
        .strip_prefix('\u{feff}')
        .map(str::to_owned)
        .unwrap_or(text))
}

/* A file the page could not read, about to be written over — it went on
with the defaults — is kept beside it first, as "<name>-unreadable.json",
so whatever it held can still be had back. */
fn keep_unreadable(path: &std::path::Path) {
    let Ok(text) = read_text(path) else {
        return;
    };
    if text.trim().is_empty() || serde_json::from_str::<serde_json::Value>(&text).is_ok() {
        return;
    }
    let _ = fs::copy(path, path.with_extension("unreadable.json"));
}

/* A file of the app's own beside the settings, for what the page keeps that
is not a setting: the anonymous count's days (src/stats.js), the word
memory (src/memory.js), what the last sync found (src/platform/sync.js) and
the reading the iPhone's translation sheet hands the app (src/ui/app.js)
and AnkiMobile's decks and note types, which the sheet reads too
(src/platform/anki-mobile.js).
Only names listed here, so the page cannot write anywhere else. */
const STATES: [&str; 5] = ["counted", "memory", "sync", "handed", "anki-info"];

/* The word memory is the one file here a reader cannot make again, so the
state it was in at the start of each of the last days it changed is kept
beside it. */
const KEPT: [&str; 1] = ["memory"];
const KEPT_DAYS: usize = 7;

fn state_file(app: &tauri::AppHandle, name: &str) -> Result<std::path::PathBuf, String> {
    state_in(&folder(app)?, name)
}

pub fn state_in(folder: &std::path::Path, name: &str) -> Result<std::path::PathBuf, String> {
    if !STATES.contains(&name) {
        return Err(format!("no state called {name}"));
    }
    Ok(folder.join(format!("{name}.json")))
}

#[tauri::command]
pub fn read_state(app: tauri::AppHandle, name: String) -> Result<String, String> {
    read_text(&state_file(&app, &name)?)
}

#[tauri::command]
pub fn write_state(app: tauri::AppHandle, name: String, contents: String) -> Result<(), String> {
    write_state_at(&state_file(&app, &name)?, &name, &contents)
}

pub fn write_state_at(path: &std::path::Path, name: &str, contents: &str) -> Result<(), String> {
    if KEPT.contains(&name) {
        let day = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |since| since.as_secs() / 86400);
        keep_copy(path, name, day);
    }
    keep_unreadable(path);
    write_whole(path, contents)
}

/* A file for the reader to keep themselves — the vocabulary, whole or one
language's: written into their Downloads folder under the name the window
gives it — a name only, no path — and shown there. Answers where it lies. */
#[tauri::command]
pub fn export_file(
    app: tauri::AppHandle,
    file: String,
    contents: String,
) -> Result<String, String> {
    if !exportable(&file) {
        return Err("not exported".into());
    }
    let folder = app.path().download_dir().map_err(|e| e.to_string())?;
    let path = folder.join(&file);
    write_whole(&path, &contents)?;
    let _ = tauri_plugin_opener::reveal_item_in_dir(&path);
    Ok(path.to_string_lossy().into_owned())
}

/* A file the reader chose in the system's own dialog, as text; "" where
they closed it. Nothing larger than a vocabulary can be is read. */
#[cfg(desktop)]
#[tauri::command]
pub async fn import_file(app: tauri::AppHandle) -> Result<String, String> {
    let path = crate::sync::choose(app, false).await?;
    if path.is_empty() {
        return Ok(String::new());
    }
    let path = std::path::PathBuf::from(path);
    if fs::metadata(&path).map_err(|e| e.to_string())?.len() > 200 * 1024 * 1024 {
        return Err("too large".into());
    }
    let bytes = fs::read(&path).map_err(|e| e.to_string())?;
    decoded(&bytes).ok_or_else(|| "not text".into())
}

/* A file's text: UTF-8, or UTF-16 where a byte order mark says so (what
Notepad's "Unicode" and Windows PowerShell's `>` write). */
fn decoded(bytes: &[u8]) -> Option<String> {
    let units = |little: bool| {
        let pairs = bytes[2..].chunks_exact(2).map(|pair| {
            if little {
                u16::from_le_bytes([pair[0], pair[1]])
            } else {
                u16::from_be_bytes([pair[0], pair[1]])
            }
        });
        String::from_utf16(&pairs.collect::<Vec<_>>()).ok()
    };
    match bytes {
        [0xFF, 0xFE, ..] if bytes.len() % 2 == 0 => units(true),
        [0xFE, 0xFF, ..] if bytes.len() % 2 == 0 => units(false),
        _ => String::from_utf8(bytes.to_vec()).ok(),
    }
}

/* A file's name and nothing else: letters, digits, a dash, a dot or a space,
ending in ".json". */
fn exportable(file: &str) -> bool {
    file.ends_with(".json")
        && !file.starts_with('.')
        && file
            .chars()
            .all(|c| c.is_alphanumeric() || matches!(c, '-' | '.' | ' ' | '_'))
}

/* Written beside the file and moved over it: a write cut short — the app
quit, the battery empty — leaves the file as it was, never half of it. */
pub fn write_whole(path: &std::path::Path, contents: &str) -> Result<(), String> {
    let beside = path.with_extension("json.writing");
    fs::write(&beside, contents).map_err(|e| e.to_string())?;
    fs::rename(&beside, path).map_err(|e| e.to_string())
}

/* The file as it stands, copied once on each day it is about to change, the
oldest copies dropped. A copy that cannot be made holds nothing up. */
fn keep_copy(path: &std::path::Path, name: &str, day: u64) {
    let Some(directory) = path.parent().map(|parent| parent.join("backups")) else {
        return;
    };
    let today = directory.join(format!("{name}-{day:06}.json"));
    if !path.exists() || today.exists() || fs::create_dir_all(&directory).is_err() {
        return;
    }
    let _ = fs::copy(path, today);
    let Ok(entries) = fs::read_dir(&directory) else {
        return;
    };
    let lead = format!("{name}-");
    let mut copies: Vec<_> = entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|copy| {
            copy.file_name()
                .and_then(|file| file.to_str())
                .is_some_and(|file| file.starts_with(&lead))
        })
        .collect();
    copies.sort();
    for old in copies.iter().rev().skip(KEPT_DAYS) {
        let _ = fs::remove_file(old);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_file_in_utf16_with_a_byte_order_mark_is_read() {
        let text = "{\"wörd\": 1}";
        let little: Vec<u8> = [0xFF, 0xFE]
            .into_iter()
            .chain(text.encode_utf16().flat_map(u16::to_le_bytes))
            .collect();
        let big: Vec<u8> = [0xFE, 0xFF]
            .into_iter()
            .chain(text.encode_utf16().flat_map(u16::to_be_bytes))
            .collect();
        assert_eq!(decoded(&little).as_deref(), Some(text));
        assert_eq!(decoded(&big).as_deref(), Some(text));
        assert_eq!(decoded(text.as_bytes()).as_deref(), Some(text));
        assert_eq!(decoded(&[0xFF, 0xFE, 0x41]), None);
        assert_eq!(decoded(&[0xC3, 0x28]), None);
    }

    fn scratch(name: &str) -> std::path::PathBuf {
        let directory =
            std::env::temp_dir().join(format!("triglosa-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&directory);
        fs::create_dir_all(&directory).unwrap();
        directory
    }

    #[test]
    fn an_export_takes_a_file_name_and_never_a_path() {
        assert!(exportable("Triglosa-Vocabulary-2026-11-16.json"));
        assert!(!exportable("../settings.json"));
        assert!(!exportable("/tmp/x.json"));
        assert!(!exportable(".hidden.json"));
        assert!(!exportable("list.txt"));
        assert!(!exportable("a\\b.json"));
    }

    #[test]
    fn a_write_replaces_the_file_whole_and_leaves_nothing_beside_it() {
        let directory = scratch("whole");
        let path = directory.join("memory.json");
        write_whole(&path, "one").unwrap();
        write_whole(&path, "two").unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "two");
        assert_eq!(fs::read_dir(&directory).unwrap().count(), 1);
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn the_own_folder_is_copied_into_the_shared_one_once_and_stays() {
        let own = scratch("own");
        let shared = std::env::temp_dir().join(format!("triglosa-shared-{}", std::process::id()));
        let _ = fs::remove_dir_all(&shared);
        fs::write(own.join("settings.json"), "mine").unwrap();
        fs::create_dir_all(own.join("backups")).unwrap();
        fs::write(own.join("backups/memory-000001.json"), "old").unwrap();
        move_in(&own, &shared);
        assert_eq!(
            fs::read_to_string(shared.join("settings.json")).unwrap(),
            "mine"
        );
        assert_eq!(
            fs::read_to_string(shared.join("backups/memory-000001.json")).unwrap(),
            "old"
        );
        assert_eq!(
            fs::read_to_string(own.join("settings.json")).unwrap(),
            "mine"
        );
        /* Done once: a reset afterwards is not undone. */
        fs::remove_file(shared.join("settings.json")).unwrap();
        move_in(&own, &shared);
        assert!(!shared.join("settings.json").exists());
        fs::remove_dir_all(own).unwrap();
        fs::remove_dir_all(shared).unwrap();
    }

    #[test]
    fn a_file_already_shared_is_never_written_over() {
        let own = scratch("own-kept");
        let shared = scratch("shared-kept");
        fs::write(own.join("settings.json"), "old").unwrap();
        fs::write(shared.join("settings.json"), "new").unwrap();
        move_in(&own, &shared);
        assert_eq!(
            fs::read_to_string(shared.join("settings.json")).unwrap(),
            "new"
        );
        fs::remove_dir_all(own).unwrap();
        fs::remove_dir_all(shared).unwrap();
    }

    #[test]
    fn a_mark_in_front_of_the_text_is_no_part_of_it() {
        let directory = scratch("mark");
        let path = directory.join("settings.json");
        fs::write(&path, "\u{feff}{\"languages\":[\"de\",\"es\"]}").unwrap();
        assert_eq!(read_text(&path).unwrap(), "{\"languages\":[\"de\",\"es\"]}");
        assert_eq!(read_text(&directory.join("none.json")).unwrap(), "");
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn a_file_that_cannot_be_read_is_kept_before_it_is_written_over() {
        let directory = scratch("unreadable");
        let path = directory.join("settings.json");
        fs::write(&path, "{\"languages\": [\"de\", ").unwrap();
        keep_unreadable(&path);
        write_whole(&path, "{}").unwrap();
        assert_eq!(
            fs::read_to_string(directory.join("settings.unreadable.json")).unwrap(),
            "{\"languages\": [\"de\", "
        );
        /* One that can be read is written over as ever, nothing beside it. */
        keep_unreadable(&path);
        write_whole(&path, "{\"a\":1}").unwrap();
        assert_eq!(fs::read_dir(&directory).unwrap().count(), 2);
        fs::remove_dir_all(directory).unwrap();
    }

    #[test]
    fn one_copy_a_day_is_kept_and_only_the_last_seven() {
        let directory = scratch("copies");
        let path = directory.join("memory.json");
        /* Nothing to copy before there is a file. */
        keep_copy(&path, "memory", 100);
        assert!(!directory.join("backups").exists());
        for day in 100..110 {
            write_whole(&path, &format!("day {day}")).unwrap();
            keep_copy(&path, "memory", day);
            /* The day's first state stays the day's copy. */
            write_whole(&path, "later that day").unwrap();
            keep_copy(&path, "memory", day);
        }
        let mut copies: Vec<_> = fs::read_dir(directory.join("backups"))
            .unwrap()
            .map(|entry| entry.unwrap().file_name().into_string().unwrap())
            .collect();
        copies.sort();
        assert_eq!(copies.len(), KEPT_DAYS);
        assert_eq!(copies[0], "memory-000103.json");
        assert_eq!(copies[6], "memory-000109.json");
        assert_eq!(
            fs::read_to_string(directory.join("backups/memory-000109.json")).unwrap(),
            "day 109"
        );
        fs::remove_dir_all(directory).unwrap();
    }
}
