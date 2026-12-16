// Ported from dev/app/app.js (isHardRequiredItemForBoss,
// buildPathBossLocationIcons) - including this session's fix to
// isHardRequiredItemForBoss: it originally only tested reachability seeded
// from the boss's own dungeon entrance (additionalStartAreas), which missed
// items that gate the dungeon's *entrance itself* rather than something used
// inside it (e.g. Bombs for Forsaken Fortress). Now it also falls back to a
// true from-Root test and treats the item as hard-required if either says so
// - verified via full regression across two real seeds' worth of placements
// with 0 regressions.
import { WWRSphereEngine } from "$lib/logic";
import type { ExpressionNode, SphereCalculationResult } from "$lib/logic";
import { BOSS_LOCATIONS } from "$lib/gameData";
import { getAreaFromLocation } from "$lib/logic/data-loading";
import { getPathHintAreaLocations, isLocationMarked } from "$lib/logic/locations";
import {
  getMaximalSphereLogicInventory,
  getReachabilityContextKey,
  getSphereInventoryItemKey,
  getSphereReachabilityWithPlacedDungeonKeys,
  isDungeonKeyName,
  isOwnDungeonKeyForPath,
  placedOwnDungeonKeySignature,
  withoutFoundCopies,
  type ReachabilityOptions
} from "$lib/logic/sphere-calculation";
import { pathHintAreaKey } from "$lib/logic/sphere-path-progress";
import { data } from "$lib/state/data.svelte";
import type { SpherePlacement } from "$lib/state/sphere.svelte";
import type { SphereTrackingKnowledge } from "$lib/logic/sphere-tracking-knowledge";
import type { RelativeUnknownResult } from "$lib/logic/sphere-inference";
import {
  buildAreaBranchModel,
  capDuplicateBossIcons,
  isAmongNeededCopies,
  planDuplicatePathBossIcons,
  planPathBossIcons,
  withoutSettledBosses
} from "$lib/logic/path-boss-rules";

const normalize = WWRSphereEngine.normalize;

function unique<T>(values: T[]): T[] {
  return [...new Set(values)];
}

export function getBossLocation(bossName: string): string {
  return Object.entries(BOSS_LOCATIONS).find(([name]) => normalize(name) === normalize(bossName))?.[1] || "";
}

// Module-level, non-reactive cache - cleared by invalidateSphereAnalysis().
const sphereHardBossRequirementCache = new Map<string, boolean>();
export function clearHardBossRequirementCache(): void {
  sphereHardBossRequirementCache.clear();
  sphereSoftBossCandidateCache.clear();
  sphereNeededCopiesCache.clear();
}

/**
 * The world both caches below answer for. They outlive every tracker change
 * short of a logic reload, so everything their answers turn on has to be in
 * here: the seed's options, the recorded entrances, marks and beaten bosses
 * (getReachabilityContextKey), and the starting gear - a random starting item
 * marked or unmarked changes which copies can be taken away. Keyed on the
 * options alone, recording Headstone Island -> Forbidden Woods left the board
 * drawing icons for the world before it until the window was reloaded.
 */
function bossAnswerWorldKey(): string {
  return JSON.stringify({
    options: data.sphereOptions,
    entrances: Object.entries(data.sphereWorld?.dungeonStarts || {}).sort(([a], [b]) => a.localeCompare(b)),
    context: getReachabilityContextKey(),
    startingGear: data.sphereStartingGear.map(normalize).sort()
  });
}

export function isHardRequiredItemForBoss(placement: SpherePlacement | undefined, bossName: string): boolean {
  if (!placement || isOwnDungeonKeyForPath(placement.item)) return false;
  const bossLocation = getBossLocation(bossName);
  const itemKey = getSphereInventoryItemKey(placement.item, placement.location);
  if (!bossLocation || !itemKey) return false;

  // Recorded keys are part of the answer now, so they are part of the key -
  // and this cache outlives a placement change, which only clears on a logic
  // reload.
  const cacheKey = `${bossAnswerWorldKey()}|${placedOwnDungeonKeySignature()}|${normalize(bossName)}|${itemKey}`;
  const cached = sphereHardBossRequirementCache.get(cacheKey);
  if (cached !== undefined) return cached;

  const maximalInventory = getMaximalSphereLogicInventory();
  // The copies the seed starts with stay: those are never where a path item
  // came from. Nothing left to take away means this cannot be one.
  const reducedInventory = withoutFoundCopies(maximalInventory, itemKey);
  if (reducedInventory.length === maximalInventory.length) {
    sphereHardBossRequirementCache.set(cacheKey, false);
    return false;
  }

  const bossDungeon = getAreaFromLocation(bossLocation);
  const dungeonStart = data.sphereWorld?.dungeonStarts?.[normalize(bossDungeon)];
  const isHardRequiredWith = (options: ReachabilityOptions) => {
    // Checked chests do not hand over the dungeon's keys here: a key recorded
    // in Dragon Roost's Big Key Chest says the run had to reach that chest,
    // and crossing the dungeon off afterwards must not erase what reaching it
    // cost. See ReachabilityOptions.ignoreCheckedLocations.
    const asked = { ...options, ignoreCheckedLocations: true };
    const fullReachability = getSphereReachabilityWithPlacedDungeonKeys(maximalInventory, asked);
    return (
      fullReachability.has(normalize(bossLocation)) &&
      !getSphereReachabilityWithPlacedDungeonKeys(reducedInventory, asked).has(normalize(bossLocation))
    );
  };
  const hardRequired = dungeonStart ? isHardRequiredWith({ additionalStartAreas: [dungeonStart] }) || isHardRequiredWith({}) : isHardRequiredWith({});
  sphereHardBossRequirementCache.set(cacheKey, hardRequired);
  return hardRequired;
}

/**
 * Item keys that *could* be the boss's path item - the ones the run turns on
 * without any of them being unavoidable.
 *
 * isHardRequiredItemForBoss asks whether the boss is impossible without an
 * item, which only ever names an item nothing else can stand in for. Dragon
 * Roost asks for the Deku Leaf *or* Ice Arrows to reach its mouth area, so with
 * the whole item pool in hand neither is required and neither ever answers a
 * path hint - even when one of them is the only item the hinted area leads to,
 * which is the seed telling you which of the two it meant.
 *
 * The question here is "is there a way to play this seed where the boss turns
 * on this item": strip the dungeon back to what it cannot do without, and see
 * which of the rest complete it from there. Where nothing is missing at that
 * point - all four small keys lying free, say - the run turns on nothing else
 * and this names nobody, which is why the icons stay put until a key is
 * recorded in the Big Key Chest.
 *
 * Only the dungeon's own items are stripped, so the journey to its door keeps
 * everything it needs, and only items the dungeon's logic actually names are
 * tested - a dozen or so rather than the whole pool.
 *
 * A way through can need two of them together, and then neither completes the
 * dungeon alone: the Forsaken Fortress is the Hookshot, or the Deku Leaf and
 * Magic. Given back one at a time, only the Hookshot ever counted, so a Leaf or
 * Magic found in the area hinted at Helmaroc King settled nothing. Pairs of the
 * items that fail alone are tried as well, and a pair that completes it makes
 * both candidates.
 */
const sphereSoftBossCandidateCache = new Map<string, SoftPathAnalysis>();

function collectExpressionItems(expression: unknown, macroStack: Set<string>, into: Set<string>): void {
  const macros = (data.sphereMacros ?? {}) as Record<string, unknown>;
  const walk = (node: ExpressionNode | undefined): void => {
    if (!node) return;
    if (node.type === "and" || node.type === "or") {
      walk(node.left);
      walk(node.right);
      return;
    }
    const atom = WWRSphereEngine.classifyAtom(node.value);
    const name = atom.kind === "item" ? atom.itemName : atom.kind === "count_fn" ? atom.item : "";
    if (!name) return;
    const key = normalize(name);
    const macro = macros[key] ?? macros[name];
    // A macro is an atom like any other until you look it up, and the items it
    // stands for are the ones that matter: Ice_Arrows is two Bows and Magic.
    if (macro !== undefined) {
      if (macroStack.has(key)) return;
      macroStack.add(key);
      collectExpressionItems(macro, macroStack, into);
      return;
    }
    into.add(key);
  };
  walk(WWRSphereEngine.compileExpression(expression) as ExpressionNode);
}

/** Every item key the boss's dungeon - and the room it is fought in - names. */
function getBossDungeonItemKeys(bossLocation: string): Set<string> {
  const world = data.sphereWorld;
  const items = new Set<string>();
  if (!world?.areas) return items;
  const dungeon = normalize(getAreaFromLocation(bossLocation));
  const bossKey = normalize(bossLocation);
  Object.values(world.areas).forEach((area) => {
    const locations = (area.locations ?? []) as Array<{ name: string; need: unknown }>;
    // The arena is its own area with no Dungeon of its own - world.yaml calls
    // it a Boss Room - and it is where "Can Defeat Gohma" lives, so it is found
    // by the boss check rather than the dungeon one.
    const hostsBoss = locations.some((entry) => normalize(entry.name) === bossKey);
    if (normalize(area.dungeon) !== dungeon && !hostsBoss) return;
    const events = Object.values((area.events ?? {}) as Record<string, { need: unknown }>);
    [...Object.values(area.exits ?? {}), ...locations, ...events].forEach((entry) => {
      collectExpressionItems(entry.need, new Set(), items);
    });
  });
  return new Set([...items].map((name) => getSphereInventoryItemKey(name)).filter(Boolean));
}

export function getPossiblePathItemKeysForBoss(bossName: string): Set<string> {
  return getSoftPathAnalysis(bossName).candidates;
}

/**
 * What getPossiblePathItemKeysForBoss worked its answer out from: the stripped
 * inventory, the items that were stripped from it, and the world it asked in -
 * for createPathAnswerContext to ask again with what the run has found.
 */
interface SoftPathAnalysis {
  candidates: Set<string>;
  floor: string[] | null;
  optional: Set<string>;
  options: ReachabilityOptions;
}

function getSoftPathAnalysis(bossName: string): SoftPathAnalysis {
  const none: SoftPathAnalysis = { candidates: new Set(), floor: null, optional: new Set(), options: {} };
  const bossLocation = getBossLocation(bossName);
  if (!bossLocation) return none;
  const cacheKey = `${bossAnswerWorldKey()}|${placedOwnDungeonKeySignature()}|${normalize(bossName)}`;
  const cached = sphereSoftBossCandidateCache.get(cacheKey);
  if (cached) return cached;

  const bossKey = normalize(bossLocation);
  const maximal = getMaximalSphereLogicInventory();
  const reaches = (items: string[], options: ReachabilityOptions) =>
    getSphereReachabilityWithPlacedDungeonKeys(items, options).has(bossKey);

  // One world to ask in rather than two: the boss's own dungeon is seeded only
  // when there is no way in yet, the fallback isHardRequiredItemForBoss uses.
  // Asked the same way as the must-have test: a dungeon you have finished still
  // owes the run whatever it took to get through it.
  let options: ReachabilityOptions = { ignoreCheckedLocations: true };
  if (!reaches(maximal, options)) {
    const dungeonStart = data.sphereWorld?.dungeonStarts?.[normalize(getAreaFromLocation(bossLocation))];
    options = dungeonStart ? { ...options, additionalStartAreas: [dungeonStart] } : options;
    if (!dungeonStart || !reaches(maximal, options)) {
      sphereSoftBossCandidateCache.set(cacheKey, none);
      return none;
    }
  }

  const copiesOf = (key: string) => maximal.filter((item) => getSphereInventoryItemKey(item) === key);
  // The dungeon's own keys are never stripped. Keys nobody has recorded stay
  // free (getSphereReachabilityWithPlacedDungeonKeys), and stripped they were
  // only handed back once every chest that might hold one was reachable - so
  // the fourth Dragon Roost key "might" have been in the Big Key Chest, and the
  // Deku Leaf and Magic that open it passed as a pair, settling Gohma before
  // anything was known. A key recorded in a chest still has to be fetched from
  // it, which is what makes what opens that chest count.
  const universe = [...getBossDungeonItemKeys(bossLocation)].filter((key) => {
    const copies = copiesOf(key);
    return copies.length > 0 && !isOwnDungeonKeyForPath(copies[0]);
  });
  // Stripping an item leaves whatever the seed starts you with - a starting
  // Sword still defeats the Mothulas, so nothing that could stand in for it
  // there is ever what the boss turns on.
  const cannotDoWithout = universe.filter((key) => !reaches(withoutFoundCopies(maximal, key), options));
  const floor = universe
    .filter((key) => !cannotDoWithout.includes(key))
    .reduce((inventory, key) => withoutFoundCopies(inventory, key), maximal);

  const candidates = new Set<string>();
  const optional = universe.filter((key) => !cannotDoWithout.includes(key) && copiesOf(key).length);
  // Nothing optional stands in the way, so nothing optional can be the path
  // item either.
  if (!reaches(floor, options)) {
    const restoring = (keys: string[]) => [
      ...floor.filter((item) => !keys.includes(getSphereInventoryItemKey(item))),
      ...keys.flatMap(copiesOf)
    ];
    const alone = new Set(optional.filter((key) => reaches(restoring([key]), options)));
    alone.forEach((key) => candidates.add(key));
    // Only pairs of items that fail alone: with one that works by itself, the
    // other is along for the ride.
    const notAlone = optional.filter((key) => !alone.has(key));
    notAlone.forEach((key, index) => {
      notAlone.slice(index + 1).forEach((other) => {
        if (!reaches(restoring([key, other]), options)) return;
        candidates.add(key);
        candidates.add(other);
      });
    });
  }
  const analysis: SoftPathAnalysis = { candidates, floor, optional: new Set(optional), options };
  sphereSoftBossCandidateCache.set(cacheKey, analysis);
  return analysis;
}

/**
 * Whether this placement is one of the items the boss could turn on. Only
 * meaningful because a path hint has already promised that the area holds the
 * boss's path item: an item that *can* be it, where the area offers nothing
 * else that can, is the seed's answer.
 */
export function isPossiblePathItemForBoss(placement: SpherePlacement | undefined, bossName: string): boolean {
  if (!placement || isOwnDungeonKeyForPath(placement.item)) return false;
  const itemKey = getSphereInventoryItemKey(placement.item, placement.location);
  return !!itemKey && getPossiblePathItemKeysForBoss(bossName).has(itemKey);
}

const sphereNeededCopiesCache = new Map<string, number | null>();

/**
 * How many copies of an item beyond the seed's starting ones the boss needs,
 * everything else in hand - or null when it can't be reached however many
 * there are. Asked from the start and, as isHardRequiredItemForBoss does, from
 * the boss's own dungeon; the larger answer counts.
 */
function getNeededCopiesForBoss(bossName: string, itemKey: string): number | null {
  const bossLocation = getBossLocation(bossName);
  if (!bossLocation) return null;
  const cacheKey = `${bossAnswerWorldKey()}|${placedOwnDungeonKeySignature()}|${normalize(bossName)}|${itemKey}`;
  if (sphereNeededCopiesCache.has(cacheKey)) return sphereNeededCopiesCache.get(cacheKey)!;

  const maximal = getMaximalSphereLogicInventory();
  const reduced = withoutFoundCopies(maximal, itemKey);
  const copies = maximal.filter((item) => getSphereInventoryItemKey(item) === itemKey).slice(0, maximal.length - reduced.length);
  const bossKey = normalize(bossLocation);
  const dungeonStart = data.sphereWorld?.dungeonStarts?.[normalize(getAreaFromLocation(bossLocation))];
  const variants: ReachabilityOptions[] = [{ ignoreCheckedLocations: true }];
  if (dungeonStart) variants.push({ ignoreCheckedLocations: true, additionalStartAreas: [dungeonStart] });

  let needed: number | null = null;
  variants.forEach((options) => {
    const reaches = (items: string[]) => getSphereReachabilityWithPlacedDungeonKeys(items, options).has(bossKey);
    if (!reaches(maximal)) return;
    let count = 0;
    while (count < copies.length && !reaches([...reduced, ...copies.slice(0, count)])) count += 1;
    needed = Math.max(needed ?? 0, count);
  });
  sphereNeededCopiesCache.set(cacheKey, needed);
  return needed;
}

/**
 * What the run has recorded, for the item tests above to be read against. They
 * ask about the item pool, every copy withheld - but a path item is one
 * location's: the boss can't be reached with that location's item taken away,
 * everything else where it is (calculatePossiblePathLocations upstream). Found
 * placements can show a recorded item isn't that, never that it is.
 */
export interface PathAnswerContext {
  /**
   * Whether this copy is one the boss could be reached with. Where the boss
   * needs fewer copies than were found, the earliest in sphere order are got
   * without the later ones, so taking a later one away leaves the boss where it
   * was. Two Magic Meters where one is enough: only the first answers a boss.
   * Copies tied in sphere, or ones the spheres can't place, are all kept.
   */
  isNeededCopy: (placement: SpherePlacement, bossName: string) => boolean;
  /**
   * Whether an item that could be the boss's path item (getPossiblePathItemKeys
   * ForBoss) still could be beside what was found. That test strips the boss's
   * dungeon to what it can't do without and asks which items complete it - but
   * where what was found without this item completes it already, the boss
   * doesn't turn on this one. Dragon Roost wants the Deku Leaf or Ice Arrows, or
   * the hanging platform cut down: with the Leaf found on Windfall and a Sword
   * to start with, a Bow found inside answers nothing.
   */
  stillPossibleBesideFound: (placement: SpherePlacement, bossName: string) => boolean;
}

export function createPathAnswerContext(
  placements: SpherePlacement[],
  calculation: SphereCalculationResult,
  relativeUnknown?: RelativeUnknownResult
): PathAnswerContext {
  const spheres = calculation.locationSpheresWithHeld ?? calculation.locationSpheres;
  const sphere = (placement: SpherePlacement) => {
    const value = spheres[normalize(placement.location)];
    return Number.isInteger(value) ? value : Number.POSITIVE_INFINITY;
  };
  const keyOf = (placement: SpherePlacement) => getSphereInventoryItemKey(placement.item, placement.location);
  const byKey = new Map<string, SpherePlacement[]>();
  placements.forEach((placement) => {
    const key = keyOf(placement);
    if (!key) return;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key)!.push(placement);
  });

  // Who leans on whom: a placement whose location needed another's item can't
  // count as found without it.
  const dependents = new Map<string, string[]>();
  const outOfLogic = getOutOfLogicDependencies(placements, calculation);
  placements.forEach((placement) => {
    const needs = new Set([
      ...(calculation.dependencies[normalize(placement.location)] ?? []),
      ...(relativeUnknown?.dependencies.get(placement.id) ?? []),
      ...(outOfLogic.get(placement.id) ?? [])
    ]);
    needs.forEach((sourceId) => {
      if (!dependents.has(sourceId)) dependents.set(sourceId, []);
      dependents.get(sourceId)!.push(placement.id);
    });
  });
  const leaningOn = (placementId: string): Set<string> => {
    const reached = new Set([placementId]);
    const pending = [placementId];
    while (pending.length) {
      (dependents.get(pending.pop()!) ?? []).forEach((id) => {
        if (reached.has(id)) return;
        reached.add(id);
        pending.push(id);
      });
    }
    return reached;
  };

  const answers = new Map<string, boolean>();
  return {
    isNeededCopy: (placement, bossName) => {
      const key = keyOf(placement);
      const copies = key ? byKey.get(key) : undefined;
      if (!key || !copies || copies.length < 2) return true;
      return isAmongNeededCopies(sphere(placement), copies.map(sphere), getNeededCopiesForBoss(bossName, key));
    },
    stillPossibleBesideFound: (placement, bossName) => {
      const cacheKey = `${placement.id}|${bossName}`;
      const cached = answers.get(cacheKey);
      if (cached !== undefined) return cached;
      const soft = getSoftPathAnalysis(bossName);
      const bossLocation = getBossLocation(bossName);
      let possible = true;
      if (soft.floor && bossLocation) {
        const without = leaningOn(placement.id);
        const found = placements
          .filter((other) => !without.has(other.id) && !isDungeonKeyName(other.item) && soft.optional.has(keyOf(other)))
          .map((other) => other.item);
        possible = !getSphereReachabilityWithPlacedDungeonKeys([...soft.floor, ...found], soft.options).has(normalize(bossLocation));
      }
      answers.set(cacheKey, possible);
      return possible;
    }
  };
}

const outOfLogicDependencyCache = new WeakMap<SphereCalculationResult, Map<string, string[]>>();

/**
 * For each recorded find the spheres can't place, the recorded finds it
 * couldn't have been reached without, whatever else was in hand.
 *
 * The spheres only go as far as the logic can prove, so a find behind
 * something nobody recorded has no sphere, and its dependencies only name
 * other finds that have none (inferRelativeUnknownSpheres). Every chain through
 * it stopped there. Kalle Demos checked with no Boomerang written down is the
 * case: the Forbidden Woods was entered from the Tower of the Gods, which
 * needed Farore's Pearl, which needed both Picto Boxes - but nothing tied the
 * heart container to the Pearl, so Orca's letter and the Command Melody in it
 * hung off nothing, and Molgera stayed open on the Picto Box's island.
 *
 * Whatever the missing piece turns out to be, some finds are needed regardless.
 * So this asks with everything in hand (getMaximalSphereLogicInventory), one
 * recorded copy taken away at a time: a location that drops out of reach can't
 * be had without that copy. Anything an unrecorded item could stand in for
 * stays in reach, so nothing is claimed that the missing piece might undo.
 */
export function getOutOfLogicDependencies(placements: SpherePlacement[], calculation: SphereCalculationResult): Map<string, string[]> {
  const cached = outOfLogicDependencyCache.get(calculation);
  if (cached) return cached;
  const result = new Map<string, string[]>();
  outOfLogicDependencyCache.set(calculation, result);

  const collected = placements.filter((placement) => !placement.fromHint);
  const targets = collected.filter((placement) => !Number.isInteger(calculation.placementSpheres[placement.id]));
  if (!targets.length) return result;

  const everything = getMaximalSphereLogicInventory();
  const reachCache = new Map<string, Set<string>>();
  // Asked the way the must-have test asks: a chest crossed off doesn't hand
  // over what reaching it cost.
  const reach = (takenKey: string, options: ReachabilityOptions): Set<string> => {
    const cacheKey = `${takenKey}|${JSON.stringify(options)}`;
    let reachable = reachCache.get(cacheKey);
    if (!reachable) {
      const index = takenKey ? everything.findIndex((item) => getSphereInventoryItemKey(item) === takenKey) : -1;
      const items = index < 0 ? everything : [...everything.slice(0, index), ...everything.slice(index + 1)];
      reachable = getSphereReachabilityWithPlacedDungeonKeys(items, options);
      reachCache.set(cacheKey, reachable);
    }
    return reachable;
  };

  // Keys are left to the key logic: a recorded one already has to be fetched
  // from its chest, so what that chest costs carries through by itself.
  const sources = collected.filter((placement) => !isDungeonKeyName(placement.item));
  targets.forEach((target) => {
    const locationKey = normalize(target.location);
    // From the start, or - with the dungeon's door not written down yet - from
    // inside it, as the must-have test falls back to.
    let options: ReachabilityOptions = { ignoreCheckedLocations: true };
    if (!reach("", options).has(locationKey)) {
      const dungeonStart = data.sphereWorld?.dungeonStarts?.[normalize(getAreaFromLocation(target.location))];
      if (!dungeonStart) return;
      options = { ...options, additionalStartAreas: [dungeonStart] };
      if (!reach("", options).has(locationKey)) return;
    }
    const needs = sources.filter((source) => {
      if (source.id === target.id) return false;
      const key = getSphereInventoryItemKey(source.item, source.location);
      return Boolean(key) && !reach(key, options).has(locationKey);
    });
    if (needs.length) result.set(target.id, needs.map((source) => source.id));
  });
  return result;
}

/**
 * Either test: the item the boss cannot do without, or one it could turn on -
 * read against what the run has recorded, when it is given (PathAnswerContext).
 */
export function answersPathBoss(placement: SpherePlacement | undefined, bossName: string, context?: PathAnswerContext): boolean {
  if (!placement) return false;
  if (context && !context.isNeededCopy(placement, bossName)) return false;
  if (isHardRequiredItemForBoss(placement, bossName)) return true;
  if (!isPossiblePathItemForBoss(placement, bossName)) return false;
  return !context || context.stillPossibleBesideFound(placement, bossName);
}

export function buildPathBossLocationIcons(
  knowledge: SphereTrackingKnowledge,
  calculation: SphereCalculationResult,
  relativeUnknown: RelativeUnknownResult
): Map<string, string[]> {
  const bossesByLocation = new Map<string, string[]>();
  const collectedPlacements = knowledge.placements.filter((placement) => !placement.fromHint);
  const placementsById = new Map(collectedPlacements.map((placement) => [placement.id, placement]));
  const answerContext = createPathAnswerContext(knowledge.placements, calculation, relativeUnknown);
  const occupiedLocationKeys = new Set(knowledge.placements.map((placement) => normalize(placement.location)));
  const availableLocations = unique([...calculation.sphereLocations.flatMap((locations) => locations || []), ...(relativeUnknown.availableLocations || [])]).filter(
    (location) => !occupiedLocationKeys.has(normalize(location)) && !isLocationMarked(location)
  );
  // A location keeps as many of a boss's icons as any one hinted area asks of
  // it - two copies where an area holds two of that boss's path items. Two
  // different areas leading to the same location still give it one each.
  const addBosses = (location: string, bossNames: string[]) => {
    const locationKey = normalize(location);
    if (!bossesByLocation.has(locationKey)) bossesByLocation.set(locationKey, []);
    const bosses = bossesByLocation.get(locationKey)!;
    new Set(bossNames).forEach((bossName) => {
      const wanted = bossNames.filter((name) => name === bossName).length;
      const held = bosses.filter((name) => name === bossName).length;
      for (let copy = held; copy < wanted; copy += 1) bosses.push(bossName);
    });
  };
  const addBoss = (location: string, bossName: string) => addBosses(location, [bossName]);
  const outOfLogic = getOutOfLogicDependencies(knowledge.placements, calculation);
  const placementDependencies = (placement: SpherePlacement) =>
    unique([
      ...(calculation.dependencies[normalize(placement.location)] || []),
      ...(relativeUnknown.dependencies.get(placement.id) || []),
      ...(outOfLogic.get(placement.id) || [])
    ]);
  const locationDependencies = (location: string) =>
    unique([...(calculation.dependencies[normalize(location)] || []), ...(relativeUnknown.availableDependencies.get(normalize(location)) || [])]);

  // Hints are handled per hinted area rather than one at a time: when an area
  // is on the path to more than one boss, those bosses have *different* path
  // items in it, so one found item cannot account for all of them.
  // Keyed by the whole set of areas a hint names: two hints only describe the
  // same place when they name the same places.
  const hintsByArea = new Map<string, { areaName: string; locations: string[]; bosses: string[] }>();
  knowledge.pathHints.forEach((hint) => {
    const areaKey = pathHintAreaKey(hint);
    if (!hintsByArea.has(areaKey)) {
      hintsByArea.set(areaKey, {
        areaName: (hint.areas?.length ? hint.areas : [hint.left.name]).join(" and "),
        locations: getPathHintAreaLocations(hint),
        bosses: []
      });
    }
    // Every hint counts, a boss named twice included: each names its own path
    // item (planDuplicatePathBossIcons in path-boss-rules.ts).
    hintsByArea.get(areaKey)!.bosses.push(hint.right.name);
  });

  hintsByArea.forEach((group) => {
    const hintedAreaLocations = new Set(group.locations);
    const treeSourceIds = new Set(collectedPlacements.filter((placement) => hintedAreaLocations.has(normalize(placement.location))).map((placement) => placement.id));

    let changed = true;
    while (changed) {
      changed = false;
      collectedPlacements.forEach((placement) => {
        if (treeSourceIds.has(placement.id)) return;
        if (!placementDependencies(placement).some((sourceId) => treeSourceIds.has(sourceId))) return;
        treeSourceIds.add(placement.id);
        changed = true;
      });
    }

    const treeAvailableLocations = availableLocations.filter(
      (location) => hintedAreaLocations.has(normalize(location)) || locationDependencies(location).some((sourceId) => treeSourceIds.has(sourceId))
    );

    if (group.bosses.length === 1) {
      // One boss: any hard-required item in the tree is its path item. Left
      // exactly as it was, short-circuit included - the branch model below is
      // only needed once bosses have to compete for distinct items.
      const resolved = [...treeSourceIds].some((sourceId) => answersPathBoss(placementsById.get(sourceId), group.bosses[0], answerContext));
      if (resolved) return;
      treeAvailableLocations.forEach((location) => addBoss(location, group.bosses[0]));
      return;
    }

    // Each hint is a slot of its own - named for its boss, numbered from the
    // second copy on - so the matching keeps a boss hinted twice to two items.
    const copies = new Map<string, number>();
    const slotBoss = new Map<string, string>();
    const slots = group.bosses.map((bossName) => {
      const copy = (copies.get(bossName) ?? 0) + 1;
      copies.set(bossName, copy);
      const slot = copy === 1 ? bossName : `${bossName} #${copy}`;
      slotBoss.set(slot, bossName);
      return slot;
    });

    const rootIds = collectedPlacements.filter((placement) => hintedAreaLocations.has(normalize(placement.location))).map((placement) => placement.id);
    const byId = new Map(collectedPlacements.map((placement) => [placement.id, placement]));
    const { candidatesByBoss, locations, openRootIds } = buildAreaBranchModel({
      bosses: slots,
      rootIds,
      placementIds: collectedPlacements.map((placement) => placement.id),
      dependenciesOf: (placementId) => {
        const placement = byId.get(placementId);
        return placement ? placementDependencies(placement) : [];
      },
      isHardRequired: (placementId, slot) => answersPathBoss(byId.get(placementId), slotBoss.get(slot)!, answerContext),
      availableLocations: treeAvailableLocations,
      locationDependenciesOf: locationDependencies,
      isAreaLocation: (location) => hintedAreaLocations.has(normalize(location))
    });
    const answeringBranchCounts = new Map([...copies.keys()].map((bossName) => [bossName, candidatesByBoss.get(bossName)?.length ?? 0]));

    // The same boss hinted here more than once, and nothing else: one icon per
    // copy still missing, wherever the tree is searched.
    if (copies.size === 1) {
      const [bossName] = copies.keys();
      const plan = planDuplicatePathBossIcons(bossName, copies.get(bossName)!, answeringBranchCounts.get(bossName)!, treeAvailableLocations);
      plan.forEach((bossNames, location) => addBosses(location, bossNames));
      return;
    }

    const plan = planPathBossIcons(slots, candidatesByBoss, locations, openRootIds);
    plan.forEach((slotNames, location) => {
      addBosses(location, capDuplicateBossIcons(slotNames.map((slot) => slotBoss.get(slot)!), copies, answeringBranchCounts));
    });
  });

  // Rule 9 (path-boss-rules.ts): a boss already in a numbered sphere - the same
  // test that puts its path card in that sphere's column - is searched for
  // nowhere.
  const settledBosses = new Set(
    knowledge.pathHints
      .map((hint) => hint.right.name)
      .filter((bossName) => Number.isInteger(calculation.locationSpheres[normalize(getBossLocation(bossName))]))
  );
  return withoutSettledBosses(bossesByLocation, settledBosses);
}
