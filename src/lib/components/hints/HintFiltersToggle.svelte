<script lang="ts">
  // "Filters" - shows or hides the Hint Panel's hint type tabs. Sits in the
  // section's title bar, both docked (DockableSection) and undocked
  // (PopoutSectionShell header, left of the scale slider), so it doesn't cost
  // the panel a row. Not in Settings: it's a per-view toggle you reach for
  // while reading hints, not a configuration choice.
  import { settings, saveSettings } from "$lib/state/settings.svelte";
</script>

<label class="hint-filters-toggle" title="Show or hide the hint type filter buttons">
  <input type="checkbox" bind:checked={settings.parsedHintsFilters} onchange={saveSettings} />
  <span>Filters</span>
</label>

<style>
  /* Its own panel fill, like the title bar's buttons, so it stays readable on
     the stream backdrop an undocked Hint Panel's header takes. Their 18px
     height too, so the bar is no taller for having it. */
  .hint-filters-toggle {
    display: inline-flex;
    flex: none;
    align-items: center;
    gap: 4px;
    box-sizing: border-box;
    height: 18px;
    padding: 0 6px;
    border: 1px solid var(--line);
    border-radius: 3px;
    background: var(--panel);
    color: var(--ink);
    font-size: 11px;
    white-space: nowrap;
    cursor: pointer;
  }

  .hint-filters-toggle input {
    margin: 0;
    cursor: pointer;
  }
</style>
