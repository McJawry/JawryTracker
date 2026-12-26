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
const { hints, hintsRevision } = await import("$lib/state/hints.svelte");
const { sphere } = await import("$lib/state/sphere.svelte");
const entrances = await import("./entrances");
const { getLocationCheckedId, isLocationMarked } = await import("./locations");
const { clearDeadLocations, getDungeonLooks, getForsakenLocationKeys } = await import("./dead-locations");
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
  hintsRevision.value += 1;
}

function hintPath(boss: string) {
  const hint = { type: "path", left: { name: "Windfall Island" }, right: { name: boss }, lineNumber: (line += 1), needsReview: false };
  hints.push(hint as unknown as (typeof hints)[number]);
  hintsRevision.value += 1;
}

function record(source: string, exit: string) {
  const byName = new Map(entrances.getShuffledEntrances().map((entrance) => [entrance.name, entrance]));
  [source, exit].forEach((name) => expect(byName.has(name), name).toBe(true));
  entrances.connectEntrance(byName.get(source)!, byName.get(exit)!);
}

const check = (location: string) => (checked[getLocationCheckedId(location)] = true);
const beat = (boss: string) => check(BOSS_LOCATIONS[boss]);
const sectors = () => [...getFoolishSectors()].sort();

function forgetHints() {
  hints.length = 0;
  hintsRevision.value += 1;
}

beforeEach(() => {
  forgetHints();
  Object.keys(checked).forEach((key) => delete checked[key]);
  sphere.entranceConnections = {};
  sphere.highlightedSectors = [];
  sphere.unmarkedSectors = [];
  sphere.uselessEntrances = [];
  data.requiredBosses = new Set();
  data.outsideDependentLocations = {};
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
    // The required one may still be there too, until a path hint names this one.
    expect(sectors()).toEqual([]);
    hintPath("Molgera");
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
const TO_OUTSET = "Outset Rose's House -> Outset Island";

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
    record(NEEDLE_CAVE_OUT, TO_OUTSET);
    expect(sectors()).toEqual(["Shark Island"]);
  });

  it("an entrance marked useless by hand counts as explored", () => {
    sphere.uselessEntrances = [SHARK_CAVE];
    expect(sectors()).toEqual(["Shark Island"]);
  });

  it("a boss found there has to be beaten, unless it is known not to be required", () => {
    record(SHARK_CAVE, "DRC Boss Door Room Across Lava -> Gohma Battle Arena");
    record("Gohma Battle Arena -> DRC Boss Door Room Across Lava", TO_OUTSET);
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

describe("spots you can't sail to, which a foolish hint says nothing about", () => {
  const LEDGE_CAVE = "Overlook Island Upper Isles -> Overlook Cave";
  const CHU = "Overlook Island - Blue Chu Chu";
  beforeEach(() => {
    setSeed("Race Mode", true, FULL);
    hintFoolish("no", "Shark Island");
  });

  it("keep a sector uncrossed while an entrance behind it could still lead to one", () => {
    expect(sectors()).toEqual([]);
    record(SHARK_CAVE, NEEDLE_CAVE);
    expect(sectors()).toEqual([]);
    record(NEEDLE_CAVE_OUT, TO_OUTSET);
    expect(sectors()).toEqual(["Shark Island"]);
  });

  it("no longer do once there are none left to find", () => {
    // Everything done on every such spot, and the ways into Hyrule taken.
    const spots = Object.values(world.areas).filter((area) => area.island && area.island !== area.name);
    const names = new Set(spots.map((area) => area.name));
    const doors = entrances.getShuffledEntrances();
    sphere.uselessEntrances = doors.filter((door) => names.has(door.parent)).map((door) => door.name);
    const intoHyrule = doors.filter((door) => world.areas[WWRSphereEngine.normalize(door.connected)]?.hintRegion === "Hyrule");
    const sources = doors.filter((door) => door.parent === "Windfall Island");
    intoHyrule.forEach((exit, index) => record(sources[index].name, exit.name));
    expect(sectors()).toEqual([]);
    spots.flatMap((area) => area.locations as Array<{ name: string }>).forEach(({ name }) => check(name));
    expect(sectors()).toEqual(["Shark Island"]);
  });

  it("keep it uncrossed until what is there, and behind the entrances there, is done", () => {
    record(SHARK_CAVE, LEDGE);
    expect(sectors()).toEqual([]);
    check(CHU);
    expect(sectors()).toEqual([]);
    // Behind the cave entrance is Overlook's, not Shark Island's.
    record(LEDGE_CAVE, NEEDLE_CAVE);
    expect(sectors()).toEqual([]);
    record(NEEDLE_CAVE_OUT, TO_OUTSET);
    expect(sectors()).toEqual([]);
    check("Needle Rock Isle - Cave Chest");
    expect(sectors()).toEqual(["Shark Island"]);
  });

  it("only count for the entrances there on an island that is foolish too", () => {
    hintFoolish("no", "Overlook Island");
    record(SHARK_CAVE, LEDGE);
    expect(sectors()).toEqual([]);
    record(LEDGE_CAVE, TO_OUTSET);
    expect(sectors()).toEqual(["Overlook Island", "Shark Island"]);
  });

  it("count coupled when they were found from the ledge, and lead out of a room behind the sector", () => {
    setSeed("Race Mode", true, { ...FULL, decouple_entrances: false });
    const ledgeDoor = "Forest Haven Exterior West Lower Ledge -> Forest Haven Interior West Lower Ledge";
    record(SHARK_CAVE, "Forest Haven -> Forest Haven Interior");
    record(LEDGE_CAVE, ledgeDoor);
    sphere.uselessEntrances = entrances
      .getShuffledEntrances()
      .filter((door) => door.parent.startsWith("Forest Haven Interior") && !entrances.isEntranceConnected(door))
      .map((door) => door.name);
    expect(sectors()).toEqual([]);
    check(CHU);
    expect(sectors()).toEqual(["Shark Island"]);
  });

  it("can be on foot from a room an entrance could lead to", () => {
    setSeed("Race Mode", false);
    expect(sectors()).toEqual(["Shark Island"]);
    // Coupled, a cave only leads to rooms - but Cliff Plateau's has a way up to
    // its highest isle, and the Savage Labyrinth's floors let you out at its headstone.
    setSeed("Race Mode", true, { randomize_cave_entrances: "Caves and Fairies", mix_caves: true });
    expect(sectors()).toEqual([]);
    record(NEEDLE_CAVE, "Cliff Plateau Isles -> Cliff Plateau Cave");
    expect(sectors()).toEqual([]);
    record("Star Island -> Star Island Cave", "Outset Near Savage Headstone -> Outset Savage Labyrinth");
    expect(sectors()).toEqual(["Shark Island"]);
  });
});

describe("entrances of crossed-out areas", () => {
  beforeEach(() => {
    setSeed("Race Mode", true, FULL);
    hintFoolish("no", "Shark Island");
    record(SHARK_CAVE, NEEDLE_CAVE);
  });

  it("are crossed out, with the ones in the rooms behind them, for as long as the area is", () => {
    expect(getFoolishEntrances().size).toBe(0);
    record(NEEDLE_CAVE_OUT, TO_OUTSET);
    expect([...getFoolishEntrances()].sort()).toEqual([NEEDLE_CAVE_OUT, SHARK_CAVE]);
    expect(sphere.uselessEntrances).toEqual([]);
    forgetHints();
    expect(getFoolishEntrances().size).toBe(0);
  });

  it("take along the paths that only lead there", () => {
    record(NEEDLE_CAVE_OUT, TO_OUTSET);
    // Windfall to another cave, and from that cave to Shark Island.
    record("Windfall Island -> Windfall Jail", "Outset Island -> Outset Under Link's House");
    record("Outset Under Link's House -> Outset Island", SHARK_CAVE_OUT);
    expect(getFoolishEntrances().has("Outset Under Link's House -> Outset Island")).toBe(true);
    // The cave has a check left in it, so going there still has a point.
    expect(getFoolishEntrances().has("Windfall Island -> Windfall Jail")).toBe(false);
    check("Outset Island - Under Link's House");
    expect(getFoolishEntrances().has("Windfall Island -> Windfall Jail")).toBe(true);
    // It is still worth finding another way into.
    expect(getFoolishEntrances().has("Outset Island -> Outset Under Link's House")).toBe(false);
  });

  it("stay as they are while the sector is marked as leading to a boss", () => {
    record(NEEDLE_CAVE_OUT, TO_OUTSET);
    sphere.highlightedSectors = ["Shark Island"];
    expect(getFoolishEntrances().size).toBe(0);
  });
});

describe("locations found behind a foolish area", () => {
  const CAVE_CHEST = "Needle Rock Isle - Cave Chest";
  const INTO_DRC = "Dragon Roost Pond Past Statues -> DRC First Room";
  const inDrc = () => data.locations.filter((name) => name.startsWith("Dragon Roost Cavern - ") && name !== BOSS_LOCATIONS.Gohma);

  beforeEach(() => {
    setSeed("Race Mode", true, FULL);
    hintFoolish("no", "Shark Island");
  });

  it("are checked off as they turn up, through rooms and dungeons, until the line is gone", () => {
    expect(isLocationMarked(CAVE_CHEST)).toBe(false);
    record(SHARK_CAVE, NEEDLE_CAVE);
    expect(isLocationMarked(CAVE_CHEST)).toBe(true);
    expect(inDrc().some(isLocationMarked)).toBe(false);
    record(NEEDLE_CAVE_OUT, INTO_DRC);
    expect(inDrc().length).toBeGreaterThan(5);
    expect(inDrc().filter((name) => !isLocationMarked(name))).toEqual([]);
    forgetHints();
    expect([CAVE_CHEST, ...inDrc()].some(isLocationMarked)).toBe(false);
  });

  it("leave a boss to be beaten", () => {
    record(SHARK_CAVE, "DRC Boss Door Room Across Lava -> Gohma Battle Arena");
    expect(isLocationMarked(BOSS_LOCATIONS.Gohma)).toBe(false);
  });

  it("stop at another island, and what is behind the entrances there", () => {
    record(SHARK_CAVE, LEDGE);
    record("Overlook Island Upper Isles -> Overlook Cave", NEEDLE_CAVE);
    expect(isLocationMarked("Overlook Island - Blue Chu Chu")).toBe(false);
    expect(isLocationMarked(CAVE_CHEST)).toBe(false);
  });

  it("don't include the island's own dungeon with no entrances shuffled", () => {
    setSeed("Race Mode", false);
    hintFoolish("no", "Dragon Roost Island");
    expect(inDrc().some(isLocationMarked)).toBe(false);
  });
});

describe("Clear dead with everything mixed", () => {
  const BOSS_DOOR = "ET Boss Door Room -> Jalhalla Battle Arena";
  const LETTER = "Mailbox - Letter from Baito";
  const isTeal = (location: string) => isLocationMarked(location) && getForsakenLocationKeys().has(WWRSphereEngine.normalize(location));
  const requireBosses = (...bosses: string[]) => (data.requiredBosses = new Set(bosses.map(WWRSphereEngine.normalize)));
  // Its mini-boss room is shuffled too, so what's in there is somewhere else.
  const inDungeon = (name: string) =>
    data.locations.filter((location) => entrances.getLocationRegions(location).includes(name) && !Object.values(BOSS_LOCATIONS).includes(location));
  const isCleared = (boss: string) => isLocationMarked(BOSS_LOCATIONS[boss]);

  beforeEach(() => {
    setSeed("Race Mode", true, FULL);
    data.outsideDependentLocations = { [WWRSphereEngine.normalize(BOSS_LOCATIONS.Jalhalla)]: [LETTER] };
  });

  it("checks off the boss behind a dungeon a no line names, and leaves its entrances", () => {
    record(BOSS_DOOR, "DRC Boss Door Room Across Lava -> Gohma Battle Arena");
    hintFoolish("no", "Earth Temple");
    expect(inDungeon("Earth Temple").every(isLocationMarked)).toBe(true);
    expect(isCleared("Gohma")).toBe(false);
    clearDeadLocations();
    expect(isCleared("Gohma")).toBe(true);
    expect([...inDungeon("Earth Temple"), BOSS_LOCATIONS.Gohma].every(isTeal)).toBe(true);
    expect(Object.keys(BOSS_LOCATIONS).filter(isCleared)).toEqual(["Gohma"]);
    expect(getFoolishEntrances().size).toBe(0);
    expect(sphere.uselessEntrances).toEqual([]);
  });

  it("leaves the boss when it may be a required one", () => {
    record(BOSS_DOOR, "DRC Boss Door Room Across Lava -> Gohma Battle Arena");
    // How an Old Man Ho Ho puts it, who only says it of a required dungeon.
    hintFoolish("barren", "Earth Temple");
    clearDeadLocations();
    expect(inDungeon("Earth Temple").every(isTeal)).toBe(true);
    expect(isCleared("Gohma")).toBe(false);

    hintFoolish("no", "Earth Temple");
    requireBosses("Gohma", "Molgera");
    clearDeadLocations();
    expect(isCleared("Gohma")).toBe(false);
  });

  it("leaves the bosses when more dungeons have a no line than race mode leaves out", () => {
    record(BOSS_DOOR, "DRC Boss Door Room Across Lava -> Gohma Battle Arena");
    ["Earth Temple", "Wind Temple", "Forbidden Woods", "Tower of the Gods", "Dragon Roost Cavern"].forEach((name) => hintFoolish("no", name));
    clearDeadLocations();
    expect(isCleared("Gohma")).toBe(false);
  });

  it("checks off the bosses known to be left out, but not one whose letter can still matter", () => {
    requireBosses("Gohdan", "Molgera");
    const { lines } = clearDeadLocations();
    expect(["Gohma", "Kalle Demos", "Helmaroc King"].every(isCleared)).toBe(true);
    expect(["Gohdan", "Molgera", "Jalhalla", "Ganondorf"].some(isCleared)).toBe(false);
    expect(lines.some((text) => text.startsWith("Jalhalla") && text.includes(LETTER))).toBe(true);
    expect(isLocationMarked(LETTER)).toBe(false);

    // Behind a dungeon that is left out, the letter goes with the rest of it.
    record(BOSS_DOOR, BOSS_DOOR);
    hintFoolish("no", "Earth Temple");
    clearDeadLocations();
    expect([BOSS_LOCATIONS.Jalhalla, LETTER].every(isTeal)).toBe(true);
  });

  it("goes by the hints over a marked sector that turned out to have another boss as well", () => {
    sphere.highlightedSectors = ["Windfall Island"];
    record("Windfall Island -> Windfall Jail", "DRC Boss Door Room Across Lava -> Gohma Battle Arena");
    // Gohma isn't the second required one just for being found there.
    hintPath("Molgera");
    clearDeadLocations();
    expect(Object.keys(BOSS_LOCATIONS).filter(isCleared)).toEqual([]);
    hintPath("Gohdan");
    clearDeadLocations();
    expect(["Gohma", "Kalle Demos", "Helmaroc King"].every(isCleared)).toBe(true);
    expect(["Gohdan", "Molgera"].some(isCleared)).toBe(false);
  });

  it("clears the dungeon a left-out boss is behind, once every required one is found elsewhere", () => {
    requireBosses("Gohdan", "Molgera");
    record(BOSS_DOOR, "DRC Boss Door Room Across Lava -> Gohma Battle Arena");
    record("Windfall Island -> Windfall Jail", "TOTG Outside Area -> Gohdan Battle Arena");
    clearDeadLocations();
    expect(inDungeon("Earth Temple").some(isLocationMarked)).toBe(false);
    record(SHARK_CAVE, "WT Three Big Fans Room Past Song Stone -> Molgera Battle Arena");
    clearDeadLocations();
    expect(inDungeon("Earth Temple").every(isTeal)).toBe(true);
    expect(inDungeon("Wind Temple").some(isLocationMarked)).toBe(false);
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

  it("doesn't take a foolish dungeon's entrances along, or the ones leading to it", () => {
    setSeed("Standard", true);
    hintFoolish("no", "Wind Temple");
    const doors = entrances.getShuffledEntrances().filter((door) => door.parent.startsWith("WT "));
    expect(doors.length).toBeGreaterThan(0);
    doors.forEach((door, index) => record(door.name, ["DRC Boss Door Room Across Lava -> Gohma Battle Arena"][index] ?? door.name));
    record("Headstone Island Interior -> ET First Room", "Gale Isle Interior -> WT First Room");
    expect(getDungeonLooks()["Wind Temple"].mark).toBe("cross");
    expect(getFoolishEntrances().size).toBe(0);
  });
});
