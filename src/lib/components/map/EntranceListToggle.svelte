<script lang="ts">
  // Which way round the entrance lists read: where each entrance leads, or
  // what leads to each exit. Beside the marker toggles over the map, as it
  // decides what the lists opened from the map show.
  import { hasShuffledEntrances } from "$lib/logic/entrances";
  import { setShowExits, ui } from "$lib/state/ui.svelte";
</script>

{#if hasShuffledEntrances()}
  <div class="entrance-list-toggle" role="group" aria-label="What the entrance lists show">
    <span class="entrance-list-toggle-label">Showing:</span>
    <div class="entrance-list-toggle-buttons">
      <button
        type="button"
        class="tool-button map-toolbar-button"
        class:active={!ui.showExits}
        aria-pressed={!ui.showExits}
        title="Entrance lists show where each entrance leads"
        onclick={() => setShowExits(false)}
      >
        Entrances
      </button>
      <button
        type="button"
        class="tool-button map-toolbar-button"
        class:active={ui.showExits}
        aria-pressed={ui.showExits}
        title="Entrance lists show each exit instead, and which entrance leads to it"
        onclick={() => setShowExits(true)}
      >
        Exits
      </button>
    </div>
  </div>
{/if}

<style>
  .entrance-list-toggle {
    display: flex;
    flex: 0 0 auto;
    flex-direction: column;
    align-items: center;
    gap: 2px;
  }

  .entrance-list-toggle-label {
    color: var(--ink);
    font-size: 0.6rem;
    font-weight: 800;
    line-height: 1;
  }

  .entrance-list-toggle-buttons {
    display: flex;
    gap: 4px;
  }

  /* Shorter than the toolbar's other buttons, to leave the label its line
     without making the row taller. */
  .entrance-list-toggle .map-toolbar-button {
    min-height: 20px;
  }

  .entrance-list-toggle .map-toolbar-button.active {
    border-color: var(--accent);
    background: var(--accent);
    color: #fff;
  }
</style>
