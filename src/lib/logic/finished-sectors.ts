// The sectors there is nothing left to go to for, hinted foolish or not.
//
// Everything on the sector has to be done with, and every entrance on it: marked
// useless, or leading nowhere with anything left, through any number of rooms
// and out at the far side. An entrance that isn't explored could still lead to
// any exit left in its pool, so it only counts as done once none of those is
// worth coming out of either.
//
// Two things there is no check for count as something left as well: an Old Man
// Ho Ho whose hint hasn't been marked off, and what a check somewhere else sends
// you there for, like Forest Haven's water for the withered trees.
//
// Worked out from the run as it stands, like the foolish crosses: uncheck
// something, and the sector is back.
import { WWRSphereEngine, type ExpressionNode } from "$lib/logic";
import { getMarkedSectors } from "$lib/logic/boss-markers";
import {
  canStillLeadToAny,
  getEntranceName,
  getRecordedExits,
  getSectorAreaName,
  isEntranceUseless,
  type TrackerEntrance
} from "$lib/logic/entrances";
import { getDefeatedBossEvents, isBossFoundOnSector } from "$lib/logic/entrance-paths";
import { getFoolishEntrances } from "$lib/logic/foolish-areas";
import { isLocationLocallyChecked } from "$lib/logic/locations";
import { getStaticSectorIcons } from "$lib/logic/map-icons";
import { getDoorsByPlace, isOwnDoor } from "$lib/logic/recorded-paths";
import { readChains } from "$lib/logic/useless-chains";
import { checked } from "$lib/state/checked.svelte";
import { data } from "$lib/state/data.svelte";

const normalize = WWRSphereEngine.normalize;

/** Getting here is a way to Ganondorf, early or not. The Sword Chamber alone is just another room. */
const WAY_TO_GANONDORF = normalize("Hyrule Castle Bridge");

type Chains = NonNullable<ReturnType<typeof readChains>>;

/** Something in an area, with what it takes. */
interface Rule {
  name: string;
  need: unknown;
}

export function getFinishedSectors(): Set<string> {
  const chains = readChains();
  if (!chains) return new Set();
  const { areas, doors } = chains;

  const foolish = getFoolishEntrances();
  const open = doors.filter((door) => !foolish.has(door.name) && !isEntranceUseless(door));
  const exitOf = getRecordedExits();
  const errands = readErrands(chains);
  const isWorthIt = (key: string) => key === WAY_TO_GANONDORF || chains.hasChecksLeft(key) || errands.places.has(key);

  const leading = findDoorsWorthTaking(chains, open, exitOf, isWorthIt, (door) => {
    // Getting through one for the first time can take a visit somewhere else.
    if (!exitOf.has(door.name)) errands.add(areas[normalize(door.parent)]?.exits[normalize(door.connected)]?.need);
  });
  const leadingIn = getDoorsByPlace(leading);
  const shuffled = new Set(doors.map((door) => normalize(door.name)));
  const marked = new Set(getMarkedSectors());
  return new Set(
    data.sectors.filter(
      (sector) =>
        // A boss marker is answered by finding the boss, which is a check of its own.
        (!marked.has(sector) || isBossFoundOnSector(sector)) &&
        !hasHoHoLeft(sector) &&
        [...getPlacesOnSector(chains, sector, shuffled)].every((key) => !isWorthIt(key) && !leadingIn.has(key))
    )
  );
}

/** Each of them has a hint of his own. A Blue Chu Jelly is one of many, and never the one that's needed. */
function hasHoHoLeft(sector: string): boolean {
  return getStaticSectorIcons(sector).some((icon) => icon.type === "hoho" && !checked[icon.id]);
}

/**
 * All of the sector's own spots, and the rooms and dungeons with a door there
 * that isn't shuffled. Beedle's shops are the Great Sea's, on whichever island.
 */
function getPlacesOnSector({ areas }: Chains, sector: string, shuffled: Set<string>): Set<string> {
  const island = normalize(getSectorAreaName(sector));
  const places = new Set(Object.keys(areas).filter((key) => normalize(areas[key].island) === island));
  // A set hands its loop what is added to it on the way.
  places.forEach((key) => {
    Object.values(areas[key]?.exits ?? {}).forEach((exit) => {
      const into = normalize(exit.name);
      const { island: otherIsland, hintRegion } = areas[into] ?? {};
      if (otherIsland || (hintRegion && hintRegion !== "Hyrule")) return;
      if (!shuffled.has(normalize(getEntranceName(areas[key].name, exit.name)))) places.add(into);
    });
  });
  return places;
}

/** The entrances that lead somewhere with something left, or still could, however many doors on. */
function findDoorsWorthTaking(
  chains: Chains,
  open: TrackerEntrance[],
  exitOf: Map<string, TrackerEntrance>,
  isWorthIt: (key: string) => boolean,
  onFound: (door: TrackerEntrance) => void
): TrackerEntrance[] {
  const decoupled = Boolean(data.sphereOptions.decouple_entrances);
  const worthTaking: TrackerEntrance[] = [];
  let left = open;
  // Each one found can make the place it's in worth coming out at, and others it takes a visit to.
  for (let found = true; found; ) {
    const doorsIn = getDoorsByPlace(worthTaking);
    const exits = chains.doors.filter(
      (exit) =>
        // Nothing is gained by coming out somewhere you can sail to.
        !chains.isSailable(exit.connected) &&
        [...chains.getPlace(exit)].some(
          (key) => isWorthIt(key) || (doorsIn.get(key) ?? []).some((next) => decoupled || !isOwnDoor(exit, next))
        )
    );
    const others = left.filter((door) => {
      const recorded = exitOf.get(door.name);
      if (recorded ? !exits.includes(recorded) : !canStillLeadToAny(door, exits)) return true;
      worthTaking.push(door);
      onFound(door);
      return false;
    });
    found = others.length < left.length;
    left = others;
  }
  return worthTaking;
}

/**
 * The places a check elsewhere sends you to: by naming them, or for something
 * that only happens there. What there are several places for - fairies,
 * Knight's Crests, rupees - is a reason to go to none of them. `add` takes in
 * the ones for something else that's still to do, by what it needs.
 */
function readErrands({ areas, paths, getPlace, isLeft }: Chains): { places: Set<string>; add: (need: unknown) => void } {
  const macros = (data.sphereMacros ?? {}) as Record<string, unknown>;
  const events = new Map<string, Array<Rule & { place: string }>>();
  Object.entries(areas).forEach(([place, area]) => {
    Object.values((area.events ?? {}) as Record<string, Rule>).forEach((event) => {
      const key = normalize(event.name);
      events.set(key, [...(events.get(key) ?? []), { ...event, place }]);
    });
  });

  const places = new Set<string>();
  // A boss checked off is beaten, or ruled out.
  const settled = new Set(getDefeatedBossEvents().map(normalize));
  const hasBeenTo = (place: string) =>
    paths.some(({ exit }) => getPlace(exit).has(place)) ||
    getRules(areas[place].locations).some(({ name }) => isLocationLocallyChecked(name));

  const add = (need: unknown) => visit(WWRSphereEngine.compileExpression(need));
  const visit = (node: ExpressionNode): void => {
    if (node.type === "and" || node.type === "or") {
      visit(node.left);
      visit(node.right);
      return;
    }
    const atom = WWRSphereEngine.classifyAtom(node.value);
    if (atom.kind === "can_access") places.add(atom.area!);
    if (!atom.key || settled.has(atom.key)) return;
    settled.add(atom.key);
    if (macros[atom.key] !== undefined) add(macros[atom.key]);
    const sources = events.get(atom.key) ?? [];
    if (sources.length !== 1) return;
    const [{ place, need }] = sources;
    // One that takes nothing happened on the way in.
    if (WWRSphereEngine.classifyAtom(String(need)).kind === "true" && hasBeenTo(place)) return;
    places.add(place);
    add(need);
  };

  Object.values(areas).forEach((area) =>
    getRules(area.locations).forEach(({ name, need }) => {
      if (isLeft(name)) add(need);
    })
  );
  return { places, add };
}

function getRules(rules: unknown): Rule[] {
  return (rules as Rule[] | undefined) ?? [];
}
