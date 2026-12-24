<script lang="ts">
  // The chart menu, laid over the Item Tracker. It is the sea chart again -
  // 7x7, one cell per sector - because a chart's whole meaning is the island it
  // maps, and finding a chart on the board is really the question "which island
  // does this open?".
  //
  // A chart behaves like any other item here: drag it onto the map to record a
  // hint, or click it while a location is armed to record that the chart was
  // found there. Left-click with nothing armed marks it as held, which swaps
  // the closed chart for the opened one.
  //
  // In a seed that shuffles the charts the islands are not known, so the menu
  // is a list by number instead, and clicking a chart also asks the map which
  // island it leads to (ui.pendingChartAssignment). A left click there never
  // gives a chart up: right-click does, taking its island along.
  import {
    areChartsRandomized,
    getSectorCharts,
    getSectorForChart,
    isChartAcquired,
    setChartAcquired,
    toggleChartAcquired
  } from "$lib/logic/chart-tracking";
  import { trackerAsset } from "$lib/logic/tracker-images";
  import { itemImage } from "$lib/logic/images";
  import { settings, saveSettings } from "$lib/state/settings.svelte";
  import {
    ui,
    armChartAssignment,
    clearPendingChartAssignment,
    clearPendingLocationForItemAssignment
  } from "$lib/state/ui.svelte";
  import { askWhereChartLeads, answerArmedLocation } from "$lib/logic/assignment";
  import { beginItemDrag } from "$lib/logic/item-drag";

  const charts = $derived(getSectorCharts());
  const randomized = $derived(areChartsRandomized());
  // Sea-chart order is the default: the grid is the map, so a cell's position
  // is itself the answer. Sorting by number turns it into a checklist for
  // "which chart numbers am I still missing", which is the other way people
  // read them - and the only one while the charts are shuffled.
  const ordered = $derived(
    randomized || settings.chartSortByNumber
      ? [...charts].sort(
          (first, second) =>
            Number(first.isTriforce) - Number(second.isTriforce) || first.number - second.number
        )
      : charts
  );

  // Closed charts come from the item art (48px) rather than the tracker's own
  // 16px chart pips, which were far too coarse at this size. The opened ones
  // are already large enough.
  function chartImage(entry: { chart: string; isTriforce: boolean }): string {
    const acquired = isChartAcquired(entry.chart);
    if (entry.isTriforce) return acquired ? trackerAsset("Triforce Chart Open") : itemImage("Triforce Chart");
    return acquired ? trackerAsset("Treasure Chart Open") : itemImage("Treasure Chart");
  }

  function handleClick(chart: string) {
    if (ui.pendingLocationForItemAssignment) {
      // Marks the chart as found at the armed location, exactly as the item
      // grid does - or moves it there, if it was recorded somewhere already.
      // assignment.ts disarms the location itself.
      answerArmedLocation(chart, ui.pendingLocationForItemAssignment);
      // Just found, so the next thing to know is where it leads. Still armed
      // means it isn't recorded yet: the card picker has a question of its own
      // first, and asks this one after.
      if (!ui.pendingLocationForItemAssignment) askWhereChartLeads(chart);
      return;
    }
    if (randomized) {
      if (ui.pendingChartAssignment === chart) {
        clearPendingChartAssignment();
        return;
      }
      if (!isChartAcquired(chart)) setChartAcquired(chart, true);
      armChartAssignment(chart);
      return;
    }
    toggleChartAcquired(chart);
  }

  function handleRightClick(event: MouseEvent, chart: string) {
    event.preventDefault();
    if (ui.itemDrag) return;
    if (ui.pendingLocationForItemAssignment) {
      clearPendingLocationForItemAssignment();
      return;
    }
    if (randomized) {
      if (ui.pendingChartAssignment === chart) clearPendingChartAssignment();
      if (isChartAcquired(chart)) setChartAcquired(chart, false);
      return;
    }
    toggleChartAcquired(chart);
  }

  /** The island under a chart: its own, or the one found for it - "?" while held without. */
  function getCaption(entry: { chart: string; sector: string }): string {
    if (!randomized) return entry.sector;
    return getSectorForChart(entry.chart) || (isChartAcquired(entry.chart) ? "?" : "");
  }

  function getTitle(entry: { chart: string; sector: string }): string {
    if (!randomized) return `${entry.chart} - ${entry.sector}`;
    if (ui.pendingChartAssignment === entry.chart) return `Click the island ${entry.chart} leads to - click again to skip`;
    const sector = getSectorForChart(entry.chart);
    if (sector) return `${entry.chart} - ${sector} - click to move, right-click to clear`;
    return isChartAcquired(entry.chart)
      ? `${entry.chart} - click to set its island, right-click to clear`
      : `${entry.chart} - click when you have it, then click its island`;
  }

  let hovered: string | null = $state(null);
</script>

<div class="chart-menu" aria-label="Charts">
  <!-- Beside the charts rather than above them: the row above holds the
       toolbar buttons, and a control sitting against them was easy to hit by
       accident. -->
  {#if !randomized}
    <label class="chart-menu-sort" title="Order the charts by their number instead of by where they sit on the map">
      <input type="checkbox" bind:checked={settings.chartSortByNumber} onchange={saveSettings} />
      <span>Sort by number</span>
    </label>
  {/if}

  <div class="chart-menu-grid">
    {#each ordered as entry (entry.sector)}
      {@const acquired = isChartAcquired(entry.chart)}
      {@const caption = getCaption(entry)}
      <button
        type="button"
        class="chart-cell"
        class:acquired
        class:glow={ui.pendingLocationForItemAssignment !== null && hovered === entry.chart}
        class:armed={ui.pendingChartAssignment === entry.chart}
        title={getTitle(entry)}
        onpointerdown={(event) => beginItemDrag(entry.chart, event, () => handleClick(entry.chart), chartImage(entry))}
        oncontextmenu={(event) => handleRightClick(event, entry.chart)}
        onmouseenter={() => (hovered = entry.chart)}
        onmouseleave={() => (hovered = null)}
      >
        <span class="chart-cell-icon">
          <img src={chartImage(entry)} alt={entry.chart} />
          <span class="chart-cell-number">{entry.number}</span>
        </span>
        <span class="chart-cell-sector" class:unknown={caption === "?"}>{caption}</span>
      </button>
    {/each}
  </div>
</div>
