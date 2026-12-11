/* The folder a computer syncs through (src/platform/sync.js): the app's own
folder in iCloud Drive on the Mac, or one the reader chose. The page names
the folder; a file in it is named by the page too, but only as a name — no
path, nothing outside the folder. Each device writes its own file and only
reads the others', so a write never meets another device's.

A fault is handed up by its kind in front ("icloud:", "folder:", "write:"),
which the page puts into words. */
use std::fs;
use std::path::{Path, PathBuf};

#[cfg(target_os = "macos")]
use tauri::Manager;

/* A fault of the folder by its kind: one the system refuses to open for
this app is "denied" (macOS asks the reader for iCloud Drive and for other
folders, and remembers a no), any other "folder". */
fn folder_fault(error: std::io::Error) -> String {
    if error.kind() == std::io::ErrorKind::PermissionDenied {
        format!("denied: {error}")
    } else {
        format!("folder: {error}")
    }
}

/* The larger a device's file may be: a vocabulary of many thousand words
with all their answers is a few megabytes. */
const LARGEST: u64 = 64 * 1024 * 1024;

#[derive(serde::Serialize)]
pub struct Copy {
    name: String,
    text: String,
    /* The file is there but could not be read right now (a cloud folder
    offline, a file locked): the page says so, the next sync tries again. */
    unread: bool,
}

/* A file's name and nothing else, as a device or a service names it:
"abc.json", "abc (1).json". */
fn plain_name(name: &str) -> bool {
    name.ends_with(".json")
        && !name.starts_with('.')
        && name
            .chars()
            .all(|c| c.is_alphanumeric() || matches!(c, '-' | '.' | ' ' | '_' | '(' | ')'))
}

fn folder_of(folder: &str) -> Result<PathBuf, String> {
    let path = PathBuf::from(folder);
    if folder.is_empty() || !path.is_absolute() {
        return Err("folder: not there".into());
    }
    match fs::read_dir(&path) {
        Ok(_) => Ok(path),
        Err(error) => Err(folder_fault(error)),
    }
}

/* Every device's file in the folder. A file not yet on this computer — a
cloud's placeholder — is fetched as it is read, which can take as long as
the cloud takes: on a thread of its own, so no other command waits for it. */
#[tauri::command]
pub async fn sync_list(folder: String) -> Result<Vec<Copy>, String> {
    tauri::async_runtime::spawn_blocking(move || list(&folder_of(&folder)?))
        .await
        .map_err(|e| e.to_string())?
}

fn list(folder: &Path) -> Result<Vec<Copy>, String> {
    let entries = fs::read_dir(folder).map_err(folder_fault)?;
    let mut copies = Vec::new();
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        let small = entry
            .metadata()
            .is_ok_and(|m| m.is_file() && m.len() <= LARGEST);
        if !plain_name(&name) || !small {
            continue;
        }
        match fs::read_to_string(entry.path()) {
            Ok(text) => copies.push(Copy {
                name,
                text,
                unread: false,
            }),
            /* Not text at all is no device's file: left out as ever. */
            Err(error) if error.kind() == std::io::ErrorKind::InvalidData => {}
            Err(_) => copies.push(Copy {
                name,
                text: String::new(),
                unread: true,
            }),
        }
    }
    copies.sort_by(|a, b| a.name.cmp(&b.name));
    Ok(copies)
}

/* This device's file, written whole. */
#[tauri::command]
pub async fn sync_write(folder: String, name: String, text: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || write(&folder_of(&folder)?, &name, &text))
        .await
        .map_err(|e| e.to_string())?
}

fn write(folder: &Path, name: &str, text: &str) -> Result<(), String> {
    if !plain_name(name) {
        return Err("write: not a file name".into());
    }
    /* Written beside the file and moved over it, as the app's own files
    are: a cloud never takes up half a file. */
    let path = folder.join(name);
    let beside = path.with_extension("json.writing");
    let fault = |error: std::io::Error| {
        if error.kind() == std::io::ErrorKind::PermissionDenied {
            format!("denied: {error}")
        } else {
            format!("write: {error}")
        }
    };
    fs::write(&beside, text).map_err(fault)?;
    fs::rename(&beside, &path).map_err(fault)
}

/* A copy of this device's file a service made beside it, once laid over. */
#[tauri::command]
pub async fn sync_remove(folder: String, name: String) -> Result<(), String> {
    let folder = folder_of(&folder)?;
    if !plain_name(&name) {
        return Err("write: not a file name".into());
    }
    fs::remove_file(folder.join(name)).map_err(|e| format!("write: {e}"))
}

/* Whether iCloud holds this device's file back, as the iPhone's app says
it too: "quota" for want of room, "waiting" while it is not up yet for any
other reason (the page says so only after a while: every file waits a
moment after a write), "" once it is up or where no cloud of Apple's
carries the folder. */
#[tauri::command]
pub async fn sync_held(folder: String, name: String) -> Result<String, String> {
    let folder = folder_of(&folder)?;
    if !plain_name(&name) {
        return Err("write: not a file name".into());
    }
    let path = folder.join(name);
    Ok(tauri::async_runtime::spawn_blocking(move || held(&path))
        .await
        .unwrap_or_default())
}

#[cfg(target_os = "macos")]
fn held(path: &Path) -> String {
    mac::held(&path.to_string_lossy())
}

#[cfg(not(target_os = "macos"))]
fn held(_path: &Path) -> String {
    String::new()
}

/* The app's own folder in iCloud Drive, as the iPhone's app has it: on the
Mac it lies with every app's in the reader's iCloud Drive, under the
iPhone app's container, and shows there as "Triglosa". Made where it is
not there yet; none where iCloud Drive is off. */
#[tauri::command]
pub async fn sync_icloud_folder(app: tauri::AppHandle) -> Result<String, String> {
    icloud_folder(&app)
}

#[cfg(target_os = "macos")]
fn icloud_folder(app: &tauri::AppHandle) -> Result<String, String> {
    let drive = app
        .path()
        .home_dir()
        .map_err(|e| format!("icloud: {e}"))?
        .join("Library/Mobile Documents");
    if !drive.join("com~apple~CloudDocs").is_dir() {
        return Err("icloud: iCloud Drive is off".into());
    }
    let folder = drive.join("iCloud~de~mdd335~triglosa/Documents");
    fs::create_dir_all(&folder).map_err(|e| {
        if e.kind() == std::io::ErrorKind::PermissionDenied {
            format!("denied: {e}")
        } else {
            format!("icloud: {e}")
        }
    })?;
    Ok(folder.to_string_lossy().into_owned())
}

#[cfg(not(target_os = "macos"))]
fn icloud_folder(_app: &tauri::AppHandle) -> Result<String, String> {
    Err("icloud: not on this system".into())
}

/* A folder chosen in the system's own dialog; "" where the reader closed
it. The dialog also chooses one file (`folder` false), for an import. */
#[tauri::command]
pub async fn sync_choose_folder(app: tauri::AppHandle) -> Result<String, String> {
    choose(app, true).await
}

#[cfg(target_os = "macos")]
pub async fn choose(app: tauri::AppHandle, folder: bool) -> Result<String, String> {
    let (send, answer) = std::sync::mpsc::channel();
    app.run_on_main_thread(move || {
        let _ = send.send(mac::choose(folder));
    })
    .map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || answer.recv().unwrap_or_default())
        .await
        .map_err(|e| e.to_string())
}

#[cfg(target_os = "macos")]
mod mac {
    use std::ffi::{c_char, c_void, CStr, CString};

    #[link(name = "AppKit", kind = "framework")]
    extern "C" {}
    #[link(name = "Foundation", kind = "framework")]
    extern "C" {
        static NSURLIsUbiquitousItemKey: *mut c_void;
        static NSURLUbiquitousItemIsUploadedKey: *mut c_void;
        static NSURLUbiquitousItemUploadingErrorKey: *mut c_void;
    }
    extern "C" {
        fn sel_registerName(name: *const c_char) -> *const c_void;
        fn objc_getClass(name: *const c_char) -> *mut c_void;
        fn objc_msgSend();
        fn objc_autoreleasePoolPush() -> *mut c_void;
        fn objc_autoreleasePoolPop(pool: *mut c_void);
    }

    /* NSFileNotUploadedDueToQuotaError */
    const QUOTA: isize = 4354;

    /* The file's upload as iCloud sees it, read from a fresh NSURL (one
    keeps the values it read once). */
    pub fn held(path: &str) -> String {
        let Ok(path) = CString::new(path) else {
            return String::new();
        };
        unsafe {
            let send = objc_msgSend as *const ();
            let with: extern "C" fn(*mut c_void, *const c_void, *const c_char) -> *mut c_void =
                std::mem::transmute(send);
            let url_of: extern "C" fn(*mut c_void, *const c_void, *mut c_void) -> *mut c_void =
                std::mem::transmute(send);
            let value: extern "C" fn(
                *mut c_void,
                *const c_void,
                *mut *mut c_void,
                *mut c_void,
                *mut *mut c_void,
            ) -> bool = std::mem::transmute(send);
            let flag: extern "C" fn(*mut c_void, *const c_void) -> bool = std::mem::transmute(send);
            let number: extern "C" fn(*mut c_void, *const c_void) -> isize =
                std::mem::transmute(send);
            let selector = |name: &CStr| sel_registerName(name.as_ptr());
            let pool = objc_autoreleasePoolPush();
            let text = with(
                objc_getClass(c"NSString".as_ptr()),
                selector(c"stringWithUTF8String:"),
                path.as_ptr(),
            );
            let url = if text.is_null() {
                std::ptr::null_mut()
            } else {
                url_of(
                    objc_getClass(c"NSURL".as_ptr()),
                    selector(c"fileURLWithPath:"),
                    text,
                )
            };
            let read = |key: *mut c_void| -> *mut c_void {
                let mut found = std::ptr::null_mut();
                let get = selector(c"getResourceValue:forKey:error:");
                if url.is_null() || !value(url, get, &mut found, key, std::ptr::null_mut()) {
                    return std::ptr::null_mut();
                }
                found
            };
            let yes = |found: *mut c_void| !found.is_null() && flag(found, selector(c"boolValue"));
            let no = |found: *mut c_void| !found.is_null() && !flag(found, selector(c"boolValue"));
            let quota =
                |error: *mut c_void| !error.is_null() && number(error, selector(c"code")) == QUOTA;
            let answer = if !yes(read(NSURLIsUbiquitousItemKey)) {
                ""
            } else if quota(read(NSURLUbiquitousItemUploadingErrorKey)) {
                "quota"
            } else if no(read(NSURLUbiquitousItemIsUploadedKey)) {
                "waiting"
            } else {
                ""
            };
            objc_autoreleasePoolPop(pool);
            answer.into()
        }
    }

    /* NSOpenPanel for one folder or one file, the app brought forward for
    it. */
    pub fn choose(folder: bool) -> String {
        unsafe {
            let send = objc_msgSend as *const ();
            let object: extern "C" fn(*mut c_void, *const c_void) -> *mut c_void =
                std::mem::transmute(send);
            let flag: extern "C" fn(*mut c_void, *const c_void, bool) = std::mem::transmute(send);
            let modal: extern "C" fn(*mut c_void, *const c_void) -> isize =
                std::mem::transmute(send);
            let text: extern "C" fn(*mut c_void, *const c_void) -> *const c_char =
                std::mem::transmute(send);
            let selector = |name: &CStr| sel_registerName(name.as_ptr());
            let application = object(
                objc_getClass(c"NSApplication".as_ptr()),
                selector(c"sharedApplication"),
            );
            flag(application, selector(c"activateIgnoringOtherApps:"), true);
            let panel = object(
                objc_getClass(c"NSOpenPanel".as_ptr()),
                selector(c"openPanel"),
            );
            flag(panel, selector(c"setCanChooseFiles:"), !folder);
            flag(panel, selector(c"setCanChooseDirectories:"), folder);
            flag(panel, selector(c"setCanCreateDirectories:"), folder);
            flag(panel, selector(c"setAllowsMultipleSelection:"), false);
            /* NSModalResponseOK */
            if modal(panel, selector(c"runModal")) != 1 {
                return String::new();
            }
            let url = object(panel, selector(c"URL"));
            if url.is_null() {
                return String::new();
            }
            let path = object(url, selector(c"path"));
            if path.is_null() {
                return String::new();
            }
            let utf8 = text(path, selector(c"UTF8String"));
            if utf8.is_null() {
                return String::new();
            }
            CStr::from_ptr(utf8).to_string_lossy().into_owned()
        }
    }
}

#[cfg(windows)]
pub async fn choose(_app: tauri::AppHandle, folder: bool) -> Result<String, String> {
    /* The dialog wants a thread of its own in a single-threaded apartment. */
    tauri::async_runtime::spawn_blocking(move || windows_dialog::choose(folder))
        .await
        .map_err(|e| e.to_string())
}

#[cfg(windows)]
mod windows_dialog {
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_INPROC_SERVER,
        COINIT_APARTMENTTHREADED,
    };
    use windows::Win32::UI::Shell::{
        FileOpenDialog, IFileOpenDialog, FOS_FORCEFILESYSTEM, FOS_PICKFOLDERS, SIGDN_FILESYSPATH,
    };

    pub fn choose(folder: bool) -> String {
        unsafe {
            let started = CoInitializeEx(None, COINIT_APARTMENTTHREADED).is_ok();
            let chosen = (|| -> windows::core::Result<String> {
                let dialog: IFileOpenDialog =
                    CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER)?;
                let picks = if folder {
                    FOS_PICKFOLDERS
                } else {
                    Default::default()
                };
                dialog.SetOptions(dialog.GetOptions()? | picks | FOS_FORCEFILESYSTEM)?;
                dialog.Show(None)?;
                let item = dialog.GetResult()?;
                let name = item.GetDisplayName(SIGDN_FILESYSPATH)?;
                let path = name.to_string().unwrap_or_default();
                CoTaskMemFree(Some(name.0 as *const _));
                Ok(path)
            })()
            .unwrap_or_default();
            if started {
                CoUninitialize();
            }
            chosen
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let directory =
            std::env::temp_dir().join(format!("triglosa-sync-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&directory);
        fs::create_dir_all(&directory).unwrap();
        directory
    }

    #[test]
    fn a_file_in_the_folder_is_named_and_never_a_path() {
        assert!(plain_name("k3m9a2b7c4d5.json"));
        assert!(plain_name("k3m9a2b7c4d5 (1).json"));
        assert!(!plain_name("../settings.json"));
        assert!(!plain_name("/tmp/x.json"));
        assert!(!plain_name(".hidden.json"));
        assert!(!plain_name("a\\b.json"));
        assert!(!plain_name("notes.txt"));
    }

    #[test]
    fn the_folder_lists_the_devices_files_and_nothing_else() {
        let folder = scratch("list");
        write(&folder, "mac.json", "one").unwrap();
        write(&folder, "phone.json", "two").unwrap();
        fs::write(folder.join("notes.txt"), "three").unwrap();
        fs::create_dir(folder.join("inner.json")).unwrap();
        let copies = list(&folder).unwrap();
        let names: Vec<_> = copies.iter().map(|copy| copy.name.as_str()).collect();
        assert_eq!(names, ["mac.json", "phone.json"]);
        assert_eq!(copies[1].text, "two");
        assert!(write(&folder, "../out.json", "x").is_err());
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_file_no_cloud_carries_is_never_held_back() {
        let folder = scratch("held");
        write(&folder, "mac.json", "one").unwrap();
        assert_eq!(held(&folder.join("mac.json")), "");
        assert_eq!(held(&folder.join("gone.json")), "");
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_folder_not_there_is_said_so() {
        assert!(folder_of("").unwrap_err().starts_with("folder:"));
        assert!(folder_of("relative/path").is_err());
        assert!(folder_of("/no/such/folder/here")
            .unwrap_err()
            .starts_with("folder:"));
        let refused = std::io::Error::from(std::io::ErrorKind::PermissionDenied);
        assert!(folder_fault(refused).starts_with("denied:"));
    }
}
