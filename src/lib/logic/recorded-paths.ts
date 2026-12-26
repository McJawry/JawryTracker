// The recorded paths, and which doors coming out of each one puts you at.
// Shared by what a useless mark takes with it (useless-chains.ts) and by Show
// path (path-steps.ts), so both follow a chain the same way.
import { WWRSphereEngine, type SphereArea } from "$lib/logic";
import {
  getCoupledEdge,
  getEntranceName,
  getExits,
  getReverseEntranceName,
  getShuffledEntrances,
  type TrackerEntrance
} from "$lib/logic/entrances";
import { getSphereTraversableExitSet } from "$lib/logic/sphere-calculation";
import { data } from "$lib/state/data.svelte";

const normalize = WWRSphereEngine.normalize;

export interface RecordedPath {
  source: TrackerEntrance;
  exit: TrackerEntrance;
}

/** Everything as it is recorded now, or null before a seed is loaded. */
export function readRecordedPaths() {
  const areas = data.sphereWorld?.areas;
  if (!areas) return null;

  const doors = getShuffledEntrances();
  const shuffled = new Set(doors.map((door) => normalize(door.name)));
  const paths: RecordedPath[] = getExits().flatMap(({ exit, source }) => (source ? [{ exit, source }] : []));
  const sailable = getSailableAreas(areas, shuffled);
  const isSailable = (area: string) => sailable.has(normalize(area));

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

  /**
   * Whether coming out of an exit puts you at a door. Somewhere you can sail
   * to, only the one you came out of: the rest of the island was there anyway.
   */
  const leadsTo = (exit: TrackerEntrance, door: TrackerEntrance) =>
    isSailable(exit.connected) ? isOwnDoor(exit, door) : getPlace(exit).has(normalize(door.parent));

  return { areas, doors, paths, isSailable, getPlace, leadsTo };
}

/** Doors by the place they are in, normalized. */
export function getDoorsByPlace(doors: TrackerEntrance[]): Map<string, TrackerEntrance[]> {
  const doorsIn = new Map<string, TrackerEntrance[]>();
  doors.forEach((door) => {
    const parent = normalize(door.parent);
    const there = doorsIn.get(parent);
    if (there) there.push(door);
    else doorsIn.set(parent, [door]);
  });
  return doorsIn;
}

/** Whether a door is the one an exit comes out of: turn round, and you're going through it. */
export function isOwnDoor(exit: TrackerEntrance, door: TrackerEntrance): boolean {
  return (
    normalize(exit.connected) === normalize(door.parent) && normalize(exit.name) === normalize(getReverseEntranceName(door))
  );
}

/** Whether an entrance is the path's own, or coupled, the way back along it. */
export function isSamePath(door: TrackerEntrance, { source }: RecordedPath): boolean {
  const edge = normalize(source.name);
  const key = normalize(door.name);
  return key === edge || key === getCoupledEdge(edge);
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
