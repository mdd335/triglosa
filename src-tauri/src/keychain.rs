/* The model key, kept out of the settings file.

The settings file is plain JSON in a directory that gets copied, synced and
pasted into bug reports. A key does not belong there, so it goes to the
system's own store instead — on macOS the keychain, reached through the
`security` tool that ships with it. That keeps the dependency list as it is
and uses the store macOS itself uses.

On Windows the counterpart is the Credential Manager, asked directly
through its API: Windows ships no tool that can read a stored password
back. Everything above the two functions here is platform-neutral, and the
JS side never learns which store answered.

On the iPhone it is the keychain again, asked through the Security
framework: there is no tool to run there.

One honest caveat: `security` takes the password as an argument, so it is
briefly visible to anyone who can list processes on this machine. There is
no stdin route in that tool, and a user who can read this machine's process
list can read the keychain through the same account anyway. */

#[cfg_attr(target_os = "windows", allow(dead_code))]
const SERVICE: &str = "Triglosa";

/* One entry per way to a model that takes a key, under any provider one per
server ("model-own:api.mistral.ai", see setup.js), and the entries from
before, which the first to ask takes over. No other name reaches the store. */
const ACCOUNTS: [&str; 3] = ["model-online", "model-own", "model-endpoint"];
const SERVER: &str = "model-own:";

/* A host as a URL holds it, with its port. */
fn is_server(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= 260
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b".-_:[]".contains(&b))
}

pub fn account(name: &str) -> Result<&str, String> {
    if ACCOUNTS.contains(&name) || name.strip_prefix(SERVER).is_some_and(is_server) {
        return Ok(name);
    }
    Err(format!("unknown key entry: {name}"))
}

/* What `security` answers for an entry that is not there. */
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
const SECURITY_NOT_FOUND: i32 = 44;

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
fn not_found_or_error(code: Option<i32>, stderr: &[u8]) -> Result<String, String> {
    if code == Some(SECURITY_NOT_FOUND) {
        return Ok(String::new());
    }
    Err(format!(
        "keychain: {}",
        String::from_utf8_lossy(stderr).trim()
    ))
}

#[cfg(target_os = "macos")]
pub fn read(account: &str) -> Result<String, String> {
    let output = std::process::Command::new("security")
        .args(["find-generic-password", "-s", SERVICE, "-a", account, "-w"])
        .output()
        .map_err(|e| e.to_string())?;
    /* Not found (exit status 44) is the ordinary first-start case, not a
    failure: the app then runs without a key, which is a state it is built
    for. Any other failure — a locked or unreadable keychain — is one, and is
    said as such rather than as "no key". */
    if !output.status.success() {
        return not_found_or_error(output.status.code(), &output.stderr);
    }
    Ok(String::from_utf8_lossy(&output.stdout)
        .trim_end_matches('\n')
        .to_string())
}

#[cfg(target_os = "macos")]
pub fn write(account: &str, key: &str) -> Result<(), String> {
    /* An empty key means "forget it". Deleting an entry that is not there is
    not an error either — the wanted state is reached in both cases. */
    if key.is_empty() {
        let _ = std::process::Command::new("security")
            .args(["delete-generic-password", "-s", SERVICE, "-a", account])
            .output();
        return Ok(());
    }
    /* -U updates the entry in place instead of refusing because it exists. */
    let output = std::process::Command::new("security")
        .args([
            "add-generic-password",
            "-U",
            "-s",
            SERVICE,
            "-a",
            account,
            "-w",
            key,
        ])
        .output()
        .map_err(|e| e.to_string())?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
    }
    Ok(())
}

#[cfg(target_os = "windows")]
mod credentials {
    use windows::core::{PCWSTR, PWSTR};
    use windows::Win32::Security::Credentials::{
        CredDeleteW, CredFree, CredReadW, CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE,
        CRED_TYPE_GENERIC,
    };

    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain(std::iter::once(0)).collect()
    }

    /* An entry per account, named the way the Credential Manager lists
    generic ones: "Triglosa/model-online". */
    fn target(account: &str) -> String {
        format!("{}/{account}", super::SERVICE)
    }

    pub fn read(account: &str) -> Result<String, String> {
        read_from(&target(account))
    }

    pub fn write(account: &str, key: &str) -> Result<(), String> {
        write_to(&target(account), account, key)
    }

    pub fn read_from(target: &str) -> Result<String, String> {
        let name = wide(target);
        let mut found: *mut CREDENTIALW = std::ptr::null_mut();
        /* Not found (ERROR_NOT_FOUND) is the ordinary first start, as on
        macOS; any other failure is said as one. */
        if let Err(error) =
            unsafe { CredReadW(PCWSTR(name.as_ptr()), CRED_TYPE_GENERIC, None, &mut found) }
        {
            if error.code().0 as u32 == 0x8007_0490 {
                return Ok(String::new());
            }
            return Err(format!("keychain: {}", error.message()));
        }
        let key = unsafe {
            let entry = &*found;
            let bytes =
                std::slice::from_raw_parts(entry.CredentialBlob, entry.CredentialBlobSize as usize);
            let key = String::from_utf8_lossy(bytes).into_owned();
            CredFree(found as *const std::ffi::c_void);
            key
        };
        Ok(key)
    }

    pub fn write_to(target: &str, account: &str, key: &str) -> Result<(), String> {
        let mut name = wide(target);
        if key.is_empty() {
            let _ = unsafe { CredDeleteW(PCWSTR(name.as_ptr()), CRED_TYPE_GENERIC, None) };
            return Ok(());
        }
        let mut account = wide(account);
        let mut blob = key.as_bytes().to_vec();
        let entry = CREDENTIALW {
            Type: CRED_TYPE_GENERIC,
            TargetName: PWSTR(name.as_mut_ptr()),
            UserName: PWSTR(account.as_mut_ptr()),
            CredentialBlobSize: blob.len() as u32,
            CredentialBlob: blob.as_mut_ptr(),
            /* This machine and this user, not roamed to other machines. */
            Persist: CRED_PERSIST_LOCAL_MACHINE,
            ..Default::default()
        };
        unsafe { CredWriteW(&entry, 0) }.map_err(|error| error.message())
    }
}

#[cfg(target_os = "windows")]
pub use credentials::{read, write};

#[cfg(target_os = "ios")]
mod items {
    use std::ffi::c_void;

    type Ref = *const c_void;

    #[repr(C)]
    struct CallBacks {
        _opaque: [u8; 0],
    }

    const UTF8: u32 = 0x0800_0100;
    const NOT_FOUND: i32 = -25300;

    #[link(name = "Security", kind = "framework")]
    extern "C" {
        static kSecClass: Ref;
        static kSecClassGenericPassword: Ref;
        static kSecAttrService: Ref;
        static kSecAttrAccount: Ref;
        static kSecAttrAccessible: Ref;
        static kSecAttrAccessGroup: Ref;
        static kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly: Ref;
        static kSecValueData: Ref;
        static kSecReturnData: Ref;
        fn SecItemCopyMatching(query: Ref, result: *mut Ref) -> i32;
        fn SecItemAdd(attributes: Ref, result: *mut Ref) -> i32;
        fn SecItemDelete(query: Ref) -> i32;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        static kCFBooleanTrue: Ref;
        static kCFTypeDictionaryKeyCallBacks: CallBacks;
        static kCFTypeDictionaryValueCallBacks: CallBacks;
        fn CFDictionaryCreateMutable(
            allocator: Ref,
            capacity: isize,
            keys: *const CallBacks,
            values: *const CallBacks,
        ) -> Ref;
        fn CFDictionarySetValue(dictionary: Ref, key: Ref, value: Ref);
        fn CFStringCreateWithBytes(
            allocator: Ref,
            bytes: *const u8,
            length: isize,
            encoding: u32,
            external: u8,
        ) -> Ref;
        fn CFDataCreate(allocator: Ref, bytes: *const u8, length: isize) -> Ref;
        fn CFDataGetBytePtr(data: Ref) -> *const u8;
        fn CFDataGetLength(data: Ref) -> isize;
        fn CFRelease(object: Ref);
    }

    unsafe fn string(text: &str) -> Ref {
        CFStringCreateWithBytes(
            std::ptr::null(),
            text.as_ptr(),
            text.len() as isize,
            UTF8,
            0,
        )
    }

    /* One entry, as a query: the dictionary holds its strings itself. In
    the App Group's keychain, which the translation sheet reads too, or in
    any the app can reach — where a key from before the sheet lies. */
    unsafe fn entry(account: &str, shared: bool) -> Ref {
        let query = CFDictionaryCreateMutable(
            std::ptr::null(),
            0,
            &raw const kCFTypeDictionaryKeyCallBacks,
            &raw const kCFTypeDictionaryValueCallBacks,
        );
        CFDictionarySetValue(query, kSecClass, kSecClassGenericPassword);
        for (key, value) in [
            (kSecAttrService, super::SERVICE),
            (kSecAttrAccount, account),
        ] {
            let value = string(value);
            CFDictionarySetValue(query, key, value);
            CFRelease(value);
        }
        if shared {
            let group = string(crate::mobile::GROUP);
            CFDictionarySetValue(query, kSecAttrAccessGroup, group);
            CFRelease(group);
        }
        query
    }

    unsafe fn find(account: &str, shared: bool) -> Result<Option<String>, String> {
        let query = entry(account, shared);
        CFDictionarySetValue(query, kSecReturnData, kCFBooleanTrue);
        let mut found: Ref = std::ptr::null();
        let status = SecItemCopyMatching(query, &mut found);
        CFRelease(query);
        /* Not found is the ordinary first start, as on macOS. */
        if status == NOT_FOUND || found.is_null() {
            return Ok(None);
        }
        if status != 0 {
            return Err(format!("keychain: {status}"));
        }
        let bytes =
            std::slice::from_raw_parts(CFDataGetBytePtr(found), CFDataGetLength(found) as usize);
        let key = String::from_utf8_lossy(bytes).into_owned();
        CFRelease(found);
        Ok(Some(key))
    }

    unsafe fn add(account: &str, key: &str, shared: bool) -> i32 {
        let query = entry(account, shared);
        let data = CFDataCreate(std::ptr::null(), key.as_ptr(), key.len() as isize);
        CFDictionarySetValue(query, kSecValueData, data);
        /* This phone only, and readable once it was unlocked after a
        restart. */
        CFDictionarySetValue(
            query,
            kSecAttrAccessible,
            kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        );
        let status = SecItemAdd(query, std::ptr::null_mut());
        CFRelease(data);
        CFRelease(query);
        status
    }

    /* The shared key first. One from before the sheet is copied into the
    shared keychain as it is read, and left where it was: the copy failing
    loses nothing. */
    pub fn read(account: &str) -> Result<String, String> {
        unsafe {
            if let Some(key) = find(account, true)? {
                return Ok(key);
            }
            let Some(key) = find(account, false)? else {
                return Ok(String::new());
            };
            add(account, &key, true);
            Ok(key)
        }
    }

    /* Every copy taken out first, whichever keychain it lies in: an empty
    key means "forget it", and adding refuses an entry that is already
    there. Into the shared keychain, or the app's own where the app was
    signed without the group. */
    pub fn write(account: &str, key: &str) -> Result<(), String> {
        unsafe {
            let query = entry(account, false);
            SecItemDelete(query);
            CFRelease(query);
            if key.is_empty() {
                return Ok(());
            }
            let mut status = add(account, key, true);
            if status != 0 {
                status = add(account, key, false);
            }
            if status != 0 {
                return Err(format!("keychain: {status}"));
            }
            Ok(())
        }
    }
}

#[cfg(target_os = "ios")]
pub use items::{read, write};

#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "ios")))]
pub fn read(_account: &str) -> Result<String, String> {
    Ok(String::new())
}

#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "ios")))]
pub fn write(_account: &str, _key: &str) -> Result<(), String> {
    Err("This platform has no key store yet.".to_string())
}

/* The model key. It never passes through the settings file. An empty key means the app runs without
one, which is a state it is built for: the translation panels keep working
and everything the model would add stays visibly locked. */
/* Off the main thread, and given up after a while: on the Mac the store is
asked through a tool, which waits for as long as the system keeps a question
of its own open, and a command without `async` runs on the main thread — the
whole app, menu and shortcut included, would wait with it. A key not read in
time is no key; the reading window then says what a model would add. */
const READ_WAIT: std::time::Duration = std::time::Duration::from_secs(20);

#[tauri::command]
pub async fn read_api_key(account: String) -> Result<String, String> {
    let account = crate::keychain::account(&account)?.to_string();
    let (tell, answer) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let _ = tell.send(read(&account));
    });
    tauri::async_runtime::spawn_blocking(move || answer.recv_timeout(READ_WAIT))
        .await
        .map_err(|error| error.to_string())?
        .unwrap_or_else(|_| {
            crate::journal::note("the key was not read in time");
            Ok(String::new())
        })
}

#[tauri::command]
pub async fn write_api_key(account: String, key: String) -> Result<(), String> {
    let account = crate::keychain::account(&account)?.to_string();
    let key = key.trim().to_string();
    tauri::async_runtime::spawn_blocking(move || write(&account, &key))
        .await
        .map_err(|error| error.to_string())?
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
    use super::credentials::{read_from, write_to};

    /* An entry of its own, so running this never touches a reader's key. */
    #[test]
    fn a_key_written_to_the_credential_manager_reads_back() {
        let target = "Triglosa/test-entry";
        /* A process without a logon session of its own — an SSH session, a
        scheduled task, a CI runner's service — has no credential store at
        all, which says nothing about the code. */
        if let Err(error) = write_to(target, "test-entry", "sk-test-ÄÖ-123") {
            eprintln!("no credential store in this session, skipped: {error}");
            return;
        }
        assert_eq!(read_from(target).expect("read"), "sk-test-ÄÖ-123");
        write_to(target, "test-entry", "").expect("forgotten");
        assert_eq!(read_from(target).expect("read"), "");
    }
}

#[cfg(test)]
mod account_tests {
    #[test]
    fn only_the_known_entries_reach_the_store() {
        assert_eq!(super::account("model-online"), Ok("model-online"));
        assert_eq!(super::account("model-endpoint"), Ok("model-endpoint"));
        for server in ["api.mistral.ai", "127.0.0.1:1234", "[::1]:11434"] {
            let name = format!("model-own:{server}");
            assert_eq!(super::account(&name), Ok(name.as_str()));
        }
        for wrong in ["model-own:", "model-own:a b", "model-own:a/b"] {
            assert!(super::account(wrong).is_err(), "{wrong}");
        }
        assert!(super::account("login.keychain").is_err());
        assert!(super::account("").is_err());
    }
}

#[cfg(test)]
mod store_answers {
    use super::not_found_or_error;

    #[test]
    fn only_an_entry_that_is_not_there_reads_as_no_key() {
        assert_eq!(not_found_or_error(Some(44), b""), Ok(String::new()));
        let locked = not_found_or_error(Some(51), b"User interaction is not allowed.\n");
        assert_eq!(
            locked,
            Err("keychain: User interaction is not allowed.".to_string())
        );
        assert!(not_found_or_error(None, b"").is_err());
    }
}
