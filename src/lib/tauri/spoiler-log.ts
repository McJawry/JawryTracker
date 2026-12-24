// Loads a spoiler log as the run: the seed's settings, its entrances, its
// hints, the items its playthrough finds and where those charts lead, recorded
// the way the trackers record them by hand. Reading the file apart from applying it, so the caller can say which
// seed it is about to replace the run with before anything changes.
import { readTextFile } from "@tauri-apps/plugin-fs";
import { WWRSphereEngine } from "$lib/logic";
import { getHintNotes, parseSpoilerLog, type SpoilerLog } from "$lib/logic/spoiler-log";
import { hintNotes, updateHintsFromNotes } from "$lib/state/hints.svelte";
import { recordFoundItem } from "$lib/logic/assignment";
import { areChartsRandomized, assignChartToSector, isChartAcquired, sectorKey } from "$lib/logic/chart-tracking";
import { loadReferenceData } from "$lib/logic/data-loading";
import { clearDeadLocations } from "$lib/logic/dead-locations";
import { connectEntrance, getShuffledEntrances } from "$lib/logic/entrances";
import { getArenasBehindSector } from "$lib/logic/entrance-paths";
import { data } from "$lib/state/data.svelte";
import { getAvailableLocations } from "$lib/logic/locations";
import { getRandomStartingItemCount, refreshSphereStartingGear } from "$lib/logic/sphere-logic-loading";
import { resolveStartingGearItem } from "$lib/logic/starting-gear-items";
import { getYamlListSection } from "$lib/logic/yaml-helpers";
import { getSphereBlueChuJellyCount } from "$lib/logic/sphere-calculation";
import { BLUE_CHU_JELLY_SECTORS } from "$lib/gameData";
import { setCheckedMany } from "$lib/state/checked.svelte";
import { clearRun } from "$lib/state/new-run";
import { sphere, saveSphereState } from "$lib/state/sphere.svelte";
import { applySeedConfigText } from "./rando-sync";
import { saveTrackerAutosave } from "./tracker-autosave";
import { isTauriRuntime } from "./is-tauri";

const normalize = WWRSphereEngine.normalize;

export interface SpoilerReadResult {
  log: SpoilerLog | null;
  message: string;
}

export async function readSpoilerLogFile(): Promise<SpoilerReadResult> {
  if (!isTauriRuntime()) return { log: null, message: "Loading a spoiler log requires the desktop app." };

  const { open } = await import("@tauri-apps/plugin-dialog");
  const picked = await open({
    multiple: false,
    directory: false,
    filters: [{ name: "Spoiler log", extensions: ["txt"] }]
  });
  // Cancelled: no message, so the status line isn't left with an error.
  if (typeof picked !== "string") return { log: null, message: "" };

  try {
    const log = parseSpoilerLog(await readTextFile(picked));
    return log ? { log, message: "" } : { log: null, message: "That file isn't a Wind Waker HD Randomizer spoiler log." };
  } catch (error) {
    return { log: null, message: `Could not read that file: ${error instanceof Error ? error.message : String(error)}` };
  }
}

/** The log's name for an item, as the trackers record it. */
function toTrackerItem(item: string): string {
  // The dungeon row records a big key under the item pool's name.
  const bigKey = /^(.+) Big Key$/.exec(item);
  if (bigKey) return `${bigKey[1]} Boss Key`;
  // Keys, shards and charts keep their names; the rest take their grid cell's
  // ("Bombs" is the Bomb cell, every Tingle Statue the one statue cell).
  return resolveStartingGearItem(item) ?? item;
}

/**
 * The seed's random starting items: the starting inventory less the configured
 * starting gear. What else is left is the counted extras - necklaces, feathers,
 * jellies - which have no grid cell to land on.
 */
function getRandomStartingItems(log: SpoilerLog): string[] {
  const remaining = [...log.startingInventory];
  getYamlListSection(log.config, "starting_gear").forEach((gear) => {
    const index = remaining.findIndex((item) => normalize(item) === normalize(gear));
    if (index >= 0) remaining.splice(index, 1);
  });
  return remaining
    .map(resolveStartingGearItem)
    .filter((item): item is string => Boolean(item))
    .slice(0, getRandomStartingItemCount(log.config));
}

/**
 * In Race Mode, the sectors leading to the bosses the playthrough beats - the
 * marks the tracker reads the required bosses from. Unmarked, all six count as
 * required and Ganondorf never comes into reach.
 */
function markRequiredBossSectors(log: SpoilerLog): void {
  if (normalize(String(data.sphereOptions.progression_dungeons ?? "")) !== "race mode") return;
  const arenas = new Set(log.defeatedBosses.map((boss) => normalize(`${boss} Battle Arena`)));
  sphere.highlightedSectors = data.sectors.filter((sector) => getArenasBehindSector(sector).some((arena) => arenas.has(normalize(arena))));
  saveSphereState();
}

/**
 * Blue Chu Jellies for a playthrough that buys from the Potion Shop.
 *
 * The randomizer counts each Blue Chu Chu's jelly as an item it picks up on
 * the way, but its playthrough never lists them, and the tracker only knows
 * the jellies marked on the map. Without them the shop's fifteen stay out of
 * reach and the playthrough stops there. Which jellies the run collected the
 * log does not say, so just enough are marked, in map order.
 */
function markPotionShopJellies(log: SpoilerLog): void {
  if (!log.placements.some((placement) => /potion shop 15 blue chu/i.test(placement.location))) return;
  const needed = Math.max(0, 15 - getSphereBlueChuJellyCount());
  setCheckedMany(BLUE_CHU_JELLY_SECTORS.map((sector, index) => `blue-chu-jelly:${sector}:${index}`).slice(0, needed), true);
}

/**
 * The islands of the charts the playthrough finds. Not of the others: a
 * chart's island is only known by having it.
 */
function assignFoundCharts(log: SpoilerLog): void {
  if (!areChartsRandomized()) return;
  log.charts.forEach(({ chart, island }) => {
    const sector = data.sectors.find((candidate) => sectorKey(candidate) === sectorKey(island));
    if (sector && isChartAcquired(chart)) assignChartToSector(chart, sector);
  });
}

/** Replaces the run with the log's. */
export async function applySpoilerLog(log: SpoilerLog): Promise<{ ok: boolean; message: string }> {
  // The Settings window, where this runs, never loads the reference data -
  // nothing else there needs the location pool - and without it not one
  // location in the log matched a location the tracker knows.
  if (!data.loaded) await loadReferenceData();
  clearRun();
  // First, so the entrances and items below are read against this seed's
  // shuffle settings and starting gear.
  await applySeedConfigText(log.config);

  sphere.randomStartingItems = getRandomStartingItems(log);
  saveSphereState();
  refreshSphereStartingGear();

  // Before Clear dead below, which reads the not-required ones.
  hintNotes.value = getHintNotes(log).join("\n");
  updateHintsFromNotes();

  const entrancesByName = new Map(getShuffledEntrances().map((entrance) => [normalize(entrance.name), entrance]));
  const missed: string[] = [];
  log.entrances.forEach(({ entrance, target }) => {
    const source = entrancesByName.get(normalize(entrance));
    const destination = entrancesByName.get(normalize(target));
    if (source && destination) connectEntrance(source, destination);
    else missed.push(entrance);
  });

  // After the entrances: which boss a sector leads to is read off them.
  markRequiredBossSectors(log);
  markPotionShopJellies(log);

  const locationsByName = new Map(getAvailableLocations().map((location) => [normalize(location), location]));
  log.placements.forEach(({ location, item }) => {
    const known = locationsByName.get(normalize(location));
    if (!known || !recordFoundItem(toTrackerItem(item), known)) missed.push(`${item} at ${location}`);
  });

  assignFoundCharts(log);

  // Last, once everything it reads from is in: the marks, the entrances and
  // what has been found.
  clearDeadLocations();

  await saveTrackerAutosave();

  // The status line names the seed and nothing more, so anything that did not
  // land goes to the console rather than nowhere.
  if (missed.length) console.warn(`Spoiler log: not recorded - ${missed.join(", ")}`);
  return { ok: true, message: `Loaded ${log.hash || log.seed || "the spoiler log"}.` };
}
