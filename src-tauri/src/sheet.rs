/* The iPhone's translation sheet (src-tauri/ios/Sheet): the app's own page
in the sheet another app's Translate opens, once Triglosa is the phone's
translation app. It runs no Tauri. Its Swift hands the page's questions here,
and they are answered by the same code as the app's commands, in the same
shapes: the settings and the word memory in the folder the two share, the
key in the shared keychain, the AI model, the word aligner, the language
identifier and the spelling checker. What only the sheet can do — Apple's
translation, copying, putting a translation back — its Swift answers
itself. */

use std::ffi::{c_char, c_void, CStr, CString};
use std::path::PathBuf;
use std::sync::OnceLock;

use serde_json::Value;

use crate::{align, identify, keychain, model, settings, spelling};

/* The sheet's own bundle, where the aligner's and the identifier's files
lie. */
static RESOURCES: OnceLock<PathBuf> = OnceLock::new();

type Done = extern "C" fn(*mut c_void, i32, *const c_char);

fn text_of(pointer: *const c_char) -> String {
    if pointer.is_null() {
        return String::new();
    }
    unsafe { CStr::from_ptr(pointer) }
        .to_string_lossy()
        .into_owned()
}

#[no_mangle]
pub extern "C" fn triglosa_sheet_start(resources: *const c_char) {
    let _ = RESOURCES.set(PathBuf::from(text_of(resources)));
}

/* One question: `done` is called once, on a worker thread, with 1 and the
answer as JSON, or 0 and what went wrong — as a command's promise resolves
or rejects. */
#[no_mangle]
pub extern "C" fn triglosa_sheet_ask(
    command: *const c_char,
    args: *const c_char,
    context: *mut c_void,
    done: Done,
) {
    let command = text_of(command);
    let args = serde_json::from_str(&text_of(args)).unwrap_or(Value::Null);
    let context = context as usize;
    tauri::async_runtime::spawn(async move {
        let (ok, said) = match answer(&command, args).await {
            Ok(value) => (1, value.to_string()),
            Err(error) => (0, error),
        };
        let said = CString::new(said.replace('\0', "")).unwrap_or_default();
        done(context as *mut c_void, ok, said.as_ptr());
    });
}

/* The memory the system lets an extension have is small — about 230 MB
on an iPhone 15, less on phones with less of it — and one that goes past
it is ended, the sheet with it. The aligner adds about 95 MB at its peak
as it loads (the sheet holds 37 MB before it, 132 MB at most after;
measured in the simulator, 2026-12-13), so it is loaded only where that
and a third more is left; otherwise the sheet works without it, as where
its files are missing: no marks in the translations, no word to tap. Once
loaded it is held, and asked again. The simulator sets no limit and
answers 0. */
const ALIGNER_NEEDS: usize = 128 << 20;

fn room() -> bool {
    extern "C" {
        fn os_proc_available_memory() -> usize;
    }
    if align::loaded() {
        return true;
    }
    let free = unsafe { os_proc_available_memory() };
    free == 0 || free >= ALIGNER_NEEDS
}

fn shared() -> Result<PathBuf, String> {
    let folder = crate::mobile::shared_folder().ok_or("no shared folder")?;
    std::fs::create_dir_all(&folder).map_err(|error| error.to_string())?;
    Ok(folder)
}

fn json<T: serde::Serialize>(value: T) -> Result<Value, String> {
    serde_json::to_value(value).map_err(|error| error.to_string())
}

fn taken<T: serde::de::DeserializeOwned>(args: &Value, name: &str) -> Result<T, String> {
    serde_json::from_value(args.get(name).cloned().unwrap_or(Value::Null))
        .map_err(|error| format!("{name}: {error}"))
}

async fn answer(command: &str, args: Value) -> Result<Value, String> {
    let text = |name: &str| {
        args.get(name)
            .and_then(Value::as_str)
            .unwrap_or("")
            .to_string()
    };
    let resources = RESOURCES.get().cloned();
    match command {
        "read_settings" => json(settings::read_text(&shared()?.join("settings.json"))?),
        "write_settings" => {
            settings::write_settings_at(&shared()?.join("settings.json"), &text("contents"))?;
            Ok(Value::Null)
        }
        "read_state" => json(settings::read_text(&settings::state_in(
            &shared()?,
            &text("name"),
        )?)?),
        "write_state" => {
            let name = text("name");
            let path = settings::state_in(&shared()?, &name)?;
            settings::write_state_at(&path, &name, &text("contents"))?;
            Ok(Value::Null)
        }
        "read_api_key" => json(keychain::read_api_key(text("account")).await?),
        "model_request" => json(model::ask(taken(&args, "request")?).await?),
        "aligner_ready" => json(resources.is_some_and(|dir| align::ready_in(&dir)) && room()),
        "align_words" if !room() => Err("absent".into()),
        "align_words" => json(
            align::align_in(
                resources.map(|dir| dir.join("aligner")),
                taken(&args, "pairs")?,
            )
            .await?,
        ),
        "identify_language" => {
            let dir = resources.ok_or("absent")?;
            json(identify::identify_in(&dir, &text("text"))?)
        }
        "check_spelling" => json(
            spelling::check_spelling(
                taken(&args, "words")?,
                taken(&args, "languages")?,
                taken(&args, "full").ok(),
            )
            .await,
        ),
        _ => Err(format!("{command} is not answered in the sheet")),
    }
}
