<script lang="ts">
  // A choice of two in the toolbar row, under a label of its own.
  let {
    label,
    description,
    options
  }: {
    label: string;
    /** What is being chosen, for screen readers. */
    description: string;
    options: Array<{ name: string; title: string; active: boolean; choose: () => void }>;
  } = $props();
</script>

<div class="labeled-toggle" role="group" aria-label={description}>
  <span class="labeled-toggle-label">{label}</span>
  <div class="labeled-toggle-buttons">
    {#each options as { name, title, active, choose } (name)}
      <button type="button" class="tool-button map-toolbar-button" class:active aria-pressed={active} {title} onclick={choose}>
        {name}
      </button>
    {/each}
  </div>
</div>

<style>
  .labeled-toggle {
    display: flex;
    flex: 0 0 auto;
    flex-direction: column;
    align-items: center;
    gap: 2px;
  }

  .labeled-toggle-label {
    color: var(--ink);
    font-size: 0.6rem;
    font-weight: 800;
    line-height: 1;
  }

  .labeled-toggle-buttons {
    display: flex;
    gap: 4px;
  }

  /* Shorter than the toolbar's other buttons, to leave the label its line
     without making the row taller. */
  .labeled-toggle .map-toolbar-button {
    min-height: 20px;
  }

  .labeled-toggle .map-toolbar-button.active {
    border-color: var(--accent);
    background: var(--accent);
    color: #fff;
  }
</style>
