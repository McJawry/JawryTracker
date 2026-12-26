// Charts, per island.
//
// Every sector on the sea chart has one chart that maps it, and the chart menu
// is that relationship laid out as the map itself. Which chart belongs to which
// island comes from CHART_FOR_ISLAND (gameData.ts); which island a sector *is*
// comes from the logic's own Chart_For_Island_N macros rather than from the
// order of the sector list, so the two can never drift apart.
//
// Ownership lives in the shared checked-state under a "chart:" prefix, the same
// way the shard column and the blue jellies do - it is per-run, it autosaves
// with everything else, and it keeps charts out of itemTrackerState, whose
// stage tables only describe the fixed inventory grid.
import { WWRSphereEngine } from "$lib/logic";
import { CHART_FOR_ISLAND } from "$lib/gameData";
import { checked, setChecked } from "$lib/state/checked.svelte";
import { data } from "$lib/state/data.svelte";
import { saveSphereState, sphere, trimSpherePlacementsForItem } from "$lib/state/sphere.svelte";

const normalize = WWRSphereEngine.normalize;

export interface SectorChart {
  sector: string;
  /** 1-49, the island's number on the sea chart. */
  island: number;
  /** "Treasure Chart 25" / "Triforce Chart 1". */
  chart: string;
  isTriforce: boolean;
  /** The number printed on the chart, which is not the island number. */
  number: number;
}

/**
 * Whether charts are worth tracking at all in this seed. With both chart
 * categories switched off they hold nothing that matters, so the menu and the
 * button that opens it have nothing to say. As elsewhere, a seed whose config
 * has not been synced says nothing either way, and silence is not "off".
 */
export function canTrackCharts(): boolean {
  const options = data.sphereOptions ?? {};
  const keys = ["progression_treasure_charts", "progression_triforce_charts"];
  if (!keys.some((key) => key in options)) return true;
  return keys.some((key) => Boolean(options[key]));
}

/**
 * Whether the seed shuffles which island each chart leads to. A chart's island
 * is then something to find out and record, and CHART_FOR_ISLAND says nothing.
 */
export function areChartsRandomized(): boolean {
  return canTrackCharts() && Boolean(data.sphereOptions?.randomize_charts);
}

export function getChartCheckedId(chart: string): string {
  return `chart:${normalize(chart)}`;
}

export function isChartAcquired(chart: string): boolean {
  return Boolean(checked[getChartCheckedId(chart)]);
}

export function setChartAcquired(chart: string, acquired: boolean): void {
  setChecked(getChartCheckedId(chart), acquired);
  // Not held after all, so not found anywhere either: its card goes too, as a
  // dungeon row's key gives up its own. Left behind, the board went on
  // holding a chart the menu says you don't have.
  if (!acquired) {
    trimSpherePlacementsForItem(chart, 0);
    // Nor can its island be known without having opened it.
    clearChartAssignment(chart);
  }
}

export function toggleChartAcquired(chart: string): void {
  setChartAcquired(chart, !isChartAcquired(chart));
}

// The grid calls it "Forsaken Fortress" while the world calls that area
// "Forsaken Fortress Sector", so names are compared with a trailing "sector"
// dropped from both - the same rule the engine's own sameSector() uses.
export const sectorKey = (name: string) => normalize(name).replace(/\s+sector$/, "");

/** The world's own (normalized) name for a sector's area, by which it keys the chart macros. */
function getChartArea(sector: string): string {
  const macros = data.sphereWorld?.chartMacroByIsland;
  if (!macros) return "";
  const key = normalize(sector);
  if (macros[key]) return key;
  const wanted = sectorKey(sector);
  return Object.keys(macros).find((area) => sectorKey(area) === wanted) ?? "";
}

const macroIslandNumber = (macro: string) => Number(macro.match(/(\d+)\s*$/)?.[1] ?? 0);

/** Island number for a sector, read from the logic's own chart macros. */
export function getIslandNumber(sector: string): number {
  return macroIslandNumber(data.sphereWorld?.chartMacroByIsland?.[getChartArea(sector)] ?? "");
}

/** An island's name as the randomizer writes it - "Forsaken Fortress Sector", say - from its number. */
export function getIslandName(island: number): string {
  const world = data.sphereWorld;
  const area = Object.entries(world?.chartMacroByIsland ?? {}).find(([, macro]) => macroIslandNumber(macro) === island)?.[0];
  return (area && world?.areas?.[area]?.name) || "";
}

const findAssignment = (chart: string) =>
  Object.entries(sphere.chartMappings).find(([name]) => normalize(name) === normalize(chart));

/** The sector a chart has been recorded as leading to, or "" while that is not known. */
export function getSectorForChart(chart: string): string {
  return findAssignment(chart)?.[1] ?? "";
}

/** The chart recorded as leading to a sector, or "". */
export function getChartForSector(sector: string): string {
  const wanted = sectorKey(sector);
  return Object.entries(sphere.chartMappings).find(([, assigned]) => sectorKey(assigned) === wanted)?.[0] ?? "";
}

/**
 * Records which island a chart leads to. One island has one chart, so any
 * other recorded there gives it up. Reading the island off a chart means
 * having it, so it counts as held from here on as well.
 */
export function assignChartToSector(chart: string, sector: string): void {
  const previous = getChartForSector(sector);
  if (previous) delete sphere.chartMappings[previous];
  const moved = findAssignment(chart)?.[0];
  if (moved) delete sphere.chartMappings[moved];
  sphere.chartMappings[chart] = sector;
  saveSphereState();
  if (!isChartAcquired(chart)) setChartAcquired(chart, true);
}

/** Forgets where a chart leads. It stays held. */
export function clearChartAssignment(chart: string): void {
  const assigned = findAssignment(chart)?.[0];
  if (!assigned) return;
  delete sphere.chartMappings[assigned];
  saveSphereState();
}

/**
 * The recorded islands as the logic engine takes them, under the world's own
 * area names. Nothing in a seed that leaves the charts alone: the engine has
 * their islands from its macros.
 */
export function getLogicChartMappings(): Record<string, string> {
  if (!areChartsRandomized()) return {};
  return Object.fromEntries(
    Object.entries(sphere.chartMappings)
      .map(([chart, sector]) => [chart, getChartArea(sector)])
      .filter(([, area]) => area)
  );
}

/** The recorded islands as one string, for the caches whose answers turn on them. */
export function getChartMappingsKey(): string {
  return Object.entries(getLogicChartMappings())
    .map(([chart, area]) => `${normalize(chart)}>${area}`)
    .sort()
    .join("|");
}

/** "7", or "Triforce 1": a chart's name where there is only room for its number. */
export function getChartShortName(chart: string): string {
  return chart.replace(/^Treasure Chart /i, "").replace(/^Triforce Chart /i, "Triforce ");
}

/**
 * Every sector paired with the chart that maps it, in sea-chart order. A
 * sector the logic has no island number for is left out rather than guessed
 * at - that only happens when the logic files have not loaded yet.
 */
export function getSectorCharts(): SectorChart[] {
  return data.sectors
    .map((sector) => {
      const island = getIslandNumber(sector);
      const chart = CHART_FOR_ISLAND[island] ?? "";
      if (!island || !chart) return null;
      const isTriforce = /^triforce/i.test(chart);
      return { sector, island, chart, isTriforce, number: Number(chart.match(/(\d+)$/)?.[1] ?? 0) };
    })
    .filter((entry): entry is SectorChart => entry !== null);
}

/** Charts marked as held, for the sphere logic's inventory. */
export function getAcquiredCharts(): string[] {
  return getSectorCharts()
    .filter((entry) => isChartAcquired(entry.chart))
    .map((entry) => entry.chart);
}
