// Which sectors carry the required-boss marker: the ones marked by hand, and
// the ones the path hints settle on their own.
//
// With neither dungeon nor boss entrances shuffled every boss is on the island
// it always is, so knowing which bosses race mode asks for is knowing where
// their markers go. Path hints say which: they only ever point at a required
// boss or Ganondorf, and race mode leaves path items out of every dungeon it
// doesn't require.
//
// The hints' markers are worked out from the notes each time rather than
// written into the run beside the hand-made ones. Correcting a hint, undoing
// it, or another window or race runner changing it moves them along with it,
// and nothing has to remember which markers were whose.
import { WWRSphereEngine } from "$lib/logic";
import { DUNGEON_REQUIRED_BOSSES, REQUIRED_BOSS_OPTION_KEYS } from "$lib/gameData";
import { data } from "$lib/state/data.svelte";
import { hints, hintsRevision } from "$lib/state/hints.svelte";
import { saveSphereState, sphere } from "$lib/state/sphere.svelte";

const normalize = WWRSphereEngine.normalize;

/** Sector names differ by a trailing "Sector" in places - the logic's own do. */
export function sectorKey(name: string): string {
  return normalize(name).replace(/\s+sector$/, "");
}

/**
 * Where each boss lives when nothing has been shuffled: the dungeons at their
 * own islands, and Helmaroc King in the fortress, which has no dungeon
 * entrance of its own to shuffle.
 */
export function vanillaBossSectors(): Map<string, string> {
  const bossFor = (dungeon: string) =>
    Object.entries(DUNGEON_REQUIRED_BOSSES).find(([name]) => normalize(name) === normalize(dungeon))?.[1] ?? "";
  const sectors = new Map<string, string>();
  Object.entries(WWRSphereEngine.VANILLA_DUNGEON_SECTORS).forEach(([dungeon, sector]) => {
    const boss = bossFor(dungeon);
    if (boss) sectors.set(sectorKey(sector), boss);
  });
  sectors.set(sectorKey("Forsaken Fortress"), "Helmaroc King");
  return sectors;
}

/**
 * The bosses a path hint points at. Only the boss has to be sure: "wind to
 * kal" might mean Windfall Island or the Wind Temple, and is a path to Kalle
 * Demos either way.
 */
export function getPathHintedBosses(): string[] {
  const bosses = Object.keys(REQUIRED_BOSS_OPTION_KEYS);
  const hinted = new Set<string>();
  hints
    .filter((hint) => hint.type === "path" && !hint.unsureSides?.includes("right"))
    .forEach((hint) => {
      const boss = bosses.find((name) => normalize(name) === normalize(hint.right.name));
      if (boss) hinted.add(boss);
    });
  return [...hinted];
}

/** What the config and the path hints say of the bosses race mode asks for. */
export interface BossHints {
  /** Every required boss, once the config or the hints name them all - empty until then. */
  named: string[];
  /** The ones the hints point at so far. */
  hinted: string[];
  /**
   * Whether a hint not found yet will name another. The randomizer gives every
   * required boss a path hint before it hands out a second one
   * (generatePathHintLocations), so with enough of them to go round a boss that
   * has none yet can't be taken for a required one until they are all in.
   */
  waiting: boolean;
}

let bossHintsCache: { revision: number; options: unknown; requiredBosses: unknown; value: BossHints } | null = null;

export function getBossHints(): BossHints {
  // Asked on every reachability lookup, and kept the way getHintedSectors is.
  const { sphereOptions: options, requiredBosses } = data;
  const revision = hintsRevision.value;
  if (
    bossHintsCache?.revision === revision &&
    bossHintsCache.options === options &&
    bossHintsCache.requiredBosses === requiredBosses
  ) {
    return bossHintsCache.value;
  }
  const value = readBossHints();
  bossHintsCache = { revision, options, requiredBosses, value };
  return value;
}

function readBossHints(): BossHints {
  const hinted = getPathHintedBosses();
  const options = data.sphereOptions ?? {};
  if (normalize(String(options.progression_dungeons ?? "")) !== "race mode") return { named: [], hinted, waiting: false };

  const listed = Object.keys(REQUIRED_BOSS_OPTION_KEYS).filter((boss) => data.requiredBosses.has(normalize(boss)));
  if (listed.length) return { named: listed, hinted, waiting: false };

  const needed = Number(options.num_required_dungeons) || 0;
  if (needed && hinted.length === needed) return { named: hinted, hinted, waiting: false };
  const total = Number(options.path_hints) || 0;
  const found = hints.filter((hint) => hint.type === "path").length;
  return { named: [], hinted, waiting: needed > 0 && total >= needed && found < total };
}

/**
 * The dungeons a path hint points into, to whichever boss: "DRC to Gohdan" puts
 * a path item inside Dragon Roost Cavern. A hint names a dungeon's checks by
 * the dungeon, whichever island its front door turned out to be on. One that
 * names several areas means one check filed under all of them, so a dungeon
 * among them still holds it.
 */
export function getPathHintedDungeons(): string[] {
  const dungeons = Object.keys(DUNGEON_REQUIRED_BOSSES);
  const hinted = new Set<string>();
  hints
    .filter((hint) => hint.type === "path" && !hint.needsReview)
    .forEach((hint) => {
      (hint.areas ?? [hint.left.name]).forEach((area) => {
        const dungeon = dungeons.find((name) => normalize(name) === normalize(area));
        if (dungeon) hinted.add(dungeon);
      });
    });
  return [...hinted];
}

let hintedCache: { revision: number; options: unknown; requiredBosses: unknown; sectors: unknown; value: string[] } | null = null;

/**
 * The sectors the path hints put a required boss on - all of the seed's, or
 * none. Short of every one, because two hints name the same boss or one names
 * Ganondorf, the missing boss could be any of the rest; and more than the seed
 * asks for means a hint was written down wrong.
 */
export function getHintedSectors(): string[] {
  // Asked on every reachability lookup. The options, the config's bosses and
  // the sectors are replaced whole when they change, and the revision moves
  // with the hints.
  const { sphereOptions: options, requiredBosses, sectors } = data;
  const revision = hintsRevision.value;
  if (
    hintedCache?.revision === revision &&
    hintedCache.options === options &&
    hintedCache.requiredBosses === requiredBosses &&
    hintedCache.sectors === sectors
  ) {
    return hintedCache.value;
  }
  const value = findHintedSectors();
  hintedCache = { revision, options, requiredBosses, sectors, value };
  return value;
}

function findHintedSectors(): string[] {
  const options = data.sphereOptions ?? {};
  if (normalize(String(options.progression_dungeons ?? "")) !== "race mode") return [];
  if (WWRSphereEngine.isShuffleTypeEnabled("DUNGEON", options) || WWRSphereEngine.isShuffleTypeEnabled("BOSS", options)) return [];

  const needed = data.requiredBosses.size || Number(options.num_required_dungeons) || 0;
  const bosses = new Set([
    ...getPathHintedBosses(),
    ...getPathHintedDungeons().map((dungeon) => DUNGEON_REQUIRED_BOSSES[dungeon])
  ]);
  if (!needed || bosses.size !== needed) return [];

  const bossOn = vanillaBossSectors();
  return data.sectors.filter((sector) => bosses.has(bossOn.get(sectorKey(sector)) ?? ""));
}

/** Every sector showing the marker: the player's own, then the hints' they haven't taken off. */
export function getMarkedSectors(): string[] {
  const own = sphere.highlightedSectors;
  const hinted = getHintedSectors().filter((sector) => !own.includes(sector) && !sphere.unmarkedSectors.includes(sector));
  return hinted.length ? [...own, ...hinted] : own;
}

/**
 * Marks a sector as leading to a required boss, or takes its marker off. One
 * the hints put there is remembered as taken off, or they would put it back.
 */
export function toggleSectorMark(sector: string): void {
  const without = (sectors: string[]) => sectors.filter((name) => name !== sector);
  if (getMarkedSectors().includes(sector)) {
    sphere.highlightedSectors = without(sphere.highlightedSectors);
    if (getHintedSectors().includes(sector)) sphere.unmarkedSectors = [...without(sphere.unmarkedSectors), sector];
  } else {
    sphere.unmarkedSectors = without(sphere.unmarkedSectors);
    if (!getMarkedSectors().includes(sector)) sphere.highlightedSectors = [...sphere.highlightedSectors, sector];
  }
  saveSphereState();
}
