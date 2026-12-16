// Runs as a window loads, before any of the tracker does. The run a crash
// interrupted has to be back in storage by then: the state modules read it as
// they're imported, and write what they read back.
import type { ClientInit } from "@sveltejs/kit";
import { restoreRecoveredRun } from "$lib/tauri/tracker-autosave";

export const init: ClientInit = restoreRecoveredRun;
