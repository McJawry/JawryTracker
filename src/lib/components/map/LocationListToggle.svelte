<script lang="ts">
  // Which area a location is listed and counted under: the one that leads to
  // it in this seed, or its own without entrance randomizer - for finding it
  // without having to remember which entrance that was. A way of tracking, so
  // it's kept between runs, unlike Showing.
  import LabeledToggle from "$lib/components/map/LabeledToggle.svelte";
  import { hasShuffledEntrances } from "$lib/logic/entrances";
  import { saveSettings, settings } from "$lib/state/settings.svelte";

  function choose(vanilla: boolean) {
    settings.vanillaLocationLists = vanilla;
    saveSettings();
  }
</script>

{#if hasShuffledEntrances()}
  <LabeledToggle
    label="Locations:"
    description="Which area locations are listed under"
    options={[
      {
        name: "Entrance",
        title: "Locations are listed under the area that leads to them, once it's found",
        active: !settings.vanillaLocationLists,
        choose: () => choose(false)
      },
      {
        name: "Vanilla",
        title: "Locations are listed under their original area, as if entrances weren't randomized",
        active: settings.vanillaLocationLists,
        choose: () => choose(true)
      }
    ]}
  />
{/if}
