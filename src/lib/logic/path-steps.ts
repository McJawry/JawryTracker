// Show path: the whole recorded chain an entrance or exit is part of, one path
// after another - what led to it, back to where the walk set off, and where it
// went from there.
import { WWRSphereEngine } from "$lib/logic";
import {
  getDoorSideLabel,
  getExits,
  getShuffledEntrances,
  isEntranceConnected,
  isEntranceUseless,
  type TrackerEntrance
} from "$lib/logic/entrances";
import { isOwnDoor, readRecordedPaths, type RecordedPath } from "$lib/logic/recorded-paths";
import { data } from "$lib/state/data.svelte";
import type { PathDoor } from "$lib/state/ui.svelte";

const normalize = WWRSphereEngine.normalize;

/** An entrance and where it comes out, with "?" for whichever isn't known. */
export interface PathLink {
  entrance: TrackerEntrance | null;
  exit: TrackerEntrance | null;
}

export interface PathStep extends PathLink {
  /** Other recorded paths to where this one sets off. */
  otherWaysHere: PathLink[];
  /** Other recorded paths on from where this one comes out. */
  otherWaysOn: PathLink[];
}

export interface PathChain {
  steps: PathStep[];
  /** The step that was looked up. */
  current: number;
  /** The last step comes back out at the first. */
  loops: boolean;
}

export function getPathLabel({ entrance, exit }: PathLink): string {
  const label = (door: TrackerEntrance | null) => (door ? getDoorSideLabel(door) : "?");
  return `${label(entrance)} -> ${label(exit)}`;
}

export function isPathUseless({ entrance }: PathLink): boolean {
  return Boolean(entrance && isEntranceUseless(entrance));
}

/** What to look a path up by again later: its entrance, unless only the exit is known. */
export function getPathDoor({ entrance, exit }: PathLink): PathDoor {
  return entrance ? { side: "entrance", name: entrance.name } : { side: "exit", name: exit?.name ?? "" };
}

/**
 * Tells one path from another in a list. By both ends: one edge can be an exit
 * in one path and an entrance in the next, and a run recorded before its
 * coupling was changed can have an entrance leading to two exits.
 */
export function getPathKey({ entrance, exit }: PathLink): string {
  return `${entrance?.name ?? ""} => ${exit?.name ?? ""}`;
}

/** Everything there is to search: the recorded paths, then the entrances and exits still open. */
export function getPathChoices(): PathLink[] {
  const exits = getExits();
  const decoupled = Boolean(data.sphereOptions?.decouple_entrances);
  return [
    ...exits.filter(({ source }) => source).map(({ exit, source }) => ({ entrance: source, exit })),
    // Coupled, a way back out is the same passage as the way in.
    ...getShuffledEntrances()
      .filter((entrance) => (decoupled || !entrance.isReverse) && !isEntranceConnected(entrance))
      .map((entrance) => ({ entrance, exit: null })),
    ...exits.filter(({ source }) => !source).map(({ exit }) => ({ entrance: null, exit }))
  ];
}

export function getPathChain(door: PathDoor): PathChain | null {
  const recorded = readRecordedPaths();
  const found = recorded?.doors.find((candidate) => normalize(candidate.name) === normalize(door.name));
  if (!recorded || !found) return null;
  const { doors, paths, isSailable, leadsTo } = recorded;

  const asLink = ({ source, exit }: RecordedPath): PathLink => ({ entrance: source, exit });
  // The shortest way in first: a room with several can be the end of a long
  // walk and a step away from the sea at once.
  const getWaysTo = (entrance: TrackerEntrance): PathLink[] => {
    const rank = ({ source, exit }: RecordedPath) =>
      (isSailable(source.parent) ? 0 : 2) + (isOwnDoor(exit, entrance) ? 0 : 1);
    return paths
      .filter(({ exit }) => leadsTo(exit, entrance))
      .sort((first, second) => rank(first) - rank(second))
      .map(asLink);
  };
  // Straight back in at the door you came out of first, as a decoupled run is walked.
  const getWaysOn = (exit: TrackerEntrance): PathLink[] =>
    paths
      .filter(({ source }) => leadsTo(exit, source))
      .sort((first, second) => Number(isOwnDoor(exit, second.source)) - Number(isOwnDoor(exit, first.source)))
      .map(asLink);

  const path = paths.find(({ source, exit }) => (door.side === "entrance" ? source : exit).name === found.name);
  const start: PathLink = path
    ? asLink(path)
    : { entrance: door.side === "entrance" ? found : null, exit: door.side === "exit" ? found : null };

  const links = [start];
  const isInChain = (link: PathLink) => links.some(({ entrance }) => entrance !== null && entrance.name === link.entrance?.name);

  for (let first = start; first.entrance; ) {
    const before = getWaysTo(first.entrance).find((link) => !isInChain(link));
    if (!before) break;
    links.unshift(before);
    first = before;
  }
  const current = links.length - 1;
  for (let last = start; last.exit; ) {
    const next = getWaysOn(last.exit).find((link) => !isInChain(link));
    if (!next) break;
    links.push(next);
    last = next;
  }

  const last = links[links.length - 1];
  const waysOn = last.exit ? getWaysOn(last.exit) : [];
  const loops = links.length > 1 && waysOn.some(({ entrance }) => entrance?.name === links[0].entrance?.name);
  // Nothing recorded from there: the door you came out of is the next to try.
  // Coupled, it's only the way back.
  if (last.exit && !waysOn.length && data.sphereOptions?.decouple_entrances) {
    const open = doors.find((candidate) => isOwnDoor(last.exit!, candidate));
    if (open && !isEntranceConnected(open)) links.push({ entrance: open, exit: null });
  }

  const steps = links.map((link) => ({
    ...link,
    otherWaysHere: link.entrance ? getWaysTo(link.entrance).filter((other) => !isInChain(other)) : [],
    otherWaysOn: link.exit ? getWaysOn(link.exit).filter((other) => !isInChain(other)) : []
  }));
  return { steps, current, loops };
}
