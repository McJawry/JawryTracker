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
  getExits,
  isEntranceConnected,
  isEntranceUseless,
  setEntranceUseless,
  type TrackerEntrance
} from "$lib/logic/entrances";
import { getAvailableLocations, isLocationMarked } from "$lib/logic/locations";
import { isSamePath, readRecordedPaths, type RecordedPath } from "$lib/logic/recorded-paths";
import { data } from "$lib/state/data.svelte";

const normalize = WWRSphereEngine.normalize;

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

/**
 * The same from the exit's side, in place of whatever was recorded as leading
 * there - of `replaced`, where two entrances do.
 */
export function recordPathToExit(exit: TrackerEntrance, source: TrackerEntrance, replaced: TrackerEntrance | null = null): void {
  const before = replaced ?? getSource(exit);
  if (before) bringBackBeforeChange(before);
  connectExit(exit, source, replaced);
  if (leadsIntoUselessChain(source)) setPathUseless(source, true);
}

export function forgetPath(source: TrackerEntrance): void {
  bringBackBeforeChange(source);
  disconnectEntrance(source);
}

/** Forgets what leads to an exit, or only `source`, where two entrances do. */
export function forgetPathToExit(exit: TrackerEntrance, source: TrackerEntrance | null = null): void {
  const before = source ?? getSource(exit);
  if (before) bringBackBeforeChange(before);
  disconnectExit(exit, source);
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
export function readChains() {
  const recorded = readRecordedPaths();
  if (!recorded) return null;
  const { areas, doors, paths, isSailable, getPlace, leadsTo } = recorded;
  // By the world's names for them, which a few of the tracker's differ from.
  const logicNames = data.sphereWorld?.locationLogicNames;
  const remaining = new Set(
    getAvailableLocations()
      .filter((location) => !isLocationMarked(location))
      .map((location) => logicNames?.[normalize(location)] ?? normalize(location))
  );

  /** Ones about to be marked count as marked. */
  const crossed = new Set<string>();
  const cross = (door: TrackerEntrance) => {
    crossed.add(normalize(door.name));
    crossed.add(getCoupledEdge(normalize(door.name)));
  };
  const isCrossed = (door: TrackerEntrance) => crossed.has(normalize(door.name)) || isEntranceUseless(door);

  /** By the world's name for it. */
  const isLeft = (location: string) => remaining.has(normalize(location));
  const hasChecksLeft = (key: string) => getAreaLocations(areas[key]).some(isLeft);

  /** Whether everything a path comes out to is checked or crossed out. */
  const isDoneWith = (path: RecordedPath) => {
    // Nothing is lost by not coming out somewhere you can sail to.
    if (isSailable(path.exit.connected)) return true;
    const place = getPlace(path.exit);
    // Hyrule early is a way to Ganondorf, whatever is left in the castle.
    if ([...place].some((key) => areas[key]?.hintRegion === "Hyrule")) return false;
    if ([...place].some(hasChecksLeft)) return false;
    return doors.every(
      (door) =>
        !place.has(normalize(door.parent)) || isCrossed(door) || isSamePath(door, path) || isWayBackToSea(door, isSailable)
    );
  };

  return { areas, doors, paths, cross, isCrossed, isSailable, getPlace, leadsTo, isLeft, hasChecksLeft, isDoneWith };
}

/** Coupled, the far end of another way in: back out to somewhere you can sail to. */
function isWayBackToSea(door: TrackerEntrance, isSailable: (area: string) => boolean): boolean {
  if (data.sphereOptions?.decouple_entrances || !door.isReverse || !isEntranceConnected(door)) return false;
  return isSailable(getEntranceConnection(door));
}

function getAreaLocations(area: SphereArea | undefined): string[] {
  return ((area?.locations as Array<{ name: string }> | undefined) ?? []).map(({ name }) => name);
}
