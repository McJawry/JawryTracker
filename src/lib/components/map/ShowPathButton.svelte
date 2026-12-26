<script lang="ts">
  // Opens the path menu over the map (PathMenu.svelte). Two short lines, as the
  // row has little width to spare.
  import { hasShuffledEntrances } from "$lib/logic/entrances";
  import { togglePathMenu, ui } from "$lib/state/ui.svelte";
</script>

{#if hasShuffledEntrances()}
  <button
    type="button"
    class="tool-button map-toolbar-button show-path-button"
    class:active={ui.pathMenuOpen}
    aria-pressed={ui.pathMenuOpen}
    title={ui.pathMenuOpen ? "Close the path" : "Look up an entrance or exit and see the whole path it's on, step by step"}
    onclick={togglePathMenu}
  >
    Show<br />path
  </button>
{/if}

<style>
  .show-path-button {
    min-height: 31px;
    line-height: 1.1;
    text-align: center;
  }

  .show-path-button.active {
    border-color: var(--accent);
    background: var(--accent);
    color: #fff;
  }
</style>
