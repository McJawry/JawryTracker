// Which doors the tracker says you walked through to get somewhere.
//
// A port of the randomizer's own answer: Area::findEntrancePaths and
// EntrancePath::isBetterThan (logic/Area.cpp, logic/Entrance.cpp upstream),
// with the picking rules from tracker_label.cpp's tooltip builder.
//
// The part that surprises people is that the route shown is not "the door you
// would physically use". Every island works out its own route to every room,
// measured in *shuffled* entrances - ordinary doors within a layer are free -
// and each route carries how much of it can currently be walked. The best is
// then the most logical one, then the one starting in the area whose list you
// are reading, and only then the shortest. That is why two chests in one
// dungeon can name different doors: the shorter route to one of them passes
// through a leg you cannot presently take.
//
// Two departures from upstream. A check listed under several islands shows each
// list its own route, since the best one can start across the sea from the
// island you are reading about - see routeFor. And a route through Hyrule
// starts with the way into Hyrule, which nobody can sail to - see
// findWayIntoHyrule.
import { WWRSphereEngine } from "$lib/logic";
import type { SphereWorld } from "$lib/logic";
import { BOSS_LOCATIONS, DUNGEON_REQUIRED_BOSSES, REQUIRED_BOSS_OPTION_KEYS } from "$lib/gameData";
import { getBossHints, getMarkedSectors, sectorKey, vanillaBossSectors, type BossHints } from "$lib/logic/boss-markers";
import { isLocationMarked } from "$lib/logic/locations";
import {
  areDungeonsMixed,
  getEntranceDestinationForEdge,
  getEntranceName,
  getEntrancesForArea,
  getShuffledEntrances,
  type TrackerEntrance
} from "$lib/logic/entrances";
import { getSphereTraversableExitSet, isSphereAreaAccessible } from "$lib/logic/sphere-calculation";
import { checked } from "$lib/state/checked.svelte";
import { data } from "$lib/state/data.svelte";
import { dungeonItemsState } from "$lib/state/dungeon-items.svelte";
import { itemTrackerState } from "$lib/state/item-tracker.svelte";
import { settings } from "$lib/state/settings.svelte";
import { sphere } from "$lib/state/sphere.svelte";
import { memoizeOnStateEpoch } from "$lib/logic/state-epoch";

const normalize = WWRSphereEngine.normalize;

/** How much of a route can be walked with what is held right now. */
export const Logicality = {
  /** A shuffled entrance sits after a step that cannot be taken. */
  None: 0,
  /** Every shuffled entrance is fine, but an ordinary door after them is not. */
  Partial: 1,
  /** Every step is currently traversable. */
  Full: 2
} as const;

export type LogicalityValue = (typeof Logicality)[keyof typeof Logicality];

export interface EntrancePath {
  /** Entrance names, in the order they are walked. */
  list: string[];
  logicality: LogicalityValue;
  /** Region the first entrance stands in - the tie-break in isBetterThan. */
  startRegion: string;
}

const EMPTY_PATH: EntrancePath = { list: [], logicality: Logicality.None, startRegion: "" };

interface WorldArea {
  name: string;
  island?: string;
  dungeon?: string;
  hintRegion?: string;
  exits?: Record<string, { name: string }>;
  locations?: Array<{ name: string }>;
}

function areasOf(world: SphereWorld): Record<string, WorldArea> {
  return (world as unknown as { areas: Record<string, WorldArea> }).areas ?? {};
}

/** Area::getRegion - island, then dungeon, then hint region. */
function regionOf(area: WorldArea | undefined): string {
  return area?.island || area?.dungeon || area?.hintRegion || "";
}

/**
 * Upstream's islandNameToRoomNum(name) != 0. The 49 areas that *are* an island
 * are exactly those the world file marks as belonging to themselves.
 */
function isIslandArea(area: WorldArea | undefined): boolean {
  if (!area?.island) return false;
  return normalize(area.island) === normalize(area.name);
}

/**
 * What every walk needs and none of it changes between regions: which doors
 * are shuffled, where each currently leads, and which can be opened right now.
 * Deriving this once per rebuild rather than per region is the difference
 * between a walk costing a millisecond and costing fifty.
 */
interface WalkStep {
  edge: string;
  shuffled: boolean;
  /** Where this door leads once recorded, or nothing if it may not be followed. */
  target?: WorldArea;
  targetKey: string;
  /** Whether the door itself can be opened with what is held. */
  open: boolean;
  /** Whether it comes out in Hyrule, where no walk from an island carries on. */
  intoHyrule: boolean;
}

interface WalkContext {
  areas: Record<string, WorldArea>;
  steps: Map<string, WalkStep[]>;
}

function buildWalkContext(): WalkContext {
  const world = data.sphereWorld;
  const areas = world ? areasOf(world) : {};
  const entrances = world ? getShuffledEntrances() : [];
  const shuffled = new Set(entrances.map((entrance) => normalize(entrance.name)));
  const destinations = new Map(
    entrances.map((entrance) => [normalize(entrance.name), getEntranceDestinationForEdge(entrance.name)])
  );
  const traversable = getSphereTraversableExitSet();

  // Resolved once for the whole world rather than per region: forty regions
  // walking the same graph were re-resolving and re-normalising every door.
  const steps = new Map<string, WalkStep[]>();
  Object.values(areas).forEach((area) => {
    steps.set(
      normalize(area.name),
      Object.values(area.exits ?? {}).map((exit) => {
        const edge = getEntranceName(area.name, exit.name);
        const edgeKey = normalize(edge);
        const isShuffled = shuffled.has(edgeKey);
        // A shuffled door leads nowhere the tracker knows until it is recorded.
        const destination = isShuffled ? destinations.get(edgeKey) : exit.name;
        const target = destination ? areas[normalize(destination)] : undefined;
        const blocked =
          !target || isIslandArea(target) || target.hintRegion === "Hyrule" || target.name === "The Great Sea";
        return {
          edge,
          shuffled: isShuffled,
          target: blocked ? undefined : target,
          targetKey: blocked ? "" : normalize(target!.name),
          open: traversable.has(edgeKey),
          intoHyrule: target?.hintRegion === "Hyrule"
        };
      })
    );
  });

  return { areas, steps };
}

/**
 * Area::findEntrancePaths - the shortest route, counted in *shuffled*
 * entrances, from one island or hint region to every room it reaches, never
 * crossing into another island, Hyrule, or the sea.
 */
export function findEntrancePaths(
  regionAreaName: string,
  context: WalkContext = buildWalkContext()
): Map<string, EntrancePath> {
  const paths = new Map<string, EntrancePath>();
  const { areas, steps } = context;

  const start = areas[normalize(regionAreaName)];
  // Upstream guards on island-or-hint-region here, not on getRegion().
  if (!start || !(start.island || start.hintRegion)) return paths;

  const startKey = normalize(start.name);
  paths.set(startKey, { list: [], logicality: Logicality.Full, startRegion: "" });

  const distances = new Map<string, number>([[startKey, 0]]);
  const queue: WorldArea[] = [start];
  let deferred: Array<{ edge: string; parent: WorldArea; target: WorldArea }> = [];
  let distance = 0;

  while (queue.length) {
    const area = queue.shift()!;
    const areaPath = paths.get(normalize(area.name));

    (steps.get(normalize(area.name)) ?? []).forEach((step) => {
      if (!areaPath || !step.target) return;

      if (step.shuffled) {
        deferred.push({ edge: step.edge, parent: area, target: step.target });
        return;
      }

      const known = distances.get(step.targetKey);
      if (known !== undefined && known <= distance) return;

      const carried: EntrancePath = { ...areaPath, list: [...areaPath.list] };
      // An ordinary door you cannot currently open makes the route only
      // partly walkable: the shuffled entrances before it are still sound.
      if (carried.logicality === Logicality.Full && !step.open) carried.logicality = Logicality.Partial;

      paths.set(step.targetKey, carried);
      distances.set(step.targetKey, distance);
      queue.push(step.target);
    });

    if (queue.length) continue;

    // Queue drained: open up everything one shuffled entrance further out.
    distance += 1;
    // Upstream re-checks island/Hyrule here; a door leading to either never
    // reaches this list, so the check is already made.
    deferred.forEach(({ edge, parent, target }) => {
      const targetKey = normalize(target.name);
      const known = distances.get(targetKey);
      if (known !== undefined && known <= distance) return;

      const parentPath = paths.get(normalize(parent.name));
      if (!parentPath) return;
      const extended: EntrancePath = {
        list: [...parentPath.list, edge],
        logicality: parentPath.logicality,
        startRegion: parentPath.list.length ? parentPath.startRegion : regionOf(parent)
      };
      // Another shuffled entrance hung off an already-doubtful route means
      // nothing past it can be relied on at all.
      if (extended.logicality === Logicality.Partial) extended.logicality = Logicality.None;

      paths.set(targetKey, extended);
      distances.set(targetKey, distance);
      queue.push(target);
    });
    deferred = [];
  }

  return paths;
}

/** EntrancePath::isBetterThan, including its current-area tie-break. */
export function isBetterThan(path: EntrancePath, other: EntrancePath, currentArea = ""): boolean {
  if (path.logicality > other.logicality) return true;
  // Nothing to show and nothing behind it: anything beats that.
  if (!other.list.length && other.logicality === Logicality.None) return true;
  // Otherwise an empty route means you are already standing there, which wins.
  if (!other.list.length) return false;

  if (path.logicality === other.logicality) {
    if (!path.list.length) return true;
    if (path.startRegion === currentArea && other.startRegion !== currentArea) return true;
    if (
      path.list.length < other.list.length &&
      (other.startRegion !== currentArea || path.startRegion === currentArea)
    ) {
      return true;
    }
  }
  return false;
}

/** Two regions upstream maps onto areas that are not named for them. */
function areaForRegion(region: string): string {
  if (region === "Hyrule") return "Hyrule Castle Interior";
  if (region === "Forsaken Fortress") return "Forsaken Fortress Sector";
  return region;
}

/** Only regions holding a shuffled entrance are worth walking from. */
function pathRegions(context: WalkContext): string[] {
  const regions = new Set<string>();
  getShuffledEntrances().forEach((entrance) => {
    const region = regionOf(context.areas[normalize(entrance.parent)]);
    if (region) regions.add(region);
  });
  return [...regions];
}

/**
 * The best way into Hyrule: an entrance found to come out there, or the Tower
 * of the Gods with every shard. That last one isn't shuffled but is named all
 * the same, or a route would begin in a place it never says how to get to.
 *
 * Walks from Hyrule itself are left out: they are what this goes in front of.
 */
function findWayIntoHyrule(context: WalkContext, byRegion: Map<string, Map<string, EntrancePath>>): EntrancePath {
  let best = EMPTY_PATH;
  const consider = (areaKey: string, path: EntrancePath) =>
    (context.steps.get(areaKey) ?? []).forEach((step) => {
      if (!step.intoHyrule) return;
      const shut = !step.shuffled && !step.open;
      const way: EntrancePath = {
        list: [...path.list, step.edge],
        logicality:
          path.logicality === Logicality.Full
            ? shut ? Logicality.Partial : Logicality.Full
            : Logicality.None,
        startRegion: path.list.length ? path.startRegion : regionOf(context.areas[areaKey])
      };
      if (isBetterThan(way, best)) best = way;
    });

  // Any island can be sailed to, whether or not it has a shuffled entrance.
  Object.values(context.areas)
    .filter(isIslandArea)
    .forEach((island) => consider(normalize(island.name), { ...EMPTY_PATH, logicality: Logicality.Full }));
  byRegion.forEach((paths, region) => {
    if (region !== "Hyrule") paths.forEach((path, areaKey) => consider(areaKey, path));
  });
  return best;
}

/** Routes from a place, with the way to that place put in front of each. */
function startFrom(way: EntrancePath, paths: Map<string, EntrancePath>): Map<string, EntrancePath> {
  return new Map(
    [...paths].map(([areaKey, path]) => {
      // As in the walk itself: a door past a doubtful stretch can't be relied on.
      const logicality =
        way.logicality === Logicality.Full
          ? path.logicality
          : path.list.length
            ? Logicality.None
            : way.logicality;
      return [areaKey, { list: [...way.list, ...path.list], logicality, startRegion: way.startRegion }];
    })
  );
}

interface PathCache {
  world: unknown;
  gear: unknown;
  signature: string;
  context: WalkContext;
  byRegion: Map<string, Map<string, EntrancePath>>;
  areasByLocation: Map<string, string[]>;
}

let cache: PathCache | null = null;

/**
 * Everything a walk depends on, cheaply. Reading it through the inventory
 * instead costs several milliseconds a call - getUnplacedAcquiredItems has to
 * diff three ownership stores - and this is asked on every hover. The raw
 * stores those are derived from stringify in a fraction of that, and the two
 * that are replaced wholesale rather than edited are compared by identity.
 */
// Serialising the whole state is the expensive part of a cache probe, and in
// the worker it cannot change within a job (state-epoch.ts).
const stateSignature = memoizeOnStateEpoch(computeStateSignature);

function computeStateSignature(): string {
  return JSON.stringify([
    sphere.placements,
    sphere.entranceConnections,
    sphere.entranceMappings,
    itemTrackerState,
    dungeonItemsState,
    checked,
    settings.startingGearShards
  ]);
}

/**
 * Every region's paths at once, kept until something changes them: a new world,
 * a door recorded, or the inventory moving. A hover over a location asks for
 * one route; without this it would rebuild all of them each time.
 */
function pathCache(): PathCache {
  const world = data.sphereWorld;
  const gear = data.sphereStartingGear;
  const signature = stateSignature();
  if (cache && cache.world === world && cache.gear === gear && cache.signature === signature) return cache;

  const context = buildWalkContext();
  const byRegion = new Map<string, Map<string, EntrancePath>>();
  pathRegions(context).forEach((region) =>
    byRegion.set(region, findEntrancePaths(areaForRegion(region), context))
  );
  const pastHyrule = byRegion.get("Hyrule");
  if (pastHyrule) byRegion.set("Hyrule", startFrom(findWayIntoHyrule(context, byRegion), pastHyrule));

  // One pass over the world instead of a scan per location asked about.
  const areasByLocation = new Map<string, string[]>();
  Object.values(context.areas).forEach((area) => {
    (area.locations ?? []).forEach((entry) => {
      const key = normalize(entry.name);
      const list = areasByLocation.get(key);
      if (list) list.push(area.name);
      else areasByLocation.set(key, [area.name]);
    });
  });

  cache = { world, gear, signature, context, byRegion, areasByLocation };
  return cache;
}

/** Drops the memo, for tests and for a freshly loaded world. */
export function clearEntrancePathCache(): void {
  cache = null;
}

/** The doors to walk through, as a list shows them. */
export interface EntranceRoute {
  steps: string[];
  /** Another route that can be walked now, while the one in `steps` can't. */
  open: string[];
}

/** tracker_label.cpp's rule: the best route to any of these areas, from any of these regions. */
function bestPathTo(
  areaNames: string[],
  currentArea: string,
  regions: Iterable<Map<string, EntrancePath>>
): EntrancePath {
  let best = EMPTY_PATH;
  for (const paths of regions) {
    areaNames.forEach((areaName) => {
      const candidate = paths.get(normalize(areaName));
      if (candidate && isBetterThan(candidate, best, currentArea)) best = candidate;
    });
  }
  return best;
}

/**
 * The route to show in the list of `listArea`: its own if it has one, however
 * far along it can be walked, and otherwise the best from anywhere. An own
 * route that is blocked would leave a check looking reachable from here when
 * it is only reachable from elsewhere, so the open one comes along with it.
 */
function routeFor(areaNames: string[], listArea: string): EntranceRoute {
  const { byRegion } = pathCache();
  const best = bestPathTo(areaNames, listArea, byRegion.values());
  const listed = byRegion.get(listArea);
  const own = listed ? bestPathTo(areaNames, listArea, [listed]) : EMPTY_PATH;
  // No shuffled door to name from here.
  if (!own.list.length) return { steps: best.list, open: [] };

  const blocked = own.logicality !== Logicality.Full && best.logicality === Logicality.Full;
  return { steps: own.list, open: blocked ? best.list : [] };
}

/** The route to a location, as the list of `listArea` shows it. */
export function getLocationEntrancePath(location: string, listArea = ""): EntranceRoute {
  if (!data.sphereWorld) return { steps: [], open: [] };
  return routeFor(pathCache().areasByLocation.get(normalize(location)) ?? [], listArea);
}

/** The same question for a door: the route to the area the door stands in. */
export function getEntranceSourcePath(entranceName: string, listArea = ""): EntranceRoute {
  return routeFor([entranceName.split(" -> ")[0] ?? ""], listArea);
}

/**
 * The way to a door standing somewhere other than the list being read, as in
 * the exits view, which names the door that leads to each exit. That has no
 * route of the list's own to show, so it is always the best one.
 */
export function getEntrancePathFromAnywhere(entranceName: string, currentArea = ""): string[] {
  const parent = entranceName.split(" -> ")[0] ?? "";
  return bestPathTo([parent], currentArea, pathCache().byRegion.values()).list;
}

/**
 * Everything behind the doors listed on a sector, and which doors got there.
 *
 * Deliberately not findEntrancePaths: that walks out from the island itself,
 * and a sector's list can hold a door the island cannot currently reach - the
 * way into Western Fairy Island's fountain may be unknown while the door
 * inside it is recorded and leads somewhere definite. The mark is about the
 * doors on the list, so the walk starts from them.
 *
 * Areas are entered through recorded doors only, and the walk stops at another
 * island the way upstream's does - what is past there belongs to that island.
 */
function walkBehindSector(sector: string): Map<string, string[]> {
  const { context } = pathCache();
  const reached = new Map<string, string[]>();
  const pending: Array<{ key: string; doors: string[] }> = [];

  getSectorDoors(sector).forEach((door) => {
    const destination = getEntranceDestinationForEdge(door.name);
    if (destination) pending.push({ key: normalize(destination), doors: [door.name] });
  });

  while (pending.length) {
    // Breadth first, so the first way found to an area is the fewest doors.
    const { key, doors } = pending.shift()!;
    if (reached.has(key)) continue;
    reached.set(key, doors);
    if (isIslandArea(context.areas[key])) continue;

    (context.steps.get(key) ?? []).forEach((step) => {
      if (!step.target || reached.has(step.targetKey)) return;
      pending.push({ key: step.targetKey, doors: step.shuffled ? [...doors, step.edge] : doors });
    });
  }
  return reached;
}

/**
 * The doors on a sector that could be the one a mark is about: exactly the
 * ones its entrance list shows.
 *
 * Return sides included. getEntrancesForArea already drops the ones merely
 * implied by a coupled partner, so what is left is real - and with decoupled
 * entrances the recorded door is often the return side, the way the way out of
 * Western Fairy Island's fountain is what was written down rather than the way
 * in.
 */
export function getSectorDoors(sector: string): TrackerEntrance[] {
  return getEntrancesForArea(sector);
}

/** The six arenas, as the entrance table names them. */
function bossArenaAreas(): Set<string> {
  return new Set(
    (data.sphereWorld?.shuffleEntrances ?? [])
      .filter((entry) => entry.type === "BOSS")
      .map((entry) => normalize(entry.forward.connected))
  );
}

/** Every boss arena found behind a sector, nearest first. */
export function getArenasBehindSector(sector: string): string[] {
  const world = data.sphereWorld;
  if (!world || !sector) return [];
  const arenas = bossArenaAreas();
  const found = [...walkBehindSector(sector).keys()].filter((key) => arenas.has(key)).map((key) => world.areas[key]?.name ?? "");
  return (found.length ? found : [vanillaBossOnSector(sector)]).filter(Boolean);
}

/**
 * The boss arena a mark on this sector is about, if it has been found.
 *
 * A mark on a sector says a required boss is behind a door there, so the mark
 * is answered when a boss arena turns up behind one - not when a dungeon does.
 * Those are the same event only while bosses sit in their own dungeons; mix
 * boss entrances into the pool and the dungeon found on a sector says nothing
 * about where its boss went.
 *
 * Mixed like that, a boss the seed never asks for can be behind the same sector
 * as the one it does. So one the path hints name comes first, and any other
 * doesn't answer the mark while they rule it out, or could still name another.
 */
export function getBossBehindSector(sector: string): string {
  const arenas = getArenasBehindSector(sector);
  if (!arenas.length) return "";
  const { named, hinted, waiting } = getBossHints();
  const known = named.length ? named : hinted;
  const answer = arenas.find((arena) => known.includes(bossNameForArena(arena)));
  if (answer) return answer;
  return areDungeonsMixed() && (named.length || waiting) ? "" : arenas[0];
}

let markerIslandCache: { world: unknown; entrances: TrackerEntrance[]; islands: Set<string> } | null = null;

/**
 * Whether a required boss's marker could ever sit on this sector, given what
 * the seed shuffles.
 *
 * The chart puts the marker on the island a required boss is entered from
 * (show_dungeon_markers_on_chart, by way of Area::findIslands). So the question
 * is whether any arrangement the settings allow puts a boss arena behind this
 * island: walk in from it without stepping onto another island or out to sea,
 * where a shuffled door may lead to anything its pool leads to. With nothing
 * shuffled that leaves the five dungeon islands and the fortress; shuffling the
 * dungeons among themselves changes nothing, since their doors stay where they
 * are; mixing them in with the caves or doors opens up every island that has
 * one of those.
 *
 * Settings only, never what has been recorded - this is where markers can be,
 * not where they are. With no world loaded every sector is allowed.
 */
export function canSectorHoldBossMarker(sector: string): boolean {
  const islands = getBossMarkerIslands();
  return !islands || islands.has(sectorKey(sector));
}

function getBossMarkerIslands(): Set<string> | null {
  const world = data.sphereWorld;
  if (!world) return null;
  // Rebuilt with the shuffle settings, which hand back a new list when they change.
  const entrances = getShuffledEntrances();
  if (markerIslandCache?.world === world && markerIslandCache.entrances === entrances) return markerIslandCache.islands;

  const areas = areasOf(world);
  // A shuffled door leads wherever any door in its pool normally does. The
  // way back out of an interior leads outwards, never further in.
  const poolOf = new Map<string, string | null>();
  const poolTargets = new Map<string, string[]>();
  entrances.forEach((entrance) => {
    poolOf.set(normalize(entrance.name), entrance.isReverse ? null : entrance.poolType);
    if (entrance.isReverse) return;
    if (!poolTargets.has(entrance.poolType)) poolTargets.set(entrance.poolType, []);
    poolTargets.get(entrance.poolType)!.push(entrance.connected);
  });

  const arenas = bossArenaAreas();
  const islands = new Set<string>();
  Object.values(areas)
    .filter(isIslandArea)
    .forEach((island) => {
      const home = sectorKey(island.name);
      const seen = new Set([normalize(island.name)]);
      const pending = [island.name];
      while (pending.length) {
        const current = pending.pop()!;
        if (arenas.has(normalize(current))) {
          islands.add(home);
          return;
        }
        Object.values(areas[normalize(current)]?.exits ?? {}).forEach((exit) => {
          const pool = poolOf.get(normalize(getEntranceName(current, exit.name)));
          const next = pool === undefined ? [exit.name] : pool === null ? [] : (poolTargets.get(pool) ?? []);
          next.forEach((name) => {
            const area = areas[normalize(name)];
            if (!area || seen.has(normalize(name))) return;
            // Another island's ground, the sea or Hyrule: what is past there
            // would be marked on that island, not this one.
            if (area.hintRegion || (area.island && sectorKey(area.island) !== home)) return;
            seen.add(normalize(name));
            pending.push(name);
          });
        });
      }
    });

  markerIslandCache = { world, entrances, islands };
  return islands;
}

/**
 * The boss a marked sector hides when the doors say nothing.
 *
 * A sector's entrance list only holds doors this seed shuffles, so with
 * entrance randomizer off there is nothing to walk and no mark would ever name
 * its boss - the tracker would hold out for all six when the marks already say
 * which three. Standing still, the island a dungeon sits on is the answer, and
 * it is known the moment the mark goes down.
 *
 * Only when neither pool that could move it is shuffled: a shuffled dungeon
 * door means the dungeon on this island is not the vanilla one, and a shuffled
 * boss door means the dungeon here need not hold its own boss.
 *
 * The Forsaken Fortress answers to the boss pool alone. It has no dungeon door
 * for the dungeon shuffle to move - the entrance table's only door into it is
 * Helmaroc King's arena, a BOSS entry - so with dungeon entrances shuffled he
 * is still in the fortress. Treated like the other five, its mark never named
 * him, one of three marks stayed unresolved, and every boss stayed required -
 * Jalhalla included, behind an Earth Temple the seed never asks for.
 */
function vanillaBossOnSector(sector: string): string {
  const options = data.sphereOptions;
  if (WWRSphereEngine.isShuffleTypeEnabled("BOSS", options)) return "";
  const key = sectorKey(sector);
  if (key !== sectorKey("Forsaken Fortress") && WWRSphereEngine.isShuffleTypeEnabled("DUNGEON", options)) return "";

  const boss = vanillaBossSectors().get(key);
  return boss ? `${boss} Battle Arena` : "";
}

/**
 * The room a marked sector's dungeon starts in, when nothing is shuffled.
 *
 * The way in, in other words: the Tower of the Gods' entrance room is behind
 * the three pearls, and it is what the marker on that sector is really about.
 */
function vanillaWayInFromSector(sector: string): string {
  const boss = vanillaBossOnSector(sector);
  if (!boss) return "";
  const dungeon = Object.entries(DUNGEON_REQUIRED_BOSSES).find(
    ([, name]) => normalize(`${name} Battle Arena`) === normalize(boss)
  )?.[0];
  return dungeon ? (data.sphereWorld?.dungeonStarts?.[normalize(dungeon)] ?? "") : "";
}

/**
 * Whether a marked sector is settled.
 *
 * With entrances shuffled that means the boss has been found: the doors were
 * walked and an arena turned up, and until then the marker turns to say a door
 * here will open, so the sector is worth visiting.
 *
 * With nothing shuffled there is no door to hunt for and nothing to discover -
 * the boss was never hidden - so the only question the mark can answer is
 * whether you can get in yet. It settles when you can, and goes back to
 * waiting when you cannot: hold the three pearls and the Tower of the Gods'
 * marker is green, drop one and it stops. It never turns, because turning
 * means "come here, the way is open", which is the one thing that is not true
 * while an item to enter is missing.
 */
export function isBossFoundOnSector(sector: string): boolean {
  const wayIn = vanillaWayInFromSector(sector);
  if (wayIn) return isSphereAreaAccessible(wayIn);
  return Boolean(getBossBehindSector(sector));
}

/**
 * Whether every door on this sector that could still be hiding the boss can be
 * opened right now.
 *
 * Every, not any. The marker spinning says "the way in is open", and it is only
 * open when nothing on the sector is still shut: Windfall's Lenzo's House upper
 * door wants the Picto Box, and while that is missing the boss may be behind
 * the one door you cannot use.
 *
 * Doors already recorded are not candidates - the boss is not behind one of
 * those, or getBossBehindSector would have found it - so only the undiscovered
 * ones are asked about. With none of those left there is nothing to open, and a
 * marker that keeps spinning would be promising a way in that does not exist.
 */
export function canOpenSectorDoor(sector: string): boolean {
  // Nothing shuffled here: turning would promise a door worth finding, and
  // there is none - which dungeon sits on this island was never in question.
  // isBossFoundOnSector answers the one thing that is, so this sector is
  // either settled or quiet, never turning.
  if (vanillaWayInFromSector(sector)) return false;

  const traversable = getSphereTraversableExitSet();
  const candidates = getSectorDoors(sector).filter((door) => !getEntranceDestinationForEdge(door.name));
  return candidates.length > 0 && candidates.every((door) => traversable.has(normalize(door.name)));
}

/** The boss whose arena this is, as the checklist and the options name it. */
function bossNameForArena(arena: string): string {
  const arenaKey = normalize(arena);
  if (!arenaKey) return "";
  return Object.keys(REQUIRED_BOSS_OPTION_KEYS).find((boss) => normalize(`${boss} Battle Arena`) === arenaKey) ?? "";
}

/**
 * The bosses the marked sectors have given up, and how many marks still name
 * no boss.
 *
 * A mark is the player recording that a required boss is behind a door here,
 * so once the door is walked the boss it leads to is a required one, unless the
 * path hints say otherwise (getBossBehindSector). Until then the mark says only
 * that one of the six is behind it, which is what `unresolved` counts.
 */
export function getMarkedRequiredBosses(): { bosses: string[]; unresolved: number } {
  // One walk per mark is a few milliseconds, and this is asked on every
  // reachability miss - so it is held against the same walk context the paths
  // are, which is rebuilt exactly when something that could move a boss
  // changes. The marks themselves are not in that signature, nor is what the
  // hints say of the bosses, so they are compared here.
  const context = pathCache();
  const sectors = getMarkedSectors();
  const marks = sectors.join("|");
  const bossHints = getBossHints();
  if (markedBossCache?.context === context && markedBossCache.marks === marks && markedBossCache.bossHints === bossHints) {
    return markedBossCache.value;
  }

  const bosses = new Set<string>();
  let unresolved = 0;
  sectors.forEach((sector) => {
    const boss = bossNameForArena(getBossBehindSector(sector));
    if (boss) bosses.add(boss);
    else unresolved += 1;
  });

  const value = { bosses: [...bosses], unresolved };
  markedBossCache = { context, marks, bossHints, value };
  return value;
}

let markedBossCache: {
  context: PathCache;
  marks: string;
  bossHints: BossHints;
  value: { bosses: string[]; unresolved: number };
} | null = null;

/**
 * Which bosses the seed makes you beat, as the logic's <Boss>_Required
 * options - or nothing, to leave the ones the logic was loaded with.
 *
 * Race Mode picks a few dungeons and only their bosses have to fall, but a
 * config generated for a race does not say which (that is the thing being
 * raced for), so the tracker loads with all six required and would hold out
 * for bosses this seed never asks about. Path hints naming every one of them
 * are the answer by themselves. Otherwise the sector marks hold what the hints
 * said - put there by the player, or by the hints themselves where bosses stay
 * home (boss-markers.ts) - so they are the answer - but only
 * once they are a complete answer. A mark whose boss has not been found yet,
 * or fewer marks than the seed requires dungeons, means some required boss is
 * still unnamed and any of the six could be it; narrowing on a partial answer
 * would call the run finishable while a boss nobody has identified is still
 * standing.
 */
export function getRequiredBossOptions(): Record<string, boolean> {
  if (normalize(String(data.sphereOptions.progression_dungeons ?? "")) !== "race mode") return {};
  // A config that does list them has already been applied at load, and it
  // knows better than anything inferred from marks.
  if (data.requiredBosses.size) return {};
  const { named } = getBossHints();
  if (named.length) return toRequiredBossOptions(named);

  // Asked before the marks are walked: fewer marks than the seed requires
  // dungeons already means some required boss is unnamed, whoever they are.
  const required = Number(data.sphereOptions.num_required_dungeons) || 0;
  if (!required || getMarkedSectors().length < required) return {};

  const { bosses, unresolved } = getMarkedRequiredBosses();
  if (unresolved || bosses.length < required) return {};

  return toRequiredBossOptions(bosses);
}

function toRequiredBossOptions(bosses: string[]): Record<string, boolean> {
  return Object.fromEntries(Object.entries(REQUIRED_BOSS_OPTION_KEYS).map(([boss, optionKey]) => [optionKey, bosses.includes(boss)]));
}

/**
 * The boss-defeated events the tracker can vouch for, named as world.yaml
 * names them.
 *
 * Checking a heart container is the player saying they beat that boss, and it
 * is the only account of it the tracker gets - the logic can work out that an
 * arena is reachable, but with decoupled entrances a boss beaten on the way
 * through may sit behind a door nobody has recorded from this side, and
 * "reachable" would then answer no to a fight that is already over.
 */
export function getDefeatedBossEvents(): string[] {
  return Object.keys(REQUIRED_BOSS_OPTION_KEYS)
    .filter((boss) => isLocationMarked(BOSS_LOCATIONS[boss] ?? ""))
    .map((boss) => `${boss} Defeated`);
}

/**
 * Doors that a marked sector says have to be opened to finish the run.
 *
 * Marking a sector is the player recording where a required boss turned out to
 * be, so whatever it takes to reach it is needed even when nothing else depends
 * on it - the pearls that raise the Tower of the Gods, or the Cabana Deed if a
 * boss ends up behind the cabana door. Nothing else would catch these: the
 * requirement walk starts every dungeon from the inside, so a door into one
 * never has to be opened for the goal to look reachable.
 *
 * Once the boss is found this is the whole route to it. Before then only the
 * sector's own door can be named, and only when there is just one of them -
 * with a dozen doors on Windfall any of them could be the one, and requiring
 * all twelve would call items required that nothing needs.
 */
export function getRequiredBossDoors(): Array<{ parent: string; connected: string }> {
  const toDoor = (name: string) => {
    const [parent, connected] = name.split(" -> ");
    return { parent: parent ?? "", connected: connected ?? "" };
  };

  return getMarkedSectors().flatMap((sector) => {
    const arena = getBossBehindSector(sector);
    if (arena) return (walkBehindSector(sector).get(normalize(arena)) ?? []).map(toDoor);
    const doors = getSectorDoors(sector);
    return doors.length === 1 ? [{ parent: doors[0].parent, connected: doors[0].connected }] : [];
  });
}
