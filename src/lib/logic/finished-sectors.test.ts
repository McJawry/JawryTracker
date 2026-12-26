import { beforeEach, describe, expect, it, vi } from "vitest";
import entranceText from "../../../static/logic/entrance_shuffle_table.yaml?raw";
import locationText from "../../../static/logic/location_data.yaml?raw";
import macroText from "../../../static/logic/macros.yaml?raw";
import worldText from "../../../static/logic/world.yaml?raw";

/** Which sectors are crossed out because nothing is left there - and what still keeps one open. */
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });

const { WWRSphereEngine } = await import("$lib/logic");
const { checked } = await import("$lib/state/checked.svelte");
const { data } = await import("$lib/state/data.svelte");
const { settings } = await import("$lib/state/settings.svelte");
const { sphere } = await import("$lib/state/sphere.svelte");
const entrances = await import("./entrances");
const { getLocationCheckedId } = await import("./locations");
const { setPathUseless } = await import("./useless-chains");
const { getFinishedSectors } = await import("./finished-sectors");

const parsed = WWRSphereEngine.parseLogicData(worldText, macroText, locationText, entranceText);
const world = parsed.world!;

const COUPLED = {
  randomize_dungeon_entrances: true,
  randomize_boss_entrances: true,
  randomize_miniboss_entrances: true,
  randomize_cave_entrances: "Caves and Fairies",
  randomize_door_entrances: true,
  randomize_misc_entrances: true,
  mix_dungeons: true,
  mix_bosses: true,
  mix_minibosses: true,
  mix_caves: true,
  mix_doors: true,
  mix_misc: true
};
const DECOUPLED = { ...COUPLED, decouple_entrances: true };

function setSeed(options: Record<string, unknown>) {
  data.sphereOptions = { progression_dungeons: "Race Mode", num_required_dungeons: 2, path_hints: 2, ho_ho_hints: false, ...options };
}

const door = (name: string) => {
  const found = entrances.getShuffledEntrances().find((entrance) => entrance.name === name);
  expect(found, name).toBeDefined();
  return found!;
};
const record = (source: string, exit: string) => entrances.connectEntrance(door(source), door(exit));
const setCheck = (location: string, on: boolean) => {
  expect(data.locations).toContain(location);
  checked[getLocationCheckedId(location)] = on;
};
const check = (...locations: string[]) => locations.forEach((location) => setCheck(location, true));
const uncheck = (...locations: string[]) => locations.forEach((location) => setCheck(location, false));
const checkSector = (sector: string) => check(...data.locations.filter((name) => name.startsWith(`${sector} - `)));
/** Every location done, and the way into Hyrule found, which an entrance could lead to until then. */
function finishAll() {
  check(...data.locations);
  if (data.sphereOptions.decouple_entrances) record("Windfall Island -> Windfall Cafe Bar", "Hyrule Castle Sword Chamber -> Hyrule Castle Interior");
  else record("Hyrule Castle Interior -> Hyrule Castle Sword Chamber", "Windfall Island -> Windfall Cafe Bar");
}
const isCrossed = (sector: string) => getFinishedSectors().has(sector);

const BIRDS = "Birds Peak Rock";
const BIRDS_CAVE = "Birds Peak Rock Behind Bars -> Birds Peak Rock Cave";
const SCHOOL = "Windfall Island -> Windfall School of Joy";
const SHARK_CAVE = "Shark Island -> Shark Island Cave";
const NEEDLE_CAVE = "Needle Rock Isle -> Needle Rock Cave";
const NEEDLE_CHEST = "Needle Rock Isle - Cave Chest";
const FOREST_HAVEN = "Forest Haven -> Forest Haven Interior";
const TREES = "Great Sea - Withered Trees";

beforeEach(() => {
  Object.keys(checked).forEach((key) => delete checked[key]);
  sphere.entranceConnections = {};
  sphere.highlightedSectors = [];
  sphere.unmarkedSectors = [];
  sphere.uselessEntrances = [];
  settings.showHoHo = true;
  settings.showBlueChu = true;
  data.sphereWorld = world as typeof data.sphereWorld;
  data.sphereMacros = parsed.macros as typeof data.sphereMacros;
  data.sectors = Object.values(world.areas)
    .filter((area) => area.island && area.island === area.name)
    .map((area) => area.name.replace(/^Forsaken Fortress Sector$/, "Forsaken Fortress"));
  data.locations = (world.locations as unknown as Array<{ name: string }>).map(({ name }) => name);
  data.requiredBosses = new Set();
  setSeed(COUPLED);
});

describe("a sector with nothing left", () => {
  it("is crossed out once its one entrance is marked useless, until that is taken back", () => {
    checkSector(BIRDS);
    expect(isCrossed(BIRDS)).toBe(false);
    record(BIRDS_CAVE, SCHOOL);
    expect(isCrossed(BIRDS)).toBe(false);
    setPathUseless(door(BIRDS_CAVE), true);
    expect(isCrossed(BIRDS)).toBe(true);
    setPathUseless(door(BIRDS_CAVE), false);
    expect(isCrossed(BIRDS)).toBe(false);
  });

  it("needs its own locations done as well", () => {
    const [first, ...others] = data.locations.filter((name) => name.startsWith(`${BIRDS} - `));
    check(...others);
    setPathUseless(door(BIRDS_CAVE), true);
    expect(isCrossed(BIRDS)).toBe(false);
    check(first);
    expect(isCrossed(BIRDS)).toBe(true);
  });

  it("doesn't need a mark on an entrance with everything behind it done", () => {
    checkSector("Shark Island");
    check(TREES);
    record(SHARK_CAVE, NEEDLE_CAVE);
    expect(isCrossed("Shark Island")).toBe(false);
    check(NEEDLE_CHEST);
    expect(isCrossed("Shark Island")).toBe(true);
  });

  it("counts what is through a room's other doors, coupled", () => {
    finishAll();
    // In at Forest Haven, and out of it at the top of Overlook, where you can't sail to.
    record(SHARK_CAVE, FOREST_HAVEN);
    record("Overlook Island Upper Isles -> Overlook Cave", "Forest Haven Exterior West Lower Ledge -> Forest Haven Interior West Lower Ledge");
    const inHaven = entrances.getShuffledEntrances().filter((other) => other.parent.startsWith("Forest Haven Interior"));
    sphere.uselessEntrances = inHaven.filter((other) => !entrances.isEntranceConnected(other)).map((other) => other.name);
    expect(isCrossed("Shark Island")).toBe(true);
    uncheck("Overlook Island - Blue Chu Chu");
    expect(isCrossed("Shark Island")).toBe(false);
  });

  it("decoupled, has the way back out to try too", () => {
    setSeed(DECOUPLED);
    checkSector("Shark Island");
    check(NEEDLE_CHEST, TREES);
    record(SHARK_CAVE, NEEDLE_CAVE);
    expect(isCrossed("Shark Island")).toBe(false);
    record("Needle Rock Cave -> Needle Rock Isle", "Outset Rose's House -> Outset Island");
    expect(isCrossed("Shark Island")).toBe(true);
  });

  it("without entrance randomizer, is done with its caves and dungeon, whatever Beedle has left", () => {
    setSeed({});
    checkSector("Dragon Roost Island");
    expect(isCrossed("Dragon Roost Island")).toBe(false);
    checkSector("Dragon Roost Cavern");
    expect(isCrossed("Dragon Roost Island")).toBe(false);
    // Hoskit's letter comes from what you bring to the Aerie.
    check("Mailbox - Letter from Hoskit's Girlfriend");
    expect(data.locations.some((name) => /Beedle/.test(name) && !checked[getLocationCheckedId(name)])).toBe(true);
    expect(isCrossed("Dragon Roost Island")).toBe(true);
  });
});

describe("an entrance that isn't explored", () => {
  it("keeps its sector open while an exit left in its pool has something behind it", () => {
    finishAll();
    uncheck(NEEDLE_CHEST);
    expect(isCrossed("Shark Island")).toBe(false);
    record("Star Island -> Star Island Cave", NEEDLE_CAVE);
    expect(isCrossed("Star Island")).toBe(false);
    expect(isCrossed("Shark Island")).toBe(true);
    check(NEEDLE_CHEST);
    expect(isCrossed("Star Island")).toBe(true);
  });

  it("could be the seed's duplicate, and come out where another one does", () => {
    setSeed(DECOUPLED);
    finishAll();
    uncheck(NEEDLE_CHEST);
    record("Star Island -> Star Island Cave", NEEDLE_CAVE);
    expect(isCrossed("Shark Island")).toBe(false);
    record("Windfall Island -> Windfall Jail", NEEDLE_CAVE);
    expect(isCrossed("Shark Island")).toBe(true);
  });
});

describe("what isn't a location", () => {
  beforeEach(() => {
    finishAll();
  });

  it("holds a sector for an Old Man Ho Ho, while he's shown and not marked", () => {
    setSeed({ ...COUPLED, ho_ho_hints: true });
    expect(isCrossed("Two Eye Reef")).toBe(false);
    checked["old-man-ho-ho:Two Eye Reef"] = true;
    expect(isCrossed("Two Eye Reef")).toBe(true);
    delete checked["old-man-ho-ho:Two Eye Reef"];
    settings.showHoHo = false;
    expect(isCrossed("Two Eye Reef")).toBe(true);
  });

  it("doesn't hold one for a Blue Chu Jelly", () => {
    expect(isCrossed("Star Island")).toBe(true);
  });

  it("holds one marked as leading to a boss that hasn't been found", () => {
    expect(isCrossed("Shark Island")).toBe(true);
    sphere.highlightedSectors = ["Shark Island"];
    expect(isCrossed("Shark Island")).toBe(false);
    record(SHARK_CAVE, "DRC Boss Door Room Across Lava -> Gohma Battle Arena");
    // Mixed in with everything else, it may not be the one the marker is for.
    expect(isCrossed("Shark Island")).toBe(false);
    data.requiredBosses = new Set(["Gohma", "Molgera"].map(WWRSphereEngine.normalize));
    expect(isCrossed("Shark Island")).toBe(true);
  });

  it("holds the places a check elsewhere sends you to", () => {
    record(SHARK_CAVE, FOREST_HAVEN);
    expect(isCrossed("Shark Island")).toBe(true);
    // Water from Forest Haven, for trees on eight islands.
    uncheck(TREES);
    expect(isCrossed("Shark Island")).toBe(false);
    expect(isCrossed("Private Oasis")).toBe(false);
    expect(isCrossed("Spectacle Island")).toBe(true);
    check(TREES);
    expect(isCrossed("Shark Island")).toBe(true);
  });

  it("doesn't hold one for what happened on the way in, or can be had in several places", () => {
    record(SHARK_CAVE, "Windfall Island -> Windfall Jail");
    record("Star Island -> Star Island Cave", "Stone Watcher Island -> Stone Watcher Cave");
    uncheck("Tingle Island - Ankle All Statues Reward", "Outset Island - Orca Give 10 Knight's Crests");
    record("Bomb Island -> Bomb Island Cave", "Outset Island -> Outset Orca's House");
    expect(isCrossed("Shark Island")).toBe(true);
    expect(isCrossed("Star Island")).toBe(true);
    expect(isCrossed("Bomb Island")).toBe(false);
  });
});
