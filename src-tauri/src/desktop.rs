/* The shell around the app.
Everything that leaves the process goes through a plugin: HTTP for the model
endpoint, Anki and the translation helper; shell for the helper itself;
opener for dictionary links. The window itself is described in
tauri.conf.json. */

use std::fs;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, AtomicUsize, Ordering};
use std::sync::Mutex;

use crate::journal;
use crate::login;
use crate::{
    align, capture, diagnostics, highlight, identify, keyboard, keychain, model, overlay, screen,
    settings, spelling, update,
};

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{Emitter, Manager, RunEvent, WindowEvent};
use tauri_plugin_shell::process::CommandChild;
use tauri_plugin_shell::ShellExt;

/* The on-device translation helper. It keeps its sessions open, which is the
whole point of it, and that costs memory — so it stops itself after five
idle minutes, and the window stops it on exit. A second instance exits at
once when the port is taken, so neither a crash here nor two windows leave
anything behind.

That idle deadline is why starting it once is not enough: after five quiet
minutes the window would still be open with nothing behind it, and every
translation would silently come back empty. The window asks for it again
whenever it does not answer. */
#[derive(Default)]
struct Helper(Mutex<Option<CommandChild>>);

/* What the settings window is called, kept because the menu bar can be opened
long after the window last said anything. The window names it — it follows
the interface language, and that follows the reader's first language — and
the shell only remembers the last thing it was told. */
struct SettingsName(Mutex<String>);

impl Default for SettingsName {
    fn default() -> Self {
        SettingsName(Mutex::new("Triglosa · Settings".into()))
    }
}

/* The word the vocabulary window was asked to open at, until its page has
taken it: a page still loading hears no event. */
#[derive(Default)]
struct LearnAsked(Mutex<Option<String>>);

/* The card each card window holds, by the window's label.

Handed over here rather than through an event, because there is no moment
at which both ends are ready: the window is told to open and the card would
be emitted before its page has a listener. The page asks for it instead,
once, when it has loaded — and asks again when it is told the card changed,
which is what a card from the shortcut does once its language is found.
Every card gets a window of its own, so a second one never takes the place
of a card still being written. */
#[derive(Default)]
struct PendingCard {
    cards: Mutex<std::collections::HashMap<String, String>>,
    next: AtomicUsize,
    /* Each open window's kind of card (`card_kind`), for the height it
    settles on. */
    kinds: Mutex<std::collections::HashMap<String, String>>,
    /* The window each card was opened from, the reading window or the
    home, where the reader was in it. */
    openers: Mutex<std::collections::HashMap<String, String>>,
}

/* What decides a card window's height before its page has drawn: a blank
card, or one with only its word written, always comes out alike. A card
with a meaning or a sentence is as tall as they are, and has no kind. */
fn card_kind(card: &str) -> Option<&'static str> {
    let value: serde_json::Value = serde_json::from_str(card).ok()?;
    let filled = |key: &str| {
        value
            .get(key)
            .and_then(|field| field.as_str())
            .is_some_and(|text| !text.trim().is_empty())
    };
    let sentence = value
        .get("context")
        .and_then(|context| context.get("sentence"))
        .and_then(|text| text.as_str())
        .is_some_and(|text| !text.trim().is_empty());
    if filled("meaning") || sentence {
        None
    } else if filled("term") {
        Some("term")
    } else {
        Some("blank")
    }
}

/* The height, in points, each kind of card settled on last, kept beside
window.json: a window of that kind opens at it and shows at once. */
fn card_heights_file(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    window_file(app)
        .ok()
        .map(|path| path.with_file_name("card-heights.json"))
}

fn card_heights(app: &tauri::AppHandle) -> std::collections::HashMap<String, f64> {
    card_heights_file(app)
        .and_then(|path| fs::read_to_string(path).ok())
        .and_then(|contents| serde_json::from_str(&contents).ok())
        .unwrap_or_default()
}

fn remember_card_height(window: &tauri::WebviewWindow) {
    let app = window.app_handle();
    let Some(kind) = app
        .try_state::<PendingCard>()
        .and_then(|state| state.kinds.lock().unwrap().get(window.label()).cloned())
    else {
        return;
    };
    let (Ok(size), Ok(scale)) = (window.inner_size(), window.scale_factor()) else {
        return;
    };
    let height = f64::from(size.height) / scale;
    let mut heights = card_heights(app);
    if heights.get(&kind) == Some(&height) {
        return;
    }
    heights.insert(kind, height);
    if let (Some(path), Ok(contents)) = (card_heights_file(app), serde_json::to_string(&heights)) {
        let _ = fs::write(path, contents);
    }
}

/* Where a new card window stands: a step down and to the right of the last
card still open, so the one underneath keeps showing its edge. */
const CARD_STEP: f64 = 24.0;

/* The height the reading window was last asked to take, in points of its
whole frame — what it is on its way to while it animates, which its frame
cannot say yet. See fit_reading_window. */
#[derive(Default)]
struct ReadingHeight(Mutex<f64>);

/* What the window is now is where the next fit counts from. */
fn remember_reading_height(window: &tauri::WebviewWindow) {
    if let (Ok(outer), Some(height)) = (window.outer_size(), window.try_state::<ReadingHeight>()) {
        *height.0.lock().unwrap() = f64::from(outer.height) / window.scale_factor().unwrap_or(1.0);
    }
}

/* When the reading window was last shown. A fit in the first moments after
that is not animated: what the page had queued while hidden — a reading
that finished in the meantime, a section that changed height — lands
then, and a window that visibly grows as it appears is the thing the page
fits it beforehand to avoid. */
#[derive(Default)]
struct ShownAt(Mutex<Option<std::time::Instant>>);

const SETTLING_AFTER_SHOW: std::time::Duration = std::time::Duration::from_millis(400);

/* How the running app presents itself, from the reader's settings: whether
the reading window is pinned — kept above every other window rather than
put away when the focus leaves it — and whether there is a Dock icon, a
menu bar symbol or both. Read from the settings file at
start, before any window is shown, and told again by the window whenever
the settings change. */
struct Presence {
    pinned: AtomicBool,
    icon: Mutex<String>,
}

impl Default for Presence {
    fn default() -> Self {
        Self {
            pinned: AtomicBool::new(false),
            icon: Mutex::new("menubar".into()),
        }
    }
}

/* The two answers out of the settings file, with the defaults where it says
nothing or something this version does not know. */
fn presence_from(contents: &str) -> (bool, String) {
    let value: serde_json::Value = serde_json::from_str(contents).unwrap_or_default();
    /* A file the window has not written since the pin came is read the way
    the window reads it: not closing on a focus change is pinned. */
    let pinned = match value.get("pinned").and_then(|v| v.as_bool()) {
        Some(pinned) => pinned,
        None => value.get("closeOnBlur").and_then(|v| v.as_bool()) == Some(false),
    };
    let icon = match value.get("appIcon").and_then(|v| v.as_str()) {
        Some(icon @ ("dock" | "both")) => icon.to_string(),
        _ => "menubar".to_string(),
    };
    (pinned, icon)
}

/* Whether the reader wants the permission used for the selection
(`directSelection`). A file
that never said is read as yes: that is how the app behaved before the
switch existed, and where the permission was never granted it changes
nothing. */
fn direct_from(contents: &str) -> bool {
    let value: serde_json::Value = serde_json::from_str(contents).unwrap_or_default();
    value.get("directSelection").and_then(|v| v.as_bool()) != Some(false)
}

fn is_pinned(app: &tauri::AppHandle) -> bool {
    app.try_state::<Presence>()
        .map(|presence| presence.pinned.load(Ordering::Relaxed))
        .unwrap_or(false)
}

/* Whether a window stays above every other program's. The reading window
and a card do while the reading window is pinned; the home and the settings
are ordinary windows, which stand where the reader put them (author
2026-11-24). */
fn stays_above(label: &str, pinned: bool) -> bool {
    match label {
        HOME | "settings" => false,
        _ => pinned,
    }
}

/* The home: the vocabulary, the window an opening by hand shows. */
const HOME: &str = "learn";

/* Whether the app shows itself in the Dock: always where the reader asked
for it, and otherwise while one of its ordinary windows is open — the home
or the settings. Without, those windows are not in ⌘-Tab, have no menu bar
and fell behind at a change of Space with nothing to lead back to them; an
ordinary app's windows are the ones everybody knows how to find. */
fn in_dock(icon: &str, ordinary_open: bool) -> bool {
    icon != "menubar" || ordinary_open
}

/* Quitting: the windows closing on the way out leave the app an ordinary
one, or the Dock drops it at once instead of keeping it among the recent
programs. */
static QUITTING: AtomicBool = AtomicBool::new(false);
/* The menu's restart, which starts the app again quietly. */
static RESTART_QUIETLY: AtomicBool = AtomicBool::new(false);

/* A home or settings window on its way counts as open. Opened by hand,
the home is on its way from the first moment: the app stays the ordinary
one it starts as rather than turning accessory and back — a program that
turns ordinary later stood in the Dock twice when it was kept there, and
outside its place. Asked from the menu bar symbol, the app turns ordinary
before the system brings it forward (`open_ordinary`). */
static ORDINARY_COMING: AtomicBool = AtomicBool::new(false);

/* Whether the app is an ordinary one now, as last set. */
static REGULAR: AtomicBool = AtomicBool::new(false);

/* The policy again, after a home or settings window came or went —
`leaving` is one that is going and still counted by Tauri. */
fn refresh_policy(app: &tauri::AppHandle, leaving: Option<&str>) {
    refresh_policy_then(app, leaving, None);
}

/* A home or settings window being shown: once the app is an ordinary one
and in front, never before. Shown while the app was still an accessory
one, it stood on another program's full screen, as a menu bar program's
windows do, rather than on the desktop as every program's (author
2026-11-25). */
fn show_ordinary(app: &tauri::AppHandle, window: &tauri::WebviewWindow) {
    let target = window.clone();
    let show = move || {
        fit_on_screen(&target);
        let _ = target.show();
        overlay::bring_to_front(&target);
        follow_to_its_space(&target);
    };
    if !refresh_policy_then(app, None, Some(Box::new(show.clone()))) {
        let _ = window.run_on_main_thread(show);
    }
}

/* A home or settings window that came up on the desktop while the reader
was in another program's full screen: the reader is taken there with the
app's menu bar, as macOS does for every program whose window is on another
Space. The app active already, showing the window switched nothing; opened
through the system (the menu bar symbol), the switch came by itself but
the full screen program's menu bar stayed drawn, though the system named
this app its owner. Let go and taken back, the app is activated anew and
both come right. A moment after it is shown, so as not to step into a
switch under way; taken back at once, the system did not hear it. Must be
called on the main thread. */
fn follow_to_its_space(window: &tauri::WebviewWindow) {
    if !overlay::shown_elsewhere(window) {
        return;
    }
    let target = window.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(400));
        let _ = target.run_on_main_thread(overlay::let_go);
        std::thread::sleep(std::time::Duration::from_millis(150));
        let shown = target.clone();
        let _ = target.run_on_main_thread(move || {
            overlay::take_back();
            overlay::bring_to_front(&shown);
        });
    });
}

/* `after` runs on the main thread once the app has turned ordinary and
been brought forward; the answer says whether it will (else the caller
does it now). */
fn refresh_policy_then(
    app: &tauri::AppHandle,
    leaving: Option<&str>,
    after: Option<Box<dyn FnOnce() + Send>>,
) -> bool {
    #[cfg(target_os = "macos")]
    if !QUITTING.load(Ordering::SeqCst) {
        let icon = app
            .try_state::<Presence>()
            .map(|presence| presence.icon.lock().unwrap().clone())
            .unwrap_or_else(|| "menubar".into());
        let open = ORDINARY_COMING.load(Ordering::SeqCst)
            || [HOME, "settings"]
                .iter()
                .any(|label| Some(*label) != leaving && app.get_webview_window(label).is_some());
        let regular = in_dock(&icon, open);
        /* The last of them closed while the app is in front: it stays an
        ordinary one, its menu bar shown, until another program is brought
        forward, as any program's does when its last window closes. Made
        an accessory one at once, the menu bar shook before the next
        program's came (author 2026-11-25). */
        if !regular && REGULAR.load(Ordering::SeqCst) && overlay::app_active() {
            let app = app.clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(std::time::Duration::from_millis(300));
                let (answer, asked) = std::sync::mpsc::channel();
                let _ = app.run_on_main_thread(move || {
                    let _ = answer.send(overlay::app_active());
                });
                if asked.recv().unwrap_or(false) {
                    continue;
                }
                let handle = app.clone();
                let _ = app.run_on_main_thread(move || refresh_policy(&handle, None));
                return;
            });
            return false;
        }
        let was = REGULAR.swap(regular, Ordering::SeqCst);
        let _ = app.set_activation_policy(if regular {
            tauri::ActivationPolicy::Regular
        } else {
            tauri::ActivationPolicy::Accessory
        });
        /* Turned ordinary while active, the app showed the menu bar of the
        program before it: handed to Finder and taken back a moment later,
        the menu bar is its own (tried in the Mac VM). Turned ordinary
        before it is brought forward, it needs nothing of the kind — and
        Finder's front window, brought along, stood right behind the app's
        own (`open_ordinary`). */
        if regular && !was && open && overlay::app_active() {
            let app = app.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(60));
                let _ = app.run_on_main_thread(overlay::hand_over);
                std::thread::sleep(std::time::Duration::from_millis(250));
                let _ = app.run_on_main_thread(move || {
                    overlay::take_back();
                    if let Some(after) = after {
                        after();
                    }
                });
            });
            return true;
        }
    }
    #[cfg(not(target_os = "macos"))]
    let _ = (app, leaving, after);
    false
}

fn apply_presence_to(app: &tauri::AppHandle, pinned: bool, icon: &str) {
    let Some(presence) = app.try_state::<Presence>() else {
        return;
    };
    presence.pinned.store(pinned, Ordering::Relaxed);
    *presence.icon.lock().unwrap() = icon.to_string();
    /* Every window this app has, not only the reading one: the settings and
    a card are opened from a pinned window, and at the ordinary level they
    would open underneath it. */
    for (label, window) in app.webview_windows().iter() {
        let _ = window.set_always_on_top(stays_above(label, pinned));
    }
    /* A Dock icon means an ordinary app, a menu bar symbol alone an accessory
    one — the policy is what puts the icon in the Dock. */
    refresh_policy(app, None);
    /* On Windows the symbol in the notification area always stays: a hidden
    window has no taskbar button, so the symbol is the way back. What the
    reader chooses is whether the open window also has a taskbar button —
    "both", as the Dock is on a Mac. Windows shows it only while the window
    is visible, which is the ordinary way a program sits in the taskbar. */
    #[cfg(target_os = "windows")]
    if let Some(window) = app.get_webview_window(&reading_label()) {
        let _ = window.set_skip_taskbar(icon == "menubar");
    }
    if let Some(tray) = app.tray_by_id("main") {
        let _ = tray.set_visible(cfg!(target_os = "windows") || icon != "dock");
    }
}

#[tauri::command]
fn apply_presence(app: tauri::AppHandle, pinned: bool, icon: String) {
    apply_presence_to(&app, pinned, &icon);
}

/* Safe to call at any time: an old handle is dropped first, and a helper that
is genuinely still running keeps the port, which makes the new process exit
by itself. */
/* Everything the app does on its way out, once. The app's own Quit and
Restart ask first (ExitRequested); a quit the system asks for — the Dock's
Quit, logging out, shutting down, an Apple event — does not, and arrives
as Exit alone. Without this the helper stayed behind, answering the next
start for up to five minutes, and the window's place was lost. */
fn leave(app: &tauri::AppHandle) {
    if QUITTING.swap(true, Ordering::SeqCst) {
        return;
    }
    journal::note("quit");
    /* Quitting is the one way out that does not go through put_away. */
    if let Some(window) = app.get_webview_window(&reading_label()) {
        remember_place(&window);
    }
    stop_helper(app);
}

#[tauri::command]
fn start_translation_helper(app: tauri::AppHandle) {
    stop_helper(&app);
    start_helper(&app);
}

fn start_helper(app: &tauri::AppHandle) {
    /* The helper is Swift and exists on macOS alone. */
    if !cfg!(target_os = "macos") {
        return;
    }
    let started = app
        .shell()
        .sidecar("translator")
        .and_then(|command| command.args(["serve"]).spawn());
    match started {
        Ok((_events, child)) => {
            if let Some(state) = app.try_state::<Helper>() {
                *state.0.lock().unwrap() = Some(child);
            }
        }
        /* Not fatal: without the helper every translation goes to the model
        instead. That is slower and the app says so, but it still works. */
        Err(error) => eprintln!("translation helper did not start: {error}"),
    }
}

fn stop_helper(app: &tauri::AppHandle) {
    if let Some(state) = app.try_state::<Helper>() {
        if let Some(child) = state.0.lock().unwrap().take() {
            let _ = child.kill();
        }
    }
}

/* Where the window was last time, and how big.

Kept beside the settings rather than in them: this is the shell's own note
about a window, it is written from here without the page knowing, and a
settings file the reader can look at should hold what the reader decided,
not where they let go of a corner.

In points, not pixels. A window measured on a Retina screen and restored on
an external one would otherwise come back at half or double the size.

The corner is optional so that a note written before the window remembered
one still reads back — and so that a corner belonging to a screen that is
no longer there can simply be dropped. */
#[derive(serde::Serialize, serde::Deserialize, Clone, Copy)]
struct WindowPlace {
    width: f64,
    height: f64,
    #[serde(default)]
    x: Option<f64>,
    #[serde(default)]
    y: Option<f64>,
    /* Windows: the same corner in physical pixels on the desktop all the
    screens share. The points above divide by the scale of the screen the
    window is on and are multiplied again by the scale of the screen it is
    made on, which on two screens of different scale is not the same
    number. The Mac writes none. */
    #[serde(default)]
    physical_x: Option<i32>,
    #[serde(default)]
    physical_y: Option<i32>,
}

/* The same floor the window itself has, in tauri.conf.json. A size below it
is not a size the reader chose — it is a window on its way to being
minimised, or a screen that was not there yet — and remembering it would
open the app in a slot the next start cannot even honour. */
const SMALLEST: (f64, f64) = (370.0, 90.0);

fn window_file(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    let directory = app.path().app_config_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&directory).map_err(|e| e.to_string())?;
    Ok(directory.join("window.json"))
}

/* Nothing remembered is the ordinary first start, and so is anything that
will not read back: the window then opens at the size the configuration
gives it. */
fn remembered_place(app: &tauri::AppHandle) -> Option<WindowPlace> {
    let contents = fs::read_to_string(window_file(app).ok()?).ok()?;
    let place: WindowPlace = serde_json::from_str(&contents).ok()?;
    /* A width kept under the floor of before (340) opens at today's. */
    let place = WindowPlace {
        width: if place.width >= 340.0 {
            place.width.max(SMALLEST.0)
        } else {
            place.width
        },
        ..place
    };
    (place.width >= SMALLEST.0 && place.height >= SMALLEST.1).then_some(place)
}

fn remember_place(window: &tauri::WebviewWindow) {
    let Ok(size) = window.inner_size() else {
        return;
    };
    let scale = window.scale_factor().unwrap_or(1.0);
    let corner = window.outer_position().ok();
    let place = WindowPlace {
        width: f64::from(size.width) / scale,
        height: f64::from(size.height) / scale,
        x: corner.map(|at| f64::from(at.x) / scale),
        y: corner.map(|at| f64::from(at.y) / scale),
        physical_x: corner.filter(|_| cfg!(windows)).map(|at| at.x),
        physical_y: corner.filter(|_| cfg!(windows)).map(|at| at.y),
    };
    if place.width < SMALLEST.0 || place.height < SMALLEST.1 {
        return;
    }
    if let (Ok(path), Ok(contents)) = (
        window_file(window.app_handle()),
        serde_json::to_string(&place),
    ) {
        let _ = fs::write(path, contents);
    }
}

/* Is that corner on a screen that is there today? A window put down on a
second monitor and reopened without it would otherwise come back at a place
nobody can reach, and there is no way to drag back a title bar that is not
on any screen. Asked of the window's top left corner only: a window whose
corner is on a screen can always be moved. */
fn is_on_a_screen(window: &tauri::WebviewWindow, x: f64, y: f64) -> bool {
    let Ok(monitors) = window.available_monitors() else {
        return false;
    };
    monitors.iter().any(|monitor| {
        let scale = monitor.scale_factor();
        let at = monitor.position();
        let size = monitor.size();
        let left = f64::from(at.x) / scale;
        let top = f64::from(at.y) / scale;
        x >= left
            && y >= top
            && x < left + f64::from(size.width) / scale
            && y < top + f64::from(size.height) / scale
    })
}

/* Whether a point of the desktop, in physical pixels, lies on one of the
screens, each given as its left, top, width and height. */
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn on_one_of(screens: &[(i32, i32, u32, u32)], x: i32, y: i32) -> bool {
    screens.iter().any(|&(left, top, width, height)| {
        x >= left && y >= top && x < left + width as i32 && y < top + height as i32
    })
}

/* The same question as `is_on_a_screen`, asked in physical pixels, which
every screen shares whatever its scale (Windows). */
#[cfg(target_os = "windows")]
fn is_on_a_screen_physically(window: &tauri::WebviewWindow, x: i32, y: i32) -> bool {
    let Ok(monitors) = window.available_monitors() else {
        return false;
    };
    let screens: Vec<_> = monitors
        .iter()
        .map(|monitor| {
            let at = monitor.position();
            let size = monitor.size();
            (at.x, at.y, size.width, size.height)
        })
        .collect();
    on_one_of(&screens, x, y)
}

/* The part of a screen a window can be handled in, and a frame pushed into
it: moved first, and made smaller only where it is taller or wider than the
whole area. In one unit, whatever that unit is — the caller measures in
pixels.

Why it exists: the bottom edge of the window sometimes could not be dragged
while the top edge could. The window can be put down anywhere — over
another program's full screen, where there is no Dock, or by its drag line,
which macOS does not keep out of the Dock's way — and it comes back where it
was left. With its bottom edge under the Dock there is nothing to take hold
of; the top edge never lies under anything. */
fn fit_within(
    corner: (i32, i32),
    size: (u32, u32),
    area: (i32, i32, u32, u32),
) -> ((i32, i32), (u32, u32)) {
    let (left, top, width, height) = area;
    let size = (size.0.min(width), size.1.min(height));
    let right = left + width as i32 - size.0 as i32;
    let bottom = top + height as i32 - size.1 as i32;
    let corner = (corner.0.clamp(left, right), corner.1.clamp(top, bottom));
    (corner, size)
}

/* Where the window stands, in a few words for the journal: its corner and
size in points, and whether any screen holds it. */
fn where_it_stands(window: &tauri::WebviewWindow) -> String {
    let scale = window.scale_factor().unwrap_or(1.0);
    let (Ok(at), Ok(size)) = (window.outer_position(), window.outer_size()) else {
        return "somewhere unknown".into();
    };
    let at = at.to_logical::<f64>(scale);
    let size = size.to_logical::<f64>(scale);
    let screen = window.current_monitor().ok().flatten().is_some();
    format!(
        "at {:.0},{:.0}, {:.0}×{:.0}, on a screen: {}",
        at.x,
        at.y,
        size.width,
        size.height,
        if screen { "yes" } else { "no" }
    )
}

/* Before the window is shown, into the screen it stands on — above the Dock
and below the menu bar. Nothing is touched where it already fits, which is
every ordinary case. */
fn fit_on_screen(window: &tauri::WebviewWindow) {
    let (Ok(at), Ok(outer), Ok(inner)) = (
        window.outer_position(),
        window.outer_size(),
        window.inner_size(),
    ) else {
        return;
    };
    /* A window standing on no screen at all — the screen it was left on
    gone since, or not yet there when the app started at a login — has no
    screen of its own to be kept inside, and shown there it is shown
    nowhere: the shortcut and the menu brought nothing. It goes to the screen
    the pointer is on, or else the main one. */
    let Some(monitor) = window
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| {
            let pointer = window.cursor_position().ok()?;
            window
                .monitor_from_point(pointer.x, pointer.y)
                .ok()
                .flatten()
        })
        .or_else(|| window.primary_monitor().ok().flatten())
    else {
        return;
    };
    let work = monitor.work_area();
    let area = (
        work.position.x,
        work.position.y,
        work.size.width,
        work.size.height,
    );
    /* What can be seen of the frame is what has to fit. */
    let (left, top, right, bottom) = overlay::invisible_border(window);
    let seen_at = (at.x + left, at.y + top);
    let seen = (
        outer.width.saturating_sub((left + right) as u32),
        outer.height.saturating_sub((top + bottom) as u32),
    );
    let (corner, size) = fit_within(seen_at, seen, area);
    if size != seen {
        /* The frame is measured outside and set inside; the difference is
        whatever the frame itself takes. */
        let _ = window.set_size(tauri::PhysicalSize::new(
            (size.0 + (left + right) as u32).saturating_sub(outer.width - inner.width),
            (size.1 + (top + bottom) as u32).saturating_sub(outer.height - inner.height),
        ));
    }
    if corner != seen_at {
        let _ = window.set_position(tauri::PhysicalPosition::new(
            corner.0 - left,
            corner.1 - top,
        ));
    }
}

/* A question only the main thread may ask, asked from another one. No answer
counts as no. */
fn main_thread_answer(
    window: &tauri::WebviewWindow,
    ask: impl FnOnce() -> bool + Send + 'static,
) -> bool {
    let (tell, answer) = std::sync::mpsc::channel();
    if window
        .run_on_main_thread(move || {
            let _ = tell.send(ask());
        })
        .is_err()
    {
        return false;
    }
    answer
        .recv_timeout(std::time::Duration::from_secs(1))
        .unwrap_or(false)
}

/* Put away, and the place noted on the way. Every route out of the window
ends here — the close button, the Escape key, reaching for another program
— so there is no way to move or resize the window and then leave by a door
that forgets it.

On the main thread, because measuring a window is one of the things macOS
only answers there, and one of these doors — the focus leaving — is
reported to a thread of its own. */
pub(crate) fn put_away(window: &tauri::WebviewWindow) {
    journal::note("window put away");
    let window = window.clone();
    let _ = window.clone().run_on_main_thread(move || {
        remember_place(&window);
        let _ = window.hide();
        capture::note_clipboard();
    });
}

/* One key of the system's global domain, as `defaults` writes it; empty where
it cannot be read. */
#[cfg(target_os = "macos")]
fn global_default(key: &str) -> String {
    std::process::Command::new("defaults")
        .args(["read", "NSGlobalDomain", key])
        .output()
        .map(|out| String::from_utf8_lossy(&out.stdout).into_owned())
        .unwrap_or_default()
}

/* The search engine the user set for the whole system, so a look-up does not
quietly ignore the one they chose.

It lives in NSGlobalDomain under NSPreferredWebServices — the very setting
Safari shows in its preferences. Three nearer-looking routes do not work:
the x-web-search scheme has no handler on macOS, Safari's own preferences
file in its container is locked by TCC even for reading, and the
com.apple.Safari domain no longer knows the key.

Returned raw; the JS side reads the identifier out of it. */
#[tauri::command]
fn preferred_search_report() -> String {
    #[cfg(target_os = "macos")]
    {
        global_default("NSPreferredWebServices")
    }
    #[cfg(not(target_os = "macos"))]
    String::new()
}

/* The languages the reader set for the system, first one first — what a
first start takes its first language from. On the Mac from the global
domain, because the web view answers with the app's own localisation
rather than the reader's; on Windows the web view's own list is right, so
nothing is asked here. Returned raw; the JS side reads the codes out. */
#[tauri::command]
fn system_languages_report() -> String {
    #[cfg(target_os = "macos")]
    {
        global_default("AppleLanguages")
    }
    #[cfg(not(target_os = "macos"))]
    String::new()
}

/* `open` with these arguments; `failed` is what is said where it does not
succeed. */
#[cfg(target_os = "macos")]
fn open_on_mac(args: &[&str], failed: &str) -> Result<(), String> {
    let status = std::process::Command::new("open")
        .args(args)
        .status()
        .map_err(|e| e.to_string())?;
    if status.success() {
        Ok(())
    } else {
        Err(failed.into())
    }
}

/* Asking macOS to fetch translation languages, with its own prompt.

The work happens in the sidecar, because `prepareTranslation()` is Swift
and needs a foreground app to present its sheet over. Inside Triglosa.app
the helper gets one; run from a build directory it does not, and says so
with exit code 2 — then the window falls back to opening the settings
pane.

Answers whether the prompt was actually shown. */
#[tauri::command]
async fn prepare_languages(
    app: tauri::AppHandle,
    from: String,
    targets: String,
    heading: String,
) -> Result<bool, String> {
    let output = app
        .shell()
        .sidecar("translator")
        .map_err(|e| e.to_string())?
        .args(["prepare", &from, &targets, &heading])
        .output()
        .await
        .map_err(|e| e.to_string())?;
    match output.status.code() {
        Some(0) => Ok(true),
        /* Not an error: there was no window to show it in. */
        Some(2) => Ok(false),
        _ => Err(String::from_utf8_lossy(&output.stderr).trim().to_string()),
    }
}

/* Where the reader goes when the prompt above cannot be shown: the one
settings pane that holds "Translation Languages", opened rather than
described. On anything but macOS there is no such pane and the caller
says so. */
#[tauri::command]
fn open_language_settings() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        open_on_mac(
            &["x-apple.systempreferences:com.apple.Localization-Settings.extension"],
            "System Settings did not open.",
        )
    }
    #[cfg(not(target_os = "macos"))]
    Err("There is no language download on this platform.".into())
}

/* One question to AnkiConnect, asked from here rather than from the window.

Not because the window could not reach a local port — it reaches a model
endpoint on one — but because of a header it cannot get rid of. Tauri's
http plugin appends `Origin: tauri://localhost` to every request and lists
Origin among the headers a caller may not set, and AnkiConnect answers a
foreign origin with 403 Forbidden. So every card the app ever sent would
have come back as "Anki is not answering" with Anki running.

The alternative was to have the reader put `tauri://localhost` into the
add-on's own configuration by hand, which is exactly the kind of step this
feature exists to avoid. A request from here carries no Origin at all, and
AnkiConnect allows that, the same way a plain curl is allowed.

The reply comes back as text and is read in the window: what the answer
means is AnkiConnect's business, and this end only has to carry it. */
const ANKI_URL: &str = "http://127.0.0.1:8765";

#[tauri::command]
async fn anki_request(body: String) -> Result<String, String> {
    let response = tauri_plugin_http::reqwest::Client::new()
        .post(ANKI_URL)
        .header("Content-Type", "application/json")
        .timeout(std::time::Duration::from_secs(15))
        .body(body)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = response.status();
    if !status.is_success() {
        return Err(status.as_u16().to_string());
    }
    response.text().await.map_err(|e| e.to_string())
}

/* Anki, brought up in the background so a card has somewhere to go.

The one thing this app starts that is not its own, and it happens only on
a button that says so. In the background: the reader is looking at a card
in this window and a program jumping in front of it would take that away.
Whether it then answers is not decided here — the window asks AnkiConnect
until it does. */
#[tauri::command]
fn launch_anki() -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        open_on_mac(&["-g", "-a", "Anki"], "Anki did not start.")
    }
    #[cfg(target_os = "windows")]
    {
        /* Where Anki's own installer puts it: for the user alone, or for
        everybody. Started detached, and not brought to the front. */
        let places = [
            std::env::var("LOCALAPPDATA").map(|dir| format!("{dir}\\Programs\\Anki\\anki.exe")),
            std::env::var("ProgramFiles").map(|dir| format!("{dir}\\Anki\\anki.exe")),
        ];
        let program = places
            .into_iter()
            .flatten()
            .find(|path| std::path::Path::new(path).exists())
            .ok_or_else(|| "Anki is not installed.".to_string())?;
        std::process::Command::new(program)
            .spawn()
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    Err("Starting Anki is not implemented on this platform.".into())
}

/* Reading what is selected somewhere else, and writing back into it. The
work itself is in capture.rs; what is here is the shape the window sees.

Errors are short words rather than sentences: "accessibility", "empty",
"focus". The window turns them into text, in the reader's own language,
which is where all the other wording lives too. */
#[tauri::command]
async fn insert_text(app: tauri::AppHandle, source: i32, text: String) -> Result<(), String> {
    /* A pinned window still standing has the keys, and the paste would land
    in it. */
    if let Some(window) = app.get_webview_window(&reading_label()) {
        let target = window.clone();
        main_thread_answer(&window, move || {
            overlay::give_up_keys(&target);
            true
        });
    }
    tauri::async_runtime::spawn_blocking(move || capture::write(source, &text))
        .await
        .map_err(|error| error.to_string())?
}

/* Text put on the clipboard for the reader: what was read off the screen,
for "copy text from a screenshot". */
#[tauri::command]
async fn copy_text(text: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || capture::copy(&text))
        .await
        .map_err(|error| error.to_string())
}

/* What the window took, added to the file TRIGLOSA_TRACE names where the
app was started with it — for trying the capture in a test machine
(scripts/mac-vm/, scripts/windows/), never in a reader's app. A file, as
an app started from Windows' desktop has no error output. */
#[tauri::command]
fn trace(line: String) {
    use std::io::Write;
    let Some(path) = std::env::var_os("TRIGLOSA_TRACE") else {
        return;
    };
    if let Ok(mut file) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(path)
    {
        let _ = writeln!(file, "trace: {line}");
    }
}

/* What is written on each key, in the layout being used right now, and which
combinations the system already holds. Both are asked once when the
settings open — a reader who changes their keyboard layout while the
window is open is not a case worth carrying state for. */
#[tauri::command]
fn key_labels() -> std::collections::BTreeMap<String, String> {
    keyboard::labels()
}

#[tauri::command]
fn taken_shortcuts() -> Vec<String> {
    keyboard::taken()
}

#[tauri::command]
fn accessibility_access() -> capture::Access {
    capture::access()
}

/* The system's own consent dialog, asked for only after the window has
explained what it is for. An unexplained permission dialog costs half the
users, and this one arrives on a button press rather than on startup. */
#[tauri::command]
async fn request_accessibility() -> bool {
    tauri::async_runtime::spawn_blocking(capture::request)
        .await
        .unwrap_or(false)
}

#[tauri::command]
fn open_accessibility_settings() -> Result<(), String> {
    capture::open_settings()
}

/* The window, brought back from wherever it went. Closing it only hides it —
the shortcut has to go on working, and a program that has to be running
before its global shortcut does is not a global shortcut. */
pub(crate) fn show_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window(&reading_label()) {
        let _ = window.unminimize();
        fit_on_screen(&window);
        journal::note(&format!("window shown {}", where_it_stands(&window)));
        remember_reading_height(&window);
        let target = window.clone();
        let _ = window.run_on_main_thread(move || {
            overlay::show_on_active_space(&target, || {
                let _ = target.show();
            });
            overlay::bring_to_front(&target);
        });
        if let Some(shown) = window.try_state::<ShownAt>() {
            *shown.0.lock().unwrap() = Some(std::time::Instant::now());
        }
        /* The page hears this and opens the device's language pairs again.
        The window hides rather than closing, so this is the only moment
        it learns that a session has come back — and the translation
        helper may have idled out in between. */
        let _ = window.emit("shown", ());
        see_that_it_stands(app);
    }
}

/* Whether the reading window macOS was told to show is on the screen.

After a night's sleep the window has been found shown by AppKit's count and
nowhere at all by the window server's: on no Space, not ordered in, and
every later order to show it lost — hiding it and showing it again, moving
it to the active Space, making it a panel, none of it brought it back, and
a window built anew in the same app (the settings) came at once. Why the
long-lived window goes that way is not known. So the window server is
asked, a moment after the window was shown, and a window it does not have
on the screen is built anew (rebuild_reading_window). Not more than once a
minute, so that a question answered wrongly cannot rebuild it in a loop.
On Windows the question is not asked. */
fn see_that_it_stands(app: &tauri::AppHandle) {
    #[cfg(target_os = "macos")]
    {
        let app = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(400));
            let Some(window) = app.get_webview_window(&reading_label()) else {
                return;
            };
            if !window.is_visible().unwrap_or(false) {
                return;
            }
            /* For trying the rebuild in a test machine (scripts/mac-vm/): the
            first window shown with TRIGLOSA_REBUILD set counts as unseen. */
            static FEIGNED: AtomicBool = AtomicBool::new(false);
            let feigned = std::env::var_os("TRIGLOSA_REBUILD").is_some()
                && !FEIGNED.swap(true, Ordering::Relaxed);
            let target = window.clone();
            let unseen = feigned
                || main_thread_answer(&window, move || {
                    overlay::stands_on_screen(&target) == Some(false)
                });
            if unseen {
                rebuild_reading_window(&app);
            }
        });
    }
    #[cfg(not(target_os = "macos"))]
    let _ = app;
}

/* The last rebuild and how many there were, so that there is never a second
one within a minute, and each new window has a label of its own. */
static REBUILT_AT: Mutex<Option<(std::time::Instant, usize)>> = Mutex::new(None);

/* The reading window's label: "main" as the configuration builds it, and
"main-1", "main-2", … for one built in its place (rebuild_reading_window). */
static READING_LABEL: Mutex<Option<String>> = Mutex::new(None);

/* Whether the reading window is there and not shown. */
fn reading_window_hidden(app: &tauri::AppHandle) -> bool {
    app.get_webview_window(&reading_label())
        .is_some_and(|window| !window.is_visible().unwrap_or(true))
}

pub(crate) fn reading_label() -> String {
    READING_LABEL
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .clone()
        .unwrap_or_else(|| "main".into())
}

/* What the page that was taken down left for the one built in its place:
the readings it kept, written by the old page (hand_over) and taken once by
the new one (taken_over). `Some` from the moment a rebuild begins, empty
where the old page did not answer in time. */
static HANDED_OVER: Mutex<Option<String>> = Mutex::new(None);

#[tauri::command]
fn hand_over(readings: String) {
    *HANDED_OVER.lock().unwrap_or_else(|e| e.into_inner()) = Some(readings);
}

/* Taken once: a page started any other way gets nothing, and knows by that
that it is the app's first. */
#[tauri::command]
fn taken_over() -> Option<String> {
    HANDED_OVER.lock().unwrap_or_else(|e| e.into_inner()).take()
}

/* The reading window built again from the configuration, as it is at the
start, under a label of its own. The old page is asked for its readings
first and the new one takes them; the new page shows the window itself once
it is ready (`taken_over` tells it so). The old window is not destroyed:
taken out of the panel library's hands it crashed the app or upset AppKit's
memory, measured in the test machine. It is emptied instead — a blank page,
none of whose answers to the shortcut or the menu can run any more — and
left where it stands, which is nowhere. Off the main thread: the window is
built and waited for here. */
fn rebuild_reading_window(app: &tauri::AppHandle) {
    let number = {
        let mut last = REBUILT_AT.lock().unwrap_or_else(|e| e.into_inner());
        if last.is_some_and(|(at, _)| at.elapsed() < std::time::Duration::from_secs(60)) {
            journal::note("window not on the screen, rebuilt a minute ago already");
            return;
        }
        let number = last.map_or(1, |(_, number)| number + 1);
        *last = Some((std::time::Instant::now(), number));
        number
    };
    journal::note("window not on the screen; built anew");
    let Some(old) = app.get_webview_window(&reading_label()) else {
        return;
    };

    *HANDED_OVER.lock().unwrap_or_else(|e| e.into_inner()) = None;
    let _ = app.emit_to(old.label(), "hand-over", ());
    let asked = std::time::Instant::now();
    while asked.elapsed() < std::time::Duration::from_millis(1500) {
        if HANDED_OVER
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .is_some()
        {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(25));
    }
    HANDED_OVER
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .get_or_insert_with(|| "{}".into());

    remember_place(&old);
    let _ = old.hide();
    if let Ok(blank) = "about:blank".parse() {
        let _ = old.navigate(blank);
    }

    let Some(mut config) = app.config().app.windows.first().cloned() else {
        return;
    };
    config.label = format!("main-{number}");
    match tauri::WebviewWindowBuilder::from_config(app, &config).and_then(|b| b.build()) {
        Ok(window) => {
            *READING_LABEL.lock().unwrap_or_else(|e| e.into_inner()) =
                Some(window.label().to_string());
            prepare_reading_window(&window);
        }
        Err(error) => journal::note(&format!("the window could not be built: {error}")),
    }
}

/* The window put where it was left. On Windows a place kept in physical
pixels is put back in them, the position first so that the size, which is
in points, is meant in the scale of the screen the window lands on; a place
kept before that, in points, is put back as it was. */
#[cfg(target_os = "windows")]
fn restore_place(window: &tauri::WebviewWindow, place: &WindowPlace) {
    if let (Some(x), Some(y)) = (place.physical_x, place.physical_y) {
        if is_on_a_screen_physically(window, x, y) {
            let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
        }
        let _ = window.set_size(tauri::LogicalSize::new(place.width, place.height));
        return;
    }
    let _ = window.set_size(tauri::LogicalSize::new(place.width, place.height));
    if let (Some(x), Some(y)) = (place.x, place.y) {
        if is_on_a_screen(window, x, y) {
            let _ = window.set_position(tauri::LogicalPosition::new(x, y));
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn restore_place(window: &tauri::WebviewWindow, place: &WindowPlace) {
    let _ = window.set_size(tauri::LogicalSize::new(place.width, place.height));
    if let (Some(x), Some(y)) = (place.x, place.y) {
        if is_on_a_screen(window, x, y) {
            let _ = window.set_position(tauri::LogicalPosition::new(x, y));
        }
    }
}

/* The reading window made what it is: a panel over every Space, without the
system's buttons, at the size and the place the reader left it, put away
when it is closed or the reader reaches for something else. At the start,
and again for a window built anew (rebuild_reading_window). */
fn prepare_reading_window(window: &tauri::WebviewWindow) {
    overlay::as_panel(&window);
    overlay::over_full_screen(&window, overlay::Spaces::All);
    overlay::without_window_buttons(&window);
    /* On Windows the system's title bar would stand above the
    page's own line with its three buttons: the frame goes and
    the page's line is the title bar. Whether it has a taskbar
    button is the reader's choice (apply_presence_to). */
    #[cfg(target_os = "windows")]
    {
        let _ = window.set_decorations(false);
        let _ = window.set_shadow(true);
    }
    /* The size and the place the reader left it at. Set before
    the window is ever looked at, so it does not open at one
    size and jump to another. */
    if let Some(place) = remembered_place(window.app_handle()) {
        restore_place(window, &place);
    }
    fit_on_screen(&window);
    remember_reading_height(window);
    let handle = window.clone();
    window.on_window_event(move |event| match event {
        WindowEvent::CloseRequested { api, .. } => {
            api.prevent_close();
            put_away(&handle);
        }
        /* Reaching for something else puts the window away, the
        way a menu closes on a focus change. It
        lies over another program's full screen, and something
        lying there that only goes when it is dismissed is in
        the way rather than at hand. Hiding takes nothing with
        it: a reading that is still being worked out goes on,
        and the window comes back to it.

        Asked a moment later, and of every window this app has:
        opening the settings takes the focus off this one, and
        macOS reports the loss before it reports the gain. */
        WindowEvent::Focused(false) => {
            if is_pinned(handle.app_handle()) {
                return;
            }
            let window = handle.clone();
            let left = std::sync::Arc::new(overlay::focus_left());
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(200));
                /* A panel floating over the program the reader
                is in — Spotlight opened for its clipboard
                history — is not reaching for something else.
                The window waits until either one of ours has
                the focus again or another program has been
                reached (overlay::reached_elsewhere). */
                loop {
                    let ours = window
                        .app_handle()
                        .webview_windows()
                        .values()
                        .any(|window| window.is_focused().unwrap_or(false));
                    if ours || !window.is_visible().unwrap_or(false) {
                        return;
                    }
                    let left = left.clone();
                    if main_thread_answer(&window, move || overlay::reached_elsewhere(&left)) {
                        put_away(&window);
                        return;
                    }
                    std::thread::sleep(std::time::Duration::from_millis(250));
                }
            });
        }
        _ => {}
    });
}

/* The height to set, or none for leaving it alone. A pixel or two either way
is the measurement's own noise. The floor wins over the room left on the
screen: a window has to stay a window. */
fn fitted_height(wanted: f64, now: f64, room: f64, floor: f64, grow: bool) -> Option<f64> {
    let height = wanted.min(room).max(floor).round();
    if (height - now).abs() <= 2.0 || (grow && height < now) {
        return None;
    }
    Some(height)
}

/* The window brought forward from the menu bar symbol or the Dock. Where it
is hidden the page is asked to do it: it fits the window to what it holds
first, while nobody can see that, and then shows it — the same way the
shortcut does. Shown from here after a moment all the same, in case the
page never answers. */
fn ask_to_show(app: &tauri::AppHandle, fresh: bool) {
    let Some(window) = app.get_webview_window(&reading_label()) else {
        journal::note("window asked for, but there is none");
        return;
    };
    journal::note(&format!(
        "window asked for{}, visible: {}",
        if fresh { " blank" } else { "" },
        window.is_visible().unwrap_or(false)
    ));
    if window.is_visible().unwrap_or(false) {
        if fresh {
            let _ = window.emit("fresh", ());
        }
        show_window(app);
        return;
    }
    let _ = window.emit("appear", fresh);
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(600));
        if reading_window_hidden(&app) {
            journal::note("the page did not show the window in time; the shell shows it");
            show_window(&app);
        }
    });
}

/* The reading window to the height its page wants, in points of the whole
frame — the page measures that, because only the page knows how tall what
it holds is. Never past the bottom of the screen's free part, where the
sheet scrolls instead, and never below the window's floor; the top edge
stays where it is. `grow` is for a reading still arriving: taller only, so the window
does not bob up and down while pieces replace their placeholders. Nothing
happens while the reader is dragging an edge; the last height asked for then
is fitted once they let go. */
#[tauri::command]
async fn fit_reading_window(app: tauri::AppHandle, height: f64, grow: bool) -> bool {
    let Some(window) = app.get_webview_window(&reading_label()) else {
        return false;
    };
    /* Answers whether the height changes, so the page can wait for it: a
    window only measures itself on the main thread. */
    let (tell, answer) = std::sync::mpsc::channel();
    let target = window.clone();
    let _ = window.run_on_main_thread(move || {
        let _ = tell.send(fit_now(&target, height, grow));
    });
    tauri::async_runtime::spawn_blocking(move || answer.recv().unwrap_or(false))
        .await
        .unwrap_or(false)
}

fn fit_now(window: &tauri::WebviewWindow, height: f64, grow: bool) -> bool {
    if overlay::in_live_resize(window) {
        fit_after_resize(window, height, grow);
        return false;
    }
    let Some(state) = window.try_state::<ReadingHeight>() else {
        return false;
    };
    let (Ok(outer), Ok(inner), Ok(at), Ok(Some(monitor))) = (
        window.outer_size(),
        window.inner_size(),
        window.outer_position(),
        window.current_monitor(),
    ) else {
        return false;
    };
    FITTED_WIDTH.store(outer.width, Ordering::Relaxed);
    let scale = window.scale_factor().unwrap_or(1.0);
    let chrome = f64::from(outer.height.saturating_sub(inner.height)) / scale;
    let work = monitor.work_area();
    /* Down to where the frame stops being seen: the invisible border below
    it may lie past the screen's free part. */
    let (_, _, _, below) = overlay::invisible_border(window);
    let room = f64::from(work.position.y + work.size.height as i32 - at.y + below) / scale;
    let mut now = state.0.lock().unwrap();
    let actual = f64::from(outer.height) / scale;
    if *now <= 0.0 {
        *now = actual;
    }
    /* A reading still arriving counts from the height last asked for, so a
    window in the middle of growing is not asked to grow to where it is
    already going. A finished one counts from the height the window really
    has: an animation still running when the height was set at once can
    finish afterwards and put its own height back, and a window measured
    only against what was asked of it then stays that height for good. */
    let from = if grow { *now } else { actual };
    let Some(wanted) = fitted_height(height, from, room, SMALLEST.1 + chrome, grow) else {
        if !grow {
            *now = actual;
        }
        return false;
    };
    *now = wanted;
    drop(now);
    let settling = window
        .try_state::<ShownAt>()
        .and_then(|shown| *shown.0.lock().unwrap())
        .is_some_and(|at| at.elapsed() < SETTLING_AFTER_SHOW);
    let animated = window.is_visible().unwrap_or(false) && !settling;
    overlay::set_height_keeping_top(window, wanted, animated);
    true
}

/* The last height the page asked for while an edge was held, fitted once
the hand lets go: the width the reader chose decides how tall the reading
is. Only where the width changed — a height dragged by hand lasts until the
next content. One waiter at a time; a newer height
replaces the one it waits with. */
static AFTER_RESIZE: Mutex<Option<(f64, bool)>> = Mutex::new(None);
/* The window's width, in pixels, when it was last fitted. */
static FITTED_WIDTH: AtomicU32 = AtomicU32::new(0);

fn fit_after_resize(window: &tauri::WebviewWindow, height: f64, grow: bool) {
    if AFTER_RESIZE
        .lock()
        .unwrap()
        .replace((height, grow))
        .is_some()
    {
        return;
    }
    let window = window.clone();
    std::thread::spawn(move || loop {
        std::thread::sleep(std::time::Duration::from_millis(100));
        let (tell, answer) = std::sync::mpsc::channel();
        let target = window.clone();
        let asked = window.run_on_main_thread(move || {
            let held = overlay::in_live_resize(&target);
            if !held {
                let pending = AFTER_RESIZE.lock().unwrap().take();
                let widened = target
                    .outer_size()
                    .is_ok_and(|outer| outer.width != FITTED_WIDTH.load(Ordering::Relaxed));
                if let (Some((height, grow)), true) = (pending, widened) {
                    fit_now(&target, height, grow);
                }
            }
            let _ = tell.send(held);
        });
        if asked.is_err() || !answer.recv().unwrap_or(false) {
            AFTER_RESIZE.lock().unwrap().take();
            return;
        }
    });
}

/* `veiled` is the page showing the window it has just drawn into: shown
transparent, and made visible by unveil_main_window once the page has
painted. Made visible from here after a moment all the same, in case the
page never says so. */
#[tauri::command]
fn show_main_window(app: tauri::AppHandle, veiled: Option<bool>) {
    let veiled = veiled.unwrap_or(false);
    set_veiled(&app, veiled);
    show_window(&app);
    if veiled {
        let app = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(400));
            unveil(&app);
        });
    }
}

fn set_veiled(app: &tauri::AppHandle, veiled: bool) {
    if let Some(window) = app.get_webview_window(&reading_label()) {
        let target = window.clone();
        let _ = window.run_on_main_thread(move || overlay::set_veiled(&target, veiled));
    }
}

fn unveil(app: &tauri::AppHandle) {
    set_veiled(app, false);
}

#[tauri::command]
fn unveil_main_window(app: tauri::AppHandle) {
    unveil(&app);
}

#[tauri::command]
fn hide_main_window(app: tauri::AppHandle) {
    if let Some(window) = app.get_webview_window(&reading_label()) {
        put_away(&window);
    }
}

/* The settings, in a window of their own.

Opened rather than toggled: a second call brings the one that is already
there to the front, so the gear, the menu bar entry and ⌘, cannot between
them produce three of them.

Closing it really closes it — unlike the main window, which only hides.
That is what the other window waits for: the shortcut recorder lets go of
the combination while its field has focus, so a window closed at that
moment would leave the app holding nothing at all. */
fn settings_window(app: &tauri::AppHandle, page: Option<&str>) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("settings") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        follow_to_its_space(&window);
        if let Some(page) = page {
            let _ = app.emit_to("settings", "settings-page", page.to_string());
        }
        return Ok(());
    }

    let title = app
        .try_state::<SettingsName>()
        .map(|state| state.0.lock().unwrap().clone())
        .unwrap_or_else(|| "Triglosa · Settings".into());

    let window = tauri::WebviewWindowBuilder::new(
        app,
        "settings",
        /* Opened at a page asked for — the menu's update entry, a card's
        deck: a page that is still loading cannot hear an event yet, but it
        can read its own address. */
        tauri::WebviewUrl::App(match page {
            Some(page) => format!("settings.html#{page}").into(),
            None => "settings.html".into(),
        }),
    )
    .title(title)
    /* No narrower than the list of pages and, beside it, the three ways
    to an AI model side by side (model-setup.js) still read. */
    .inner_size(780.0, 640.0)
    .min_inner_size(780.0, 380.0)
    .resizable(true)
    /* Built hidden and then brought forward, the way an existing one is.
    Shown as it was built, from the menu bar, the window stood behind the
    program in front. An ordinary window on the Space it was opened on, as
    every program's (author 2026-11-24). */
    .visible(false)
    .build()
    .map_err(|error| error.to_string())?;
    show_ordinary(app, &window);

    let handle = app.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::Destroyed = event {
            refresh_policy(&handle, Some("settings"));
            let _ = handle.emit("settings-closed", ());
        }
    });
    Ok(())
}

/* What the window is asked for instead of a word: the reviews. */
const REVIEW_ASKED: &str = ":review";

/* A home or settings window not yet built, asked from the menu bar symbol
or the reading window: on the Mac built only once the system has brought
the app forward as if it had been opened by hand, the way `open` does
(author 2026-11-25). Built at once, from another program's full screen, it
stood on that full screen as a menu bar program's window does, made
ordinary and brought forward or not; opened that way it comes up on the
desktop, as every program's window. The app's own bundle is opened, which
the system answers with `RunEvent::Reopen`, and that builds what waits
here; should it not come, it is built after a while anyway. */
enum Ordinary {
    Home(Option<String>),
    Settings(Option<String>),
}

static WAITING: Mutex<Option<Ordinary>> = Mutex::new(None);

fn build_ordinary(app: &tauri::AppHandle, which: Ordinary) {
    let result = match which {
        Ordinary::Home(asked) => learn_window(app, asked),
        Ordinary::Settings(page) => settings_window(app, page.as_deref()),
    };
    ORDINARY_COMING.store(false, Ordering::SeqCst);
    if let Err(error) = result {
        journal::note(&format!("a window did not open: {error}"));
        refresh_policy(app, None);
    }
}

fn open_ordinary(app: &tauri::AppHandle, which: Ordinary) {
    #[cfg(target_os = "macos")]
    {
        let label = match &which {
            Ordinary::Home(_) => HOME,
            Ordinary::Settings(_) => "settings",
        };
        if app.get_webview_window(label).is_none() {
            let bundle = std::env::current_exe().ok().and_then(|exe| {
                exe.ancestors()
                    .nth(3)
                    .filter(|path| path.extension().is_some_and(|ending| ending == "app"))
                    .map(|path| path.to_path_buf())
            });
            if let Some(bundle) = bundle {
                *WAITING.lock().unwrap() = Some(which);
                ORDINARY_COMING.store(true, Ordering::SeqCst);
                let handle = app.clone();
                let _ = app.run_on_main_thread(move || {
                    refresh_policy(&handle, None);
                    let opened = std::process::Command::new("/usr/bin/open")
                        .arg(&bundle)
                        .spawn()
                        .is_ok();
                    std::thread::spawn(move || {
                        std::thread::sleep(std::time::Duration::from_millis(if opened {
                            1500
                        } else {
                            0
                        }));
                        let waiting = WAITING.lock().unwrap().take();
                        if let Some(which) = waiting {
                            let app = handle.clone();
                            let _ = handle.run_on_main_thread(move || build_ordinary(&app, which));
                        }
                    });
                });
                return;
            }
        }
    }
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(100));
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || build_ordinary(&handle, which));
    });
}

/* The home brought forward a moment later, from outside a command: after
the menu has closed (while it is still tracking, the app is not made active
and the window lands behind the program in front), and on Windows never
built inside the handler that asked. */
fn open_home_later(app: &tauri::AppHandle, asked: Option<String>) {
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(100));
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || {
            if let Err(error) = learn_window(&handle, asked) {
                journal::note(&format!("the home did not open: {error}"));
            }
        });
    });
}

/* The reader's vocabulary, in a window of its own: an ordinary one, narrow
as a phone's page, which is what it also is. Opened rather than toggled, as
the settings are, and built hidden and brought forward for the same reason. */
fn learn_window(app: &tauri::AppHandle, word: Option<String>) -> Result<(), String> {
    let asked = word.is_some();
    if let Some(state) = app.try_state::<LearnAsked>() {
        *state.0.lock().unwrap() = word;
    }
    if let Some(window) = app.get_webview_window(HOME) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        follow_to_its_space(&window);
        if asked {
            let _ = app.emit_to(HOME, "learn-word", ());
        }
        return Ok(());
    }
    let window =
        tauri::WebviewWindowBuilder::new(app, HOME, tauri::WebviewUrl::App("learn.html".into()))
            /* The app's own window: its name alone (author 2026-11-25). */
            .title("Triglosa")
            .inner_size(640.0, 680.0)
            .min_inner_size(640.0, 360.0)
            .resizable(true)
            .visible(false)
            .build()
            .map_err(|error| error.to_string())?;
    ORDINARY_COMING.store(false, Ordering::SeqCst);
    let handle = app.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::Destroyed = event {
            refresh_policy(&handle, Some(HOME));
        }
    });
    /* Where the system put it, within the screen's free part: on a small
    screen it stood with its foot, the answers to a card, under the
    taskbar. */
    fit_on_screen(&window);
    show_ordinary(app, &window);
    Ok(())
}

/* A flashcard, in a window of its own.

A layer inside the reading window was the first answer and it was wrong for
one reason found by using it: a card cannot be edited while
looking something up in the reading, because a layer takes the whole window
and there is no way back and forth. Two windows switch. Nothing is lost by
it — the reading window asks every window this app has before it puts
itself away, so bringing the card forward leaves the reading standing.

Each card opens a window of its own: a card being corrected stays standing
while the next one is made. */
fn card_window(
    app: &tauri::AppHandle,
    label: &str,
    title: String,
    kind: Option<&str>,
) -> Result<(), String> {
    /* The height its kind settled on last: then it shows at once, at the
    height its page will ask for. */
    let known = kind.and_then(|kind| card_heights(app).get(kind).copied());
    let builder =
        tauri::WebviewWindowBuilder::new(app, label, tauri::WebviewUrl::App("card.html".into()))
            .title(title)
            .inner_size(620.0, known.unwrap_or(400.0))
            .min_inner_size(380.0, 220.0)
            .resizable(true)
            .always_on_top(is_pinned(app))
            /* Built hidden and then brought forward, like the settings: shown
            as it was built, from the card shortcut, it stood behind the
            program in front. */
            .visible(false);
    let builder = match last_card_place(app, label) {
        Some((x, y)) => builder.position(x + CARD_STEP, y + CARD_STEP),
        None => builder,
    };
    /* The page runs the full height and draws the title line itself, so the
    wand can stand in it the way the gear stands in the reading window's.
    The three buttons stay: this window is closed the way everybody knows.
    Windows has no overlaid title bar, and keeps its own. */
    #[cfg(target_os = "macos")]
    let builder = builder
        .title_bar_style(tauri::TitleBarStyle::Overlay)
        .hidden_title(true);
    let window = builder.build().map_err(|error| error.to_string())?;
    /* A closed card takes its card with it. A card that grows while open —
    the model filling it, a field typed into — stays inside the screen, its
    buttons above the taskbar or the Dock. */
    let (handle, own, grown) = (app.clone(), label.to_string(), window.clone());
    /* Whether the reader is in the card, followed from its focus events and
    taken as the close is asked for, before the card loses the focus by
    going. */
    let (focused, held) = (AtomicBool::new(false), AtomicBool::new(false));
    window.on_window_event(move |event| match event {
        WindowEvent::Focused(on) => focused.store(*on, Ordering::SeqCst),
        WindowEvent::CloseRequested { .. } => {
            held.store(focused.load(Ordering::SeqCst), Ordering::SeqCst);
        }
        WindowEvent::Destroyed => {
            let opener = handle.try_state::<PendingCard>().and_then(|state| {
                state.cards.lock().unwrap().remove(&own);
                state.kinds.lock().unwrap().remove(&own);
                state.openers.lock().unwrap().remove(&own)
            });
            if held.load(Ordering::SeqCst) {
                if let Some(opener) = opener {
                    back_to_opener(&handle, &opener, &own);
                }
            }
        }
        WindowEvent::Resized(_) if grown.is_visible().unwrap_or(false) => fit_on_screen(&grown),
        _ => {}
    });
    overlay::over_full_screen(&window, overlay::Spaces::Active);
    /* Otherwise shown once the page has fitted its height
    (`show_card_window`), so it does not appear at a guessed size and then
    jump — or anyway after a while, should the page never say so. */
    if known.is_some() {
        bring_card_forward(&window);
        return Ok(());
    }
    let late = window.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(CARD_SHOW_WAIT_MS));
        bring_card_forward(&late);
    });
    Ok(())
}

const CARD_SHOW_WAIT_MS: u64 = 1500;

/* A card closed while the reader was in it hands the focus back to the
window it was opened from, where that still stands. The system would give
it to the app's next ordinary window: the home, brought up over the reading
window a card was made from (a persona, 2026-12-20). Queued behind the
close, so it comes after the system's own choice. Another card still open
keeps it; the closed one may still be listed as it goes. */
fn back_to_opener(app: &tauri::AppHandle, opener: &str, closed: &str) {
    let Some(window) = app.get_webview_window(opener) else {
        return;
    };
    let (target, closed) = (window.clone(), closed.to_string());
    let _ = window.run_on_main_thread(move || {
        let handle = target.app_handle();
        let other_card = handle.webview_windows().into_iter().any(|(label, window)| {
            is_card_label(&label) && label != closed && window.is_visible().unwrap_or(false)
        });
        if !other_card && target.is_visible().unwrap_or(false) {
            overlay::bring_to_front(&target);
        }
    });
}

/* A card window brought forward, once: after its page has fitted it, or
after the wait. */
fn bring_card_forward(window: &tauri::WebviewWindow) {
    if window.is_visible().unwrap_or(true) {
        return;
    }
    let target = window.clone();
    let _ = window.run_on_main_thread(move || {
        fit_on_screen(&target);
        let _ = target.show();
        overlay::bring_to_front(&target);
    });
}

#[tauri::command]
fn show_card_window(window: tauri::WebviewWindow) {
    if is_card_label(window.label()) {
        remember_card_height(&window);
        bring_card_forward(&window);
    }
}

fn is_card_label(label: &str) -> bool {
    label.starts_with("card-")
}

/* The place of the newest card window still open, in points. */
fn last_card_place(app: &tauri::AppHandle, except: &str) -> Option<(f64, f64)> {
    let number = |label: &str| {
        label
            .trim_start_matches("card-")
            .parse::<usize>()
            .unwrap_or(0)
    };
    let window = app
        .webview_windows()
        .into_iter()
        .filter(|(label, window)| {
            is_card_label(label) && label != except && window.is_visible().unwrap_or(false)
        })
        .max_by_key(|(label, _)| number(label))?
        .1;
    let scale = window.scale_factor().ok()?;
    let place = window.outer_position().ok()?.to_logical::<f64>(scale);
    Some((place.x, place.y))
}

/* Async, as every command that builds a window has to be: a synchronous one
runs on the main thread, and on Windows building a web view there waits
for the very thread it is holding. */
#[tauri::command]
async fn open_card_window(
    app: tauri::AppHandle,
    window: tauri::WebviewWindow,
    title: String,
    card: String,
) -> Result<(), String> {
    let Some(state) = app.try_state::<PendingCard>() else {
        return Ok(());
    };
    let label = format!("card-{}", state.next.fetch_add(1, Ordering::Relaxed) + 1);
    let kind = card_kind(&card);
    if let Some(kind) = kind {
        state
            .kinds
            .lock()
            .unwrap()
            .insert(label.clone(), kind.to_string());
    }
    state.cards.lock().unwrap().insert(label.clone(), card);
    /* Only a window the reader was in: a card from the shortcut, asked for
    by a reading window left standing behind another program, gives the
    focus back to that program, as the system does. */
    if window.is_focused().unwrap_or(false) {
        state
            .openers
            .lock()
            .unwrap()
            .insert(label.clone(), window.label().to_string());
    }
    card_window(&app, &label, title, kind)
}

/* The same card with more known about it — the language of a card from the
shortcut, found after the window opened. Goes to the window holding that
card, if it is still open, without bringing it forward. */
#[tauri::command]
fn update_card(app: tauri::AppHandle, card: String) {
    let Some(state) = app.try_state::<PendingCard>() else {
        return;
    };
    let mut cards = state.cards.lock().unwrap();
    let Some(label) = cards
        .iter()
        .find(|(_, stored)| same_card(Some(stored.as_str()), &card))
        .map(|(label, _)| label.clone())
    else {
        return;
    };
    cards.insert(label.clone(), card);
    drop(cards);
    let _ = app.emit_to(label.as_str(), "card-changed", ());
}

fn same_card(stored: Option<&str>, card: &str) -> bool {
    let id = |raw: &str| {
        serde_json::from_str::<serde_json::Value>(raw)
            .ok()
            .and_then(|value| value.get("id").and_then(|id| id.as_str()).map(String::from))
    };
    match (stored.and_then(id), id(card)) {
        (Some(a), Some(b)) => a == b,
        _ => false,
    }
}

/* What a card window asks for once it has loaded, and again whenever it is
told its card changed. */
#[tauri::command]
fn take_card(app: tauri::AppHandle, window: tauri::WebviewWindow) -> Option<String> {
    app.try_state::<PendingCard>()
        .and_then(|state| state.cards.lock().unwrap().get(window.label()).cloned())
}

#[tauri::command]
fn close_card_window(window: tauri::WebviewWindow) {
    if is_card_label(window.label()) {
        let _ = window.close();
    }
}

/* And the way out of it with the keyboard. This app has no menu bar of its
own — an Accessory app gets none — so ⌘W and ⌘Q do not exist here and the
red button is otherwise the only door. The window asks for this when the
reader presses Escape or ⌘W, the two keys every window on this system
answers to. */
#[tauri::command]
fn close_settings_window(app: tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("settings") {
        let _ = window.close();
    }
}

/* A line said without the reading window: what went wrong where a
screenshot's text was to be copied or put on a card, which does not bring
the reading window forward when it works either. A small window of its own
at the top of the screen the pointer is on, over a program in full screen
too, which takes no focus and goes by itself after a few seconds; a second
note replaces the first. The page measures what it says and fits the window
to it (note-window.js). */
static NOTE: AtomicU64 = AtomicU64::new(0);
const NOTE_WIDTH: f64 = 380.0;
const NOTE_HEIGHT: f64 = 64.0;
const NOTE_FROM_TOP: f64 = 44.0;
const NOTE_SECONDS: u64 = 5;

/* The screen the note goes to: the one the pointer is on. */
fn note_monitor(app: &tauri::AppHandle) -> Option<tauri::Monitor> {
    app.cursor_position()
        .ok()
        .and_then(|at| app.monitor_from_point(at.x, at.y).ok().flatten())
        .or_else(|| app.primary_monitor().ok().flatten())
}

/* Where the note goes, in points: across the middle of the screen the
pointer is on, under the top edge of its free part. */
#[cfg(not(target_os = "windows"))]
fn note_place(app: &tauri::AppHandle) -> Option<(f64, f64)> {
    let monitor = note_monitor(app)?;
    let scale = monitor.scale_factor();
    let area = monitor.work_area();
    let left = f64::from(area.position.x) / scale;
    let top = f64::from(area.position.y) / scale;
    let width = f64::from(area.size.width) / scale;
    Some((left + (width - NOTE_WIDTH) / 2.0, top + NOTE_FROM_TOP))
}

/* The same place for a screen's free part given in its own pixels: the
note's width and its distance from the top are points, so they are
multiplied by that screen's scale. */
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn note_corner(area: (i32, i32, u32, u32), scale: f64) -> (i32, i32) {
    let (left, top, width, _) = area;
    (
        left + ((f64::from(width) - NOTE_WIDTH * scale) / 2.0).round() as i32,
        top + (NOTE_FROM_TOP * scale).round() as i32,
    )
}

/* On Windows the place is worked out in the physical pixels of the screen
and set once the window exists: a position given to the builder is in the
scale of the screen the window starts on, which is not always this one. */
#[cfg(target_os = "windows")]
fn note_place(app: &tauri::AppHandle) -> Option<(i32, i32)> {
    let monitor = note_monitor(app)?;
    let area = monitor.work_area();
    Some(note_corner(
        (
            area.position.x,
            area.position.y,
            area.size.width,
            area.size.height,
        ),
        monitor.scale_factor(),
    ))
}

#[tauri::command]
async fn show_note(app: tauri::AppHandle, text: String) -> Result<(), String> {
    let turn = NOTE.fetch_add(1, Ordering::SeqCst) + 1;
    if let Some(old) = app.get_webview_window("note") {
        let _ = old.destroy();
    }
    let said = serde_json::to_string(&text).map_err(|error| error.to_string())?;
    #[cfg_attr(target_os = "windows", allow(unused_mut))]
    let mut builder =
        tauri::WebviewWindowBuilder::new(&app, "note", tauri::WebviewUrl::App("note.html".into()))
            .title("Triglosa")
            .initialization_script(format!("window.TRIGLOSA_NOTE = {said};"))
            .inner_size(NOTE_WIDTH, NOTE_HEIGHT)
            .decorations(false)
            .resizable(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .focused(false)
            .focusable(false)
            .shadow(true)
            .visible(false);
    #[cfg(not(target_os = "windows"))]
    if let Some((x, y)) = note_place(&app) {
        builder = builder.position(x, y);
    }
    let window = builder.build().map_err(|error| error.to_string())?;
    #[cfg(target_os = "windows")]
    if let Some((x, y)) = note_place(&app) {
        let _ = window.set_position(tauri::PhysicalPosition::new(x, y));
    }
    overlay::over_full_screen(&window, overlay::Spaces::Active);
    let _ = window.show();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(NOTE_SECONDS));
        if NOTE.load(Ordering::SeqCst) == turn {
            if let Some(window) = app.get_webview_window("note") {
                let _ = window.destroy();
            }
        }
    });
    Ok(())
}

/* A blank card, which the reading window makes. */
fn ask_for_blank_card(app: &tauri::AppHandle) {
    let _ = app.emit_to(reading_label().as_str(), "card-blank", ());
}

/* The home's buttons: a new translation, or a blank card, which the
reading window makes as the menu's entry has it. */
#[tauri::command]
async fn home_action(app: tauri::AppHandle, what: String) {
    match what.as_str() {
        "fresh" => ask_to_show(&app, true),
        "card" => ask_for_blank_card(&app),
        _ => {}
    }
}

#[tauri::command]
async fn open_learn_window(app: tauri::AppHandle, word: Option<String>) -> Result<(), String> {
    open_ordinary(&app, Ordinary::Home(word));
    Ok(())
}

/* The word the window was opened at, once. */
#[tauri::command]
fn take_learn_word(app: tauri::AppHandle) -> Option<String> {
    app.try_state::<LearnAsked>()
        .and_then(|state| state.0.lock().unwrap().take())
}

#[tauri::command]
fn close_learn_window(app: tauri::AppHandle) {
    if let Some(window) = app.get_webview_window(HOME) {
        let _ = window.close();
    }
}

#[tauri::command]
async fn open_settings_window(
    app: tauri::AppHandle,
    title: String,
    page: Option<String>,
) -> Result<(), String> {
    if let Some(state) = app.try_state::<SettingsName>() {
        *state.0.lock().unwrap() = title;
    }
    /* Only a page's name: it becomes part of the window's address. */
    let page = page.filter(|page| page.chars().all(|c| c.is_ascii_lowercase()));
    open_ordinary(&app, Ordinary::Settings(page));
    Ok(())
}

/* The combinations, by what they set off. */
#[derive(serde::Deserialize, Default)]
struct Shortcuts {
    capture: Option<String>,
    fresh: Option<String>,
    card: Option<String>,
    screen: Option<String>,
    #[serde(rename = "screenCopy")]
    screen_copy: Option<String>,
    #[serde(rename = "screenCard")]
    screen_card: Option<String>,
}

/* Taking hold of the shortcuts, and giving them up again.

Everything is unregistered first, so changing a combination in the
settings cannot leave the old one behind. A field left empty is how the
reader who cleared it is honoured — that combination is then not held.

What macOS does not offer is a reliable answer to "is this already taken":
registering a combination another program holds usually succeeds here.
Where one does fail the others are still taken, and the first failure is
handed up for the window to say. */
#[tauri::command]
fn set_shortcut(app: tauri::AppHandle, shortcuts: Shortcuts) -> Result<(), String> {
    use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

    let manager = app.global_shortcut();
    let _ = manager.unregister_all();

    let wanted: [(Option<String>, fn(&tauri::AppHandle)); 6] = [
        /* The order matters and is the opposite of what it looks like: the
        selection is read while the other program is still in front.
        Showing the window first would make this app the focused one, and
        the focused element would then be our own input field. And the
        window is shown by the page, not here: the page first draws what
        arrived and fits the window to it while it is still hidden, so it
        appears at its size instead of animating into it in front of the
        reader. Shown from here after a moment all the same, in case the
        page never answers. */
        (shortcuts.capture, |app| capture_and_show(app, false)),
        (shortcuts.fresh, |app| ask_to_show(app, true)),
        (shortcuts.card, |app| capture_for_card(app, false)),
        (shortcuts.screen, |app| {
            screen::start(app, false, screen::Purpose::Read)
        }),
        (shortcuts.screen_copy, |app| {
            screen::start(app, false, screen::Purpose::Copy)
        }),
        (shortcuts.screen_card, |app| {
            screen::start(app, false, screen::Purpose::Card)
        }),
    ];
    let mut failed = None;
    for (accelerator, act) in wanted {
        let Some(accelerator) = accelerator.filter(|value| !value.trim().is_empty()) else {
            continue;
        };
        let taken = accelerator
            .parse::<Shortcut>()
            .map_err(|_| format!("{accelerator} is not a combination this system can take."))
            .and_then(|shortcut| {
                manager
                    .on_shortcut(shortcut, move |app, pressed, event| {
                        if event.state() == ShortcutState::Pressed {
                            journal::note(&format!("shortcut {}", pressed.into_string()));
                            act(app);
                        }
                    })
                    .map_err(|error| error.to_string())
            });
        if let Err(reason) = taken {
            failed.get_or_insert(reason);
        }
    }
    failed.map_or(Ok(()), Err)
}

/* The selection, read the way the shortcut reads it or the way a menu entry
has to: after the menu is gone, so ⌘C reaches the program underneath it,
and on Windows with that program brought back in front first. */
fn selection_for(from_menu: bool) -> Result<capture::Selection, String> {
    if !from_menu {
        return capture::read();
    }
    std::thread::sleep(std::time::Duration::from_millis(150));
    capture::read_from_menu()
}

/* The selection taken out of the program in front, then the window. What the
shortcut does, and what the menu's entry does. */
fn capture_and_show(app: &tauri::AppHandle, from_menu: bool) {
    let app = app.clone();
    std::thread::spawn(move || deliver(&app, selection_for(from_menu)));
}

/* What was read, handed to the page, which shows the window once it has drawn
it — and shown from here after a moment all the same, in case the page
never answers. */
fn deliver(app: &tauri::AppHandle, found: Result<capture::Selection, String>) {
    #[cfg(debug_assertions)]
    match &found {
        Ok(selection) => eprintln!(
            "capture: {} chars by {}",
            selection.text.chars().count(),
            selection.route
        ),
        Err(reason) => eprintln!("capture failed: {reason}"),
    }
    match found {
        Ok(selection) => {
            let _ = app.emit("capture", selection);
        }
        Err(reason) => {
            let _ = app.emit("capture-failed", reason);
        }
    }
    std::thread::sleep(std::time::Duration::from_millis(600));
    if reading_window_hidden(app) {
        show_window(app);
    }
}

/* A text another program handed over in an address of the app's own,
`triglosa://read?text=…`, read as a selection the shortcut read: the same
window, the same reading. Any web page can open such an address, so it
brings a text and nothing else — no program to write back into (`source`
0), nothing saved, nothing sent but what the reading asks the model, as
the shortcut's does. The page reads at most 5,000 characters of it
(`HANDED_MOST` in sentence.js), cut where a sentence ends and said; one
more comes along so it can tell. An empty text is not heard. `source=…`
names the caller for the journal only; `context=…` is the text around it,
kept where the text stands in it, at most as long as a reading. */
const HANDED_MAX: usize = 5001;
const CONTEXT_MAX: usize = 20000;

/* The text until the reading window's page takes it: an app started by the
address has no page yet to hear of it. */
static HANDED: Mutex<Option<capture::Selection>> = Mutex::new(None);

/* An address came while the app was starting: then it shows the reading,
not the home. */
static ADDRESSED: AtomicBool = AtomicBool::new(false);

/* The selection an address brings and the caller it names, or why it brings
none. */
fn selection_from_address(address: &str) -> Result<(capture::Selection, String), &'static str> {
    let url = tauri::Url::parse(address).map_err(|_| "not an address")?;
    if url.scheme() != "triglosa" || url.host_str() != Some("read") {
        return Err("not one to read");
    }
    let asked = |name: &str| {
        url.query_pairs()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.into_owned())
            .unwrap_or_default()
    };
    let cut = |text: &str, most| text.chars().take(most).collect::<String>();
    let text = cut(asked("text").trim(), HANDED_MAX);
    if text.is_empty() {
        return Err("no text");
    }
    let around = cut(&asked("context"), CONTEXT_MAX);
    let context = around.find(&text).map(|byte| capture::Around {
        at: around[..byte].encode_utf16().count(),
        text: around.clone(),
        cut: false,
    });
    let caller = asked("source")
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        .take(24)
        .collect();
    let selection = capture::Selection {
        text,
        source: 0,
        route: "address".into(),
        context,
    };
    Ok((selection, caller))
}

/* The address heard: the text held for the page, which is told, and the
window shown after a moment all the same, as `deliver` does. */
#[cfg_attr(not(any(target_os = "macos", target_os = "windows")), allow(dead_code))]
fn take_address(app: &tauri::AppHandle, address: &str) {
    if too_soon(&LAST_ADDRESS, std::time::Instant::now()) {
        journal::note("an address not taken: too soon after the last");
        return;
    }
    let (selection, caller) = match selection_from_address(address) {
        Ok(taken) => taken,
        Err(reason) => {
            journal::note(&format!("an address not taken: {reason}"));
            return;
        }
    };
    let with_context = if selection.context.is_some() {
        ", with its context"
    } else {
        ""
    };
    let from = if caller.is_empty() {
        String::new()
    } else {
        format!(", from {caller}")
    };
    journal::note(&format!(
        "a text handed over in an address: {} characters{with_context}{from}",
        selection.text.chars().count(),
    ));
    ADDRESSED.store(true, Ordering::SeqCst);
    *HANDED.lock().unwrap() = Some(selection);
    let _ = app.emit("handed", ());
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(600));
        if reading_window_hidden(&app) {
            show_window(&app);
        }
    });
}

/* A page the browser lets open the address without asking could open it
over and over: the window pushed forward and each text read by the model,
on the reader's account. An address that comes within ADDRESS_GAP of the
last one — taken or not — is not heard, so one that keeps coming is
heard once. */
const ADDRESS_GAP: std::time::Duration = std::time::Duration::from_secs(2);
static LAST_ADDRESS: Mutex<Option<std::time::Instant>> = Mutex::new(None);

fn too_soon(last: &Mutex<Option<std::time::Instant>>, now: std::time::Instant) -> bool {
    let mut last = last.lock().unwrap();
    let soon = last.is_some_and(|then| now.duration_since(then) < ADDRESS_GAP);
    *last = Some(now);
    soon
}

/* On Windows the address comes as an argument: the installer's entry, and
the Store package's, start the program with it (see `windows/hooks.nsh`
and `store-package.ps1`). */
#[cfg_attr(not(target_os = "windows"), allow(dead_code))]
fn address_among<S: AsRef<str>>(args: &[S]) -> Option<&str> {
    args.iter()
        .map(AsRef::as_ref)
        .find(|arg| arg.starts_with("triglosa:"))
}

#[tauri::command]
fn take_handed() -> Option<capture::Selection> {
    HANDED.lock().unwrap().take()
}

/* Started by hand, the home — unless an address started the app, which asks
for its reading alone. The address comes a moment after the start. */
fn open_home_at_start(app: &tauri::AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(400));
        if ADDRESSED.load(Ordering::SeqCst) {
            journal::note("started by an address");
            ORDINARY_COMING.store(false, Ordering::SeqCst);
            let handle = app.clone();
            let _ = app.run_on_main_thread(move || refresh_policy(&handle, None));
        } else {
            open_home_later(&app, None);
        }
    });
}

/* A stretch of the text a selection came with — the sentence stepped to —
lit up where it stands. */
#[tauri::command]
fn light_up(app: tauri::AppHandle, start: usize, end: usize) {
    std::thread::spawn(move || {
        let marks = capture::sentence_marks(start, end);
        /* What was lit up, for the tours: each line's box. */
        let boxes: Vec<String> = marks
            .iter()
            .map(|mark| format!("[{:.0},{:.0},{:.0}]", mark.x, mark.y, mark.width))
            .collect();
        trace(format!("{{\"lit\":[{}]}}", boxes.join(",")));
        highlight::show(&app, marks)
    });
}

/* The settings' switch for reading the selection through the permission,
told by the page whenever the settings change. */
#[tauri::command]
fn set_direct_selection(on: bool) {
    capture::use_permission(on);
}

/* The selection taken out of the program in front for a flashcard: the page
of the reading window decides which side of the card it goes on, and opens
the card window — blank where nothing came. The reading window itself stays
where it is. */
fn capture_for_card(app: &tauri::AppHandle, from_menu: bool) {
    let app = app.clone();
    std::thread::spawn(move || {
        let found = selection_for(from_menu);
        let _ = match found {
            Ok(selection) => app.emit_to(reading_label().as_str(), "capture-card", selection),
            Err(reason) => app.emit_to(reading_label().as_str(), "capture-card-failed", reason),
        };
    });
}

/* The menu bar symbol. It exists because closing the window does not quit:
without a visible anchor the app would go on running with no way back to it
and no way out of it.

Every click opens the menu. A left click that shows the window instead
depends on a view laid over the system's button, and macOS 27 hands the
click to the button underneath.

Its two words come from the window rather than from here — they follow the
interface language, and that follows the reader's first language. */
#[derive(serde::Deserialize)]
struct TrayWords {
    translating: String,
    cards: String,
    show: String,
    capture: String,
    fresh: String,
    card: String,
    #[serde(rename = "blankCard")]
    blank_card: String,
    screen: String,
    #[serde(rename = "screenCopy")]
    screen_copy: String,
    #[serde(rename = "screenCard")]
    screen_card: String,
    learning: String,
    /* "Triglosa öffnen": the home, at the menu's top. */
    learn: String,
    /* A line per language being learned, saying what is due today; greyed
    where nothing is. */
    reviews: Vec<ReviewLine>,
    settings: String,
    updates: String,
    help: String,
    restart: String,
    quit: String,
    /* The Mac's menu bar, in the same language. */
    #[serde(default)]
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    app: Option<AppMenuWords>,
}

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
struct AppMenuWords {
    about: String,
    settings: String,
    services: String,
    hide: String,
    hide_others: String,
    show_all: String,
    quit: String,
    edit: String,
    undo: String,
    redo: String,
    cut: String,
    copy: String,
    paste: String,
    select_all: String,
    window: String,
    minimize: String,
    zoom: String,
    close: String,
}

/* The Mac's menu bar while a window of the app is in front: Tauri's own is
English whatever the reader reads, and had no way to the settings
(author 2026-11-25). The app's menu with the settings under ⌘, and the
about page, the editing commands a field needs for ⌘C and ⌘V, the
window's. Its entries' ids are the menu bar symbol's, which handles them. */
#[cfg(target_os = "macos")]
fn apply_app_menu(app: &tauri::AppHandle, words: &AppMenuWords) -> Result<(), String> {
    use tauri::menu::Submenu;
    let fail = |error: tauri::Error| error.to_string();
    let line = || PredefinedMenuItem::separator(app).map_err(fail);
    let about = MenuItem::with_id(app, "help", &words.about, true, None::<&str>).map_err(fail)?;
    let settings =
        MenuItem::with_id(app, "settings", &words.settings, true, Some("Cmd+,")).map_err(fail)?;
    let services = PredefinedMenuItem::services(app, Some(&words.services)).map_err(fail)?;
    let hide = PredefinedMenuItem::hide(app, Some(&words.hide)).map_err(fail)?;
    let others = PredefinedMenuItem::hide_others(app, Some(&words.hide_others)).map_err(fail)?;
    let all = PredefinedMenuItem::show_all(app, Some(&words.show_all)).map_err(fail)?;
    let quit = PredefinedMenuItem::quit(app, Some(&words.quit)).map_err(fail)?;
    let own = Submenu::with_items(
        app,
        "Triglosa",
        true,
        &[
            &about,
            &line()?,
            &settings,
            &line()?,
            &services,
            &line()?,
            &hide,
            &others,
            &all,
            &line()?,
            &quit,
        ],
    )
    .map_err(fail)?;
    let edit = Submenu::with_items(
        app,
        &words.edit,
        true,
        &[
            &PredefinedMenuItem::undo(app, Some(&words.undo)).map_err(fail)?,
            &PredefinedMenuItem::redo(app, Some(&words.redo)).map_err(fail)?,
            &line()?,
            &PredefinedMenuItem::cut(app, Some(&words.cut)).map_err(fail)?,
            &PredefinedMenuItem::copy(app, Some(&words.copy)).map_err(fail)?,
            &PredefinedMenuItem::paste(app, Some(&words.paste)).map_err(fail)?,
            &PredefinedMenuItem::select_all(app, Some(&words.select_all)).map_err(fail)?,
        ],
    )
    .map_err(fail)?;
    let window = Submenu::with_items(
        app,
        &words.window,
        true,
        &[
            &PredefinedMenuItem::minimize(app, Some(&words.minimize)).map_err(fail)?,
            &PredefinedMenuItem::maximize(app, Some(&words.zoom)).map_err(fail)?,
            &line()?,
            &PredefinedMenuItem::close_window(app, Some(&words.close)).map_err(fail)?,
        ],
    )
    .map_err(fail)?;
    let bar = Menu::with_items(app, &[&own, &edit, &window]).map_err(fail)?;
    app.set_menu(bar).map(|_| ()).map_err(fail)
}

#[derive(serde::Deserialize)]
struct ReviewLine {
    code: String,
    label: String,
    /* What is due, written at the entry's right edge on the Mac (on
    Windows it follows a tab in the label). */
    #[serde(default)]
    badge: String,
}

#[tauri::command]
fn apply_tray(app: tauri::AppHandle, words: TrayWords, shortcuts: Shortcuts) -> Result<(), String> {
    /* The window is hidden as often as it is closed, so its settings have to
    be reachable from out here too — otherwise the only way to them is to
    bring back a window in order to leave it again. */
    if let Some(state) = app.try_state::<SettingsName>() {
        /* As a title, the way the page's windowTitle writes one: the menu
        entry is the bare word, the window it opens is not. */
        *state.0.lock().unwrap() = format!("Triglosa · {}", words.settings);
    }
    #[cfg(target_os = "macos")]
    if let Some(words) = words.app.as_ref() {
        apply_app_menu(&app, words)?;
    }
    let item = |id: &str, text: &str| {
        MenuItem::with_id(&app, id, text, true, None::<&str>).map_err(|error| error.to_string())
    };
    /* A heading over the translations and one over the cards. Built as
    plain greyed entries, which the Mac draws as section headings once the
    menu opens (overlay::finish_tray_menu). */
    let heading = |id: &str, text: &str| {
        MenuItem::with_id(&app, id, text, false, None::<&str>).map_err(|error| error.to_string())
    };
    let translating = heading("heading-translating", &words.translating)?;
    let cards_heading = heading("heading-cards", &words.cards)?;
    let learning_heading = heading("heading-learning", &words.learning)?;
    let open = item("show", &words.show)?;
    /* Each shortcut beside the entry that does what it does, so it is learned
    in passing. A combination the menu cannot write is left off rather than
    taking the whole menu with it. */
    /* A combination on a key with a character — ⌘Ü, ⌃⌥E — is written beside
    the entry by AppKit once the menu opens: muda reads only the keys of an
    American keyboard and drops anything else without a word. One on a named
    key (Space, F5) goes through muda, which knows those. */
    let mut later = Vec::new();
    let mut entry = |id: &str, text: &str, accelerator: Option<String>| {
        let accelerator = accelerator.filter(|value| !value.is_empty());
        if let Some(value) = accelerator.as_deref() {
            if overlay::is_character_combination(value) {
                later.push((text.to_string(), value.to_string()));
            } else if let Ok(entry) = MenuItem::with_id(&app, id, text, true, Some(value)) {
                return Ok(entry);
            }
        }
        item(id, text)
    };
    let selected = entry("capture", &words.capture, shortcuts.capture)?;
    let blank = entry("fresh", &words.fresh, shortcuts.fresh)?;
    let screen_entry = entry("screen", &words.screen, shortcuts.screen)?;
    let screen_copy = entry("screen-copy", &words.screen_copy, shortcuts.screen_copy)?;
    let card = entry("card", &words.card, shortcuts.card)?;
    let blank_card = item("blank-card", &words.blank_card)?;
    let screen_card = entry("screen-card", &words.screen_card, shortcuts.screen_card)?;
    let learn = item("learn", &words.learn)?;
    let reviews = words
        .reviews
        .iter()
        .map(|line| {
            MenuItem::with_id(
                &app,
                format!("review:{}", line.code),
                &line.label,
                /* Never greyed: with nothing ready, sentences can still be
                practised on the language's page (author 2026-12-01). */
                true,
                None::<&str>,
            )
            .map_err(|error| error.to_string())
        })
        .collect::<Result<Vec<_>, _>>()?;
    let badges = words
        .reviews
        .iter()
        .map(|line| (line.label.clone(), line.badge.clone()))
        .collect();
    overlay::finish_tray_menu(&words.show, later, badges);
    let configure = item("settings", &words.settings)?;
    let updates = item("updates", &words.updates)?;
    let help = item("help", &words.help)?;
    let again = item("restart", &words.restart)?;
    let leave = item("quit", &words.quit)?;
    let line = || PredefinedMenuItem::separator(&app).map_err(|error| error.to_string());
    let (home, second, cards, copying, learning, third) =
        (line()?, line()?, line()?, line()?, line()?, line()?);
    let menu = Menu::with_items(
        &app,
        /* The app's own window first, by its name; what is ready to learn
        at the end, before the settings (author 2026-11-25). */
        &[
            &learn,
            &home,
            &translating,
            &open,
            &selected,
            &screen_entry,
            &blank,
            &cards,
            &cards_heading,
            &card,
            &screen_card,
            &blank_card,
            &copying,
            &screen_copy,
            &learning,
            &learning_heading,
            &second,
            &configure,
            &updates,
            &help,
            &third,
            &again,
            &leave,
        ],
    )
    .map_err(|error| error.to_string())?;
    if update::in_store_package() {
        menu.remove(&updates).map_err(|error| error.to_string())?;
    }
    /* No language to learn, no heading over nothing: a reader who makes
    cards for Anki alone saw "Learning" stand empty (a test persona,
    2026-12-20). */
    if reviews.is_empty() {
        menu.remove(&learning).map_err(|error| error.to_string())?;
        menu.remove(&learning_heading)
            .map_err(|error| error.to_string())?;
    }
    /* The languages' lines under their heading, before the line that ends
    the part. */
    let after = menu
        .items()
        .map_err(|error| error.to_string())?
        .iter()
        .position(|entry| entry.id() == learning_heading.id())
        .unwrap_or(0);
    for (offset, line) in reviews.iter().enumerate() {
        menu.insert(line, after + 1 + offset)
            .map_err(|error| error.to_string())?;
    }

    if let Some(tray) = app.tray_by_id("main") {
        tray.set_menu(Some(menu))
            .map_err(|error| error.to_string())?;
        return Ok(());
    }
    let built = build_tray(app.clone(), menu);
    if built.is_ok() {
        mark_due(&app);
    }
    built
}

/* Whether the menu bar symbol is in sight: always on Windows, on the Mac
unless the reader keeps only the Dock's. */
fn visible_tray(app: &tauri::AppHandle) -> bool {
    app.try_state::<Presence>()
        .map(|presence| {
            cfg!(target_os = "windows") || presence.icon.lock().unwrap().as_str() != "dock"
        })
        .unwrap_or(true)
}

/* What is due today, as the reading window last worked it out: the number,
and whether the reader wants it beside the menu bar symbol. Kept, so that a
symbol built after the window said so still shows it. */
static DUE: Mutex<(u32, bool, String)> = Mutex::new((0, false, String::new()));

/* The reminder to learn beside the menu bar symbol: on the Mac the number
after the symbol, as other programs put theirs, or on the Dock's symbol where
the reader keeps that one only; on Windows, whose notification area writes
nothing beside a symbol, a dot in the app's colour on it and the number in
its name under the pointer. Nothing where nothing is due. */
#[tauri::command]
fn show_due(app: tauri::AppHandle, count: u32, shown: bool, name: String) {
    *DUE.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = (count, shown, name);
    mark_due(&app);
}

fn mark_due(app: &tauri::AppHandle) {
    let (count, shown, name) = DUE
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .clone();
    let showing = shown && count > 0;
    let Some(tray) = app.tray_by_id("main") else {
        return;
    };
    #[cfg(target_os = "macos")]
    {
        /* A thin space in front: the number stood too close to the symbol,
        and tray-icon leaves no other way to part them. */
        let title = showing.then(|| format!("\u{2009}{count}"));
        let _ = tray.set_title(title.as_deref());
        let dock_only = !visible_tray(app);
        /* The Dock's badge is the app's, whichever window is asked. */
        if let Some(window) = app.webview_windows().into_values().next() {
            let _ = window.set_badge_count((showing && dock_only).then_some(i64::from(count)));
        }
    }
    #[cfg(target_os = "windows")]
    {
        let plain = tauri::include_image!("icons/tray-windows.png");
        let icon = if showing {
            tauri::image::Image::new_owned(
                with_dot(plain.rgba(), plain.width(), plain.height()),
                plain.width(),
                plain.height(),
            )
        } else {
            plain
        };
        let _ = tray.set_icon(Some(icon));
        let _ = tray.set_tooltip(Some(if showing && !name.is_empty() {
            format!("Triglosa · {name}")
        } else {
            "Triglosa".to_string()
        }));
    }
    let _ = (&tray, &name, showing);
}

/* The symbol with a dot in the app's colour at its top right corner, a
third of its width across, its edge smoothed over a pixel. */
#[cfg_attr(not(any(target_os = "windows", test)), allow(dead_code))]
fn with_dot(rgba: &[u8], width: u32, height: u32) -> Vec<u8> {
    const BRAND: [f32; 3] = [0x18 as f32, 0xda as f32, 0xf1 as f32];
    let mut out = rgba.to_vec();
    let radius = width.min(height) as f32 / 6.0;
    let (cx, cy) = (width as f32 - radius, radius);
    for y in 0..height {
        for x in 0..width {
            let distance = ((x as f32 + 0.5 - cx).powi(2) + (y as f32 + 0.5 - cy).powi(2)).sqrt();
            let cover = (radius + 0.5 - distance).clamp(0.0, 1.0);
            if cover <= 0.0 {
                continue;
            }
            let at = ((y * width + x) * 4) as usize;
            if at + 3 >= out.len() {
                continue;
            }
            let under = out[at + 3] as f32 / 255.0;
            let alpha = cover + under * (1.0 - cover);
            for channel in 0..3 {
                let mixed =
                    BRAND[channel] * cover + out[at + channel] as f32 * under * (1.0 - cover);
                out[at + channel] =
                    (mixed / alpha.max(f32::EPSILON)).round().clamp(0.0, 255.0) as u8;
            }
            out[at + 3] = (alpha * 255.0).round() as u8;
        }
    }
    out
}

/* The menu bar symbol, built the first time the menu is. */
fn build_tray(app: tauri::AppHandle, menu: Menu<tauri::Wry>) -> Result<(), String> {
    let visible = visible_tray(&app);
    let builder = TrayIconBuilder::with_id("main");
    /* A template of its own: the app icon is a coloured square, and a
    template is drawn from its alpha alone, so it came out as a filled
    block. Decoded at compile time, so no image feature is needed. */
    #[cfg(not(target_os = "windows"))]
    let builder = builder
        .icon(tauri::include_image!("icons/tray.png"))
        .icon_as_template(true);
    /* Windows draws no templates: a black symbol would vanish on a dark
    taskbar, and the notification area is full of coloured ones anyway. A
    left click shows the window and a right click opens the menu, which is
    what every symbol there does. */
    #[cfg(target_os = "windows")]
    let builder = builder
        /* Cut to the square: Apple's grid leaves a margin that made it
        smaller than its neighbours here. */
        .icon(tauri::include_image!("icons/tray-windows.png"))
        /* The name under the pointer, as every other symbol there has. */
        .tooltip("Triglosa")
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            if let tauri::tray::TrayIconEvent::Click {
                button: tauri::tray::MouseButton::Left,
                button_state: tauri::tray::MouseButtonState::Up,
                ..
            } = event
            {
                ask_to_show(tray.app_handle(), false);
            }
        });
    builder
        .menu(&menu)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => ask_to_show(app, false),
            "capture" => capture_and_show(app, true),
            "screen" => screen::start(app, true, screen::Purpose::Read),
            "screen-copy" => screen::start(app, true, screen::Purpose::Copy),
            "screen-card" => screen::start(app, true, screen::Purpose::Card),
            "fresh" => ask_to_show(app, true),
            "card" => capture_for_card(app, true),
            "blank-card" => ask_for_blank_card(app),
            id if id == "learn" || id.starts_with("review:") => {
                /* After the menu has closed, as the settings below. A
                language's line is the vocabulary window asked for that
                language's page. */
                let asked = id
                    .strip_prefix("review:")
                    .map(|code| format!("{REVIEW_ASKED}:{code}"));
                open_ordinary(app, Ordinary::Home(asked));
            }
            "settings" | "updates" | "help" => {
                /* After the menu has closed: while it is still tracking, the
                app is not made active and the window lands behind the
                program in front. */
                let page = matches!(event.id.as_ref(), "updates" | "help").then_some("about");
                open_ordinary(app, Ordinary::Settings(page.map(str::to_string)));
            }
            /* Started again in the background, as at login: a restart is not
            asking for a window (author 2026-11-24). */
            "restart" => {
                RESTART_QUIETLY.store(true, Ordering::SeqCst);
                app.exit(0);
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .build(&app)
        .and_then(|tray| tray.set_visible(visible))
        .map_err(|error| error.to_string())
}

pub fn run() {
    capture::answer_probe_and_exit();
    let builder = tauri::Builder::default();
    /* First, so that a second copy goes before it has built anything: it
    hands over, and the running app shows its window the way the menu's
    entry does. */
    #[cfg(target_os = "windows")]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
        /* A second copy started the way the system starts one at login asks
        for no window, as a restart does not either; one started by an
        address hands its text over. */
        if let Some(address) = address_among(&args) {
            take_address(app, address);
        } else if !args.iter().any(|arg| arg == login::QUIET) {
            open_home_later(app, None);
        }
    }));
    /* The reading window as a panel: overlay::as_panel. */
    #[cfg(target_os = "macos")]
    let builder = builder.plugin(tauri_nspanel::init());
    builder
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(Helper::default())
        .manage(SettingsName::default())
        .manage(LearnAsked::default())
        .manage(PendingCard::default())
        .manage(Presence::default())
        .manage(ReadingHeight::default())
        .manage(ShownAt::default())
        .invoke_handler(tauri::generate_handler![
            start_translation_helper,
            apply_presence,
            settings::read_settings,
            settings::write_settings,
            settings::read_state,
            journal::note_journal,
            settings::write_state,
            keychain::read_api_key,
            keychain::write_api_key,
            prepare_languages,
            open_language_settings,
            anki_request,
            model::model_request,
            copy_text,
            trace,
            screen::screen_permitted,
            screen::request_screen_permission,
            screen::open_screen_settings,
            screen::screen_picture,
            screen::screen_ready,
            screen::screen_chosen,
            screen::screen_cancel,
            screen::screen_file,
            screen::screen_image,
            screen::screen_text,
            align::aligner_ready,
            align::align_words,
            identify::identifier_ready,
            identify::identify_language,
            spelling::check_spelling,
            #[cfg(target_os = "macos")]
            crate::dictionary::dictionary_has,
            #[cfg(target_os = "macos")]
            crate::dictionary::dictionary_show,
            #[cfg(target_os = "macos")]
            crate::dictionary::dictionary_settings,
            update::from_store,
            update::install_update,
            diagnostics::note_fault,
            diagnostics::system_report,
            launch_anki,
            preferred_search_report,
            system_languages_report,
            insert_text,
            accessibility_access,
            request_accessibility,
            open_accessibility_settings,
            show_main_window,
            hand_over,
            taken_over,
            fit_reading_window,
            unveil_main_window,
            hide_main_window,
            set_shortcut,
            take_handed,
            light_up,
            set_direct_selection,
            open_settings_window,
            close_settings_window,
            open_learn_window,
            close_learn_window,
            take_learn_word,
            crate::kept::kept_answer,
            crate::kept::keep_answer,
            crate::kept::kept_stories,
            crate::kept::keep_story,
            settings::export_file,
            settings::import_file,
            crate::sync::sync_list,
            crate::sync::sync_write,
            crate::sync::sync_remove,
            crate::sync::sync_held,
            crate::sync::sync_icloud_folder,
            crate::sync::sync_choose_folder,
            home_action,
            login::start_at_login,
            login::set_start_at_login,
            show_note,
            show_due,
            open_card_window,
            close_card_window,
            show_card_window,
            take_card,
            update_card,
            key_labels,
            taken_shortcuts,
            apply_tray
        ])
        .setup(|app| {
            if let Ok(folder) = app.path().app_log_dir() {
                journal::open(folder);
            }
            journal::note(&format!(
                "started {} on {} {}",
                app.package_info().version,
                std::env::consts::OS,
                std::env::consts::ARCH
            ));
            capture::note_clipboard();
            capture::watch_front();
            start_helper(app.handle());
            /* No dock icon: the menu bar symbol is already the anchor, and an
            app that is not in the dock activates without carrying a Space
            of its own along with it — unless it was opened by hand, when
            the home is coming and the app stays ordinary (ORDINARY_COMING). */
            let at_login = login::started_at_login();
            login::stay_out_of_reopening();
            if !at_login {
                ORDINARY_COMING.store(true, Ordering::SeqCst);
                REGULAR.store(true, Ordering::SeqCst);
            }
            #[cfg(target_os = "macos")]
            if at_login {
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
            }
            /* Unless the reader asked for a Dock icon, which is known before
            any window is shown. */
            if let Some(contents) = crate::settings::settings_file(app.handle())
                .ok()
                .filter(|path| path.exists())
                .and_then(|path| crate::settings::read_text(&path).ok())
            {
                let (pinned, icon) = presence_from(&contents);
                apply_presence_to(app.handle(), pinned, &icon);
                /* Before the first shortcut can be pressed, which may come
                before the page has said anything. */
                capture::use_permission(direct_from(&contents));
            }
            /* Closing the window hides it. The shortcut goes on working, and
            the menu bar symbol is the way back — see apply_tray, which the
            window builds as soon as it knows which language to name it
            in. */
            if let Some(window) = app.get_webview_window(&reading_label()) {
                prepare_reading_window(&window);
            }
            /* Started by an address, on Windows: it is an argument. */
            #[cfg(target_os = "windows")]
            if let Some(address) = address_among(&std::env::args().collect::<Vec<_>>()) {
                take_address(app.handle(), address);
            }
            /* Opened by hand, the home; started at login, nothing. */
            if at_login {
                journal::note("started at login");
            } else {
                open_home_at_start(app.handle());
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("the app could not be built")
        .run(|app, event| match event {
            /* A click on the Dock icon, where there is one. */
            #[cfg(target_os = "macos")]
            RunEvent::Reopen { .. } => match WAITING.lock().unwrap().take() {
                Some(which) => build_ordinary(app, which),
                None => open_home_later(app, None),
            },
            /* An address of the app's own another program opened. */
            #[cfg(target_os = "macos")]
            RunEvent::Opened { urls } => {
                for url in urls {
                    take_address(app, url.as_str());
                }
            }
            RunEvent::ExitRequested { .. } => leave(app),
            /* After the single instance has let go (Windows), so that the
            new copy does not hand over to this one. */
            RunEvent::Exit => {
                leave(app);
                if RESTART_QUIETLY.load(Ordering::SeqCst) {
                    if let Ok(exe) = std::env::current_exe() {
                        let _ = std::process::Command::new(exe).arg(login::QUIET).spawn();
                    }
                }
            }
            _ => {}
        });
}

#[cfg(test)]
mod tests {
    use super::{selection_from_address, HANDED_MAX};

    #[test]
    fn an_address_brings_its_text_as_a_selection_with_nowhere_to_write_back() {
        let (selection, caller) = selection_from_address(
            "triglosa://read?text=%20Hola%20mundo%20&source=netflix%3Cb%3E&context=Dijo%3A%20%C2%A1Hola%20mundo!",
        )
        .unwrap();
        assert_eq!(selection.text, "Hola mundo");
        assert_eq!(selection.source, 0);
        assert_eq!(selection.route, "address");
        assert_eq!(caller, "netflixb");
        let around = selection.context.unwrap();
        assert_eq!(around.text, "Dijo: ¡Hola mundo!");
        assert_eq!(around.at, 7, "counted in UTF-16 units");
        assert!(!around.cut);
    }

    #[test]
    fn an_address_that_keeps_coming_is_heard_once() {
        use std::time::{Duration, Instant};
        let last = std::sync::Mutex::new(None);
        let start = Instant::now();
        assert!(!super::too_soon(&last, start));
        assert!(super::too_soon(&last, start + Duration::from_millis(1500)));
        assert!(
            super::too_soon(&last, start + Duration::from_millis(3000)),
            "counted from the last one, not heard either"
        );
        assert!(!super::too_soon(&last, start + Duration::from_millis(5500)));
    }

    #[test]
    fn an_address_is_found_among_a_programs_arguments() {
        let args = ["C:\\Triglosa\\Triglosa.exe", "triglosa://read?text=Hola"];
        assert_eq!(
            super::address_among(&args),
            Some("triglosa://read?text=Hola")
        );
        assert_eq!(super::address_among(&["Triglosa.exe", "--quiet"]), None);
    }

    #[test]
    fn an_address_without_a_text_or_of_another_kind_brings_nothing() {
        assert!(selection_from_address("triglosa://read?text=%20%0A").is_err());
        assert!(selection_from_address("triglosa://read").is_err());
        assert!(selection_from_address("triglosa://card?text=Hola").is_err());
        assert!(selection_from_address("https://read?text=Hola").is_err());
        assert!(selection_from_address("not an address").is_err());
    }

    #[test]
    fn a_long_text_is_cut_and_a_context_without_it_is_left_out() {
        let long = "a".repeat(HANDED_MAX + 10);
        let (selection, _) =
            selection_from_address(&format!("triglosa://read?text={long}&context=xyz")).unwrap();
        assert_eq!(selection.text.chars().count(), HANDED_MAX);
        assert!(selection.context.is_none());
        let (plus, _) = selection_from_address("triglosa://read?text=a+b").unwrap();
        assert_eq!(plus.text, "a b", "a plus is a space, as forms write it");
    }

    #[test]
    fn a_blank_card_or_one_with_only_its_word_has_a_kind_its_height_is_kept_by() {
        assert_eq!(
            super::card_kind(r#"{"term":"","meaning":""}"#),
            Some("blank")
        );
        assert_eq!(super::card_kind(r#"{"id":"x"}"#), Some("blank"));
        assert_eq!(
            super::card_kind(r#"{"term":"la casa","meaning":" "}"#),
            Some("term")
        );
        assert_eq!(
            super::card_kind(r#"{"term":"la casa","meaning":"das Haus"}"#),
            None
        );
        assert_eq!(
            super::card_kind(r#"{"term":"casa","context":{"sentence":"Mi casa."}}"#),
            None
        );
        assert_eq!(super::card_kind("not a card"), None);
    }

    #[test]
    fn a_dot_in_the_apps_colour_sits_in_the_symbols_top_right_corner() {
        let (width, height) = (32u32, 32u32);
        let clear = vec![0u8; (width * height * 4) as usize];
        let dotted = super::with_dot(&clear, width, height);
        let at = |x: u32, y: u32| {
            let index = ((y * width + x) * 4) as usize;
            dotted[index..index + 4].to_vec()
        };
        /* Its middle is the app's colour, whole; the far corner untouched. */
        assert_eq!(at(26, 5), vec![0x18, 0xda, 0xf1, 255]);
        assert_eq!(at(2, 30), vec![0, 0, 0, 0]);
        /* Over the symbol it covers it; beside it the symbol stays. */
        let black = [0u8, 0, 0, 255].repeat((width * height) as usize);
        let over = super::with_dot(&black, width, height);
        assert_eq!(
            &over[((5 * width + 26) * 4) as usize..][..4],
            &[0x18, 0xda, 0xf1, 255]
        );
        assert_eq!(
            &over[((30 * width + 2) * 4) as usize..][..4],
            &[0, 0, 0, 255]
        );
    }

    #[test]
    fn a_late_answer_only_replaces_its_own_card() {
        use super::same_card;
        assert!(same_card(
            Some(r#"{"id":"a","term":"x"}"#),
            r#"{"id":"a","term":"y"}"#
        ));
        assert!(!same_card(Some(r#"{"id":"b"}"#), r#"{"id":"a"}"#));
        assert!(!same_card(Some(r#"{"term":"x"}"#), r#"{"term":"x"}"#));
        assert!(!same_card(None, r#"{"id":"a"}"#));
    }

    #[test]
    fn the_reading_window_fits_its_page_on_the_screen() {
        use super::fitted_height;
        /* Down to a short reading, up to a long one, and no further than the
        screen's free part. */
        assert_eq!(
            fitted_height(300.0, 770.0, 900.0, 188.0, false),
            Some(300.0)
        );
        assert_eq!(
            fitted_height(1200.0, 300.0, 900.0, 188.0, false),
            Some(900.0)
        );
        assert_eq!(fitted_height(90.0, 300.0, 900.0, 188.0, false), Some(188.0));
        /* Noise, and a reading still arriving, leave it alone. */
        assert_eq!(fitted_height(301.5, 300.0, 900.0, 188.0, false), None);
        assert_eq!(fitted_height(250.0, 300.0, 900.0, 188.0, true), None);
        assert_eq!(fitted_height(350.0, 300.0, 900.0, 188.0, true), Some(350.0));
    }

    #[test]
    fn pinned_windows_stay_above_but_the_home_and_the_settings_do_not() {
        use super::stays_above;
        assert!(stays_above("main", true));
        assert!(stays_above("card-1", true));
        assert!(!stays_above("settings", true));
        assert!(!stays_above(super::HOME, true));
        assert!(!stays_above("main", false));
    }

    #[test]
    fn the_dock_shows_the_app_while_an_ordinary_window_is_open() {
        use super::in_dock;
        assert!(!in_dock("menubar", false));
        assert!(in_dock("menubar", true));
        assert!(in_dock("dock", false));
        assert!(in_dock("both", false));
    }

    #[test]
    fn presence_is_read_from_the_settings_with_its_defaults() {
        use super::presence_from;
        assert_eq!(presence_from(""), (false, "menubar".to_string()));
        /* The switch for using the permission: only an explicit no is no. */
        assert!(super::direct_from(""));
        assert!(super::direct_from(r#"{"directSelection":true}"#));
        assert!(super::direct_from(r#"{"directSelection":"no"}"#));
        assert!(!super::direct_from(r#"{"directSelection":false}"#));
        assert_eq!(
            presence_from(r#"{"pinned":true,"appIcon":"both"}"#),
            (true, "both".to_string())
        );
        assert_eq!(
            presence_from(r#"{"closeOnBlur":false,"appIcon":"both"}"#),
            (true, "both".to_string())
        );
        assert_eq!(
            presence_from(r#"{"closeOnBlur":false,"pinned":false}"#),
            (false, "menubar".to_string())
        );
        assert_eq!(
            presence_from(r#"{"closeOnBlur":"no","appIcon":"taskbar"}"#),
            (false, "menubar".to_string())
        );
    }

    /* The Windows place is kept in physical pixels, on the one desktop all
    screens share: a corner is on a screen where it lies in that screen's
    rectangle whatever scale the screen has. A file written before (and the
    Mac's) has no such corner and still reads back. */
    #[test]
    fn a_corner_is_on_a_screen_by_physical_pixels() {
        use super::on_one_of;
        /* A main screen at 100% and one at 150% on its right, and one above. */
        let screens = [
            (0, 0, 1920, 1080),
            (1920, 0, 2880, 1620),
            (0, -1080, 1920, 1080),
        ];
        assert!(on_one_of(&screens, 100, 100));
        assert!(on_one_of(&screens, 1920, 0));
        assert!(on_one_of(&screens, 4799, 1619));
        assert!(on_one_of(&screens, 10, -5));
        assert!(!on_one_of(&screens, 4800, 100));
        assert!(!on_one_of(&screens, 3000, 1700));
        assert!(!on_one_of(&[], 0, 0));
        let old: super::WindowPlace =
            serde_json::from_str(r#"{"width":520,"height":700,"x":10.0,"y":20.0}"#).unwrap();
        assert_eq!((old.physical_x, old.physical_y), (None, None));
        let kept: super::WindowPlace = serde_json::from_str(
            &serde_json::to_string(&super::WindowPlace {
                physical_x: Some(-300),
                physical_y: Some(40),
                ..old
            })
            .unwrap(),
        )
        .unwrap();
        assert_eq!((kept.physical_x, kept.physical_y), (Some(-300), Some(40)));
    }

    /* The small note stands across the middle of the free part of the
    screen the pointer is on, measured in that screen's own pixels: on a
    screen at 150% its width is 570 pixels, not 380. */
    #[test]
    fn the_note_is_centred_in_the_pixels_of_its_own_screen() {
        use super::note_corner;
        assert_eq!(note_corner((0, 0, 1920, 1040), 1.0), (770, 44));
        assert_eq!(note_corner((1920, 0, 2880, 1560), 1.5), (1920 + 1155, 66));
        assert_eq!(
            note_corner((-1920, 40, 1920, 1000), 1.0),
            (-1920 + 770, 40 + 44)
        );
    }

    /* A window left with its bottom edge under the Dock comes back above it,
    and one taller than the screen's free part is made to fit it. */
    #[test]
    fn a_window_is_pushed_out_from_under_the_dock() {
        use super::fit_within;
        /* 1512 × 982 points: menu bar 33 at the top, Dock 73 at the bottom. */
        let area = (0, 33, 1512, 876);
        assert_eq!(
            fit_within((209, 89), (520, 714), area),
            ((209, 89), (520, 714))
        );
        assert_eq!(
            fit_within((209, 300), (520, 714), area),
            ((209, 195), (520, 714))
        );
        assert_eq!(
            fit_within((209, 10), (520, 714), area),
            ((209, 33), (520, 714))
        );
        assert_eq!(
            fit_within((1200, 89), (520, 714), area),
            ((992, 89), (520, 714))
        );
        assert_eq!(
            fit_within((209, 200), (520, 950), area),
            ((209, 33), (520, 876))
        );
    }

    /* Starting the app is not asking for the window. It waits for the
    shortcut, the menu bar symbol or the Dock, and until then only the
    symbol is there — a window that put itself in front of whatever the
    reader was doing would be in the way, and the app is started once and
    left running. Set in the window's configuration, because a window
    shown and hidden again flashes. */
    #[test]
    fn the_reading_window_starts_hidden() {
        let config = std::fs::read_to_string("tauri.conf.json").expect("tauri.conf.json");
        let parsed: serde_json::Value = serde_json::from_str(&config).expect("valid json");
        assert_eq!(
            parsed["app"]["windows"][0]["visible"],
            serde_json::json!(false)
        );
    }

    /* The one thing about the shortcut that can fail silently. The default is
    written by hand in JavaScript, in the spelling the recorder produces —
    and a spelling this side cannot parse would be a shortcut that never
    registers, with nothing to see anywhere. The two files have to agree,
    and this is where that is checked. */
    #[test]
    fn the_preset_combination_is_one_the_shell_can_read() {
        use std::str::FromStr;
        use tauri_plugin_global_shortcut::Shortcut;

        let preset = std::fs::read_to_string("../src/hotkey.js").expect("hotkey.js");
        let written = |name: &str| {
            let line = preset
                .lines()
                .find(|line| line.starts_with(&format!("export const {name} =")))
                .expect("a default is written down");
            line.split("accelerator: \"")
                .nth(1)
                .and_then(|rest| rest.split('"').next())
                .expect("with an accelerator in it")
                .to_string()
        };

        /* One per system, the same keys: T, which AltGr types nothing with. */
        for (name, expected) in [
            ("DEFAULT_HOTKEY", "Control+Alt+KeyT"),
            ("WINDOWS_HOTKEY", "Control+Alt+KeyT"),
        ] {
            let accelerator = written(name);
            assert_eq!(accelerator, expected);
            assert!(
                Shortcut::from_str(&accelerator).is_ok(),
                "{accelerator} is not a combination this shell can register",
            );
        }
    }
}
