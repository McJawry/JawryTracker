import { beforeEach, describe, expect, it, vi } from "vitest";
import entranceText from "../../../static/logic/entrance_shuffle_table.yaml?raw";
import locationText from "../../../static/logic/location_data.yaml?raw";
import macroText from "../../../static/logic/macros.yaml?raw";
import worldText from "../../../static/logic/world.yaml?raw";

/** Which areas are crossed out as foolish - and which still have a boss to go there for. */
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });

const { WWRSphereEngine } = await import("$lib/logic");
const { BOSS_LOCATIONS } = await import("$lib/gameData");
const { checked } = await import("$lib/state/checked.svelte");
const { data } = await import("$lib/state/data.svelte");
const { hints } = await import("$lib/state/hints.svelte");
const { sphere } = await import("$lib/state/sphere.svelte");
const entrances = await import("./entrances");
const { getLocationCheckedId } = await import("./locations");
const { getDungeonLooks } = await import("./dead-locations");
const { getFoolishEntrances, getFoolishMiscAreas, getFoolishSectors } = await import("./foolish-areas");

const world = WWRSphereEngine.parseLogicData(worldText, macroText, locationText, entranceText).world!;

function setSeed(progressionDungeons: string, shuffled: boolean, options: Record<string, unknown> = {}) {
  data.sphereWorld = world as typeof data.sphereWorld;
  data.sectors = Object.values(world.areas)
    .filter((area) => area.island && area.island === area.name)
    .map((area) => area.name.replace(/^Forsaken Fortress Sector$/, "Forsaken Fortress"));
  data.locations = (world.locations as unknown as Array<{ name: string }>).map(({ name }) => name);
  data.sphereOptions = {
    progression_dungeons: progressionDungeons,
    num_required_dungeons: 2,
    path_hints: 2,
    randomize_dungeon_entrances: shuffled,
    randomize_boss_entrances: shuffled,
    mix_dungeons: shuffled,
    mix_bosses: shuffled,
    ...options
  };
}

let line = 0;
function hintFoolish(type: "barren" | "no", name: string) {
  const hint = type === "barren" ? { type, left: { name } } : { type, checks: [{ kind: "area", name }] };
  hints.push({ ...hint, lineNumber: (line += 1), needsReview: false } as unknown as (typeof hints)[number]);
}

function record(source: string, exit: string) {
  const byName = new Map(entrances.getShuffledEntrances().map((entrance) => [entrance.name, entrance]));
  [source, exit].forEach((name) => expect(byName.has(name), name).toBe(true));
  entrances.connectEntrance(byName.get(source)!, byName.get(exit)!);
}

const beat = (boss: string) => (checked[getLocationCheckedId(BOSS_LOCATIONS[boss])] = true);
const sectors = () => [...getFoolishSectors()].sort();

beforeEach(() => {
  hints.length = 0;
  Object.keys(checked).forEach((key) => delete checked[key]);
  sphere.entranceConnections = {};
  sphere.highlightedSectors = [];
  sphere.unmarkedSectors = [];
  sphere.uselessEntrances = [];
  data.requiredBosses = new Set();
  setSeed("Standard", false);
});

describe("sectors crossed out as foolish", () => {
  it("are the ones a foolish or no line names", () => {
    expect(sectors()).toEqual([]);
    hintFoolish("barren", "Shark Island");
    hintFoolish("no", "Gale Isle");
    expect(sectors()).toEqual(["Gale Isle", "Shark Island"]);
    hints[1].needsReview = true;
    expect(sectors()).toEqual(["Shark Island"]);
  });

  it("tell the Forsaken Fortress from the sea around it", () => {
    hintFoolish("barren", "Forsaken Fortress");
    expect(sectors()).toEqual([]);
    hintFoolish("barren", "Forsaken Fortress Sector");
    expect(sectors()).toEqual(["Forsaken Fortress"]);
  });

  it("in race mode, wait for a required boss known to be there", () => {
    setSeed("Race Mode", true);
    data.requiredBosses = new Set(["Gohma", "Molgera"].map(WWRSphereEngine.normalize));
    hintFoolish("no", "Gale Isle");
    hintFoolish("no", "Headstone Island");
    expect(sectors()).toEqual(["Gale Isle", "Headstone Island"]);

    // Through a dungeon and out at the arena behind its boss door.
    record("Gale Isle Interior -> WT First Room", "Dragon Roost Pond Past Statues -> DRC First Room");
    record("DRC Boss Door Room Across Lava -> Gohma Battle Arena", "WT Three Big Fans Room Past Song Stone -> Molgera Battle Arena");
    expect(sectors()).toEqual(["Headstone Island"]);
    beat("Molgera");
    expect(sectors()).toEqual(["Gale Isle", "Headstone Island"]);
  });

  it("in race mode, wait while marked as leading to a boss not found yet", () => {
    setSeed("Race Mode", true);
    hintFoolish("no", "Gale Isle");
    sphere.highlightedSectors = ["Gale Isle"];
    expect(sectors()).toEqual([]);
    record("Gale Isle Interior -> WT First Room", "WT Three Big Fans Room Past Song Stone -> Molgera Battle Arena");
    expect(sectors()).toEqual([]);
    beat("Molgera");
    expect(sectors()).toEqual(["Gale Isle"]);
  });
});

/** Everything shuffled into one pool, as decoupled runs often have it. */
const FULL = {
  randomize_miniboss_entrances: true,
  randomize_cave_entrances: "Caves and Fairies",
  randomize_door_entrances: true,
  randomize_misc_entrances: true,
  mix_minibosses: true,
  mix_caves: true,
  mix_doors: true,
  mix_misc: true,
  decouple_entrances: true
};
const SHARK_CAVE = "Shark Island -> Shark Island Cave";
const SHARK_CAVE_OUT = "Shark Island Cave -> Shark Island";
const NEEDLE_CAVE = "Needle Rock Isle -> Needle Rock Cave";
const NEEDLE_CAVE_OUT = "Needle Rock Cave -> Needle Rock Isle";
const LEDGE = "Overlook Cave -> Overlook Island Upper Isles";

describe("with fewer path hints than required bosses", () => {
  beforeEach(() => {
    setSeed("Race Mode", true, { ...FULL, path_hints: 1 });
    hintFoolish("no", "Shark Island");
  });

  it("nothing is crossed out until everything behind it is explored", () => {
    expect(sectors()).toEqual([]);
    expect(getFoolishEntrances().size).toBe(0);
    // Into another cave, with its own way out still to be tried.
    record(SHARK_CAVE, NEEDLE_CAVE);
    expect(sectors()).toEqual([]);
    record(NEEDLE_CAVE_OUT, "Outset Rose's House -> Outset Island");
    expect(sectors()).toEqual(["Shark Island"]);
  });

  it("an entrance marked useless by hand counts as explored", () => {
    sphere.uselessEntrances = [SHARK_CAVE];
    expect(sectors()).toEqual(["Shark Island"]);
  });

  it("a boss found there has to be beaten, unless it is known not to be required", () => {
    record(SHARK_CAVE, "DRC Boss Door Room Across Lava -> Gohma Battle Arena");
    record("Gohma Battle Arena -> DRC Boss Door Room Across Lava", "Outset Rose's House -> Outset Island");
    expect(sectors()).toEqual([]);
    beat("Gohma");
    expect(sectors()).toEqual(["Shark Island"]);
    delete checked[getLocationCheckedId(BOSS_LOCATIONS.Gohma)];
    data.requiredBosses = new Set(["Molgera", "Jalhalla"].map(WWRSphereEngine.normalize));
    expect(sectors()).toEqual(["Shark Island"]);
  });

  it("one with no entrances has nothing to explore", () => {
    setSeed("Race Mode", false, { path_hints: 1 });
    expect(sectors()).toEqual(["Shark Island"]);
  });
});

describe("a foolish sector that leads to a spot you can't sail to", () => {
  it("isn't crossed out while there is something left there", () => {
    setSeed("Race Mode", true, FULL);
    hintFoolish("no", "Shark Island");
    expect(sectors()).toEqual(["Shark Island"]);
    record(SHARK_CAVE, LEDGE);
    expect(sectors()).toEqual([]);
    sphere.uselessEntrances = entrances
      .getShuffledEntrances()
      .filter((door) => door.parent === "Overlook Island Upper Isles")
      .map((door) => door.name);
    const there = Object.values(world.areas)
      .filter((area) => area.island === "Overlook Island")
      .flatMap((area) => (area.locations as Array<{ name: string }>).map(({ name }) => name));
    there.forEach((name) => (checked[getLocationCheckedId(name)] = true));
    expect(sectors()).toEqual(["Shark Island"]);
  });

  it("is crossed out when that island is foolish too", () => {
    setSeed("Race Mode", true, FULL);
    hintFoolish("no", "Shark Island");
    hintFoolish("no", "Overlook Island");
    record(SHARK_CAVE, LEDGE);
    expect(sectors()).toEqual(["Overlook Island", "Shark Island"]);
  });
});

describe("entrances of crossed-out areas", () => {
  beforeEach(() => {
    setSeed("Race Mode", true, FULL);
    hintFoolish("no", "Shark Island");
  });

  it("are crossed out, with the ones in the rooms behind them, for as long as the hint is there", () => {
    expect([...getFoolishEntrances()]).toEqual([SHARK_CAVE]);
    record(SHARK_CAVE, NEEDLE_CAVE);
    expect([...getFoolishEntrances()].sort()).toEqual([NEEDLE_CAVE_OUT, SHARK_CAVE]);
    expect(sphere.uselessEntrances).toEqual([]);
    hints.length = 0;
    expect(getFoolishEntrances().size).toBe(0);
  });

  it("take along the paths that only lead there", () => {
    // Outset to a cave, and from the cave to Shark Island.
    record("Outset Island -> Outset Rose's House", NEEDLE_CAVE);
    record(NEEDLE_CAVE_OUT, SHARK_CAVE_OUT);
    const crossed = getFoolishEntrances();
    expect(crossed.has(NEEDLE_CAVE_OUT)).toBe(true);
    // The cave has a check left in it, so going there still has a point.
    expect(crossed.has("Outset Island -> Outset Rose's House")).toBe(false);
    checked[getLocationCheckedId("Needle Rock Isle - Cave Chest")] = true;
    expect(getFoolishEntrances().has("Outset Island -> Outset Rose's House")).toBe(true);
    expect(getFoolishEntrances().has(NEEDLE_CAVE)).toBe(false);
  });

  it("stay as they are while the sector is marked as leading to a boss", () => {
    sphere.highlightedSectors = ["Shark Island"];
    record("Outset Island -> Outset Rose's House", SHARK_CAVE_OUT);
    expect(getFoolishEntrances().size).toBe(0);
  });
});

describe("the row under the map", () => {
  it("crosses out foolish areas, but never the tower the seed ends in", () => {
    hintFoolish("no", "Hyrule");
    hintFoolish("no", "Ganon's Tower");
    hintFoolish("no", "Wind Temple");
    expect([...getFoolishMiscAreas()]).toEqual(["Hyrule"]);
  });

  it("crosses out a foolish dungeon, or one on a foolish island, except in race mode", () => {
    const crossed = () => Object.entries(getDungeonLooks()).flatMap(([name, look]) => (look.mark === "cross" ? [name] : []));
    hintFoolish("no", "Wind Temple");
    hintFoolish("no", "Headstone Island");
    expect(crossed().sort()).toEqual(["Earth Temple", "Wind Temple"]);
    setSeed("Race Mode", false);
    expect(crossed()).toEqual([]);
  });
});
