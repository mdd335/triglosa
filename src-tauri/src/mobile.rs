/* The iPhone's shell: one page, the settings file, the key, the language
identifier, the word aligner and the connection to the AI model. Text comes
in through the page itself. */

use std::ffi::{c_char, c_void, CStr};

use tauri::Emitter;

use tauri::Manager;

use crate::{align, diagnostics, identify, journal, keychain, model, settings, spelling};

#[link(name = "UIKit", kind = "framework")]
extern "C" {}

extern "C" {
    static _dispatch_main_q: c_void;
    fn dispatch_async_f(
        queue: *const c_void,
        context: *mut c_void,
        work: extern "C" fn(*mut c_void),
    );
}

/* Whether the main thread, which answers every touch, is held up: a thread
of its own asks it every two seconds to do nothing, and notes in the journal
when it has not done so after five seconds of the app running, and when it
was free again — the trace an app that "reacts to nothing" leaves (author
2026-12-06, after hangs on the first opening of a morning). Time the app
spent frozen in the background is not counted: a step of the watch that took
far longer than asked for is such time. */
static ANSWERED: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

extern "C" fn main_answers(asked: *mut c_void) {
    ANSWERED.fetch_max(asked as u64, std::sync::atomic::Ordering::SeqCst);
}

fn watch_main_thread() {
    use std::time::{Duration, Instant};
    const STEP: Duration = Duration::from_millis(500);
    const HELD: Duration = Duration::from_secs(5);
    let _ = std::thread::Builder::new()
        .name("main thread watch".into())
        .spawn(|| {
            let mut asked: u64 = 0;
            loop {
                asked += 1;
                unsafe { dispatch_async_f(&_dispatch_main_q, asked as *mut c_void, main_answers) };
                let mut running = Duration::ZERO;
                let mut said = false;
                let mut last = Instant::now();
                while ANSWERED.load(std::sync::atomic::Ordering::SeqCst) < asked {
                    std::thread::sleep(STEP);
                    let step = last.elapsed();
                    last = Instant::now();
                    if step < STEP * 3 {
                        running += step;
                    }
                    if running >= HELD && !said {
                        journal::note("main thread held up for 5 s");
                        said = true;
                    }
                }
                if said {
                    journal::note(&format!(
                        "main thread free again after {} s",
                        running.as_secs()
                    ));
                }
                std::thread::sleep(STEP * 4);
            }
        });
}

#[link(name = "objc")]
extern "C" {
    fn objc_getClass(name: *const c_char) -> *mut c_void;
    fn sel_registerName(name: *const c_char) -> *const c_void;
    fn objc_msgSend();
    fn objc_autoreleasePoolPush() -> *mut c_void;
    fn objc_autoreleasePoolPop(pool: *mut c_void);
    fn class_getInstanceMethod(class: *mut c_void, name: *const c_void) -> *mut c_void;
    fn method_setImplementation(method: *mut c_void, imp: *const c_void) -> *const c_void;
}

/* The App Group the app shares with its translation sheet
(src-tauri/ios/Sheet): the settings, the word memory and the key. */
pub const GROUP: &str = "group.de.mdd335.triglosa";

/* The App Group's folder; none where the app was signed without it. */
pub fn shared_folder() -> Option<std::path::PathBuf> {
    static FOUND: std::sync::OnceLock<Option<std::path::PathBuf>> = std::sync::OnceLock::new();
    FOUND
        .get_or_init(|| unsafe {
            let send = objc_msgSend as *const ();
            let object: extern "C" fn(*mut c_void, *const c_void) -> *mut c_void =
                std::mem::transmute(send);
            let with: extern "C" fn(*mut c_void, *const c_void, *mut c_void) -> *mut c_void =
                std::mem::transmute(send);
            let from_text: extern "C" fn(*mut c_void, *const c_void, *const c_char) -> *mut c_void =
                std::mem::transmute(send);
            let characters: extern "C" fn(*mut c_void, *const c_void) -> *const c_char =
                std::mem::transmute(send);
            let group = std::ffi::CString::new(GROUP).ok()?;
            let pool = objc_autoreleasePoolPush();
            let found = (|| {
                let manager = object(
                    objc_getClass(c"NSFileManager".as_ptr()),
                    sel_registerName(c"defaultManager".as_ptr()),
                );
                let name = from_text(
                    objc_getClass(c"NSString".as_ptr()),
                    sel_registerName(c"stringWithUTF8String:".as_ptr()),
                    group.as_ptr(),
                );
                if manager.is_null() || name.is_null() {
                    return None;
                }
                let url = with(
                    manager,
                    sel_registerName(
                        c"containerURLForSecurityApplicationGroupIdentifier:".as_ptr(),
                    ),
                    name,
                );
                if url.is_null() {
                    return None;
                }
                let path = object(url, sel_registerName(c"path".as_ptr()));
                if path.is_null() {
                    return None;
                }
                let bytes = characters(path, sel_registerName(c"UTF8String".as_ptr()));
                if bytes.is_null() {
                    return None;
                }
                Some(std::path::PathBuf::from(
                    CStr::from_ptr(bytes).to_string_lossy().into_owned(),
                ))
            })();
            objc_autoreleasePoolPop(pool);
            found
        })
        .clone()
}

/* What was copied last, as text; empty where it is something else or the
reader refused. Asked on the paste button only: iOS asks the reader whether
the app may, until they allow it for good in the system's settings. */
#[tauri::command]
fn read_pasteboard() -> String {
    unsafe {
        /* objc_msgSend is declared without a signature and cast to the one
        each call has. */
        let send = objc_msgSend as *const ();
        let object: extern "C" fn(*mut c_void, *const c_void) -> *mut c_void =
            std::mem::transmute(send);
        let characters: extern "C" fn(*mut c_void, *const c_void) -> *const c_char =
            std::mem::transmute(send);
        let class = objc_getClass(c"UIPasteboard".as_ptr());
        if class.is_null() {
            return String::new();
        }
        let board = object(class, sel_registerName(c"generalPasteboard".as_ptr()));
        if board.is_null() {
            return String::new();
        }
        let text = object(board, sel_registerName(c"string".as_ptr()));
        if text.is_null() {
            return String::new();
        }
        let bytes = characters(text, sel_registerName(c"UTF8String".as_ptr()));
        if bytes.is_null() {
            return String::new();
        }
        CStr::from_ptr(bytes).to_string_lossy().into_owned()
    }
}

/* An address handed to the system, which opens the app it belongs to.
Answers whether an app took it. */
fn open_address(url: &str, only_if_taken: bool) -> Result<bool, String> {
    let address = std::ffi::CString::new(url).map_err(|error| error.to_string())?;
    unsafe {
        let send = objc_msgSend as *const ();
        let object: extern "C" fn(*mut c_void, *const c_void) -> *mut c_void =
            std::mem::transmute(send);
        let from_text: extern "C" fn(*mut c_void, *const c_void, *const c_char) -> *mut c_void =
            std::mem::transmute(send);
        let from_object: extern "C" fn(*mut c_void, *const c_void, *mut c_void) -> *mut c_void =
            std::mem::transmute(send);
        let asks: extern "C" fn(*mut c_void, *const c_void, *mut c_void) -> bool =
            std::mem::transmute(send);
        let open: extern "C" fn(*mut c_void, *const c_void, *mut c_void, *mut c_void, *mut c_void) =
            std::mem::transmute(send);
        let text = from_text(
            objc_getClass(c"NSString".as_ptr()),
            sel_registerName(c"stringWithUTF8String:".as_ptr()),
            address.as_ptr(),
        );
        let link = from_object(
            objc_getClass(c"NSURL".as_ptr()),
            sel_registerName(c"URLWithString:".as_ptr()),
            text,
        );
        if link.is_null() {
            return Err("not an address".into());
        }
        let app = object(
            objc_getClass(c"UIApplication".as_ptr()),
            sel_registerName(c"sharedApplication".as_ptr()),
        );
        /* Asked only about a kind of address Info.ios.plist names. */
        if only_if_taken && !asks(app, sel_registerName(c"canOpenURL:".as_ptr()), link) {
            return Ok(false);
        }
        let options = object(
            objc_getClass(c"NSDictionary".as_ptr()),
            sel_registerName(c"dictionary".as_ptr()),
        );
        open(
            app,
            sel_registerName(c"openURL:options:completionHandler:".as_ptr()),
            link,
            options,
            std::ptr::null_mut(),
        );
    }
    Ok(true)
}

/* A search in Safari, with the engine the reader set there: the system's
own address for it, which no web address stands in for. */
#[tauri::command]
fn search_in_safari(url: String) -> Result<(), String> {
    if !url.starts_with("x-web-search://?") {
        return Err("not a search".into());
    }
    open_address(&url, false).map(|_| ())
}

/* A question to AnkiMobile, which comes to the front to answer it and sends
the reader back through the address the question names (see `run`). False
where no Anki is installed. */
#[tauri::command]
fn open_anki(url: String) -> Result<bool, String> {
    if !url.starts_with("anki://x-callback-url/") {
        return Err("not a question to Anki".into());
    }
    open_address(&url, true)
}

/* What AnkiMobile left on the pasteboard about its decks and note types,
under a type of its own; empty where there is nothing of that type. */
#[tauri::command]
fn read_anki_info() -> String {
    unsafe {
        let send = objc_msgSend as *const ();
        let object: extern "C" fn(*mut c_void, *const c_void) -> *mut c_void =
            std::mem::transmute(send);
        let from_text: extern "C" fn(*mut c_void, *const c_void, *const c_char) -> *mut c_void =
            std::mem::transmute(send);
        let from_object: extern "C" fn(*mut c_void, *const c_void, *mut c_void) -> *mut c_void =
            std::mem::transmute(send);
        let bytes_of: extern "C" fn(*mut c_void, *const c_void) -> *const u8 =
            std::mem::transmute(send);
        let length_of: extern "C" fn(*mut c_void, *const c_void) -> usize =
            std::mem::transmute(send);
        let class = objc_getClass(c"UIPasteboard".as_ptr());
        if class.is_null() {
            return String::new();
        }
        let board = object(class, sel_registerName(c"generalPasteboard".as_ptr()));
        if board.is_null() {
            return String::new();
        }
        let kind = from_text(
            objc_getClass(c"NSString".as_ptr()),
            sel_registerName(c"stringWithUTF8String:".as_ptr()),
            c"net.ankimobile.json".as_ptr(),
        );
        let data = from_object(
            board,
            sel_registerName(c"dataForPasteboardType:".as_ptr()),
            kind,
        );
        if data.is_null() {
            return String::new();
        }
        let bytes = bytes_of(data, sel_registerName(c"bytes".as_ptr()));
        let length = length_of(data, sel_registerName(c"length".as_ptr()));
        if bytes.is_null() || length == 0 {
            return String::new();
        }
        String::from_utf8_lossy(std::slice::from_raw_parts(bytes, length)).into_owned()
    }
}

/* What Apple's translation answered: a status as a web server would give
it, and the text. */
#[derive(serde::Serialize)]
struct Answered {
    status: i32,
    text: String,
}

type Waiting = std::sync::mpsc::Sender<(i32, String)>;

extern "C" fn answered(context: *mut c_void, status: i32, text: *const c_char) {
    unsafe {
        let waiting = Box::from_raw(context as *mut Waiting);
        let text = if text.is_null() {
            String::new()
        } else {
            CStr::from_ptr(text).to_string_lossy().into_owned()
        };
        let _ = waiting.send((status, text));
    }
}

/* Hands one question to the Swift half (ios/Translation.swift), found by
its class name; false where the app was built without it. */
fn ask_translation(route: &str, body: &str, waiting: Waiting) -> bool {
    let (Ok(route), Ok(body)) = (
        std::ffi::CString::new(route),
        std::ffi::CString::new(body.replace('\0', "")),
    ) else {
        return false;
    };
    unsafe {
        let send = objc_msgSend as *const ();
        let from_text: extern "C" fn(*mut c_void, *const c_void, *const c_char) -> *mut c_void =
            std::mem::transmute(send);
        let ask: extern "C" fn(
            *mut c_void,
            *const c_void,
            *mut c_void,
            *mut c_void,
            *mut c_void,
            extern "C" fn(*mut c_void, i32, *const c_char),
        ) = std::mem::transmute(send);
        let class = objc_getClass(c"TriglosaTranslation".as_ptr());
        if class.is_null() {
            return false;
        }
        /* A worker thread has no pool for the two strings to end in. */
        let pool = objc_autoreleasePoolPush();
        let text = |value: &std::ffi::CString| {
            from_text(
                objc_getClass(c"NSString".as_ptr()),
                sel_registerName(c"stringWithUTF8String:".as_ptr()),
                value.as_ptr(),
            )
        };
        let context = Box::into_raw(Box::new(waiting)) as *mut c_void;
        ask(
            class,
            sel_registerName(c"ask:body:context:done:".as_ptr()),
            text(&route),
            text(&body),
            context,
            answered,
        );
        objc_autoreleasePoolPop(pool);
    }
    true
}

/* Apple's translation on the device, asked the routes a computer's helper
answers over HTTP: /ping, /available, /translate, /detect, /prepare. */
#[tauri::command]
async fn apple_translation(route: String, body: String) -> Result<Answered, String> {
    let (waiting, answer) = std::sync::mpsc::channel();
    if !ask_translation(&route, &body, waiting) {
        return Err("no translation in this build".into());
    }
    let (status, text) = tauri::async_runtime::spawn_blocking(move || answer.recv())
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())?;
    Ok(Answered { status, text })
}

/* The address the app was opened with last, until the page takes it: an
app started by an address has no page yet to hear of it. */
static OPENED: std::sync::Mutex<Option<String>> = std::sync::Mutex::new(None);

#[tauri::command]
fn take_opened() -> String {
    OPENED
        .lock()
        .ok()
        .and_then(|mut held| held.take())
        .unwrap_or_default()
}

/* An app started by an address is handed it with its first scene, and the
windowing library reads it only from a scene already there (tao#1248): a text
shared while the app was not running, or after iOS ended it in the
background, was lost, and only the second try read. The scene delegate's
answer to a scene connecting is wrapped once, before the app starts, so the
address is kept for the page first; the library's own answer then runs as
it did. A library that one day reads the address itself keeps the same one,
and one that names its delegate otherwise leaves this undone. */
static CONNECTING: std::sync::atomic::AtomicPtr<c_void> =
    std::sync::atomic::AtomicPtr::new(std::ptr::null_mut());

extern "C" fn scene_connecting(
    delegate: *mut c_void,
    name: *const c_void,
    scene: *mut c_void,
    session: *mut c_void,
    options: *mut c_void,
) {
    unsafe {
        keep_addresses(options);
        tell_reminders(options);
        let original: extern "C" fn(
            *mut c_void,
            *const c_void,
            *mut c_void,
            *mut c_void,
            *mut c_void,
        ) = std::mem::transmute(CONNECTING.load(std::sync::atomic::Ordering::SeqCst));
        original(delegate, name, scene, session, options);
    }
}

/* The vocabulary's reminders (ios/Reminders.swift) told of the scene
connecting: from then on they hear a reminder tapped while the app runs,
and one tapped to start it is among the options. */
unsafe fn tell_reminders(options: *mut c_void) {
    let class = objc_getClass(c"TriglosaReminders".as_ptr());
    if class.is_null() {
        return;
    }
    let send = objc_msgSend as *const ();
    let connecting: extern "C" fn(*mut c_void, *const c_void, *mut c_void) =
        std::mem::transmute(send);
    connecting(
        class,
        sel_registerName(c"sceneConnecting:".as_ptr()),
        options,
    );
}

/* The addresses among a connecting scene's options, kept as `Opened` keeps
them. */
unsafe fn keep_addresses(options: *mut c_void) {
    if options.is_null() {
        return;
    }
    let send = objc_msgSend as *const ();
    let object: extern "C" fn(*mut c_void, *const c_void) -> *mut c_void =
        std::mem::transmute(send);
    let count: extern "C" fn(*mut c_void, *const c_void) -> usize = std::mem::transmute(send);
    let at: extern "C" fn(*mut c_void, *const c_void, usize) -> *mut c_void =
        std::mem::transmute(send);
    let characters: extern "C" fn(*mut c_void, *const c_void) -> *const c_char =
        std::mem::transmute(send);
    let contexts = object(options, sel_registerName(c"URLContexts".as_ptr()));
    if contexts.is_null() {
        return;
    }
    let all = object(contexts, sel_registerName(c"allObjects".as_ptr()));
    for index in 0..count(all, sel_registerName(c"count".as_ptr())) {
        let context = at(all, sel_registerName(c"objectAtIndex:".as_ptr()), index);
        let link = object(context, sel_registerName(c"URL".as_ptr()));
        let text = if link.is_null() {
            link
        } else {
            object(link, sel_registerName(c"absoluteString".as_ptr()))
        };
        if text.is_null() {
            continue;
        }
        let bytes = characters(text, sel_registerName(c"UTF8String".as_ptr()));
        if bytes.is_null() {
            continue;
        }
        let address = CStr::from_ptr(bytes).to_string_lossy().into_owned();
        if !address.starts_with("triglosa://anki/") {
            if let Ok(mut held) = OPENED.lock() {
                *held = Some(address);
            }
        }
    }
}

fn keep_addresses_of_a_start() {
    unsafe {
        let class = objc_getClass(c"TaoSceneDelegate".as_ptr());
        if class.is_null() {
            return;
        }
        let method = class_getInstanceMethod(
            class,
            sel_registerName(c"scene:willConnectToSession:options:".as_ptr()),
        );
        if method.is_null() {
            return;
        }
        let original = method_setImplementation(method, scene_connecting as *const c_void);
        CONNECTING.store(original as *mut c_void, std::sync::atomic::Ordering::SeqCst);
    }
}

#[tauri::mobile_entry_point]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            settings::read_settings,
            settings::write_settings,
            settings::read_state,
            settings::write_state,
            keychain::read_api_key,
            keychain::write_api_key,
            model::model_request,
            identify::identifier_ready,
            identify::identify_language,
            diagnostics::note_fault,
            diagnostics::system_report,
            spelling::check_spelling,
            read_pasteboard,
            search_in_safari,
            open_anki,
            read_anki_info,
            apple_translation,
            take_opened,
            align::aligner_ready,
            align::align_words,
            journal::note_journal,
        ])
        .setup(|app| {
            if let Ok(folder) = app.path().app_log_dir() {
                journal::open(folder);
            }
            journal::note(&format!(
                "started {} on ios {}",
                app.package_info().version,
                std::env::consts::ARCH
            ));
            watch_main_thread();
            Ok(())
        })
        /* iOS may end the page's own process while the app waits in the
        background; the page is loaded again, as the library would, and the
        journal says so. */
        .on_web_content_process_terminate(|webview| {
            journal::note("the page's process ended; the page is loaded again");
            let _ = webview.reload();
        })
        .build(tauri::generate_context!())
        .expect("the app could not be built");
    /* The library's delegates exist once the app is built, and no scene
    connects before it runs. */
    keep_addresses_of_a_start();
    /* Another app sending the reader back here names an address of this
    app's own; the page hears which, and that the app is in front again. */
    app.run(|app, event| match event {
        tauri::RunEvent::Opened { urls } => {
            for url in urls {
                /* What the address asks for, never what it carries. */
                let asks: String = url
                    .host_str()
                    .unwrap_or("")
                    .chars()
                    .filter(char::is_ascii_alphabetic)
                    .take(12)
                    .collect();
                journal::note(&format!("opened by an address ({asks})"));
                /* Anki's way back is only heard; an address that
                brings a text is kept for the page to take. */
                if !url.as_str().starts_with("triglosa://anki/") {
                    if let Ok(mut held) = OPENED.lock() {
                        *held = Some(url.to_string());
                    }
                }
                let _ = app.emit("opened", url.to_string());
            }
        }
        tauri::RunEvent::Resumed => {
            let _ = app.emit("resumed", ());
        }
        _ => {}
    });
}
