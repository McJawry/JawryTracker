<script lang="ts">
  // Ported from showLocationDropList() (dev/app/app.js:1602+). Now fills the
  // map area instead of floating as a positioned overlay near the click, so
  // it reads like the randomizer's own location list. Left-click a location
  // toggles its checked state; right-click arms it for item assignment
  // (which makes it - and its sector - pulse purple). Right-clicking an
  // entrance crosses it out as useless instead.
  //
  // It also carries the area's entrance list, the way the randomizer's tracker
  // puts Locations and Entrances behind one button each on the same panel - or
  // its exits and what leads to them (components/map/EntranceListToggle.svelte) -
  // and, in a seed that shuffles the charts, which one leads to this island.
  import { getAreaFromLocation } from "$lib/logic/data-loading";
  import {
    getAllListedLocations,
    getListedAreaLocations,
    getLocationMarkedTitle,
    getLocationSphereLabel,
    isLocationAccessible,
    isLocationCheckedByNote,
    isLocationMarked
  } from "$lib/logic/locations";
  import {
    getDoorSideLabel,
    getDuplicateSources,
    getDuplicateTargets,
    getEntranceDescription,
    getEntranceListLabel,
    getEntranceSourceLabel,
    getAllListedEntrances,
    getEntrancesForArea,
    getExitAreaCell,
    getExitListLabel,
    getExits,
    getSourceEntrances,
    getSectorAreaName,
    getTargetEntrances,
    hasShuffledEntrances,
    isEntranceConnected,
    isEntranceRecordedDirectly,
    isEntranceUseless,
    type TrackerEntrance,
    type TrackerExit
  } from "$lib/logic/entrances";
  import {
    areChartsRandomized,
    assignChartToSector,
    clearChartAssignment,
    getChartForSector,
    getChartShortName,
    getSectorCharts,
    getSectorForChart,
    isChartAcquired
  } from "$lib/logic/chart-tracking";
  import { isSphereExitTraversable } from "$lib/logic/sphere-calculation";
  import {
    forgetPath,
    forgetPathToExit,
    recordPath,
    recordPathToExit,
    setPathUseless
  } from "$lib/logic/useless-chains";
  import { clearLocations, toggleLocationChecked } from "$lib/logic/locations";
  import { getForsakenLocationKeys } from "$lib/logic/dead-locations";
  import { getFoolishEntrances } from "$lib/logic/foolish-areas";
  import { getFoolishMarkName, toggleFoolishMark } from "$lib/logic/foolish-marks";
  import { trackerAreaImage, trackerAsset } from "$lib/logic/tracker-images";
  import { itemImage } from "$lib/logic/images";
  import { WWRSphereEngine } from "$lib/logic";
  import { settings } from "$lib/state/settings.svelte";
  import { sphere } from "$lib/state/sphere.svelte";
  import { getStaticSectorIcons } from "$lib/logic/map-icons";
  import MapIcon from "$lib/components/map/MapIcon.svelte";
  import { openLocationDropList, ui } from "$lib/state/ui.svelte";
  import { onDestroy, tick, untrack } from "svelte";
  import { dropDraggedItemOnLocation } from "$lib/logic/item-drag";
  import {
    showRequirementTooltip,
    hideRequirementTooltip,
    showHoveredRowName,
    clearHoveredRowName
  } from "$lib/state/ui.svelte";

  // Published to global state rather than rendered here: the tooltip is
  // position:fixed and this list sits inside a CSS `zoom` container, which
  // would multiply its coordinates. RootOverlays.svelte renders it unscaled.
  function showRequirements(event: MouseEvent, location: string, kind: "location" | "entrance" = "location") {
    showRequirementTooltip(location, event.clientX + 16, event.clientY + 16, kind);
  }

  // Whatever removes this list - assigning an item, Escape, reopening the same
  // area - takes the tooltip with it. A removed element never fires mouseleave.
  onDestroy(() => {
    hideRequirementTooltip();
    clearHoveredRowName();
  });

  let {
    areaName,
    targetKind,
    onClose,
    onAssignRequest
  }: {
    areaName: string;
    targetKind: "sector" | "area" | "all" | "all-entrances";
    onClose: () => void;
    onAssignRequest: (location: string) => void;
  } = $props();

  type DropListView = "locations" | "entrances" | "targets" | "sources" | "charts";
  const showingAllEntrances = $derived(targetKind === "all-entrances");
  let view = $state<DropListView>("locations");
  let filter = $state("");
  let selectedEntrance = $state<TrackerEntrance | null>(null);
  let selectedExit = $state<TrackerExit | null>(null);
  /** Choosing for the seed's one duplicate: from the exits already used, or a second entrance for one of them. */
  let pickingDuplicate = $state(false);
  /** Choosing the other end of a path, from either side of it. */
  const pickingEnd = $derived(view === "targets" || view === "sources");
  /** The entrance whose exit was just chosen, until the list moves on. */
  let justRecorded = $state<TrackerEntrance | null>(null);
  let entranceColumn = $state<HTMLElement | null>(null);
  let shownDoor = $state("");

  // The whole-game entrance list has no location half to open on.
  $effect(() => {
    if (showingAllEntrances) view = "entrances";
  });

  // Same reason as onDestroy, one level down: switching which list is shown
  // replaces every row without the one under the pointer ever getting a
  // mouseleave. Clicking an entrance to pick its exit strands a tooltip.
  $effect(() => {
    view;
    hideRequirementTooltip();
    clearHoveredRowName();
  });

  // Switched between entrances and exits: the same view, read the other way
  // round. A choice half made belongs to the one it was started from.
  $effect(() => {
    ui.showExits;
    untrack(() => {
      if (pickingEnd) setView("entrances");
      justRecorded = null;
      hideRequirementTooltip();
      clearHoveredRowName();
    });
  });

  // Opened at one entrance or exit (Show path's Go to): its list, scrolled to
  // it, and lit up for a moment to be found among the others.
  $effect(() => {
    const door = ui.locationDropList?.door;
    if (!door) return;
    untrack(() => {
      setView("entrances");
      shownDoor = door;
    });
    void tick().then(() => {
      const row = [...(entranceColumn?.children ?? [])].find((child) => (child as HTMLElement).dataset.door === door);
      if (!entranceColumn || !row) return;
      const { offsetTop, offsetHeight } = row as HTMLElement;
      entranceColumn.scrollTop = offsetTop - (entranceColumn.clientHeight - offsetHeight) / 2;
    });
  });

  // Both whole-game lists share everything except which half they show: no
  // area artwork behind them, no Clear All, no sector markers.
  const showingEverything = $derived(targetKind === "all" || showingAllEntrances);
  const allLocations = $derived.by(() => {
    if (showingAllEntrances) return [];
    return showingEverything ? getAllListedLocations() : getListedAreaLocations(areaName, targetKind as "sector" | "area");
  });
  const entrances = $derived.by(() => {
    if (showingAllEntrances) return getAllListedEntrances();
    if (showingEverything) return [];
    return getCellEntrances(areaName, targetKind as "sector" | "area");
  });
  const exits = $derived.by(() => {
    if (!ui.showExits || targetKind === "all") return [];
    if (showingAllEntrances) return getExits();
    return getExits(targetKind === "sector" ? getSectorAreaName(areaName) : areaName);
  });
  /** Whether there is anything to switch to from the locations. */
  const hasEntranceList = $derived((ui.showExits ? exits : entrances).length > 0);
  // Where the exit just chosen leads on to. Asked of what is recorded, so
  // undoing or forgetting the path takes the button away with it. Null too for
  // an area with nothing in its list to go and see.
  const exitArea = $derived.by(() => {
    if (view !== "entrances" || !justRecorded) return null;
    const cell = getExitAreaCell(
      justRecorded,
      targetKind === "sector" || targetKind === "area" ? { areaName, targetKind } : null
    );
    if (!cell) return null;
    const hasEntrances = getCellEntrances(cell.areaName, cell.targetKind).length > 0;
    if (!hasEntrances && !getListedAreaLocations(cell.areaName, cell.targetKind).length) return null;
    return { ...cell, view: hasEntrances ? ("entrances" as const) : ("locations" as const) };
  });
  // Another area opened over this one leaves the last choice behind.
  $effect(() => {
    areaName;
    targetKind;
    justRecorded = null;
  });
  // Which chart leads here, where the seed shuffles them: the one recorded,
  // and the ones it could still be. Lowest number first, as the chart menu.
  const hasChart = $derived(targetKind === "sector" && areChartsRandomized());
  const sectorChart = $derived(hasChart ? getChartForSector(areaName) : "");
  const chartChoices = $derived(
    view !== "charts"
      ? []
      : getSectorCharts()
          .filter((entry) => entry.chart === sectorChart || !getSectorForChart(entry.chart))
          .sort((first, second) => Number(first.isTriforce) - Number(second.isTriforce) || first.number - second.number)
  );
  // The list can be handed another area while it is open, one with no chart.
  $effect(() => {
    if (view === "charts" && !hasChart) view = "locations";
  });
  // Ho Ho and Blue Chu markers for this sector, clickable here rather than
  // on the map itself.
  const markerIcons = $derived(
    showingEverything || targetKind !== "sector" ? [] : getStaticSectorIcons(areaName)
  );

  // A sector asks its island, not the dungeon that shares its name: the
  // Forsaken Fortress sector has no doors, while the fortress under the map
  // has its boss door.
  function getCellEntrances(name: string, kind: "sector" | "area"): TrackerEntrance[] {
    return getEntrancesForArea(kind === "sector" ? getSectorAreaName(name) : name);
  }

  const matches = (haystack: string) => haystack.toLowerCase().includes(filter.trim().toLowerCase());
  const locations = $derived(filter ? allLocations.filter((location) => matches(location)) : allLocations);

  // Marked useless by hand, or crossed out by a foolish hint for as long as the
  // hint is there.
  const foolishEntrances = $derived(getFoolishEntrances());
  // Checked off for being somewhere foolish or left out of race mode, by a "no"
  // line or by Clear dead: a color of its own, so it doesn't look done.
  const forsakenLocations = $derived(getForsakenLocationKeys());
  const isForsaken = (location: string) =>
    isLocationCheckedByNote(location) || (isLocationMarked(location) && forsakenLocations.has(WWRSphereEngine.normalize(location)));
  function describeLocation(location: string): string {
    if (isForsaken(location) && !isLocationCheckedByNote(location)) {
      return "Checked, and nothing the seed needs can be there. Left-click to uncheck; right-click to assign an item.";
    }
    return getLocationMarkedTitle(location);
  }
  const isCrossedOut = (entrance: TrackerEntrance) => foolishEntrances.has(entrance.name) || isEntranceUseless(entrance);

  // Upstream filters an entrance on its original name as well as the area it
  // connects to, so typing an area name finds every entrance leading there.
  const matchingEntrances = $derived(
    filter ? entrances.filter((entrance) => matches(entrance.name) || matches(getEntranceListLabel(entrance))) : entrances
  );
  // Crossed-out entrances go to the bottom, out of the way of the ones still
  // worth trying. Both halves keep the order they came in.
  const uselessEntrances = $derived(new Set(matchingEntrances.filter(isCrossedOut)));
  const entranceList = $derived([
    ...matchingEntrances.filter((entrance) => !uselessEntrances.has(entrance)),
    ...uselessEntrances
  ]);
  // An exit is crossed out with the entrance that leads to it.
  const isExitUseless = ({ source }: TrackerExit) => Boolean(source && isCrossedOut(source));
  const exitList = $derived.by(() => {
    const rows = exits.map((row) => ({ ...row, label: getExitListLabel(row), useless: isExitUseless(row) }));
    const matching = filter
      ? rows.filter((row) => matches(row.label) || matches(row.exit.name) || matches(row.source?.name ?? ""))
      : rows;
    return [...matching.filter((row) => !row.useless), ...matching.filter((row) => row.useless)];
  });
  // An exit already used says what leads there, as that's what tells you it's
  // the one you've come out at again.
  const targets = $derived.by(() => {
    if (!selectedEntrance) return [];
    const pool = pickingDuplicate
      ? getDuplicateTargets(selectedEntrance).map(({ exit, source }) => ({
          target: exit,
          label: `${exit.connected} <- ${source ? getDoorSideLabel(source) : "?"}`
        }))
      : getTargetEntrances(selectedEntrance).map((target) => ({ target, label: target.connected }));
    return filter ? pool.filter(({ target, label }) => matches(target.name) || matches(label)) : pool;
  });
  // Two entrances come out at one exit in a decoupled seed, and only two, so
  // this is offered until they're recorded.
  const canPickDuplicate = $derived.by(() => {
    if (view === "targets" && selectedEntrance) return getDuplicateTargets(selectedEntrance).length > 0;
    if (view === "sources" && selectedExit) return getDuplicateSources(selectedExit.exit).length > 0;
    return false;
  });
  // The one recorded, then the ones you could have walked through: with every
  // pool mixed they are a few among a hundred and more. Crossed-out ones last,
  // as in the entrance list.
  const sources = $derived.by(() => {
    if (!selectedExit) return [];
    const { exit, source: recorded } = selectedExit;
    const rows = (pickingDuplicate ? getDuplicateSources(exit) : getSourceEntrances(exit, recorded))
      .map((source) => {
        const current = isEntranceConnected(source);
        const reachable = isSphereExitTraversable(source.parent, source.connected);
        const useless = isCrossedOut(source);
        const rank = current ? 0 : useless ? 3 : reachable ? 1 : 2;
        return { source, label: getDoorSideLabel(source), current, reachable, useless, rank };
      })
      .filter((row) => !filter || matches(row.label) || matches(row.source.name));
    return rows.sort((first, second) => first.rank - second.rank);
  });

  // Same column rule as before: fill down to 13 rows, then add a column, to
  // a maximum of 3.
  const maxRows = 13;
  const maxColumns = 3;
  const columnCount = $derived(Math.min(Math.ceil(locations.length / maxRows), maxColumns));
  const rowCount = $derived(Math.ceil(locations.length / Math.max(columnCount, 1)));
  const columns = $derived(
    Array.from({ length: columnCount }, (_, columnIndex) => locations.slice(columnIndex * rowCount, (columnIndex + 1) * rowCount))
  );

  function setView(next: DropListView) {
    view = next;
    filter = "";
    justRecorded = null;
    shownDoor = "";
    pickingDuplicate = false;
    if (next !== "targets") selectedEntrance = null;
    if (next !== "sources") selectedExit = null;
  }

  function handleContextMenu(event: MouseEvent) {
    event.preventDefault();
    // While an item is mid-drag, right-click's arm-for-assignment role is
    // suspended - the drag itself is what will place the item.
    if (ui.itemDrag) return;
    const option = (event.target as HTMLElement).closest<HTMLElement>(".location-drop-option");
    const location = option?.dataset.location;
    if (!location) return;
    if (ui.markStartingMode) {
      markLocationFoolish(location);
      return;
    }
    // Highlighting it, not letting go of it: with the setting on, that checks
    // it off too. One already checked - by hand or by a "no" line - is left be.
    const highlighting = ui.pendingLocationForItemAssignment !== location;
    if (highlighting && settings.highlightingLocationClearsIt && !isLocationMarked(location)) clearLocations([location]);
    onAssignRequest(location);
  }

  function clearAll() {
    // In mark mode, the area is marked foolish, as right-clicking it on the map does.
    if (ui.markStartingMode && (targetKind === "sector" || targetKind === "area")) {
      toggleFoolishMark("area", getFoolishMarkName(areaName, targetKind));
      return;
    }
    clearLocations(locations);
  }

  /**
   * Mark mode: a location clicked either way is marked foolish with a "no"
   * line. One its area's line already checks off is left to that line.
   */
  function markLocationFoolish(location: string) {
    toggleFoolishMark("location", location, isLocationCheckedByNote(location));
  }

  function onToggle(location: string) {
    // Completes a drag that was refined with a right-click: the item lands on
    // this exact location rather than the whole area.
    if (dropDraggedItemOnLocation(location)) {
      onClose();
      return;
    }
    if (ui.markStartingMode) {
      markLocationFoolish(location);
      return;
    }
    toggleLocationChecked(location);
  }

  function openTargets(entrance: TrackerEntrance) {
    setView("targets");
    selectedEntrance = entrance;
  }

  function chooseTarget(target: TrackerEntrance) {
    if (!selectedEntrance) return;
    const entrance = selectedEntrance;
    recordPath(entrance, target);
    setView("entrances");
    justRecorded = entrance;
  }

  function openSources(row: TrackerExit) {
    setView("sources");
    selectedExit = row;
  }

  function togglePickingDuplicate() {
    pickingDuplicate = !pickingDuplicate;
    filter = "";
    clearHoveredRowName();
    entranceColumn?.scrollTo(0, 0);
  }

  /** The entrance that leads to the exit - and, right-clicked, is useless. */
  function chooseSource(source: TrackerEntrance, useless = false) {
    if (!selectedExit || (useless && ui.itemDrag)) return;
    // The duplicate is one more way there. Anything else takes the place of
    // the entrance recorded.
    if (pickingDuplicate) recordPath(source, selectedExit.exit);
    else recordPathToExit(selectedExit.exit, source, selectedExit.source);
    if (useless) setPathUseless(source, true);
    setView("entrances");
  }

  /** On to the area the exit is in, at its entrances - the next one to walk through is there. */
  function goToExitArea(event: MouseEvent) {
    if (!exitArea) return;
    const { areaName: name, targetKind: kind, view: next } = exitArea;
    openLocationDropList(name, kind, event.clientX, event.clientY);
    setView(next);
    entranceColumn?.scrollTo(0, 0);
  }

  /**
   * Right-clicking an entrance crosses it out as useless, and again brings it
   * back. What only led to it goes with it (useless-chains.ts). One a foolish
   * hint crosses out has no mark to take off, unless it was marked as well.
   */
  function toggleUseless(entrance: TrackerEntrance) {
    if (ui.itemDrag || (foolishEntrances.has(entrance.name) && !isEntranceUseless(entrance))) return;
    setPathUseless(entrance, !isEntranceUseless(entrance));
    // The row has just moved out from under the pointer, which is not
    // something it hears about.
    hideRequirementTooltip();
    clearHoveredRowName();
  }

  /** What right-clicking an entrance does, for its row's title. */
  function describeUseless(entrance: TrackerEntrance, name = "it"): string {
    const foolish = foolishEntrances.has(entrance.name);
    if (!isEntranceUseless(entrance)) return foolish ? "useless: foolish" : `right-click to mark ${name} useless`;
    return foolish
      ? "useless: foolish, and marked by you - right-click to take your mark off"
      : "marked useless, right-click to bring it back";
  }

  /** Right-clicking an exit: that is where the entrance led, and it's useless. */
  function chooseUselessTarget(target: TrackerEntrance) {
    if (!selectedEntrance || ui.itemDrag) return;
    const entrance = selectedEntrance;
    chooseTarget(target);
    setPathUseless(entrance, true);
  }

  /** Clicking the chart that is already recorded here takes it off again. */
  function chooseChart(chart: string) {
    if (chart === sectorChart) clearChartAssignment(chart);
    else assignChartToSector(chart, areaName);
    setView("locations");
  }

  function clearEntrance(entrance: TrackerEntrance) {
    forgetPath(entrance);
  }

  /**
   * The side "back" button on a mouse. In the DOM it is button 3 - what
   * Windows calls XButton1, and what mouse software usually labels Mouse 4.
   * The default action is browser history back, which in a single-page app
   * would take the whole tracker off its only route, so it is always
   * suppressed while a sector menu is open.
   */
  function handleMouseBack(event: MouseEvent) {
    if (event.button !== 3) return;
    event.preventDefault();
    handleEscape();
  }

  function handleEscape() {
    if (pickingEnd) {
      setView("entrances");
      return;
    }
    if (view === "entrances" || view === "charts") {
      setView("locations");
      return;
    }
    onClose();
  }

  const normalizeLocation = WWRSphereEngine.normalize;
  // What is recorded at each location, built once for the list rather than
  // scanned per row.
  const placedItems = $derived(
    new Map(sphere.placements.map((placement) => [normalizeLocation(placement.location), placement.item]))
  );
</script>

<svelte:window
  onkeydown={(event) => event.key === "Escape" && handleEscape()}
  onmousedown={handleMouseBack}
  onauxclick={(event) => event.button === 3 && event.preventDefault()}
/>

<!-- An area with nothing to list still opens, and says so: a click that did
     nothing left it open whether the seed had anything there. It is also the
     only place to mark a sector's Ho Ho or Blue Chu. -->
{#if !showingEverything || allLocations.length || entrances.length || exits.length}
  <div class="location-drop-list" oncontextmenu={handleContextMenu}>
    <!-- The area's own artwork, half-transparent, so you can still tell
         which sector you're inside while reading the list. -->
    {#if !showingEverything}
      <div class="location-drop-backdrop" style="background-image: url({trackerAreaImage(areaName)})" aria-hidden="true"></div>
    {/if}
    <div class="location-drop-title">
      <button type="button" class="location-drop-action" onclick={onClose}>&times; Close</button>
      {#if pickingEnd}
        <button type="button" class="location-drop-action" onclick={() => setView("entrances")}>&larr; Back</button>
        {#if canPickDuplicate}
          <button
            type="button"
            class="location-drop-action"
            class:active={pickingDuplicate}
            aria-pressed={pickingDuplicate}
            title={view === "targets"
              ? "Came out of an exit you've already recorded? Choose from those. One exit in the seed has two entrances leading to it."
              : "Add a second entrance that leads here. One exit in the seed has two."}
            onclick={togglePickingDuplicate}
          >
            Duplicate exit?
          </button>
        {/if}
      {:else if (hasEntranceList || view === "entrances") && !showingAllEntrances && view !== "charts"}
        <button type="button" class="location-drop-action" onclick={() => setView(view === "locations" ? "entrances" : "locations")}>
          {view !== "locations" ? "Locations" : ui.showExits ? "Exits" : "Entrances"}
        </button>
      {/if}
      {#if exitArea}
        <button
          type="button"
          class="location-drop-action"
          title="Open the {exitArea.view} of {exitArea.areaName}"
          onclick={goToExitArea}
        >
          Go to exit area &rarr;
        </button>
      {/if}
      {#if hasChart && !pickingEnd}
        <button
          type="button"
          class="location-drop-action"
          title={view === "charts"
            ? "Back to the locations"
            : sectorChart
              ? `${sectorChart} leads here - click to change it`
              : "Set which chart leads to this island"}
          onclick={() => setView(view === "charts" ? "locations" : "charts")}
        >
          {view === "charts" ? "← Back" : `Chart: ${sectorChart ? getChartShortName(sectorChart) : "?"}`}
        </button>
      {/if}
      {#if markerIcons.length}
        <div class="location-drop-markers">
          {#each markerIcons as icon (icon.id)}
            <MapIcon {icon} />
          {/each}
        </div>
      {/if}
      {#if view === "locations" && !showingEverything && allLocations.length}
        <button type="button" class="location-drop-action" onclick={clearAll}>Clear All</button>
      {/if}
    </div>

    <!-- Entrance lists only: a location list rarely outgrows the map area, so
         a filter there is a row of chrome for nothing. -->
    {#if (view !== "locations" && view !== "charts") || showingEverything}
      <label class="location-drop-filter">
        <span>Filter:</span>
        <input type="text" bind:value={filter} spellcheck="false" autocomplete="off" />
      </label>
    {/if}

    {#if view === "locations"}
      {#if !allLocations.length && !showingEverything}
        <p class="location-drop-empty">
          {hasEntranceList || !hasShuffledEntrances()
            ? "No locations to check here."
            : `No locations to check here, and no shuffled ${ui.showExits ? "exits" : "entrances"}.`}
        </p>
      {/if}
      <div class="location-drop-columns" style="--location-column-count: {columnCount}">
        {#each columns as column, columnIndex (columnIndex)}
          <div class="location-drop-column">
            {#each column as location (location)}
              <button
                type="button"
                class="location-drop-option"
                class:rando-marked={isLocationMarked(location)}
                class:note-marked={isForsaken(location)}
                class:inaccessible={!isLocationAccessible(location)}
                class:pulsing={ui.pendingLocationForItemAssignment === location}
                data-location={location}
                title={ui.markStartingMode
                  ? 'Click to mark foolish with a "no" line in the hint notes - again to take it out'
                  : describeLocation(location)}
                onclick={() => onToggle(location)}
                onmouseenter={(event) => {
                  // The row shows a shortened name, so half a dozen of them
                  // read "Cave Chest" - the whole one goes under the grid.
                  showHoveredRowName(location);
                  showRequirements(event, location);
                }}
                onmouseleave={() => {
                  clearHoveredRowName();
                  hideRequirementTooltip();
                }}
              >
                <!-- What is recorded here, outermost: the sphere number and the
                     name keep their places whether or not an item is shown. -->
                {#if settings.showPlacedItemIcons && placedItems.get(normalizeLocation(location))}
                  <img
                    class="location-drop-item"
                    src={itemImage(placedItems.get(normalizeLocation(location))!)}
                    alt={placedItems.get(normalizeLocation(location))}
                    title={placedItems.get(normalizeLocation(location))}
                  />
                {/if}
                <!-- Sphere number sits left of the name; "?" when it depends on an
                     unassigned item, "-" when the logic can't reach it. Empty
                     when sphere calculation is off, and then it takes no room. -->
                {#if getLocationSphereLabel(location)}
                  <span class="location-drop-sphere">{getLocationSphereLabel(location)}</span>
                {/if}
                <span class="location-drop-name">
                  {showingEverything ? location : location.replace(`${getAreaFromLocation(location)} - `, "")}
                </span>
              </button>
            {/each}
          </div>
        {/each}
      </div>
    {:else if view === "entrances" && ui.showExits}
      {#if !exits.length}
        <p class="location-drop-empty">No exits here.</p>
      {/if}
      <div class="location-drop-column entrance-drop-column" bind:this={entranceColumn}>
        {#each exitList as { exit, source, label, useless } (`${exit.name} <- ${source?.name ?? ""}`)}
          <div class="entrance-drop-row" class:door-shown={exit.name === shownDoor} data-door={exit.name}>
            <!-- Right-clicking is for the entrance that leads here, so it does
                 nothing until there is one. -->
            <button
              type="button"
              class="location-drop-option entrance-drop-option"
              class:entrance-known={source !== null}
              class:entrance-useless={useless}
              title={!source
                ? `${exit.name} - click to set which entrance leads here`
                : `${exit.name}, reached from ${source.name} - ${describeUseless(source, "that entrance")}`}
              onclick={() => openSources({ exit, source })}
              oncontextmenu={() => source && toggleUseless(source)}
              onmouseenter={(event) => {
                showHoveredRowName(getEntranceDescription(exit));
                // How to get to the entrance that leads here, and through it.
                if (source) showRequirements(event, source.name, "entrance");
              }}
              onmouseleave={() => {
                clearHoveredRowName();
                hideRequirementTooltip();
              }}
            >
              <span class="location-drop-name">{label}</span>
            </button>
            {#if source}
              <button
                type="button"
                class="location-drop-action entrance-drop-clear"
                title="Forget which entrance leads here"
                onclick={() => forgetPathToExit(exit, source)}>&times;</button
              >
            {/if}
          </div>
        {/each}
      </div>
    {:else if view === "entrances"}
      <div class="location-drop-column entrance-drop-column" bind:this={entranceColumn}>
        {#each entranceList as entrance (entrance.name)}
          {@const useless = uselessEntrances.has(entrance)}
          <div class="entrance-drop-row" class:door-shown={entrance.name === shownDoor} data-door={entrance.name}>
            <button
              type="button"
              class="location-drop-option entrance-drop-option"
              class:inaccessible={!isSphereExitTraversable(entrance.parent, entrance.connected)}
              class:entrance-known={isEntranceConnected(entrance)}
              class:entrance-useless={useless}
              title="{entrance.name} - {describeUseless(entrance)}"
              onclick={() => openTargets(entrance)}
              oncontextmenu={() => toggleUseless(entrance)}
              onmouseenter={(event) => {
                showHoveredRowName(getEntranceDescription(entrance));
                // The same breakdown the location rows show, for the door:
                // what it takes to stand there and open it.
                showRequirements(event, entrance.name, "entrance");
              }}
              onmouseleave={() => {
                clearHoveredRowName();
                hideRequirementTooltip();
              }}
            >
              <span class="location-drop-name">{getEntranceListLabel(entrance)}</span>
            </button>
            <!-- Only a directly recorded entrance can be forgotten. One that
                 is merely implied by its coupled partner has to be cleared
                 from that partner instead. -->
            {#if isEntranceRecordedDirectly(entrance)}
              <button
                type="button"
                class="location-drop-action entrance-drop-clear"
                title="Forget where this entrance led"
                onclick={() => clearEntrance(entrance)}>&times;</button
              >
            {/if}
          </div>
        {/each}
      </div>
    {:else if view === "charts"}
      <p class="entrance-drop-prompt">Which chart leads to {areaName}?</p>
      <div class="chart-drop-grid">
        {#each chartChoices as entry (entry.chart)}
          {@const held = isChartAcquired(entry.chart)}
          <button
            type="button"
            class="chart-cell"
            class:armed={entry.chart === sectorChart}
            title={entry.chart === sectorChart ? `${entry.chart} - click to take it off this island` : entry.chart}
            onclick={() => chooseChart(entry.chart)}
          >
            <span class="chart-cell-icon">
              <img
                src={held
                  ? trackerAsset(entry.isTriforce ? "Triforce Chart Open" : "Treasure Chart Open")
                  : itemImage(entry.chart)}
                alt={entry.chart}
              />
              <span class="chart-cell-number">{entry.number}</span>
            </span>
          </button>
        {/each}
      </div>
    {:else if selectedEntrance}
      <p class="entrance-drop-prompt">
        {pickingDuplicate ? "Which used exit" : "Where"} did {getEntranceSourceLabel(selectedEntrance)} lead to?
      </p>
      <div class="location-drop-column entrance-drop-column" bind:this={entranceColumn}>
        {#each targets as { target, label } (target.name)}
          <button
            type="button"
            class="location-drop-option entrance-drop-option"
            title="{target.name} - right-click to also mark {getEntranceSourceLabel(selectedEntrance)} useless"
            onclick={() => chooseTarget(target)}
            oncontextmenu={() => chooseUselessTarget(target)}
            onmouseenter={() => showHoveredRowName(getEntranceDescription(target))}
            onmouseleave={clearHoveredRowName}
          >
            <span class="location-drop-name">{label}</span>
          </button>
        {/each}
      </div>
    {:else if selectedExit}
      <p class="entrance-drop-prompt">
        Which {pickingDuplicate ? "other entrance" : "entrance"} leads to {getDoorSideLabel(selectedExit.exit)}?
      </p>
      <div class="location-drop-column entrance-drop-column" bind:this={entranceColumn}>
        {#each sources as { source, label, current, reachable, useless } (source.name)}
          <button
            type="button"
            class="location-drop-option entrance-drop-option"
            class:inaccessible={!reachable}
            class:entrance-known={current}
            class:entrance-useless={useless}
            title={useless ? `${source.name} - marked useless` : `${source.name} - right-click to also mark it useless`}
            onclick={() => chooseSource(source)}
            oncontextmenu={() => chooseSource(source, true)}
            onmouseenter={() => showHoveredRowName(getEntranceDescription(source))}
            onmouseleave={clearHoveredRowName}
          >
            <span class="location-drop-name">{label}</span>
          </button>
        {/each}
      </div>
    {/if}
  </div>
{/if}

<style>
  .location-drop-filter {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 2px 6px 4px;
    font-size: 12px;
  }

  .location-drop-filter input {
    flex: 1;
    min-width: 0;
    font: inherit;
    padding: 1px 4px;
  }

  /* Above the island's art, as the locations are: under it, every color in
     the list washed out, and a crossed-out entrance all but vanished. */
  .entrance-drop-column {
    position: relative;
    z-index: 1;
    overflow-y: auto;
  }

  .entrance-drop-row {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .entrance-drop-row.door-shown {
    border-radius: 3px;
    animation: door-shown 0.6s ease-in-out 3;
  }

  @keyframes door-shown {
    50% {
      background: rgba(255, 255, 255, 0.85);
    }
  }

  .entrance-drop-option {
    flex: 1;
    min-width: 0;
    text-align: left;
  }

  .entrance-drop-clear {
    flex: none;
  }

  /* The chart menu's cells, seven to a row as there, over the island's art. */
  .chart-drop-grid {
    position: relative;
    z-index: 1;
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    grid-auto-rows: 40px;
    gap: 4px;
  }

  .entrance-drop-prompt {
    position: relative;
    z-index: 1;
    margin: 0;
    padding: 2px 6px 4px;
    font-size: 13px;
    font-weight: 600;
  }
</style>
