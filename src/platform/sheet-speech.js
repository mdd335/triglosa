/* Saying a word aloud in the iPhone's translation sheet.

   The sheet's web view lists the system's voices but is not heard: its
   speech goes nowhere from an extension. So the sheet says the word itself,
   with the same voices (src-tauri/ios/Sheet), behind the shapes of the
   web's speech synthesis — a `synth` and an `Utterance` — which speech.js
   takes as they are. `invoke` asks the sheet. */

export function sheetVoice(invoke) {
  let voices = [];
  /* The utterance being said; a newer one takes its place, and only the
     last one's end says that nothing is being said any more. */
  let turn = 0;
  const synth = {
    speaking: false,
    onvoiceschanged: null,
    getVoices: () => voices,
    speak(utterance) {
      const mine = ++turn;
      synth.speaking = true;
      const ended = () => {
        if (mine === turn) synth.speaking = false;
      };
      invoke("speech_speak", { text: utterance.text, voice: utterance.voice?.voiceURI || "", lang: utterance.lang || "" })
        .then(() => (ended(), utterance.onend?.()), (error) => (ended(), utterance.onerror?.(error)));
    },
    cancel() {
      if (synth.speaking) invoke("speech_stop").catch(() => {});
    },
  };
  invoke("speech_voices").then((list) => {
    voices = Array.isArray(list) ? list : [];
    synth.onvoiceschanged?.();
  }).catch(() => {});
  class Utterance {
    constructor(text) {
      this.text = text;
    }
  }
  return { synth, Utterance };
}
