<script lang="ts">
  // Unified area cell, mirroring the real tracker's single TrackerAreaWidget
  // class (gui/desktop/tracker/tracker_area_widget.cpp/hpp upstream) reused
  // for sea sectors, the 6 dungeon-boss cells, and the 4 misc trackers
  // (Mailbox/Great Sea/Hyrule/Ganon's Tower) instead of three separate
  // bespoke components. Left-click opens the existing LocationDropList; the
  // actual right-click-to-arm-for-assignment happens on a specific location
  // *inside* that list (LocationDropList.svelte's onAssignRequest), not on
  // the cell itself - arming the whole area would record placements against
  // an area name instead of a real location key. This cell just pulses
  // purple when the pending location is one of its own. The real tracker's
  // right-click-clears-the-area is not implemented here, flagged to the user
  // as a deliberate divergence.
  import { clearLocations, getAreaCount, getAreaLocationChoices, getListedAreaLocations } from "$lib/logic/locations";
  import { getFoolishMarkName, toggleFoolishMark } from "$lib/logic/foolish-marks";
  import { streamLook } from "$lib/state/stream-look.svelte";
  import {
    openLocationDropList,
    ui,
    clearPendingEntranceAssignment,
    clearPendingChartAssignment,
    getDungeonBeingPlaced,
    setHighlightSectorMode,
    showHoveredRowName,
    clearHoveredRowName
  } from "$lib/state/ui.svelte";
  import { TRACKED_AREAS } from "$lib/gameData";
  import { getSectorHints, getStaticSectorIcons, getAreaHints } from "$lib/logic/map-icons";
  import { assignDungeonToSector, canSectorHoldDungeon, getEntrancesForArea } from "$lib/logic/entrances";
  import { areChartsRandomized, assignChartToSector, getChartForSector } from "$lib/logic/chart-tracking";
  import { itemImage } from "$lib/logic/images";
  import { getMarkedSectors, toggleSectorMark } from "$lib/logic/boss-markers";
  import { canOpenSectorDoor, canSectorHoldBossMarker, isBossFoundOnSector } from "$lib/logic/entrance-paths";
  import MapIcon from "$lib/components/map/MapIcon.svelte";

  let {
    areaName,
    targetKind,
    background = "",
    label = "",
    fontSize = "0.68rem",
    entranceBadges = [],
    onEntranceBadgeClear,
    hintIconsOutside = false,
    dimmed = false,
    foolish = false,
    finished = false,
    mark = null
  }: {
    areaName: string;
    targetKind: "sector" | "area";
    /** Empty for sea sectors - the grid paints one sea chart behind them all. */
    background?: string;
    label?: string;
    fontSize?: string;
    entranceBadges?: Array<{ name: string; abbreviation: string }>;
    onEntranceBadgeClear?: (dungeonName: string) => void;
    /** The row draws this area's hint icons above the cell instead (AreaHintStrip). */
    hintIconsOutside?: boolean;
    /** The artwork darkened - its location count left as it is. */
    dimmed?: boolean;
    /** Hinted foolish, with nothing left to go there for. A sector gets a cross over it. */
    foolish?: boolean;
    /** Everything there and behind its entrances done, hinted or not. The same cross. */
    finished?: boolean;
    /** A dungeon's boss: crossed out as not required, or checked as beaten. */
    mark?: "cross" | "check" | null;
  } = $props();

  // A browser source shows the tracker's own count, sent along with the run:
  // it works out no logic itself, so it can't tell what is accessible.
  const count = $derived(streamLook.areaCounts?.[areaName] ?? getAreaCount(areaName, targetKind));

  // Preserves the parsed-hint icon overlays SeaGrid.svelte/AreaStrip.svelte
  // used to show, now on the unified TrackerAreaCell.
  const hintIcons = $derived.by(() => {
    if (hintIconsOutside) return [];
    if (targetKind === "sector") return getSectorHints(areaName);
    const trackedArea = TRACKED_AREAS.find((area) => area.name === areaName);
    return trackedArea ? getAreaHints(trackedArea) : [];
  });
  // Old Man Ho Ho / Blue Chu Jelly sit along the top of their sector as
  // plain markers - they fade once marked, but the marking itself happens
  // on the matching control in the area's location list.
  const markerIcons = $derived(targetKind === "sector" ? getStaticSectorIcons(areaName) : []);

  const isHighlighted = $derived(targetKind === "sector" && getMarkedSectors().includes(areaName));
  // Once the boss behind the sector is known the marker has done its job, so
  // it settles into a found state rather than vanishing - the answer stays on
  // the map. Until then it spins when a door here will actually open, so a
  // marked sector reads at a glance as "ready" rather than just "noted".
  //
  // The boss, not the dungeon: with boss entrances mixed into the pool, the
  // dungeon found on a sector says nothing about where its boss went.
  const highlightFound = $derived(isHighlighted && isBossFoundOnSector(areaName));
  const canEnterHighlighted = $derived(isHighlighted && !highlightFound && canOpenSectorDoor(areaName));
  // While marking, a sector the settings can never put a required boss behind
  // is shaded and ignores the click, so the ones that can stand out. A marker
  // already on one stays removable.
  const markerBlocked = $derived(
    ui.highlightSectorMode && targetKind === "sector" && !isHighlighted && !canSectorHoldBossMarker(areaName)
  );
  // The same for a dungeon being placed, dragged or clicked then sector: a
  // sector its entrance cannot be on is shaded and refuses it.
  const placingDungeon = $derived(targetKind === "sector" ? getDungeonBeingPlaced() : "");
  const entranceBlocked = $derived(Boolean(placingDungeon) && !canSectorHoldDungeon(placingDungeon, areaName));
  // Where the seed shuffles the charts: the one found to lead here, and the one
  // the map is being asked about. An island has one chart, so a sector that
  // already has another is shaded.
  const sectorChart = $derived(targetKind === "sector" && areChartsRandomized() ? getChartForSector(areaName) : "");
  const placingChart = $derived(targetKind === "sector" && areChartsRandomized() ? ui.pendingChartAssignment : null);
  const chartBlocked = $derived(Boolean(placingChart && sectorChart && sectorChart !== placingChart));
  const blockedReason = $derived(
    markerBlocked
      ? "this seed's settings can't put a required boss here"
      : chartBlocked
        ? `${sectorChart} already leads here`
      : entranceBlocked
        ? `this seed's settings can't put ${placingDungeon} here`
        : ""
  );

  const isPulsing = $derived(
    ui.pendingLocationForItemAssignment !== null &&
      getListedAreaLocations(areaName, targetKind).includes(ui.pendingLocationForItemAssignment)
  );

  function handleClick(event: MouseEvent) {
    // A drag ending on this cell is handled by the drag controller's pointerup
    // (item-drag.ts), not as a click.
    if (ui.itemDrag) return;
    // Marking a sector as leading to a required boss takes over the click -
    // the location list would otherwise open on top of what is being marked.
    if (ui.highlightSectorMode && targetKind === "sector") {
      if (!markerBlocked) toggleSectorMark(areaName);
      return;
    }
    if (placingChart) {
      // Stays armed on a sector that is taken: the click was a miss.
      if (chartBlocked) return;
      assignChartToSector(placingChart, areaName);
      clearPendingChartAssignment();
      return;
    }
    if (ui.pendingEntranceAssignment) {
      // Stays armed: the click was on the map, not a change of mind.
      if (entranceBlocked) return;
      assignDungeonToSector(ui.pendingEntranceAssignment, areaName);
      clearPendingEntranceAssignment();
      return;
    }
    if ((event.target as HTMLElement).closest("button")) return;
    openLocationDropList(areaName, targetKind, event.clientX, event.clientY);
  }

  // Matches the upstream tracker's right-click-clears-an-area behaviour.
  function handleContextMenu(event: MouseEvent) {
    event.preventDefault();
    // The way out of the marking mode, from anywhere on the map. Checked
    // before the clear-this-area behaviour so leaving the mode never also
    // wipes a sector.
    if (ui.highlightSectorMode) {
      setHighlightSectorMode(false);
      return;
    }
    // The same for a chart waiting on its island: skipped, not cleared.
    if (ui.pendingChartAssignment) {
      clearPendingChartAssignment();
      return;
    }
    // Suspended while an item is being dragged: right-click then means
    // "open this area's list so I can pin the item to one location".
    if (ui.itemDrag) return;
    if ((event.target as HTMLElement).closest("button")) return;
    // In mark mode the area is marked foolish instead - a "no" line, which
    // checks off what a hint means by the area, whatever its list shows. One
    // with only entrances can be foolish too: for what's behind them.
    if (ui.markStartingMode) {
      const name = getFoolishMarkName(areaName, targetKind);
      if (getAreaLocationChoices(areaName, targetKind).length || getEntrancesForArea(name).length) toggleFoolishMark("area", name);
      return;
    }
    const locations = getListedAreaLocations(areaName, targetKind);
    if (locations.length) clearLocations(locations, { withDependents: true });
  }

</script>

<!-- A dragged dungeon lands through its own pointerup (components/map/
     dungeon-drag.ts), as a dragged item does (logic/item-drag.ts). -->
<div
  class="tracker-area-cell"
  class:pulsing={isPulsing}
  class:drag-target={ui.itemDrag !== null || (Boolean(placingDungeon) && !entranceBlocked) || (Boolean(placingChart) && !chartBlocked)}
  class:sector-blocked={Boolean(blockedReason)}
  class:dimmed
  style={background ? `background-image: url(${background})` : ""}
  title={blockedReason
    ? `${areaName} - ${blockedReason}`
    : foolish
      ? `${areaName} - foolish: nothing useful here or behind its entrances`
      : finished
        ? `${areaName} - nothing left here or behind its entrances`
        : areaName}
  data-area-name={areaName}
  data-target-kind={targetKind}
  onclick={handleClick}
  oncontextmenu={handleContextMenu}
  onmouseenter={() => showHoveredRowName(sectorChart ? `${areaName} - ${sectorChart}` : areaName)}
  onmouseleave={clearHoveredRowName}
>
  {#if (foolish || finished) && targetKind === "sector"}
    <!-- First, so the hints, markers and count are drawn over it. -->
    <svg class="sector-cross" viewBox="0 0 24 24" preserveAspectRatio="none" aria-label={foolish ? "Foolish" : "Nothing left"}>
      <path d="M3 3 L21 21 M21 3 L3 21" />
    </svg>
  {/if}
  {#if label}
    <div class="tracker-area-label" style="font-size: {fontSize}">{label}</div>
  {/if}
  {#if hintIcons.length}
    <div class="sector-hint-icons">
      {#each hintIcons as icon (icon.id)}
        <!-- A hint is something the map is telling you, not a thing to mark
             off: acquiring belongs to the Item Tracker. -->
        <MapIcon {icon} interactive={false} />
      {/each}
    </div>
  {/if}
  {#if isHighlighted}
    <span
      class="sector-important-highlight important-location-mark"
      class:ready={canEnterHighlighted}
      class:found={highlightFound}
      aria-hidden="true"
    ></span>
  {/if}
  {#if markerIcons.length}
    <div class="sector-marker-icons">
      {#each markerIcons as icon (icon.id)}
        <MapIcon {icon} interactive={false} />
      {/each}
    </div>
  {/if}
  {#if mark === "cross"}
    <svg class="tracker-area-mark cross" viewBox="0 0 24 24" aria-label="Not required"><path d="M6 6 L18 18 M18 6 L6 18" /></svg>
  {:else if mark === "check"}
    <svg class="tracker-area-mark check" viewBox="0 0 24 24" aria-label="Beaten"><path d="M4.5 12.5 L9.5 17.5 L19.5 6.5" /></svg>
  {/if}
  {#if sectorChart && ui.chartMenuOpen}
    <!-- Only while the chart menu is open: the map stays clear the rest of the
         time, and hovering the sector names its chart either way. -->
    <div class="sector-chart" aria-label={sectorChart}>
      <img src={itemImage(sectorChart)} alt="" />
      <span class="chart-cell-number">{sectorChart.match(/\d+$/)?.[0]}</span>
    </div>
  {/if}
  <div class="tracker-area-fraction {count.colorClass}">{count.text}</div>
  {#if entranceBadges.length}
    <div class="tracker-area-entrance-badges">
      {#each entranceBadges as dungeon (dungeon.name)}
        <button
          type="button"
          class="sector-entrance-badge"
          title="{dungeon.name} entrance - right-click to clear"
          onclick={(event) => event.stopPropagation()}
          oncontextmenu={(event) => { event.preventDefault(); event.stopPropagation(); onEntranceBadgeClear?.(dungeon.name); }}
        >
          {dungeon.abbreviation}
        </button>
      {/each}
    </div>
  {/if}
</div>
