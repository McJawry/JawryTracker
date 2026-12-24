// Crossing out the way to somewhere useless.
//
// Decoupled, a run is walked door to door: out at one, straight back in, out at
// the next. When the end of that isn't worth going to, neither is what led
// there, back to where the walk set off from the sea. entrances.ts keeps the
// marks themselves, one entrance at a time; this decides which others go with one.
import { WWRSphereEngine, type SphereArea } from "$lib/logic";
import {
  connectEntrance,
  connectExit,
  disconnectEntrance,
  disconnectExit,
  getCoupledEdge,
  getEntranceConnection,
  getEntranceName,
  getExits,
  getReverseEntranceName,
  getShuffledEntrances,
  isEntranceConnected,
  isEntranceUseless,
  setEntranceUseless,
  type TrackerEntrance
} from "$lib/logic/entrances";
import { getAvailableLocations, isLocationMarked } from "$lib/logic/locations";
import { getSphereTraversableExitSet } from "$lib/logic/sphere-calculation";
import { data } from "$lib/state/data.svelte";

const normalize = WWRSphereEngine.normalize;

interface RecordedPath {
  source: TrackerEntrance;
  exit: TrackerEntrance;
}

/** Marks an entrance useless along with the recorded paths that only led to it, or brings them all back. */
export function setPathUseless(entrance: TrackerEntrance, useless: boolean): void {
  // Asked before anything changes: what goes with a mark is the same either way.
  const leading = getPathsLeadingTo(entrance, useless);
  [entrance, ...leading].forEach((step) => setEntranceUseless(step, useless));
}

/**
 * Records where an entrance came out, from the entrance's side. One that comes
 * out straight at the start of a useless chain is crossed out there and then,
 * with what led to it: the chain was marked before this was found.
 */
export function recordPath(source: TrackerEntrance, exit: TrackerEntrance): void {
  bringBackBeforeChange(source);
  connectEntrance(source, exit);
  if (leadsIntoUselessChain(source)) setPathUseless(source, true);
}

/** The same from the exit's side, in place of whatever was recorded as leading there. */
export function recordPathToExit(exit: TrackerEntrance, source: TrackerEntrance): void {
  const before = getSource(exit);
  if (before) bringBackBeforeChange(before);
  connectExit(exit, source);
  if (leadsIntoUselessChain(source)) setPathUseless(source, true);
}

export function forgetPath(source: TrackerEntrance): void {
  bringBackBeforeChange(source);
  disconnectEntrance(source);
}

export function forgetPathToExit(exit: TrackerEntrance): void {
  const before = getSource(exit);
  if (before) bringBackBeforeChange(before);
  disconnectExit(exit);
}

function getSource(exit: TrackerEntrance): TrackerEntrance | null {
  return getExits().find((path) => path.exit.name === exit.name)?.source ?? null;
}

/**
 * An entrance crossed out for where it led is worth another look once that
 * turns out to be wrong. One marked for any other reason keeps its mark.
 */
function bringBackBeforeChange(source: TrackerEntrance): void {
  if (isEntranceUseless(source) && leadsIntoUselessChain(source)) setPathUseless(source, false);
}

/** Whether a recorded path comes out at a useless entrance, with nothing else there to go for. */
function leadsIntoUselessChain(source: TrackerEntrance): boolean {
  const chains = readChains();
  const edge = normalize(source.name);
  const path = chains?.paths.find((candidate) => {
    const key = normalize(candidate.source.name);
    return key === edge || getCoupledEdge(key) === edge;
  });
  if (!chains || !path || !chains.isDoneWith(path)) return false;
  return chains.doors.some((door) => !isSamePath(door, path) && chains.isCrossed(door) && chains.leadsTo(path.exit, door));
}

/** Whether an entrance is the path's own, or coupled, the way back along it. */
function isSamePath(door: TrackerEntrance, { source }: RecordedPath): boolean {
  const edge = normalize(source.name);
  const key = normalize(door.name);
  return key === edge || key === getCoupledEdge(edge);
}

/**
 * The entrances to cross out with this one: what leads to it, what leads to
 * those, and so on back. An entrance is only crossed out when coming out where
 * it does gets you nothing else, so the walk ends at a place with a check or
 * another way on left in it. It also ends at the sea: any number of entrances
 * come out on Outset, and only the one that puts you at this door led to it.
 *
 * For bringing them back (`useless` false), the ones that would be crossed out
 * now and are. One further back that was marked with things left to do there
 * was marked by hand, and stays.
 */
function getPathsLeadingTo(entrance: TrackerEntrance, useless: boolean): TrackerEntrance[] {
  const chains = readChains();
  if (!chains) return [];

  // Coupled, a path walked back out of was recorded from its far end. What
  // leads to it leads to the near one.
  const edge = normalize(entrance.name);
  const start = chains.paths.find(({ source }) => getCoupledEdge(normalize(source.name)) === edge)?.source ?? entrance;
  chains.cross(start);

  const found: TrackerEntrance[] = [];
  const visited = new Set([normalize(start.name)]);
  const pending = [start];
  while (pending.length) {
    const door = pending.shift()!;
    chains.paths.forEach((path) => {
      const key = normalize(path.source.name);
      if (visited.has(key) || !chains.leadsTo(path.exit, door)) return;
      const marked = isEntranceUseless(path.source);
      // One already crossed out is followed whatever is left there.
      if (useless ? !marked && !chains.isDoneWith(path) : !marked || !chains.isDoneWith(path)) return;
      visited.add(key);
      chains.cross(path.source);
      found.push(path.source);
      pending.push(path.source);
    });
  }
  return found;
}

/** The recorded paths and what is left where they come out, as things stand. */
function readChains() {
  const areas = data.sphereWorld?.areas;
  if (!areas) return null;

  const doors = getShuffledEntrances();
  const shuffled = new Set(doors.map((door) => normalize(door.name)));
  const paths: RecordedPath[] = getExits().flatMap(({ exit, source }) => (source ? [{ exit, source }] : []));
  // By the world's names for them, which a few of the tracker's differ from.
  const logicNames = data.sphereWorld?.locationLogicNames;
  const remaining = new Set(
    getAvailableLocations()
      .filter((location) => !isLocationMarked(location))
      .map((location) => logicNames?.[normalize(location)] ?? normalize(location))
  );
  const sailable = getSailableAreas(areas, shuffled);
  const isSailable = (area: string) => sailable.has(normalize(area));

  /** Ones about to be marked count as marked. */
  const crossed = new Set<string>();
  const cross = (door: TrackerEntrance) => {
    crossed.add(normalize(door.name));
    crossed.add(getCoupledEdge(normalize(door.name)));
  };
  const isCrossed = (door: TrackerEntrance) => crossed.has(normalize(door.name)) || isEntranceUseless(door);

  /** Everywhere you can go on to from an exit without another shuffled entrance, or the sea. */
  const places = new Map<string, Set<string>>();
  const getPlace = (exit: TrackerEntrance): Set<string> => {
    const start = normalize(exit.connected);
    let place = places.get(start);
    if (!place) {
      place = walk(areas, [start], (edge, into) => !shuffled.has(edge) && !sailable.has(into));
      places.set(start, place);
    }
    return place;
  };

  /** Whether coming out of an exit puts you at a door. */
  const leadsTo = (exit: TrackerEntrance, door: TrackerEntrance) =>
    isSailable(exit.connected)
      ? normalize(exit.connected) === normalize(door.parent) && normalize(exit.name) === normalize(getReverseEntranceName(door))
      : getPlace(exit).has(normalize(door.parent));

  /** Whether everything a path comes out to is checked or crossed out. */
  const isDoneWith = (path: RecordedPath) => {
    // Nothing is lost by not coming out somewhere you can sail to.
    if (isSailable(path.exit.connected)) return true;
    const place = getPlace(path.exit);
    // Hyrule early is a way to Ganondorf, whatever is left in the castle.
    if ([...place].some((key) => areas[key]?.hintRegion === "Hyrule")) return false;
    if ([...place].some((key) => getAreaLocations(areas[key]).some((location) => remaining.has(normalize(location))))) return false;
    return doors.every(
      (door) =>
        !place.has(normalize(door.parent)) || isCrossed(door) || isSamePath(door, path) || isWayBackToSea(door, isSailable)
    );
  };

  return { doors, paths, cross, isCrossed, leadsTo, isDoneWith };
}

/** Coupled, the far end of another way in: back out to somewhere you can sail to. */
function isWayBackToSea(door: TrackerEntrance, isSailable: (area: string) => boolean): boolean {
  if (data.sphereOptions?.decouple_entrances || !door.isReverse || !isEntranceConnected(door)) return false;
  return isSailable(getEntranceConnection(door));
}

/** The islands, and what you can get to from them now without a shuffled entrance. */
function getSailableAreas(areas: Record<string, SphereArea>, shuffled: Set<string>): Set<string> {
  const open = getSphereTraversableExitSet();
  const islands = Object.values(areas).filter((area) => area.island && normalize(area.island) === normalize(area.name));
  return walk(areas, islands.map((area) => normalize(area.name)), (edge) => !shuffled.has(edge) && open.has(edge));
}

function walk(
  areas: Record<string, SphereArea>,
  from: string[],
  canPass: (edge: string, into: string) => boolean
): Set<string> {
  const reached = new Set(from);
  // A set hands its loop what is added to it on the way, so this goes on until nothing new turns up.
  reached.forEach((key) => {
    const area = areas[key];
    Object.values(area?.exits ?? {}).forEach((exit) => {
      const into = normalize(exit.name);
      if (canPass(normalize(getEntranceName(area.name, exit.name)), into)) reached.add(into);
    });
  });
  return reached;
}

function getAreaLocations(area: SphereArea | undefined): string[] {
  return ((area?.locations as Array<{ name: string }> | undefined) ?? []).map(({ name }) => name);
}
