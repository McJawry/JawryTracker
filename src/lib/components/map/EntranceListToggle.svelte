<script lang="ts">
  // Which way round the entrance lists read: where each entrance leads, or
  // what leads to each exit. Beside the marker toggles over the map, as it
  // decides what the lists opened from the map show.
  import LabeledToggle from "$lib/components/map/LabeledToggle.svelte";
  import { hasShuffledEntrances } from "$lib/logic/entrances";
  import { setShowExits, ui } from "$lib/state/ui.svelte";
</script>

{#if hasShuffledEntrances()}
  <LabeledToggle
    label="Showing:"
    description="What the entrance lists show"
    options={[
      {
        name: "Entrances",
        title: "Entrance lists show where each entrance leads",
        active: !ui.showExits,
        choose: () => setShowExits(false)
      },
      {
        name: "Exits",
        title: "Entrance lists show each exit instead, and which entrance leads to it",
        active: ui.showExits,
        choose: () => setShowExits(true)
      }
    ]}
  />
{/if}
