import { beforeEach, describe, expect, it, vi } from "vitest";
import entranceText from "../../../static/logic/entrance_shuffle_table.yaml?raw";
import locationText from "../../../static/logic/location_data.yaml?raw";
import macroText from "../../../static/logic/macros.yaml?raw";
import worldText from "../../../static/logic/world.yaml?raw";

/**
 * Marking a path useless marks what only led to it. The connections are from
 * the run this was asked for in, where the same chains had been marked by hand.
 */
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });

const { WWRSphereEngine } = await import("$lib/logic");
const { data } = await import("$lib/state/data.svelte");
const { checked } = await import("$lib/state/checked.svelte");
const { sphere } = await import("$lib/state/sphere.svelte");
const { getLocationCheckedId } = await import("./locations");
const entrances = await import("./entrances");
const { forgetPath, forgetPathToExit, recordPath, recordPathToExit, setPathUseless } = await import("./useless-chains");

const parsed = WWRSphereEngine.parseLogicData(worldText, macroText, locationText, entranceText);

function setSeed(decoupled: boolean) {
  data.sphereWorld = parsed.world as typeof data.sphereWorld;
  data.sphereOptions = {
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
    mix_misc: true,
    decouple_entrances: decoupled
  };
}

function entrance(name: string) {
  const found = entrances.getShuffledEntrances().find((candidate) => candidate.name === name);
  if (!found) throw new Error(`${name} is not shuffled`);
  return found;
}

function record(paths: Record<string, string>) {
  Object.entries(paths).forEach(([source, exit]) => entrances.connectEntrance(entrance(source), entrance(exit)));
}

const mark = (name: string, useless = true) => setPathUseless(entrance(name), useless);
const marked = () => [...sphere.uselessEntrances].sort();

const BOMB_SHOP = "Windfall Island -> Windfall Bomb Shop Upper Ledge";
const UNDER_LINKS = "Outset Island -> Outset Under Link's House";
const ROSES = "Outset Island -> Outset Rose's House";
const NEEDLE_ROCK = "Needle Rock Isle -> Needle Rock Cave";
const SOUTHERN_FAIRY_OUT = "Southern Fairy Island - Great Fairy Fountain -> Southern Fairy Island Behind Wooden Barrier";
const HORSESHOE = "Horseshoe Island Past Tentacles -> Horseshoe Cave";

/** Out at one door and straight back in, five times over. */
const WALK = {
  [BOMB_SHOP]: "Outset Under Link's House -> Outset Island",
  [UNDER_LINKS]: "Outset Rose's House -> Outset Island",
  [ROSES]: "Horseshoe Cave -> Horseshoe Island Past Tentacles",
  [HORSESHOE]: "Needle Rock Cave -> Needle Rock Isle",
  [NEEDLE_ROCK]: "Southern Fairy Island Behind Wooden Barrier -> Southern Fairy Island - Great Fairy Fountain",
  [SOUTHERN_FAIRY_OUT]: "Thorned Fairy Island - Great Fairy Fountain -> Thorned Fairy Island Past Tentacles"
};

const SQUID_OUT = "Windfall Battle Squid Interior -> Windfall Island";
const SQUID_UPSTAIRS = "Windfall Battle Squid Interior -> Windfall Battle Squid Upper Ledge";
const WEALTH = "Windfall Island -> Windfall House of Wealth Lower";
const BIRDS_PEAK_OUT = "Birds Peak Rock Cave -> Birds Peak Rock Behind Bars";

beforeEach(() => {
  sphere.entranceConnections = {};
  sphere.uselessEntrances = [];
  Object.keys(checked).forEach((key) => delete (checked as Record<string, unknown>)[key]);
  data.locations = [];
  data.filteredLocationKeys = null;
  setSeed(true);
});

describe("marking the end of a path useless", () => {
  it("marks the whole way there", () => {
    record(WALK);
    mark(SOUTHERN_FAIRY_OUT);
    expect(marked()).toEqual(Object.keys(WALK).sort());
  });

  it("goes back from there, not on from there", () => {
    record(WALK);
    mark(ROSES);
    expect(marked()).toEqual([BOMB_SHOP, ROSES, UNDER_LINKS].sort());
  });

  it("leaves other entrances that come out on the same island", () => {
    record({ ...WALK, "Birds Peak Rock Cave -> Birds Peak Rock Behind Bars": "Outset Jabun's Cave -> Outset Island" });
    mark(SOUTHERN_FAIRY_OUT);
    expect(marked()).not.toContain(BIRDS_PEAK_OUT);
  });

  it("stops at a room with another way on, until that is useless too", () => {
    record({
      [WEALTH]: "Windfall Island -> Windfall Battle Squid Interior",
      [SQUID_OUT]: "Birds Peak Rock Behind Bars -> Birds Peak Rock Cave",
      [BIRDS_PEAK_OUT]: "Outset Jabun's Cave -> Outset Island"
    });
    mark(BIRDS_PEAK_OUT);
    expect(marked()).toEqual([BIRDS_PEAK_OUT, SQUID_OUT].sort());
    // Never walked through, and marked all the same.
    mark(SQUID_UPSTAIRS);
    expect(marked()).toEqual([BIRDS_PEAK_OUT, SQUID_OUT, SQUID_UPSTAIRS, WEALTH].sort());
  });

  it("stops at a room with a location left to check", () => {
    const chest = "Birds Peak Rock - Cave Chest";
    data.locations = [chest];
    record({
      [ROSES]: "Birds Peak Rock Behind Bars -> Birds Peak Rock Cave",
      [BIRDS_PEAK_OUT]: "Outset Jabun's Cave -> Outset Island"
    });
    mark(BIRDS_PEAK_OUT);
    expect(marked()).toEqual([BIRDS_PEAK_OUT]);

    mark(BIRDS_PEAK_OUT, false);
    (checked as Record<string, boolean>)[getLocationCheckedId(chest)] = true;
    mark(BIRDS_PEAK_OUT);
    expect(marked()).toEqual([BIRDS_PEAK_OUT, ROSES].sort());
  });

  it("never marks a way into Hyrule", () => {
    const chamber = "Hyrule Castle Interior -> Hyrule Castle Sword Chamber";
    record({ [ROSES]: "Hyrule Castle Sword Chamber -> Hyrule Castle Interior", [chamber]: "Outset Jabun's Cave -> Outset Island" });
    mark(chamber);
    expect(marked()).toEqual([chamber]);
  });

  it("goes on back past one that was already marked", () => {
    record(WALK);
    entrances.setEntranceUseless(entrance(HORSESHOE), true);
    mark(SOUTHERN_FAIRY_OUT);
    expect(marked()).toEqual(Object.keys(WALK).sort());
  });

  it("ends where entrances lead round in a circle", () => {
    record({ [ROSES]: "Outset Under Link's House -> Outset Island", [UNDER_LINKS]: "Outset Rose's House -> Outset Island" });
    mark(ROSES);
    expect(marked()).toEqual([ROSES, UNDER_LINKS].sort());
  });
});

describe("bringing it back", () => {
  it("brings back the way there", () => {
    record(WALK);
    mark(SOUTHERN_FAIRY_OUT);
    mark(SOUTHERN_FAIRY_OUT, false);
    expect(marked()).toEqual([]);
  });

  it("leaves one marked by hand with something left behind it", () => {
    const toTemple = "WT Hub Room Basement Above Fan -> WT Mini Boss Room";
    const outOfTemple = "ET First Room -> Headstone Island Interior";
    record({ [toTemple]: "Headstone Island Interior -> ET First Room", [outOfTemple]: "Bomb Island Cave -> Bomb Island" });
    mark(outOfTemple);
    expect(marked()).toEqual([outOfTemple]);
    mark(toTemple);
    mark(outOfTemple, false);
    expect(marked()).toEqual([toTemple]);
  });
});

describe("recording a path into a useless chain", () => {
  const CLIFF_PLATEAU = "Cliff Plateau Cave Past Wooden Barrier -> Cliff Plateau Highest Isle";
  const BEHIND_BOULDER = "Eastern Fairy Island - Great Fairy Fountain -> Eastern Fairy Island Past Boulder";
  const EASTERN_FAIRY = "Eastern Fairy Island Past Boulder -> Eastern Fairy Island - Great Fairy Fountain";
  const BIRDS_PEAK_IN = "Birds Peak Rock Behind Bars -> Birds Peak Rock Cave";
  const AT_ROSES_DOOR = "Outset Rose's House -> Outset Island";
  const AT_JABUNS_DOOR = "Outset Jabun's Cave -> Outset Island";
  const connect = (source: string, exit: string) => recordPath(entrance(source), entrance(exit));

  it("marks it, from either side", () => {
    mark(EASTERN_FAIRY);
    connect(CLIFF_PLATEAU, BEHIND_BOULDER);
    expect(marked()).toEqual([CLIFF_PLATEAU, EASTERN_FAIRY].sort());

    forgetPathToExit(entrance(BEHIND_BOULDER));
    expect(marked()).toEqual([EASTERN_FAIRY]);
    recordPathToExit(entrance(BEHIND_BOULDER), entrance(CLIFF_PLATEAU));
    expect(marked()).toEqual([CLIFF_PLATEAU, EASTERN_FAIRY].sort());
  });

  it("marks what led to it as well", () => {
    mark(UNDER_LINKS);
    record({ [NEEDLE_ROCK]: BIRDS_PEAK_IN });
    connect(BIRDS_PEAK_OUT, "Outset Under Link's House -> Outset Island");
    expect(marked()).toEqual([BIRDS_PEAK_OUT, NEEDLE_ROCK, UNDER_LINKS].sort());
  });

  it("on an island, only at a useless entrance's own door", () => {
    mark(ROSES);
    connect(BOMB_SHOP, AT_JABUNS_DOOR);
    expect(marked()).toEqual([ROSES]);
    connect(UNDER_LINKS, AT_ROSES_DOOR);
    expect(marked()).toEqual([ROSES, UNDER_LINKS].sort());
  });

  it("not where there is still a location or an entrance to try", () => {
    data.locations = ["Birds Peak Rock - Cave Chest"];
    mark(BIRDS_PEAK_OUT);
    connect(ROSES, BIRDS_PEAK_IN);
    expect(marked()).toEqual([BIRDS_PEAK_OUT]);
    mark(SQUID_OUT);
    connect(WEALTH, "Windfall Island -> Windfall Battle Squid Interior");
    expect(marked()).toEqual([BIRDS_PEAK_OUT, SQUID_OUT].sort());
  });

  it("not into a place nothing has been marked in", () => {
    connect(ROSES, BIRDS_PEAK_IN);
    connect(BOMB_SHOP, AT_JABUNS_DOOR);
    expect(marked()).toEqual([]);
  });

  it("brings it back, with what led to it, when the path is changed or forgotten", () => {
    mark(UNDER_LINKS);
    record({ [NEEDLE_ROCK]: BIRDS_PEAK_IN });
    connect(BIRDS_PEAK_OUT, "Outset Under Link's House -> Outset Island");
    connect(BIRDS_PEAK_OUT, AT_JABUNS_DOOR);
    expect(marked()).toEqual([UNDER_LINKS]);

    connect(BIRDS_PEAK_OUT, "Outset Under Link's House -> Outset Island");
    forgetPath(entrance(BIRDS_PEAK_OUT));
    expect(marked()).toEqual([UNDER_LINKS]);

    // Taken over by another entrance, from the exit's side.
    connect(BIRDS_PEAK_OUT, "Outset Under Link's House -> Outset Island");
    recordPathToExit(entrance("Outset Under Link's House -> Outset Island"), entrance(WEALTH));
    expect(marked()).toEqual([UNDER_LINKS, WEALTH].sort());
  });

  it("keeps a mark made for another reason when the path is changed or forgotten", () => {
    connect(ROSES, AT_JABUNS_DOOR);
    mark(ROSES);
    connect(ROSES, "Outset Mesa's House -> Outset Island");
    expect(marked()).toEqual([ROSES]);
    forgetPath(entrance(ROSES));
    expect(marked()).toEqual([ROSES]);
  });

  it("does the same with coupled entrances, recorded either way round", () => {
    setSeed(false);
    const inside = "Headstone Island Interior -> ET First Room";
    mark(inside);
    connect(ROSES, "Headstone Island -> Headstone Island Interior");
    expect(marked()).toEqual([ROSES, inside].sort());
    forgetPath(entrance(ROSES));
    expect(marked()).toEqual([inside]);

    connect("Headstone Island Interior -> Headstone Island", AT_ROSES_DOOR);
    expect(marked()).toEqual(["Headstone Island Interior -> Headstone Island", inside].sort());
    // A house with nothing marked in it is only a dead end.
    connect(UNDER_LINKS, "Windfall Island -> Windfall Jail");
    expect(marked()).toHaveLength(2);
  });
});

describe("with coupled entrances", () => {
  const TO_TEMPLE = "Headstone Island Interior -> ET First Room";
  const JAIL = "Windfall Island -> Windfall Jail";
  beforeEach(() => setSeed(false));

  it("marks the way to a room whose only way on is useless", () => {
    record({ [ROSES]: "Headstone Island -> Headstone Island Interior", [TO_TEMPLE]: JAIL });
    mark(TO_TEMPLE);
    expect(marked()).toEqual([ROSES, TO_TEMPLE].sort());
    mark(TO_TEMPLE, false);
    expect(marked()).toEqual([]);
  });

  it("does the same for a path recorded walking out", () => {
    record({ [ROSES]: "Headstone Island -> Headstone Island Interior", "Windfall Jail -> Windfall Island": "ET First Room -> Headstone Island Interior" });
    mark("Windfall Jail -> Windfall Island");
    expect(marked()).toEqual([ROSES, "Windfall Jail -> Windfall Island"].sort());
  });

  it("marks nothing else for a door on an island", () => {
    record({ [ROSES]: JAIL, [UNDER_LINKS]: "Bomb Island -> Bomb Island Cave" });
    mark(ROSES);
    expect(marked()).toEqual([ROSES]);
  });
});
