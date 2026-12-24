// Which foolish areas are crossed out, and the entrances crossed out with them.
//
// A foolish area holds nothing the seed needs, and neither does anything behind
// its entrances, through any number of rooms and dungeons, up to where they come
// out in another area. Two things can still be worth going there for:
//
// - A boss race mode requires. It has to be beaten whatever it holds, so
//   upstream lets the area it is entered from be foolish all the same. With at
//   least as many path hints as required bosses, the hints and the marker on a
//   sector are trusted to say where those are. With fewer, one can be behind any
//   foolish area, so none is crossed out until everything behind it is explored.
// - Another area, where one of its entrances comes out at a part of it you can't
//   sail to, with something left to do. The randomizer counts what's there, and
//   behind the entrances there, as the other area's, so the hint says nothing
//   about it. A foolish area is only crossed out once none of the entrances in
//   it and behind it leads to such a spot, or still could.
//
// All of it is worked out from the hints as they are, never stored: take a hint
// back, and what it crossed out is back too.
import { WWRSphereEngine } from "$lib/logic";
import { BOSS_LOCATIONS, DUNGEON_REQUIRED_BOSSES, REQUIRED_BOSS_OPTION_KEYS, TRACKED_AREAS } from "$lib/gameData";
import { getMarkedSectors } from "$lib/logic/boss-markers";
import { getBossRequirements, getFoolishAreaNames, getRequiredBossCount, isRaceMode } from "$lib/logic/dead-locations";
import {
  getCoupledEdge,
  getEntranceConnection,
  getEntranceName,
  getOwnRegion,
  getSectorAreaName,
  getTargetEntrances,
  isEntranceUseless,
  type TrackerEntrance
} from "$lib/logic/entrances";
import { isLocationMarked } from "$lib/logic/locations";
import { isOwnDoor, isSamePath, type RecordedPath } from "$lib/logic/recorded-paths";
import { readChains } from "$lib/logic/useless-chains";
import { data } from "$lib/state/data.svelte";

const normalize = WWRSphereEngine.normalize;

type Chains = NonNullable<ReturnType<typeof readChains>>;

/** An area hinted foolish, and everything that is known to be behind it. */
interface FoolishArea {
  /** Its cell: a sector, or an area on the row under the map. */
  name: string;
  kind: "sector" | "misc" | "dungeon";
  /** Every place the hint covers, the area's own included. */
  places: Set<string>;
  doors: TrackerEntrance[];
  /** What a place counts as instead, going by its key - empty for a room that counts as wherever it's entered from. */
  regionOf: (key: string) => string;
}

/** The sectors to cross out on the map. */
export function getFoolishSectors(): Set<string> {
  return getCrossedOutCells("sector");
}

/** The areas to cross out on the row under the map, dungeons aside. */
export function getFoolishMiscAreas(): Set<string> {
  return getCrossedOutCells("misc");
}

/**
 * The dungeons to cross out, hinted foolish by name or by the island they are
 * entered from. None in race mode: a dungeon it leaves out holds nothing that
 * could be foolish, so one that is has a required boss to beat.
 */
export function getFoolishDungeons(): Set<string> {
  return isRaceMode() ? new Set() : getCrossedOutCells("dungeon");
}

function getCrossedOutCells(kind: FoolishArea["kind"]): Set<string> {
  return new Set(findCrossedOutAreas().areas.filter((area) => area.kind === kind).map((area) => area.name));
}

/**
 * The entrances crossed out for a foolish area, by name: the ones in it and
 * behind it, and the recorded paths that lead to nothing else. A dungeon being
 * foolish crosses none out by itself, only its island being so: what's in the
 * dungeon is dead, but which of its entrances are is left to the player.
 */
export function getFoolishEntrances(): Set<string> {
  const { areas: crossedOut, chains } = findCrossedOutAreas();
  const areas = crossedOut.filter((area) => area.kind !== "dungeon");
  if (!areas.length || !chains) return new Set();

  const covered = new Set(areas.flatMap((area) => [...area.places]));
  const crossed = new Set<string>();
  const cross = (door: TrackerEntrance) => {
    crossed.add(normalize(door.name));
    chains.cross(door);
  };
  const isCrossed = (door: TrackerEntrance) => {
    const edge = normalize(door.name);
    return crossed.has(edge) || crossed.has(getCoupledEdge(edge));
  };
  areas.forEach((area) => area.doors.forEach(cross));

  const leadsNowhere = (path: RecordedPath) => {
    if (covered.has(normalize(path.exit.connected))) return !isWayIntoHyrule(chains, path);
    // Only for a foolish entrance there: what goes with one marked by hand was
    // settled when it was marked, and may have been brought back since.
    return (
      chains.isDoneWith(path) &&
      chains.doors.some((door) => isCrossed(door) && !isSamePath(door, path) && chains.leadsTo(path.exit, door))
    );
  };
  // Each one crossed out can leave nothing else where another comes out.
  let open = chains.paths.filter((path) => !isCrossed(path.source));
  for (let found = true; found; ) {
    const left = open.filter((path) => {
      if (!leadsNowhere(path)) return true;
      cross(path.source);
      return false;
    });
    found = left.length < open.length;
    open = left;
  }
  return new Set(chains.doors.filter(isCrossed).map((door) => door.name));
}

/** Hyrule early is a way to Ganondorf, whatever else is there. */
function isWayIntoHyrule(chains: Chains, { exit }: RecordedPath): boolean {
  return chains.areas[normalize(exit.connected)]?.hintRegion === "Hyrule" && !chains.isSailable(exit.connected);
}

function findCrossedOutAreas(): { areas: FoolishArea[]; chains: Chains | null } {
  const named = new Set(getFoolishAreaNames().map(normalize));
  const chains = named.size ? readChains() : null;
  if (!chains) return { areas: [], chains: null };
  const isNamed = (area: (typeof TRACKED_AREAS)[number]) =>
    [area.name, ...area.matchNames].some((name) => named.has(normalize(name)));

  const sectors = data.sectors
    .filter((sector) => named.has(normalize(getSectorAreaName(sector))))
    .map((sector) => readFoolishArea(chains, sector, "sector", [getSectorAreaName(sector)]));
  const misc = TRACKED_AREAS.filter(
    // The seed ends in Ganon's Tower, so upstream never hints it foolish.
    (area) => !(area.name in DUNGEON_REQUIRED_BOSSES) && area.name !== "Ganon's Tower" && isNamed(area)
  ).map((area) => readFoolishArea(chains, area.name, "misc", [area.name, ...area.matchNames]));
  const starts = data.sphereWorld?.dungeonStarts ?? {};
  const dungeons = isRaceMode()
    ? []
    : TRACKED_AREAS.filter((area) => area.name in DUNGEON_REQUIRED_BOSSES).flatMap((area) => {
        const start = normalize(starts[normalize(area.name)] ?? "");
        const fromIsland = sectors.some((sector) => sector.places.has(start));
        return fromIsland || isNamed(area) ? [readFoolishArea(chains, area.name, "dungeon", [area.name], fromIsland)] : [];
      });

  const requirements = getBossRequirements();
  const marked = new Set(getMarkedSectors());
  const isBeaten = (boss: string) => isLocationMarked(BOSS_LOCATIONS[boss] ?? "");
  const canTrustHints = (Number(data.sphereOptions.path_hints) || 0) >= getRequiredBossCount();

  const withoutBoss = [...sectors, ...misc, ...dungeons].filter((area) => {
    const bosses = Object.keys(REQUIRED_BOSS_OPTION_KEYS).filter((boss) => area.places.has(normalize(`${boss} Battle Arena`)));
    const required = bosses.filter((boss) => requirements[boss] === "required");
    if (!required.every(isBeaten)) return false;
    // The marker is answered by a boss found there, and beaten.
    if (area.kind === "sector" && marked.has(area.name) && !required.length) return false;
    if (canTrustHints) return true;
    return (
      bosses.every((boss) => requirements[boss] === "unrequired" || isBeaten(boss)) &&
      area.doors.every((door) => getEntranceConnection(door) || isEntranceUseless(door))
    );
  });

  // Coming out in one of these is no use either.
  const covered = new Set(withoutBoss.flatMap((area) => [...area.places]));
  return { areas: withoutBoss.filter((area) => !canLeadPastHint(chains, area, covered)), chains };
}

/**
 * Whether an entrance in a foolish area, or behind it, leads somewhere the hint
 * says nothing about with something left to do, or still could. One marked
 * useless by hand is taken at its word.
 */
function canLeadPastHint(chains: Chains, area: FoolishArea, covered: Set<string>): boolean {
  const { areas } = chains;
  const decoupled = Boolean(data.sphereOptions.decouple_entrances);
  const doorsIn = getDoorsByPlace(chains);
  const exitOf = new Map(chains.paths.map(({ source, exit }) => [source.name, exit]));

  const seen = new Set<string>();
  const pending = area.doors.map((door) => ({ door, hinted: true }));
  while (pending.length) {
    const { door, hinted } = pending.pop()!;
    if (isEntranceUseless(door)) continue;
    const recorded = exitOf.get(door.name);
    // Coupled, a way back out is recorded with the way in.
    if (!recorded && getEntranceConnection(door)) continue;
    // Past the hint, an entrance that isn't explored can lead to anything.
    if (!recorded && !hinted) return true;

    for (const exit of recorded ? [recorded] : getTargetEntrances(door)) {
      const visit = `${hinted}|${exit.name}`;
      if (seen.has(visit)) continue;
      seen.add(visit);
      // Nothing is gained by coming out somewhere you can sail to.
      if (chains.isSailable(exit.connected)) continue;

      const into = normalize(exit.connected);
      const stillHinted = covered.has(into) || (hinted && !area.regionOf(into));
      for (const key of chains.getPlace(exit)) {
        // Hyrule early is a way to Ganondorf, whatever else is there.
        if (areas[key]?.hintRegion === "Hyrule" && !area.places.has(key)) return true;
        const isHinted = covered.has(key) || (stillHinted && !area.regionOf(key));
        if (!isHinted && chains.hasChecksLeft(key)) return true;
        (doorsIn.get(key) ?? [])
          .filter((next) => decoupled || !isOwnDoor(exit, next))
          .forEach((next) => pending.push({ door: next, hinted: isHinted }));
      }
    }
  }
  return false;
}

/**
 * Everything behind an area: on through its entrances as recorded, and any
 * rooms past them, up to where the randomizer stops counting it as the area's.
 * For an island that's another island or named region, with the dungeons entered
 * from it included (Area::findIslands, walked forwards). For anything else a
 * dungeon ends it too (Area::findHintRegions) - unless the dungeon is one that's
 * foolish for the island it is on.
 */
function readFoolishArea(
  chains: Chains,
  name: string,
  kind: FoolishArea["kind"],
  regionNames: string[],
  throughDungeons = kind === "sector"
): FoolishArea {
  const { areas } = chains;
  const regions = new Set(regionNames.map(normalize));
  // Upstream counts Hyrule as part of the sector it is entered from.
  if (regions.has(normalize("Tower of the Gods Sector"))) regions.add(normalize("Hyrule"));

  const doorsIn = getDoorsByPlace(chains);
  const shuffled = new Set(chains.doors.map((door) => normalize(door.name)));
  const regionOf = (key: string) =>
    normalize(throughDungeons ? areas[key]?.hintRegion || areas[key]?.island || "" : getOwnRegion(areas[key]));

  const places = new Set(Object.keys(areas).filter((key) => regions.has(normalize(getOwnRegion(areas[key])))));
  const doors: TrackerEntrance[] = [];
  const goTo = (area: string) => {
    const key = normalize(area);
    if (key && (!regionOf(key) || regions.has(regionOf(key)))) places.add(key);
  };
  // A set hands its loop what is added to it on the way.
  places.forEach((key) => {
    const area = areas[key];
    Object.values(area?.exits ?? {}).forEach((exit) => {
      if (!shuffled.has(normalize(getEntranceName(area.name, exit.name)))) goTo(exit.name);
    });
    (doorsIn.get(key) ?? []).forEach((door) => {
      doors.push(door);
      goTo(getEntranceConnection(door));
    });
  });
  return { name, kind, places, doors, regionOf };
}

function getDoorsByPlace(chains: Chains): Map<string, TrackerEntrance[]> {
  const doorsIn = new Map<string, TrackerEntrance[]>();
  chains.doors.forEach((door) => {
    const parent = normalize(door.parent);
    const doors = doorsIn.get(parent);
    if (doors) doors.push(door);
    else doorsIn.set(parent, [door]);
  });
  return doorsIn;
}
