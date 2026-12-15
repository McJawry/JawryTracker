<script lang="ts">
  // Ported from the parsed-section markup in index.html plus renderHints()
  // (dev/app/app.js:1990+). Its own resize handle is gone now - Hint Panel
  // is a normal DockableSection like every other section, which provides a
  // generic right-edge resize handle (see DockableSection.svelte).
  import { hints, filter, type HintFilter } from "$lib/state/hints.svelte";
  import HintCard from "./HintCard.svelte";

  const filterTabs: Array<{ value: HintFilter; label: string }> = [
    { value: "all", label: "All" },
    { value: "path", label: "Path" },
    { value: "item", label: "Items" },
    { value: "location", label: "Locations" },
    { value: "needs-review", label: "Review" }
  ];

  // A "no" line isn't a hint: it checks places off, which the notes show in
  // red and the map and location lists show as checked. One the tracker can't
  // read checks nothing off, though, so that stays, for Review.
  const panelHints = $derived(hints.filter((hint) => hint.type !== "no" || hint.needsReview));

  const visibleHints = $derived(
    panelHints.filter((hint) => {
      if (filter.value === "all") return true;
      if (filter.value === "needs-review") return hint.needsReview || hint.type === "needs-review";
      return hint.type === filter.value;
    })
  );
</script>

<aside class="hint-panel" aria-label="Parsed hint overview">
  <section class="parsed-section">
    <!-- No heading or controls row of its own: the title bar already says Hint
         Panel, and the toggle for these tabs sits up there too
         (HintFiltersToggle.svelte), so no line is spent on either. -->
    <div class="tabs" role="tablist" aria-label="Hint type filters">
      {#each filterTabs as tab (tab.value)}
        <button class="tab" class:active={filter.value === tab.value} type="button" onclick={() => (filter.value = tab.value)}>
          {tab.label}
        </button>
      {/each}
    </div>
    <div class="hint-list" aria-live="polite">
      {#if !visibleHints.length}
        <div class="empty-state">
          {panelHints.length ? "No hints match this filter." : "Type hint notes to see them parsed here. Right-click a parsed hint to delete its note line."}
        </div>
      {:else}
        {#each visibleHints as hint (hint.lineNumber)}
          <HintCard {hint} />
        {/each}
      {/if}
    </div>
  </section>
</aside>
