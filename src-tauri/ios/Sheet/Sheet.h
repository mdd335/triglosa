/* The Rust half of the translation sheet (src-tauri/src/sheet.rs), linked
   from the app's own library. */

#include <stdint.h>

void triglosa_sheet_start(const char *resources);
void triglosa_sheet_ask(const char *command, const char *args, void *context,
                        void (*done)(void *context, int32_t ok, const char *answer));
