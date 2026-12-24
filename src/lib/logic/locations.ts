// Ported from dev/app/app.js (getAvailableLocations, sortLocationsBySourceOrder,
// getLocationCheckedId, isLocationLocallyChecked, isLocationMarked,
// getLocationMarkedTitle, toggleLocationChecked, getAreaLocationChoices).
// randoMarkedLocationKeys stays unported - it came from the deliberately
// excluded autosave-polling feature, so isLocationMarked is exactly equivalent
// to the local-checked test.
import { WWRSphereEngine } from "$lib/logic";
import { BOSS_LOCATIONS, TRACKED_AREAS, LOCATION_ORDER_OVERRIDES } from "$lib/gameData";
import { getAreaFromLocation, unique } from "$lib/logic/data-loading";
import {
  findEntranceIslands,
  getEntranceConnection,
  getEntrancesForArea,
  getLocationRegions,
  getOwnRegion,
  getSectorAreaName,
  getLocationWorldArea,
  getShuffledEntrances,
  getUsualLocationRegions,
  isEntranceConnected,
  isLocationAreaDiscovered
} from "$lib/logic/entrances";
import { data } from "$lib/state/data.svelte";
import { checked, setChecked } from "$lib/state/checked.svelte";
import { settings } from "$lib/state/settings.svelte";
import { sphereAnalysisCache } from "$lib/state/sphere-analysis.svelte";
import { hints, hintsRevision } from "$lib/state/hints.svelte";
import { sphere } from "$lib/state/sphere.svelte";

const normalize = WWRSphereEngine.normalize;

// location_data.yaml's own ordering when a seed is synced, so drop lists read
// in the same order as the randomizer's tracker.
function sortLocationsBySourceOrder(locations: string[]): string[] {
  const ordered = [...locations];
  const order = data.locationOrder;
  if (order) {
    ordered.sort(
      (first, second) =>
        (order.get(normalize(first)) ?? Number.MAX_SAFE_INTEGER) - (order.get(normalize(second)) ?? Number.MAX_SAFE_INTEGER)
    );
  }

  LOCATION_ORDER_OVERRIDES.forEach(({ location, after }) => {
    const index = ordered.findIndex((candidate) => normalize(candidate) === normalize(location));
    if (index < 0) return;

    const [entry] = ordered.splice(index, 1);
    const afterIndex = ordered.findIndex((candidate) => normalize(candidate) === normalize(after));
    ordered.splice(afterIndex < 0 ? index : afterIndex + 1, 0, entry);
  });

  return ordered;
}

/**
 * The seed's randomized location pool. Falls back to the full bundled pool
 * when no config.yaml has been synced (data.filteredLocationKeys is null).
 */
let availableLocationsCache: {
  locations: string[];
  keys: Set<string> | null;
  order: Map<string, number> | null;
  result: string[];
} | null = null;

/**
 * The seed's location pool, filtered and in source order.
 *
 * Memoised on the identity of the three pieces of `data` it reads, which
 * applySphereLogic replaces wholesale rather than mutating. Rebuilding meant
 * filtering and sorting ~300 locations - normalising each one twice - on every
 * call, and this sits under every reachability lookup: about 70 per
 * requirement tooltip, plus once per dungeon inside the own-dungeon-key pools.
 *
 * Callers only ever read or .filter() the result, so handing back the same
 * array is safe; nothing sorts or pushes into it in place.
 */
export function getAvailableLocations(): string[] {
  const keys = data.filteredLocationKeys;
  const order = data.locationOrder;
  if (
    availableLocationsCache &&
    availableLocationsCache.locations === data.locations &&
    availableLocationsCache.keys === keys &&
    availableLocationsCache.order === order
  ) {
    return availableLocationsCache.result;
  }

  const locations = keys ? data.locations.filter((location) => keys.has(normalize(location))) : data.locations;
  const result = sortLocationsBySourceOrder(locations);
  availableLocationsCache = { locations: data.locations, keys, order, result };
  return result;
}

export function getLocationCheckedId(location: string): string {
  return `sphere-location-checked:${normalize(location)}`;
}

export function isLocationLocallyChecked(location: string): boolean {
  return Boolean(checked[getLocationCheckedId(location)]);
}

const NO_NOTE_CHECKS = new Set<string>();
let noteCheckCache: {
  revision: number;
  available: string[];
  raceMode: boolean;
  hasLines: boolean;
  doors: string;
  keys: Set<string>;
} | null = null;

/**
 * The bosses a "no" line naming a whole area leaves alone, as their locations.
 *
 * A boss's heart container is also how the tracker records the boss beaten.
 * In race mode a dungeon hinted foolish can still be a required one - nothing
 * in it moves the seed on, but its boss has to fall all the same - so checking
 * the boss off with the rest would show it beaten. Clear dead checks off the
 * ones race mode leaves out. Beating Ganondorf is the goal, never a check.
 */
function getNoteKeptBossLocations(raceMode: boolean): Set<string> {
  const bosses = raceMode ? Object.keys(BOSS_LOCATIONS) : ["Ganondorf"];
  return new Set(bosses.map((boss) => normalize(BOSS_LOCATIONS[boss])));
}

/**
 * Every location a "no" line in the hint notes checks off, normalized.
 *
 * Worked out from the lines each time they change rather than written into
 * the checked state, so deleting the line unchecks them again - and so they
 * can be told apart from a check made by hand. An area's checks are the ones
 * its list on the map shows and any in dungeons found behind its entrances,
 * which can grow as entrances are recorded, so the recorded entrances are part
 * of what this is kept against. A line naming a boss's location itself checks
 * it off.
 */
export function getNoteCheckedLocationKeys(): Set<string> {
  const revision = hintsRevision.value;
  const available = getAvailableLocations();
  const raceMode = normalize(String(data.sphereOptions.progression_dungeons ?? "")) === "race mode";
  const sameLines = noteCheckCache?.revision === revision && noteCheckCache.available === available && noteCheckCache.raceMode === raceMode;
  // No "no" lines at all: nothing to check off, whatever the entrances say.
  if (sameLines && !noteCheckCache!.hasLines) return NO_NOTE_CHECKS;
  const doors = JSON.stringify([sphere.entranceConnections, sphere.entranceMappings]);
  if (sameLines && noteCheckCache!.doors === doors) return noteCheckCache!.keys;

  const lines = hints.filter((hint) => hint.type === "no" && !hint.needsReview);
  const kept = getNoteKeptBossLocations(raceMode);
  const keys = new Set<string>();
  lines.forEach((hint) => {
    (hint.checks ?? []).forEach((check) => {
      if (check.kind === "location") {
        keys.add(normalize(check.name));
        return;
      }
      // Shuffled, a dungeon is found behind an island's entrances like any
      // other room there. Unshuffled, it is its own place to rule out: Clear
      // dead does, but its keys may be worth going in for.
      const inside = getShuffledEntrances().length ? getFoolishAreaLocations(check.name) : getSphereHintAreaLocations(check.name);
      inside
        .map(normalize)
        .filter((key) => !kept.has(key))
        .forEach((key) => keys.add(key));
    });
  });
  noteCheckCache = { revision, available, raceMode, hasLines: lines.length > 0, doors, keys: keys.size ? keys : NO_NOTE_CHECKS };
  return noteCheckCache.keys;
}

/** Checked off by a "no" line in the hint notes. */
export function isLocationCheckedByNote(location: string): boolean {
  return getNoteCheckedLocationKeys().has(normalize(location));
}

export function isLocationMarked(location: string): boolean {
  return isLocationLocallyChecked(location) || isLocationCheckedByNote(location);
}

export function getLocationMarkedTitle(location: string): string {
  if (isLocationCheckedByNote(location)) return 'Checked by a "no" line in the hint notes - remove the line to uncheck it. Right-click to assign an item.';
  if (isLocationLocallyChecked(location)) return "Checked locally. Left-click to uncheck; right-click to assign an item.";
  return "Left-click to check; right-click to assign an item.";
}

/**
 * Clear All - the location list's button and right-clicking an area both end
 * up here.
 *
 * Right-clicking an area can bring the checks elsewhere that hang on the
 * cleared ones along (`withDependents`), with rightClickClearsDependentLocations
 * on, as the randomizer tracker does it: clearing Forbidden Woods also checks
 * Orca's letter, which Kalle Demos's defeat sends. The list's Clear All button
 * never does. Only ones in this seed's pool - the rest are not on the tracker
 * to check.
 *
 * Only for what this clear actually checks off. A heart container already
 * checked beforehand - by hand, or by a "no" line - was not cleared here, so
 * clearing the rest of its dungeon later leaves its letter alone.
 */
export function clearLocations(locations: string[], { withDependents = false }: { withDependents?: boolean } = {}): void {
  const cleared = [...locations];
  if (withDependents && settings.rightClickClearsDependentLocations) {
    const pool = new Map(getAvailableLocations().map((location) => [normalize(location), location]));
    locations.filter((location) => !isLocationMarked(location)).forEach((location) => {
      (data.outsideDependentLocations[normalize(location)] ?? []).forEach((dependent) => {
        const inPool = pool.get(normalize(dependent));
        if (inPool) cleared.push(inPool);
      });
    });
  }
  unique(cleared).forEach((location) => setChecked(getLocationCheckedId(location), true));
}

export function toggleLocationChecked(location: string): void {
  // The note decides this one: ticking it by hand as well would leave it
  // checked after the line is gone, without anything showing why.
  if (isLocationCheckedByNote(location)) return;
  const id = getLocationCheckedId(location);
  setChecked(id, !checked[id]);
}

/** The names an area's cell answers to, normalized. */
function getCellAreaKeys(areaName: string, targetKind: "sector" | "area"): string[] {
  const possibleAreas = [areaName];
  if (targetKind === "sector") {
    // Only the sector's own island. Keeping the bare name as well handed the
    // Forsaken Fortress sector every check inside the fortress, because the
    // dungeon carries that name too - and the fortress has its own cell.
    const sectorArea = getSectorAreaName(areaName);
    if (sectorArea !== areaName) possibleAreas.length = 0;
    possibleAreas.unshift(sectorArea);
  } else if (targetKind === "area") {
    // Found by either spelling, and answered with all of them. The location
    // pool calls the sea "Great Sea" while the world's own hint region is "The
    // Great Sea", so a hint that resolved to the pool's name matched none of
    // the region's locations: "sea to kalle" named an area with nothing in it,
    // and the tree it should have grown never had a root to grow from.
    const trackedArea = TRACKED_AREAS.find(
      (area) =>
        normalize(area.name) === normalize(areaName) ||
        area.matchNames.some((match) => normalize(match) === normalize(areaName))
    );
    if (trackedArea) possibleAreas.push(trackedArea.name, ...trackedArea.matchNames);
  }

  return unique(possibleAreas).map(normalize);
}

/**
 * The locations an area leads to now. What hints, foolish areas and Clear dead
 * mean by an area; its cell and list show getListedAreaLocations.
 */
export function getAreaLocationChoices(areaName: string, targetKind: "sector" | "area"): string[] {
  const areaKeys = getCellAreaKeys(areaName, targetKind);
  // The seed's randomized pool, for dungeon/misc cells as well as sectors.
  // Those two used to read a separate, wider set that ignored the
  // progression_* options, so a dungeon listed checks the seed never
  // randomizes (its Tingle Statue chest with progression_tingle_chests off,
  // say) and counted them in its own accessible/remaining fraction, while the
  // sector cells and the summary counted only the filtered pool.
  return getAvailableLocations().filter((location) => {
    // Where the check actually is now, which entrance randomizer can move:
    // the Horseshoe Cave chest belongs to Windfall once the Windfall bomb shop
    // door turns out to lead there. Falls back to the name when the world
    // graph has nothing to say about it.
    const regions = getLocationRegions(location);
    if (!regions.length) return !isLocationAreaDiscovered(location) ? false : areaKeys.includes(normalize(getAreaFromLocation(location)));
    return regions.some((region) => areaKeys.includes(normalize(region)));
  });
}

/**
 * The locations an area's cell and list show: the ones it leads to, or with
 * Locations set to Vanilla, the ones that are there without entrance
 * randomizer - behind entrances still to be found as well.
 */
export function getListedAreaLocations(
  areaName: string,
  targetKind: "sector" | "area",
  vanilla = settings.vanillaLocationLists
): string[] {
  if (!vanilla) return getAreaLocationChoices(areaName, targetKind);
  const areaKeys = getCellAreaKeys(areaName, targetKind);
  return getAvailableLocations().filter((location) => {
    const regions = getUsualLocationRegions(location);
    return (regions.length ? regions : [getAreaFromLocation(location)]).some((region) => areaKeys.includes(normalize(region)));
  });
}

// Ported from getSphereHintAreaLocations() (dev/app/app.js:2768).
export function getSphereHintAreaLocations(areaName: string): string[] {
  // A hint that says "Forsaken Fortress" means the fortress, not the water
  // around it - the sea there is its own hint region, "Forsaken Fortress
  // Sector". So a name the trackers know as a dungeon is read as one, even
  // though the map also has a sector by that name.
  const isTrackedArea = TRACKED_AREAS.some((area) => normalize(area.name) === normalize(areaName));
  const isSector = !isTrackedArea && data.sectors.some((sector) => normalize(sector) === normalize(areaName));
  return getAreaLocationChoices(areaName, isSector ? "sector" : "area");
}

/**
 * What a foolish hint for an area covers: the locations it leads to, and for an
 * island the ones in dungeons entered from it too, which the randomizer counts
 * as the island's. It stops where the entrances come out on another island.
 */
export function getFoolishAreaLocations(areaName: string): string[] {
  const found = getSphereHintAreaLocations(areaName);
  const island = getNamedIsland(areaName);
  if (!island) return found;
  const fromIsland = getAvailableLocations().filter((location) =>
    findEntranceIslands(getLocationWorldArea(location)).some((name) => normalize(name) === normalize(island))
  );
  return unique([...found, ...fromIsland]);
}

/** The island an area's name stands for, if it's one - a dungeon's name is the dungeon. */
function getNamedIsland(areaName: string): string {
  if (TRACKED_AREAS.some((area) => normalize(area.name) === normalize(areaName))) return "";
  const area = data.sphereWorld?.areas?.[normalize(getSectorAreaName(areaName))];
  return area?.island && normalize(area.island) === normalize(area.name) ? area.island : "";
}

/**
 * Whether everything needed to finish the run is in hand.
 *
 * Computed beside the other reachability sets (computeFinishable in
 * sphere-board-analysis) because it needs an inventory this module cannot
 * build without closing an import cycle.
 */
export function isFinishable(): boolean {
  return sphereAnalysisCache.finishable;
}

/** Whether the run is finishable and every boss it may ask for is beaten - see areBossesBeaten in sphere-board-analysis. */
export function isGoMode(): boolean {
  return sphereAnalysisCache.goMode;
}

/**
 * Which sphere the logic puts this location in, or null when it can't place
 * it (out of logic, or gated behind something unknown). Shown beside each
 * entry in the location list.
 */
export function getLocationSphere(location: string): number | null {
  const calculation = sphereAnalysisCache.calculation;
  if (!calculation) return null;
  const sphereNumber = calculation.locationSpheres[normalize(location)];
  return Number.isInteger(sphereNumber) ? sphereNumber : null;
}

/**
 * What to show in the location list's sphere column: the number when the
 * sphere is determinate, "?" when the location is only reachable thanks to an
 * item that's been acquired but not assigned to a location (so its own sphere
 * is unknown, and this one's can't be pinned down either), "-" when the logic
 * can't reach it at all.
 */
export function getLocationSphereLabel(location: string): string {
  // Nothing to say when the spheres are not being worked out - the list drops
  // the column rather than showing a row of dashes.
  if (!settings.sphereCalculation) return "";

  const sphereNumber = getLocationSphere(location);
  // No determinate sphere, but you can still walk in there with what you're
  // holding - "-" would read as unreachable and contradict the color.
  if (sphereNumber === null) return isLocationAccessible(location) ? "?" : "-";

  const certain = sphereAnalysisCache.certainLocationKeys;
  if (certain && !certain.has(normalize(location))) return "?";
  return String(sphereNumber);
}

/**
 * Whether the held inventory opens this location, used to color the location
 * list and drive the map's area fractions.
 *
 * Deliberately NOT the sphere calculation's reachable set: that withholds a
 * placed item until its own location is reachable, so anything obtained out of
 * logic - or recorded at a location that isn't reachable yet - left every
 * location behind it red despite the item being in hand. Spheres still use the
 * strict propagation; only the map reads this.
 */
export function isLocationAccessible(location: string): boolean {
  const key = normalize(location);
  const inventoryReachable = sphereAnalysisCache.inventoryReachableKeys;
  if (inventoryReachable) return inventoryReachable.has(key);

  // Before the first analysis lands, fall back to the calculation.
  const calculation = sphereAnalysisCache.calculation;
  if (!calculation) return false;
  return calculation.sphereLocations.some((sphere) => sphere.some((candidate) => normalize(candidate) === key));
}

/**
 * Every check in the seed's pool - what "View all locations" means.
 *
 * Deliberately not the union of the per-area lists. Those hide a check whose
 * area has not been found yet, because until then there is no honest sector to
 * file it under; this list is not organised by sector, so it has no such
 * problem and hiding would just make it wrong. With entrance randomizer on,
 * every interior starts undiscovered - the potion shop, Orca's house, the Rito
 * aerie - so the union quietly left out most of the shops and houses in the
 * game while claiming to be everything.
 */
export function getAllListedLocations(): string[] {
  return getAvailableLocations();
}

export interface AreaAccessibility {
  accessible: number;
  remaining: number;
  colorClass: "done" | "stuck" | "open";
  /** Any entrance here at all, recorded or not. */
  hasEntrances: boolean;
  /** Any entrance here still unrecorded, so the total is not yet knowable. */
  hasUndiscoveredEntrances: boolean;
}

// Ported from TrackerAreaWidget::updateArea() (tracker_area_widget.cpp:96-147
// upstream): remaining = not-yet-checked locations in this area; accessible =
// the subset of those currently logically reachable. Reads the same shared
// sphereAnalysisCache the sphere board and summary panel populate via their
// own dispatching $effect, rather than recomputing reachability per cell.
// The total reads "?" while the area still has an unrecorded entrance: what
// lies beyond it is unknown, so no honest count exists yet. Every dungeon
// shows this until its boss and miniboss doors are found. Counted by where
// locations are in vanilla, no entrance changes the total.
export function getAreaAccessibility(
  areaName: string,
  targetKind: "sector" | "area",
  vanilla = settings.vanillaLocationLists
): AreaAccessibility {
  const locations = getListedAreaLocations(areaName, targetKind, vanilla);
  const remainingLocations = locations.filter((location) => !isLocationMarked(location));
  const remaining = remainingLocations.length;

  // Same inventory-based question the location list asks - see
  // isLocationAccessible. Keeping the cell fractions on the sphere-propagated
  // set would have them disagree with the colors inside the cell's own list.
  const accessible = remainingLocations.filter((location) => isLocationAccessible(location)).length;

  const colorClass: AreaAccessibility["colorClass"] = remaining === 0 && accessible === 0 ? "done" : accessible === 0 ? "stuck" : "open";
  // The sector cell asks its island about entrances, not the dungeon that
  // shares its name - the Forsaken Fortress sector has no doors of its own.
  const cellArea = targetKind === "sector" ? getSectorAreaName(areaName) : areaName;
  const entrances = getEntrancesForArea(cellArea);
  const hasUndiscoveredEntrances = !vanilla && entrances.some((entrance) => !isEntranceConnected(entrance));

  return { accessible, remaining, colorClass, hasEntrances: entrances.length > 0, hasUndiscoveredEntrances };
}

/** What an area's cell shows under it, and in which color. */
export interface AreaCount {
  text: string;
  colorClass: AreaAccessibility["colorClass"];
}

/**
 * An area's location count as its cell shows it: "accessible/remaining", with
 * a "?" for a total not knowable while an entrance is unrecorded. An area the
 * seed puts nothing in reads as a dash - keyed on the area having no locations
 * or entrances at all, not on the counts being zero: a sector you have fully
 * checked also reads 0/0 and should keep showing that, and so should one with
 * only entrances, which still has a list worth opening.
 */
export function getAreaCount(
  areaName: string,
  targetKind: "sector" | "area",
  vanilla = settings.vanillaLocationLists
): AreaCount {
  const accessibility = getAreaAccessibility(areaName, targetKind, vanilla);
  const hasNoLocations = getListedAreaLocations(areaName, targetKind, vanilla).length === 0;
  const text =
    hasNoLocations && !accessibility.hasEntrances
      ? "-"
      : `${accessibility.accessible}/${accessibility.hasUndiscoveredEntrances ? "?" : accessibility.remaining}`;
  return { text, colorClass: accessibility.colorClass };
}

/**
 * The count of every area on the tracker's row of dungeons and misc areas -
 * what a browser source shows under them. Sent along with the run, since a
 * browser source works out no logic of its own. Always by the area that leads
 * to them: Vanilla is for finding your way around the lists, not for viewers.
 */
export function getTrackedAreaCounts(): Record<string, AreaCount> {
  return Object.fromEntries(TRACKED_AREAS.map((area) => [area.name, getAreaCount(area.name, "area", false)]));
}

/**
 * Whether coming out here means the door led anywhere new.
 *
 * An island exterior is open from the moment you can sail, so a door that
 * spits you out on Windfall has granted access to nothing: the checks there
 * were already yours, and none of them can be what a hint on the *other* side
 * of that door was pointing at. The sea and Hyrule are the same kind of place.
 * A dungeon is not - it names its own region but a door may well be the only
 * way in - so this asks about islands rather than about naming a region.
 */
function isAlreadyOpenPlace(area: { name: string; island?: string; hintRegion?: string } | undefined): boolean {
  if (!area) return true;
  if (area.name === "The Great Sea" || area.hintRegion === "Hyrule" || area.hintRegion === "The Great Sea") return true;
  return Boolean(area.island) && normalize(area.island!) === normalize(area.name);
}

/**
 * Areas you can walk to from here without going through another door.
 *
 * The walk stays inside the region it lands in. Without that it sails: an
 * island exterior has a plain exit to The Great Sea, and the sea reaches every
 * other island and the mailbox, so one door found on Forest Haven put 179
 * areas "behind" it and hung a path-hint icon on almost every check in the
 * game. Upstream's own walk refuses the same crossings (islands, Hyrule and
 * the sea) in Area::findEntrancePaths; regions cover those and the mailbox,
 * which is reachable from nineteen islands and belongs to none of them.
 */
function areasBehindDoor(destination: string): Set<string> {
  const world = data.sphereWorld;
  const reached = new Set<string>();
  if (!world?.areas || !destination) return reached;
  // Came out somewhere that was already open: the door is a shortcut, not a
  // way in, and nothing here belongs to whatever led into it.
  if (isAlreadyOpenPlace(world.areas[normalize(destination)])) return reached;

  const region = getOwnRegion(world.areas[normalize(destination)]);
  const pending = [destination];
  reached.add(normalize(destination));
  while (pending.length) {
    const current = pending.pop()!;
    const area = world.areas[normalize(current)];
    Object.values(area?.exits ?? {}).forEach((exit) => {
      const next = (exit as { name?: string }).name ?? "";
      if (!next || reached.has(normalize(next))) return;
      // A shuffled entrance is a door of its own: what lies past it belongs to
      // whatever that door turns out to lead to, not to this interior.
      if (world.shuffleEntranceByEdge?.[normalize(`${current} -> ${next}`)]) return;
      // A room that names no region of its own is part of whatever leads into
      // it, so it belongs here; one that names another region is a way out.
      const ownRegion = getOwnRegion(world.areas[normalize(next)]);
      if (ownRegion && ownRegion !== region) return;
      reached.add(normalize(next));
      pending.push(next);
    });
  }
  return reached;
}

/**
 * What sits behind the doors of an area that have actually been found.
 *
 * An area with no discovered entrance yields nothing: where its doors lead is
 * genuinely unknown, and guessing would mark checks that cannot hold the item.
 */
function getLocationsBehindDiscoveredEntrances(areaName: string): string[] {
  const interiors = new Set<string>();
  getEntrancesForArea(areaName)
    .filter((entrance) => !entrance.isReverse && isEntranceConnected(entrance))
    .forEach((entrance) => areasBehindDoor(getEntranceConnection(entrance)).forEach((area) => interiors.add(area)));

  if (!interiors.size) return [];
  return getAvailableLocations()
    .filter((location) => interiors.has(normalize(getLocationWorldArea(location))))
    .map(normalize);
}

/**
 * The locations a path hint is pointing into.
 *
 * One named area means its own locations, as it always has. Several means the
 * path item sits where all of them can reach - and crucially *not* among their
 * own checks: naming two areas is the randomizer saying the item is through a
 * door, somewhere both of them open onto. So each area is followed through the
 * doors that have been found, and the answer is what those have in common.
 * Before they meet, everything found behind either one is still a candidate;
 * where they meet on several areas at once, all of it counts.
 */
export function getPathHintAreaLocations(hint: { left: { name: string }; areas?: string[] }): string[] {
  return getSharedAreaLocations(hint.areas?.length ? hint.areas : [hint.left.name]);
}

/** Same question asked of a plain list of area names. */
export function getSharedAreaLocations(named: string[]): string[] {
  if (!named.length) return [];
  if (named.length < 2) return getSphereHintAreaLocations(named[0]).map(normalize);

  const behind = named.map((area) => getLocationsBehindDiscoveredEntrances(area));
  const shared = behind.reduce((left, right) => left.filter((location) => right.includes(location)));
  if (shared.length) return shared;
  // Not collapsed yet - keep whatever each side has turned up so far, which is
  // nothing at all until a door is found.
  return [...new Set(behind.flat())];
}
