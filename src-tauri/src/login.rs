/* Starting with the computer, and telling such a start from one by hand.

Opened by hand — Finder, the Dock, the Start menu — the app shows its home,
the vocabulary, as every program shows a window when it is opened. Started
by the system as the reader logs in it shows nothing: the reader did not ask
for a window then. Two ways tell a start at login:

  `--quiet`     what the app's own entry for starting at login passes: a
                LaunchAgent in ~/Library/LaunchAgents on the Mac, a value
                under the Run key on Windows.
  the Mac's     an app the reader added to the login items in the system's
  login items   settings is opened with an Apple event that says so — the
                one asked while the app finishes launching.

The Store copy on Windows is a packaged program: a Run key written from
inside it is virtualized and counts for nothing, and a package starts with
the computer only through a startup task declared in its manifest
(`TriglosaStartup`, scripts/windows/store-package.ps1). The same switch turns
that task on and off through the package's own API, and the system tells a
start by it from one by hand by its kind of activation — a task cannot pass
`--quiet`. The task is declared turned off: the reader turns it on. Turned off
by the reader in Windows' own settings (Apps, Startup) it cannot be turned on
from here, and the switch says it did not work. */

pub const QUIET: &str = "--quiet";

/* Whether this start was the system's, at login. Read once, while the app
is finishing its launch: the Apple event is the one being answered then. */
pub fn started_at_login() -> bool {
    std::env::args().any(|arg| arg == QUIET) || platform::opened_as_login_item()
}

/* Out of the system's own reopening at login. A Mac that reopens the
programs open at shutdown — on by default — started the app before its
own entry could, with no `--quiet`, so the home showed at every login, and
the entry's start then found the app running. Whether the app starts with
the computer is the switch's alone. Asked at every launch: it holds for
the running app only. Windows reopens no program that did not register
for it, and this one does not. */
pub fn stay_out_of_reopening() {
    platform::stay_out_of_reopening();
}

#[tauri::command]
pub fn start_at_login() -> bool {
    platform::registered()
}

#[tauri::command]
pub fn set_start_at_login(on: bool) -> Result<(), String> {
    if on {
        platform::register()
    } else {
        platform::unregister()
    }
}

#[cfg(target_os = "macos")]
mod platform {
    use std::ffi::{c_void, CString};
    use std::os::raw::c_char;
    use std::path::PathBuf;

    extern "C" {
        fn objc_getClass(name: *const c_char) -> *mut c_void;
        fn sel_registerName(name: *const c_char) -> *const c_void;
        fn objc_msgSend();
    }

    fn selector(name: &str) -> *const c_void {
        let name = CString::new(name).expect("a selector with no zero byte in it");
        unsafe { sel_registerName(name.as_ptr()) }
    }

    /* Four-letter codes of the Apple event that opens an app. */
    const OPEN_APPLICATION: u32 = u32::from_be_bytes(*b"oapp");
    const PROPERTY_DATA: u32 = u32::from_be_bytes(*b"prdt");
    const LAUNCHED_AS_LOGIN_ITEM: u32 = u32::from_be_bytes(*b"lgit");

    pub fn stay_out_of_reopening() {
        let send = objc_msgSend as *const ();
        let object: extern "C" fn(*const c_void, *const c_void) -> *const c_void =
            unsafe { std::mem::transmute(send) };
        let name = CString::new("NSApplication").expect("no zero byte");
        let class = unsafe { objc_getClass(name.as_ptr()) };
        if class.is_null() {
            return;
        }
        let app = object(class, selector("sharedApplication"));
        if !app.is_null() {
            object(app, selector("disableRelaunchOnLogin"));
        }
    }

    pub fn opened_as_login_item() -> bool {
        let send = objc_msgSend as *const ();
        let object: extern "C" fn(*const c_void, *const c_void) -> *const c_void =
            unsafe { std::mem::transmute(send) };
        let code: extern "C" fn(*const c_void, *const c_void) -> u32 =
            unsafe { std::mem::transmute(send) };
        let keyed: extern "C" fn(*const c_void, *const c_void, u32) -> *const c_void =
            unsafe { std::mem::transmute(send) };
        let name = CString::new("NSAppleEventManager").expect("no zero byte");
        let class = unsafe { objc_getClass(name.as_ptr()) };
        if class.is_null() {
            return false;
        }
        let manager = object(class, selector("sharedAppleEventManager"));
        if manager.is_null() {
            return false;
        }
        let event = object(manager, selector("currentAppleEvent"));
        if event.is_null() || code(event, selector("eventID")) != OPEN_APPLICATION {
            return false;
        }
        let property = keyed(event, selector("paramDescriptorForKeyword:"), PROPERTY_DATA);
        !property.is_null() && code(property, selector("enumCodeValue")) == LAUNCHED_AS_LOGIN_ITEM
    }

    const LABEL: &str = "de.mdd335.triglosa.login";

    fn agent() -> Option<PathBuf> {
        let home = std::env::var_os("HOME")?;
        Some(
            PathBuf::from(home)
                .join("Library/LaunchAgents")
                .join(format!("{LABEL}.plist")),
        )
    }

    /* The bundle the running program belongs to: …/Triglosa.app. */
    fn bundle() -> Option<PathBuf> {
        let exe = std::env::current_exe().ok()?;
        exe.ancestors()
            .find(|path| path.extension().is_some_and(|ext| ext == "app"))
            .map(PathBuf::from)
    }

    fn escaped(text: &str) -> String {
        text.replace('&', "&amp;")
            .replace('<', "&lt;")
            .replace('>', "&gt;")
    }

    pub fn registered() -> bool {
        agent().is_some_and(|path| path.exists())
    }

    /* Opened through `open`, as Finder opens it, so that the system starts
    the app it knows and its permissions belong to; named by its identifier
    so that the system's list of login items shows Triglosa, not `open`. */
    pub fn register() -> Result<(), String> {
        let path = agent().ok_or("no home folder")?;
        let bundle = bundle().ok_or("not inside an app")?;
        let plist = format!(
            r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>{LABEL}</string>
  <key>AssociatedBundleIdentifiers</key>
  <string>de.mdd335.triglosa</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/bin/open</string>
    <string>-a</string>
    <string>{}</string>
    <string>--args</string>
    <string>{}</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
</dict>
</plist>
"#,
            escaped(&bundle.to_string_lossy()),
            super::QUIET
        );
        if let Some(folder) = path.parent() {
            std::fs::create_dir_all(folder).map_err(|error| error.to_string())?;
        }
        std::fs::write(&path, plist).map_err(|error| error.to_string())
    }

    pub fn unregister() -> Result<(), String> {
        match agent() {
            Some(path) if path.exists() => {
                std::fs::remove_file(path).map_err(|error| error.to_string())
            }
            _ => Ok(()),
        }
    }
}

#[cfg(target_os = "windows")]
mod platform {
    use std::os::windows::process::CommandExt;
    use std::process::Command;
    use windows::core::HSTRING;
    use windows::ApplicationModel::Activation::ActivationKind;
    use windows::ApplicationModel::{AppInstance, StartupTask, StartupTaskState};

    const RUN: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
    const NAME: &str = "Triglosa";
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    /* The task's id in the package's manifest. */
    const TASK: &str = "TriglosaStartup";

    fn packaged() -> bool {
        crate::update::in_store_package()
    }

    /* The calls to the package's task wait for answers that come from
    elsewhere; they are made on a thread of their own, never on the one the
    window's messages run on. */
    fn apart<T: Send + 'static>(
        work: impl FnOnce() -> windows::core::Result<T> + Send + 'static,
    ) -> Result<T, String> {
        std::thread::spawn(work)
            .join()
            .map_err(|_| "the startup task could not be asked".to_string())?
            .map_err(|error| error.to_string())
    }

    fn task() -> windows::core::Result<StartupTask> {
        StartupTask::GetAsync(&HSTRING::from(TASK))?.join()
    }

    fn on(state: StartupTaskState) -> bool {
        state == StartupTaskState::Enabled || state == StartupTaskState::EnabledByPolicy
    }

    pub fn stay_out_of_reopening() {}

    /* A package's start by its startup task. */
    pub fn opened_as_login_item() -> bool {
        packaged()
            && AppInstance::GetActivatedEventArgs()
                .and_then(|arguments| arguments.Kind())
                .is_ok_and(|kind| kind == ActivationKind::StartupTask)
    }

    fn reg(args: &[&str]) -> Result<bool, String> {
        Command::new("reg")
            .args(args)
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map(|output| output.status.success())
            .map_err(|error| error.to_string())
    }

    pub fn registered() -> bool {
        if packaged() {
            return apart(|| Ok(on(task()?.State()?))).unwrap_or(false);
        }
        reg(&["query", RUN, "/v", NAME]).unwrap_or(false)
    }

    pub fn register() -> Result<(), String> {
        if packaged() {
            let state = apart(|| {
                let task = task()?;
                match task.State()? {
                    state if on(state) => Ok(state),
                    _ => task.RequestEnableAsync()?.join(),
                }
            })?;
            return if on(state) {
                Ok(())
            } else {
                Err(format!("the startup task stayed off (state {})", state.0))
            };
        }
        let exe = std::env::current_exe().map_err(|error| error.to_string())?;
        let command = format!("\"{}\" {}", exe.display(), super::QUIET);
        match reg(&["add", RUN, "/v", NAME, "/t", "REG_SZ", "/d", &command, "/f"])? {
            true => Ok(()),
            false => Err("the Run key was not written".into()),
        }
    }

    pub fn unregister() -> Result<(), String> {
        if packaged() {
            return apart(|| task()?.Disable());
        }
        if registered() {
            reg(&["delete", RUN, "/v", NAME, "/f"])?;
        }
        Ok(())
    }
}

#[cfg(not(any(target_os = "macos", target_os = "windows")))]
mod platform {
    pub fn stay_out_of_reopening() {}
    pub fn opened_as_login_item() -> bool {
        false
    }
    pub fn registered() -> bool {
        false
    }
    pub fn register() -> Result<(), String> {
        Err("not on this system".into())
    }
    pub fn unregister() -> Result<(), String> {
        Ok(())
    }
}
