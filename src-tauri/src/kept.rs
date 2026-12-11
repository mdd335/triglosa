/* Answers the model gave about a picked word, kept while Triglosa runs and
shared by every window: the vocabulary is closed for good when its window
is, and a word picked again there, or in the reading, after it is answered
from here instead of asked anew. Only the last few, the latest first; what
they are and how they are named is the page's (src/kept-answers.js).

Beside them, the vocabulary's round under way, one per language
(learn-page.js) — a story, or where the reviews stood: it outlives the
window as the answers do.

The process ending takes them all. */

use std::collections::{HashMap, VecDeque};
use std::sync::Mutex;

const HOW_MANY: usize = 30;

static KEPT: Mutex<VecDeque<(String, String)>> = Mutex::new(VecDeque::new());
static STORIES: Mutex<Option<HashMap<String, String>>> = Mutex::new(None);

/* The answer kept under `key`, moved to the front: looked at again, it is
among the last ones again. */
fn take_up(kept: &mut VecDeque<(String, String)>, key: &str) -> Option<String> {
    let at = kept.iter().position(|(held, _)| held == key)?;
    let entry = kept.remove(at)?;
    let answer = entry.1.clone();
    kept.push_front(entry);
    Some(answer)
}

fn put_down(kept: &mut VecDeque<(String, String)>, key: String, answer: String) {
    kept.retain(|(held, _)| *held != key);
    kept.push_front((key, answer));
    kept.truncate(HOW_MANY);
}

#[tauri::command]
pub fn kept_answer(key: String) -> Option<String> {
    take_up(&mut KEPT.lock().unwrap(), &key)
}

#[tauri::command]
pub fn keep_answer(key: String, answer: String) {
    put_down(&mut KEPT.lock().unwrap(), key, answer);
}

#[tauri::command]
pub fn kept_stories() -> HashMap<String, String> {
    STORIES.lock().unwrap().clone().unwrap_or_default()
}

/* An empty story lets go of the language's. */
#[tauri::command]
pub fn keep_story(language: String, story: String) {
    let mut stories = STORIES.lock().unwrap();
    let stories = stories.get_or_insert_with(HashMap::new);
    if story.is_empty() {
        stories.remove(&language);
    } else {
        stories.insert(language, story);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_last_ones_and_takes_up_what_is_looked_at() {
        let mut kept = VecDeque::new();
        for n in 0..HOW_MANY {
            put_down(&mut kept, format!("k{n}"), format!("a{n}"));
        }
        /* The oldest looked at again stays when one more comes. */
        assert_eq!(take_up(&mut kept, "k0").as_deref(), Some("a0"));
        put_down(&mut kept, "new".into(), "b".into());
        assert_eq!(kept.len(), HOW_MANY);
        assert!(take_up(&mut kept, "k0").is_some());
        assert!(take_up(&mut kept, "k1").is_none());
        /* Kept again under the same key, it replaces the one before. */
        put_down(&mut kept, "new".into(), "c".into());
        assert_eq!(kept.len(), HOW_MANY);
        assert_eq!(take_up(&mut kept, "new").as_deref(), Some("c"));
    }
}
