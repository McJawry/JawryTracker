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
//   sail to, with something left to do. The hint says nothing about that.
//
// All of it is worked out from the hints as they are, never stored: take a hint
// back, and what it crossed out is back too.
import { WWRSphereEngine } from "$lib/logic";
import { BOSS_LOCATIONS, DUNGEON_REQUIRED_BOSSES, REQUIRED_BOSS_OPTION_KEYS, TRACKED_AREAS } from "$lib/gameData";
import { getMarkedSectors } from "$lib/logic/boss-markers";
import { getBossRequirements, getFoolishAreaNames, getRequiredBossCount } from "$lib/logic/dead-locations";
import {
  getCoupledEdge,
  getEntranceConnection,
  getEntranceName,
  getSectorAreaName,
  isEntranceUseless,
  type TrackerEntrance
} from "$lib/logic/entrances";
import { isLocationMarked } from "$lib/logic/locations";
import { isSamePath, type RecordedPath } from "$lib/logic/recorded-paths";
import { readChains } from "$lib/logic/useless-chains";
import { data } from "$lib/state/data.svelte";

const normalize = WWRSphereEngine.normalize;

type Chains = NonNullable<ReturnType<typeof readChains>>;

/** An area hinted foolish, and everything that is known to be behind it. */
interface FoolishArea {
  /** Its cell: a sector, or an area on the row under the map. */
  name: string;
  isSector: boolean;
  /** Every place the hint covers, the area's own included. */
  places: Set<string>;
  doors: TrackerEntrance[];
}

/** The sectors to cross out on the map. */
export function getFoolishSectors(): Set<string> {
  return new Set(findCrossedOutAreas().areas.filter((area) => area.isSector).map((area) => area.name));
}

/** The areas to cross out on the row under the map, dungeons aside - see getDungeonLooks for those. */
export function getFoolishMiscAreas(): Set<string> {
  return new Set(findCrossedOutAreas().areas.filter((area) => !area.isSector).map((area) => area.name));
}

/**
 * The entrances crossed out for a foolish area, by name: the ones in it and
 * behind it, and the recorded paths that lead to nothing else.
 */
export function getFoolishEntrances(): Set<string> {
  const { areas, chains } = findCrossedOutAreas();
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

  const foolish = [
    ...data.sectors
      .filter((sector) => named.has(normalize(getSectorAreaName(sector))))
      .map((sector) => readFoolishArea(chains, sector, [getSectorAreaName(sector)], true)),
    ...TRACKED_AREAS.filter(
      (area) =>
        !(area.name in DUNGEON_REQUIRED_BOSSES) &&
        // The seed ends there, so upstream never hints it foolish.
        area.name !== "Ganon's Tower" &&
        [area.name, ...area.matchNames].some((name) => named.has(normalize(name)))
    ).map((area) => readFoolishArea(chains, area.name, [area.name, ...area.matchNames], false))
  ];

  const requirements = getBossRequirements();
  const marked = new Set(getMarkedSectors());
  const isBeaten = (boss: string) => isLocationMarked(BOSS_LOCATIONS[boss] ?? "");
  const canTrustHints = (Number(data.sphereOptions.path_hints) || 0) >= getRequiredBossCount();

  const withoutBoss = foolish.filter((area) => {
    const bosses = Object.keys(REQUIRED_BOSS_OPTION_KEYS).filter((boss) => area.places.has(normalize(`${boss} Battle Arena`)));
    const required = bosses.filter((boss) => requirements[boss] === "required");
    if (!required.every(isBeaten)) return false;
    // The marker is answered by a boss found there, and beaten.
    if (area.isSector && marked.has(area.name) && !required.length) return false;
    if (canTrustHints) return true;
    return (
      bosses.every((boss) => requirements[boss] === "unrequired" || isBeaten(boss)) &&
      area.doors.every((door) => getEntranceConnection(door) || isEntranceUseless(door))
    );
  });

  // Coming out in one of these is no use either.
  const covered = new Set(withoutBoss.flatMap((area) => [...area.places]));
  const areas = withoutBoss.filter((area) => {
    const doors = new Set(area.doors.map((door) => door.name));
    return !chains.paths.some((path) => {
      if (!doors.has(path.source.name)) return false;
      const into = normalize(path.exit.connected);
      return covered.has(into) ? !area.places.has(into) && isWayIntoHyrule(chains, path) : !chains.isDoneWith(path);
    });
  });
  return { areas, chains };
}

/**
 * Everything behind an area: on through its entrances as recorded, and any
 * rooms and dungeons past them, up to another island or named region - the
 * randomizer's Area::findIslands walked forwards.
 */
function readFoolishArea(chains: Chains, name: string, regionNames: string[], isSector: boolean): FoolishArea {
  const { areas } = chains;
  const regions = new Set(regionNames.map(normalize));
  // Upstream counts Hyrule as part of the sector it is entered from.
  if (regions.has(normalize("Tower of the Gods Sector"))) regions.add(normalize("Hyrule"));

  const doorsIn = new Map<string, TrackerEntrance[]>();
  chains.doors.forEach((door) => {
    const parent = normalize(door.parent);
    doorsIn.set(parent, [...(doorsIn.get(parent) ?? []), door]);
  });
  const shuffled = new Set(chains.doors.map((door) => normalize(door.name)));
  const regionOf = (key: string) => normalize(areas[key]?.hintRegion || areas[key]?.island || "");

  const places = new Set(Object.keys(areas).filter((key) => regions.has(regionOf(key))));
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
  return { name, isSector, places, doors };
}
