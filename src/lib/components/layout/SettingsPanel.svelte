<script lang="ts">
  // Settings, grouped into labelled blocks rather than one flat list of
  // controls. Ported from the settings-section markup in index.html plus
  // applySettings() (dev/app/app.js:4641+). "Automatic mode"/"Use last checked
  // location"/"Link Rando Folder" are omitted - they're the excluded
  // autosave/folder-sync feature set.
  import { onMount } from "svelte";
  import { settings, saveSettings } from "$lib/state/settings.svelte";
  import {
    savePreferencesAsPreset,
    loadPreferencesFromPreset,
    applyLoadedPreferences,
    resetLayoutToDefaults
  } from "$lib/tauri/layout-file";
  import {
    listPreferencePresets,
    deletePreferencePreset,
    importPortablePreferences,
    type PresetEntry
  } from "$lib/tauri/preference-presets";
  import {
    BUILT_IN_COLOR_PRESETS,
    applyColorScheme,
    isColorSchemeInUse,
    saveColorPreset,
    loadColorPreset,
    resetColorsToDefaults
  } from "$lib/tauri/color-presets";
  import {
    listRunSaves,
    saveRunAs,
    loadRunSave,
    loadTrackerAutosave,
    loadAutosaveFromFile,
    deleteRunSave,
    openRunSaveFolder
  } from "$lib/tauri/tracker-autosave";
  import { applySpoilerLog, readSpoilerLogFile } from "$lib/tauri/spoiler-log";
  import RaceTrackingSettings from "./RaceTrackingSettings.svelte";
  import StreamDisplaySettings from "./StreamDisplaySettings.svelte";
  import InfoTip from "$lib/components/shared/InfoTip.svelte";
  import { KEY_ICON_COLOR_BLINDNESS_LABELS, SOLO_DISPLAY_SOURCES } from "$lib/constants";
  import { getStreamSourceSize } from "$lib/logic/race-stream-grid";
  import { soloDisplay } from "$lib/state/solo-display.svelte";
  import { confirmAction } from "$lib/tauri/confirm-dialog";
  import {
    describeDataRoots,
    openDataRoot,
    PRESET_LOCATION_LABELS,
    type PresetLocation
  } from "$lib/tauri/data-paths";

  function update() {
    saveSettings();
  }

  let copiedSoloAddress = $state("");

  async function copySoloAddress(address: string) {
    try {
      await navigator.clipboard.writeText(address);
      copiedSoloAddress = address;
      setTimeout(() => {
        if (copiedSoloAddress === address) copiedSoloAddress = "";
      }, 1500);
    } catch {
      // Selecting the address shows it to copy by hand.
    }
  }

  // Color inputs fire `input` continuously while dragging but `change` only
  // on commit. Saving on change alone meant the storage event other windows
  // listen on didn't fire until the picker closed, so only this window
  // recolored live. Throttled to one write per frame - each write broadcasts.
  let colorWriteQueued = false;
  function updateLive() {
    if (colorWriteQueued) return;
    colorWriteQueued = true;
    requestAnimationFrame(() => {
      colorWriteQueued = false;
      saveSettings();
    });
  }

  // Panel sizes/positions auto-save to layout.json in the app folder. These
  // named presets let several layouts be kept side by side, in either the
  // portable app folder or the shared user folder.
  let presetStatus = $state("");
  let presetName = $state("");
  let selectedPreset = $state("");
  let presets: PresetEntry[] = $state([]);
  let roots = $state({ app: "", user: "", portable: false });

  const location = $derived(settings.presetLocation as PresetLocation);
  const activeRoot = $derived(location === "user" ? roots.user : roots.app);

  async function refreshPresets() {
    presets = await listPreferencePresets(location);
    if (!presets.some((preset) => preset.name === selectedPreset)) {
      selectedPreset = presets[0]?.name ?? "";
    }
  }

  onMount(async () => {
    roots = await describeDataRoots();
    await refreshPresets();
  });

  // Re-list on root change so the dropdown always matches the chosen folder.
  $effect(() => {
    settings.presetLocation;
    void refreshPresets();
  });

  async function savePreset() {
    presetStatus = "Saving...";
    const result = await savePreferencesAsPreset(presetName, location);
    presetStatus = result.message;
    if (result.ok) {
      // result.name is the name actually written (sanitised, and matched to an
      // existing preset's spelling when overwriting) - selecting the raw typed
      // text could miss the entry in the list.
      selectedPreset = result.name ?? presetName.trim();
      presetName = "";
      await refreshPresets();
    }
  }

  async function loadPreset() {
    if (!selectedPreset) return;
    presetStatus = "Loading...";
    presetStatus = (await loadPreferencesFromPreset(selectedPreset, location)).message;
  }

  async function deletePreset() {
    if (!selectedPreset || !(await confirmAction(`Delete preset "${selectedPreset}"?`))) return;
    presetStatus = (await deletePreferencePreset(selectedPreset, location)).message;
    await refreshPresets();
  }

  async function resetLayout() {
    if (!(await confirmAction("Reset every panel back to its default size, position and visibility?"))) return;
    presetStatus = (await resetLayoutToDefaults()).message;
  }

  // Color presets are their own files under presets/colors, listed and
  // saved independently of the layout ones.
  let colorStatus = $state("");
  let colorName = $state("");
  let selectedColor = $state("");
  let colorPresets: PresetEntry[] = $state([]);

  const colorLocation = $derived(settings.colorPresetLocation as PresetLocation);
  const colorRoot = $derived(colorLocation === "user" ? roots.user : roots.app);
  // Built here rather than inline: a Windows separator inside a template
  // literal is an escape sequence and silently eats itself.
  const colorPresetPath = $derived(colorRoot ? [colorRoot, "presets", "colors"].join("\\") : "");

  async function refreshColorPresets() {
    colorPresets = await listPreferencePresets(colorLocation, "colors");
    if (!colorPresets.some((preset) => preset.name === selectedColor)) {
      selectedColor = colorPresets[0]?.name ?? "";
    }
  }

  $effect(() => {
    settings.colorPresetLocation;
    void refreshColorPresets();
  });

  async function saveColors() {
    colorStatus = "Saving...";
    const result = await saveColorPreset(colorName, colorLocation);
    colorStatus = result.message;
    if (result.ok) {
      selectedColor = result.name ?? colorName.trim();
      colorName = "";
      await refreshColorPresets();
    }
  }

  async function loadColors() {
    if (!selectedColor) return;
    colorStatus = (await loadColorPreset(selectedColor, colorLocation)).message;
  }

  // The presets that ship with the app, picked and loaded the same way as the
  // custom ones. The list starts on whichever is in use. No status line: a
  // built-in cannot fail to load, and the colors change in front of you.
  let selectedBuiltIn = $state(
    BUILT_IN_COLOR_PRESETS.find((preset) => isColorSchemeInUse(preset.scheme))?.name ?? BUILT_IN_COLOR_PRESETS[0].name
  );

  function loadBuiltInColors() {
    const preset = BUILT_IN_COLOR_PRESETS.find((candidate) => candidate.name === selectedBuiltIn);
    if (preset) applyColorScheme(preset.scheme);
  }

  async function deleteColors() {
    if (!selectedColor || !(await confirmAction(`Delete color preset "${selectedColor}"?`))) return;
    colorStatus = (await deletePreferencePreset(selectedColor, colorLocation, "colors")).message;
    await refreshColorPresets();
  }

  async function resetColors() {
    if (!(await confirmAction("Reset page background, panel color and stream backdrop to defaults?"))) return;
    resetColorsToDefaults();
    colorStatus = "Colors reset to defaults.";
  }

  // The run itself (not preferences) mirrors to data/autosave.json; these are
  // the manual save/load for copying a run between builds.
  let autosaveStatus = $state("");

  // Named run saves, mirroring the preference-preset controls above.
  let runName = $state("");
  let runSaves: PresetEntry[] = $state([]);
  let selectedRun = $state("");
  const runLocation = $derived(settings.runSaveLocation as PresetLocation);

  async function refreshRunSaves() {
    runSaves = await listRunSaves(runLocation);
    if (!runSaves.some((entry) => entry.name === selectedRun)) selectedRun = runSaves[0]?.name ?? "";
  }

  $effect(() => {
    runLocation;
    void refreshRunSaves();
  });

  async function saveRun() {
    autosaveStatus = "Saving...";
    const result = await saveRunAs(runName, runLocation);
    autosaveStatus = result.message;
    if (!result.ok) return;
    runName = "";
    await refreshRunSaves();
    if (result.name) selectedRun = result.name;
  }

  async function loadRun() {
    if (!selectedRun) return;
    if (!(await confirmAction(`Replace the current run with "${selectedRun}"?`))) return;
    const result = await loadRunSave(selectedRun, runLocation);
    autosaveStatus = result.message;
    if (result.ok) window.location.reload();
  }

  /**
   * Re-reads data/autosave.json from disk.
   *
   * The app only reads that file at launch, and only into an empty profile -
   * and it rewrites it on every change, so dropping a different one in while
   * the app runs does nothing and then gets overwritten. This is the way to
   * pick up a file swapped in from elsewhere.
   */
  async function refreshAutosave() {
    if (!(await confirmAction("Replace the current run with whatever is in autosave.json?"))) return;
    autosaveStatus = "Reading autosave.json...";
    const result = await loadTrackerAutosave();
    autosaveStatus = result.message;
    if (result.ok) window.location.reload();
  }

  /** Pick an autosave.json from anywhere - no copying into the data folder. */
  async function openAutosaveFile() {
    const result = await loadAutosaveFromFile();
    autosaveStatus = result.message;
    if (result.ok) window.location.reload();
  }

  /**
   * A spoiler log as the run: its settings, entrances and the items its
   * playthrough finds. Asked once the file is read, so the question can name
   * the seed. Recorded through the trackers themselves, so every window picks
   * it up as it would a change made by hand - no reload.
   */
  async function openSpoilerLog() {
    const { log, message } = await readSpoilerLogFile();
    autosaveStatus = message;
    if (!log) return;
    const seed = log.hash || (log.seed ? `seed ${log.seed}` : "this spoiler log");
    if (!(await confirmAction(`Replace the current run with ${seed}'s settings, entrances and playthrough?`))) return;
    autosaveStatus = "Loading spoiler log...";
    autosaveStatus = (await applySpoilerLog(log)).message;
  }

  async function deleteRun() {
    if (!selectedRun) return;
    if (!(await confirmAction(`Delete the saved run "${selectedRun}"?`))) return;
    const result = await deleteRunSave(selectedRun, runLocation);
    autosaveStatus = result.message;
    await refreshRunSaves();
  }

  async function importPreferences() {
    presetStatus = "Importing...";
    const result = await importPortablePreferences();
    presetStatus = result.message;
    if (!result.ok) return;
    if (result.layout) await applyLoadedPreferences(result.layout);
    await refreshPresets();
  }

  // One category at a time instead of all six stacked: the panel is a
  // 380px column, so the whole page used to be one long scroll.
  let activeTab = $state("general");
</script>

<section class="settings-section" aria-label="Tracker settings">
  <div class="settings-tabs" role="tablist">
    <button
      type="button"
      role="tab"
      class="settings-tab"
      class:active={activeTab === "general"}
      aria-selected={activeTab === "general"}
      onclick={() => (activeTab = "general")}
    >General</button>
    <button
      type="button"
      role="tab"
      class="settings-tab"
      class:active={activeTab === "appearance"}
      aria-selected={activeTab === "appearance"}
      onclick={() => (activeTab = "appearance")}
    >Appearance</button>
    <button
      type="button"
      role="tab"
      class="settings-tab"
      class:active={activeTab === "preference-presets"}
      aria-selected={activeTab === "preference-presets"}
      onclick={() => (activeTab = "preference-presets")}
    >Layout</button>
    <button
      type="button"
      role="tab"
      class="settings-tab"
      class:active={activeTab === "run-saves"}
      aria-selected={activeTab === "run-saves"}
      onclick={() => (activeTab = "run-saves")}
    >Load saves</button>
    <button
      type="button"
      role="tab"
      class="settings-tab"
      class:active={activeTab === "race-tracking"}
      aria-selected={activeTab === "race-tracking"}
      onclick={() => (activeTab = "race-tracking")}
    >Race Tracking</button>
  </div>

  {#if activeTab === "appearance"}
  <fieldset class="settings-group">
    <legend>Appearance</legend>
    <label class="setting-toggle stream-mode-setting">
      <input type="checkbox" bind:checked={settings.streamMode} onchange={update} />
      <span>Stream mode</span>
    </label>
    <label class="setting-control page-background-setting">
      <span>Page background</span>
      <input type="color" bind:value={settings.pageBackground} oninput={updateLive} onchange={update} />
    </label>
    <label class="setting-control panel-color-setting">
      <span>Panel color</span>
      <input type="color" bind:value={settings.panelColor} oninput={updateLive} onchange={update} />
    </label>
    <label class="setting-control stream-backdrop-setting">
      <span>Stream backdrop</span>
      <input type="color" bind:value={settings.streamBackdrop} oninput={updateLive} onchange={update} />
    </label>
    <label class="setting-control map-icon-size-setting">
      <span>Item icon size</span>
      <input type="range" min="70" max="145" bind:value={settings.mapIconSize} onchange={update} />
    </label>
    <label class="setting-control hint-arrow-position-setting">
      <span>Hint arrow position</span>
      <input type="range" min="28" max="72" bind:value={settings.hintArrowPosition} onchange={update} />
    </label>
    <label class="setting-control">
      <span>Key icon color blindness</span>
      <select bind:value={settings.keyIconColorBlindness} onchange={update}>
        {#each Object.entries(KEY_ICON_COLOR_BLINDNESS_LABELS) as [value, label] (value)}
          <option {value}>{label}</option>
        {/each}
      </select>
    </label>
  </fieldset>
  {/if}

  {#if activeTab === "appearance"}
  <!-- The ones that ship with the app. Nothing to delete, so only Load. -->
  <fieldset class="settings-group">
    <legend>Presets</legend>
    <div class="setting-row">
      <select class="preset-select" bind:value={selectedBuiltIn}>
        {#each BUILT_IN_COLOR_PRESETS as preset (preset.name)}
          <option value={preset.name}>{preset.name}</option>
        {/each}
      </select>
      <button class="tool-button" type="button" onclick={loadBuiltInColors}>Load</button>
    </div>
  </fieldset>

  <fieldset class="settings-group">
    <legend>Custom Color Presets</legend>

    <label class="setting-control">
      <span>Folder</span>
      <select bind:value={settings.colorPresetLocation} onchange={update}>
        {#each Object.entries(PRESET_LOCATION_LABELS) as [value, label] (value)}
          <option {value}>{label}</option>
        {/each}
      </select>
    </label>

    <p class="preset-path" title={colorRoot}>
      {colorPresetPath || "(unavailable outside the desktop app)"}
    </p>

    <div class="setting-row">
      <button class="tool-button" type="button" onclick={resetColors}>Reset colors to default</button>
    </div>

    <div class="setting-row">
      <select class="preset-select" bind:value={selectedColor} disabled={!colorPresets.length}>
        {#if colorPresets.length}
          {#each colorPresets as preset (preset.name)}
            <option value={preset.name}>{preset.name}</option>
          {/each}
        {:else}
          <option value="">No color presets here</option>
        {/if}
      </select>
      <button class="tool-button" type="button" disabled={!selectedColor} onclick={loadColors}>Load</button>
      <button class="tool-button" type="button" disabled={!selectedColor} onclick={deleteColors}>Delete</button>
    </div>
    <div class="setting-row">
      <input
        class="preset-name"
        type="text"
        placeholder="New color preset name"
        bind:value={colorName}
        onkeydown={(event) => event.key === "Enter" && saveColors()}
      />
      <button class="tool-button" type="button" disabled={!colorName.trim()} onclick={saveColors}>Save colors</button>
    </div>
    {#if colorStatus}<p class="setting-status">{colorStatus}</p>{/if}
  </fieldset>
  {/if}

  {#if activeTab === "run-saves"}
  <fieldset class="settings-group">
    <legend>Load saves</legend>
    <p class="setting-hint">
      Checked locations, items, hints, notes and dungeon items mirror to
      <code>data/autosave.json</code> continuously. Saving under a name keeps a
      separate copy in <code>saves/</code> that the autosave never overwrites.
    </p>

    <label class="setting-control">
      <span>Folder</span>
      <select bind:value={settings.runSaveLocation} onchange={update}>
        {#each Object.entries(PRESET_LOCATION_LABELS) as [value, label] (value)}
          <option {value}>{label}</option>
        {/each}
      </select>
    </label>

    <div class="setting-row">
      <select class="preset-select" bind:value={selectedRun} disabled={!runSaves.length}>
        {#if runSaves.length}
          {#each runSaves as save (save.name)}
            <option value={save.name}>{save.name}</option>
          {/each}
        {:else}
          <option value="">No runs saved here</option>
        {/if}
      </select>
      <button class="tool-button" type="button" disabled={!selectedRun} onclick={loadRun}>Load run from savefile</button>
      <button class="tool-button" type="button" disabled={!selectedRun} onclick={deleteRun}>Delete</button>
    </div>

    <div class="setting-row">
      <input
        class="preset-name"
        type="text"
        placeholder="New run save name"
        bind:value={runName}
        onkeydown={(event) => event.key === "Enter" && saveRun()}
      />
      <button class="tool-button" type="button" disabled={!runName.trim()} onclick={saveRun}>Save as</button>
    </div>

    <div class="setting-row">
      <button class="tool-button" type="button" onclick={() => openRunSaveFolder("app")}>Open portable save folder</button>
      <button class="tool-button" type="button" onclick={() => openRunSaveFolder("user")}>Open shared save folder</button>
    </div>

    <div class="setting-row">
      <button class="tool-button" type="button" onclick={refreshAutosave}>Refresh Autosave</button>
      <button class="tool-button" type="button" onclick={openAutosaveFile}>Load autosave file...</button>
    </div>
    <p class="setting-hint">
      <strong>Refresh</strong> re-reads this build's own
      <code>data/autosave.json</code>. <strong>Load autosave file</strong>
      takes one from anywhere - use that for a file from another build, since
      each build has its own <code>data</code> folder and the running app
      keeps rewriting its copy.
    </p>

    <div class="setting-row">
      <button class="tool-button" type="button" onclick={openSpoilerLog}>Load spoiler log...</button>
    </div>
    <p class="setting-hint">
      Replaces the run with a spoiler log's settings, entrances and the items
      its playthrough finds.
    </p>

    {#if autosaveStatus}<p class="setting-status">{autosaveStatus}</p>{/if}
  </fieldset>
  {/if}

  {#if activeTab === "race-tracking"}
  <RaceTrackingSettings />
  {/if}

  {#if activeTab === "general"}
  <fieldset class="settings-group">
    <legend>General</legend>
    <label class="setting-toggle">
      <input type="checkbox" bind:checked={settings.groupPopoutWindows} onchange={update} />
      <span>Group popout windows</span>
    </label>
    <div class="setting-row">
      <label class="setting-toggle">
        <input type="checkbox" bind:checked={settings.soloStreamDisplay} onchange={update} />
        <span>Browser source for OBS</span>
      </label>
      <InfoTip
        label="About the browser source"
        text={[
          "Shows this tracker's items to OBS: add an address as a Browser Source. It follows what you track, on a transparent background, scaled to the source's size.",
          "The first shows the item grid and the dungeons together. The other two show the item grid alone, and the whole row of dungeons and misc areas, to place apart.",
          "Set each Browser Source in OBS to the size above its address: it draws everything at the size it's set to, and at that size the boss portraits are drawn at their own resolution. Any size of the same shape fills it.",
          "It shows whatever this tracker shows, in a race too. A race host's runners each have their own address in the Race Tracking tab.",
          "OBS and the tracker can be opened in any order: a source waits for the tracker and comes back by itself. Add it with the tracker open. If one stays empty, press its Refresh button in OBS while the tracker is open.",
          "Turned off, the tracker serves nothing and listens on no port."
        ]}
      />
    </div>
    {#if settings.soloStreamDisplay}
      {#if soloDisplay.problem}<p class="setting-status">{soloDisplay.problem}</p>{/if}
      <details class="settings-disclosure">
        <summary>Addresses and options</summary>
        <div class="solo-stream-settings">
          {#each SOLO_DISPLAY_SOURCES as source (source.address)}
            {@const size = getStreamSourceSize(source.part, {
              grid: settings.raceStreamGrid,
              config: settings.randoConfigText ?? "",
              columns: settings.raceGridColumns,
              rows: settings.raceGridRows
            })}
            <div class="solo-stream-source">
              <p class="stream-source-heading">
                <span>{source.label}</span>
                <span class="stream-source-size" title="Recommended Browser Source size in OBS">{size.width} × {size.height}</span>
              </p>
              <div class="setting-row">
                <input
                  class="preset-name race-code"
                  type="text"
                  readonly
                  value={source.address}
                  title={`OBS Browser Source: ${source.label.toLowerCase()}`}
                  onfocus={(event) => event.currentTarget.select()}
                />
                <button class="tool-button" type="button" onclick={() => copySoloAddress(source.address)}>
                  {copiedSoloAddress === source.address ? "Copied" : "Copy"}
                </button>
              </div>
            </div>
          {/each}
          <StreamDisplaySettings solo />
        </div>
      </details>
    {/if}
  </fieldset>
  {/if}

  {#if activeTab === "preference-presets"}
  <fieldset class="settings-group preset-group">
    <legend>Layout</legend>

    <label class="setting-control">
      <span>Folder</span>
      <select bind:value={settings.presetLocation} onchange={update}>
        {#each Object.entries(PRESET_LOCATION_LABELS) as [value, label] (value)}
          <option {value}>{label}</option>
        {/each}
      </select>
    </label>

    <p class="preset-path" title={activeRoot}>
      {activeRoot || "(unavailable outside the desktop app)"}
      {#if location === "app" && activeRoot && !roots.portable}
        <em>App folder isn't writable - using the config folder instead.</em>
      {/if}
    </p>

    <div class="setting-row">
      <button class="tool-button" type="button" onclick={() => openDataRoot("app")}>Open portable folder</button>
      <button class="tool-button" type="button" onclick={() => openDataRoot("user")}>Open shared folder</button>
    </div>

    <div class="setting-row">
      <button class="tool-button" type="button" onclick={resetLayout}>Reset layout to default</button>
    </div>

    <div class="setting-row">
      <select class="preset-select" bind:value={selectedPreset} disabled={!presets.length}>
        {#if presets.length}
          {#each presets as preset (preset.name)}
            <option value={preset.name}>{preset.name}</option>
          {/each}
        {:else}
          <option value="">No presets saved here</option>
        {/if}
      </select>
      <button class="tool-button" type="button" disabled={!selectedPreset} onclick={loadPreset}>Load</button>
      <button class="tool-button" type="button" disabled={!selectedPreset} onclick={deletePreset}>Delete</button>
    </div>

    <div class="setting-row">
      <input
        class="preset-name"
        type="text"
        placeholder="New preset name"
        bind:value={presetName}
        onkeydown={(event) => event.key === "Enter" && savePreset()}
      />
      <button class="tool-button" type="button" disabled={!presetName.trim()} onclick={savePreset}>Save layout preset</button>
    </div>

    <div class="setting-row">
      <button class="tool-button" type="button" onclick={importPreferences}>Import portable preferences...</button>
    </div>
    <p class="setting-hint">
      Point at a previous version's app or data folder to copy its layout and presets across. Tracker progress lives in
      <code>data/webview</code> - copy the whole <code>data</code> folder before first launch to bring that too.
    </p>

    {#if presetStatus}<p class="setting-status">{presetStatus}</p>{/if}
  </fieldset>
  {/if}
</section>
