import { beforeEach, describe, expect, it, vi } from "vitest";
import entranceText from "../../../static/logic/entrance_shuffle_table.yaml?raw";
import locationText from "../../../static/logic/location_data.yaml?raw";
import macroText from "../../../static/logic/macros.yaml?raw";
import worldText from "../../../static/logic/world.yaml?raw";

/** Show path: the whole recorded chain through an entrance or exit, from either end or the middle. */
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });

const { WWRSphereEngine } = await import("$lib/logic");
const { data } = await import("$lib/state/data.svelte");
const { sphere } = await import("$lib/state/sphere.svelte");
const entrances = await import("./entrances");
const { getPathChain, getPathChoices, getPathDoor, getPathKey, getPathLabel } = await import("./path-steps");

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

function record(paths: Record<string, string>) {
  const byName = new Map(entrances.getShuffledEntrances().map((entrance) => [entrance.name, entrance]));
  Object.entries(paths).forEach(([source, exit]) => entrances.connectEntrance(byName.get(source)!, byName.get(exit)!));
}

function show(side: "entrance" | "exit", name: string) {
  const chain = getPathChain({ side, name });
  if (!chain) throw new Error(`no chain for ${name}`);
  return { ...chain, labels: chain.steps.map(getPathLabel) };
}

const WALK = {
  "Windfall Island -> Windfall Bomb Shop Upper Ledge": "Outset Under Link's House -> Outset Island",
  "Outset Island -> Outset Under Link's House": "Outset Rose's House -> Outset Island",
  "Outset Island -> Outset Rose's House": "Needle Rock Cave -> Needle Rock Isle",
  "Needle Rock Isle -> Needle Rock Cave": "Outset Island -> Outset Mesa's House"
};
const WALK_LABELS = [
  "Windfall Bomb Shop Upper Ledge -> Outset Under Link's House Exit",
  "Outset Under Link's House -> Outset Rose's House Exit",
  "Outset Rose's House -> Needle Rock Cave Exit",
  "Needle Rock Cave -> Outset Mesa's House",
  "Outset Mesa's House Exit -> ?"
];

beforeEach(() => {
  sphere.entranceConnections = {};
  sphere.uselessEntrances = [];
  setSeed(true);
});

describe("the path through an entrance or exit", () => {
  it("is the same whole walk from its start, middle or end, ending at the next one to try", () => {
    record(WALK);
    const middle = show("entrance", "Outset Island -> Outset Rose's House");
    expect(middle.labels).toEqual(WALK_LABELS);
    expect(middle.current).toBe(2);
    expect(show("exit", "Outset Under Link's House -> Outset Island")).toMatchObject({ labels: WALK_LABELS, current: 0 });
    expect(show("exit", "Outset Island -> Outset Mesa's House")).toMatchObject({ labels: WALK_LABELS, current: 3 });
    // One nothing is recorded for yet is still at the end of what led there.
    expect(show("entrance", "Outset Mesa's House -> Outset Island")).toMatchObject({ labels: WALK_LABELS, current: 4 });
  });

  it("goes on from an exit nothing is known to lead to", () => {
    record({ "Outset Mesa's House -> Outset Island": "Windfall Island -> Windfall Jail" });
    expect(show("exit", "Outset Island -> Outset Mesa's House").labels).toEqual([
      "? -> Outset Mesa's House",
      "Outset Mesa's House Exit -> Windfall Jail",
      "Windfall Jail Exit -> ?"
    ]);
  });

  it("is a single open step where nothing is recorded", () => {
    expect(show("entrance", "Outset Island -> Outset Rose's House").labels).toEqual(["Outset Rose's House -> ?"]);
  });

  it("lists the other ways in and on where a room has several", () => {
    record({
      "Windfall Island -> Windfall House of Wealth Lower": "Windfall Island -> Windfall Battle Squid Interior",
      "Dragon Roost Island -> Dragon Roost Island Cave": "Birds Peak Rock Behind Bars -> Birds Peak Rock Cave",
      "Birds Peak Rock Cave -> Birds Peak Rock Behind Bars": "Windfall Battle Squid Upper Ledge -> Windfall Battle Squid Interior",
      "Windfall Battle Squid Interior -> Windfall Island": "Windfall Island -> Windfall Jail",
      "Windfall Battle Squid Interior -> Windfall Battle Squid Upper Ledge": "Forest Haven Interior -> Forest Potion Shop"
    });
    const chain = show("exit", "Forest Haven Interior -> Forest Potion Shop");
    // The way in from Windfall, over the longer walk that ends at this very door.
    expect(chain.labels).toEqual([
      "Windfall House of Wealth Lower -> Windfall Battle Squid Interior (Windfall Island)",
      "Windfall Battle Squid Interior Exit (Windfall Battle Squid Upper Ledge) -> Forest Potion Shop",
      "Forest Potion Shop Exit -> ?"
    ]);
    expect(chain.steps[1].otherWaysHere.map(getPathLabel)).toEqual([
      "Birds Peak Rock Cave Exit -> Windfall Battle Squid Interior (Windfall Battle Squid Upper Ledge)"
    ]);
    expect(chain.steps[0].otherWaysOn.map(getPathLabel)).toEqual([
      "Windfall Battle Squid Interior Exit (Windfall Island) -> Windfall Jail"
    ]);
  });

  it("says when it comes back round to its start", () => {
    record({
      "Outset Island -> Outset Rose's House": "Outset Under Link's House -> Outset Island",
      "Outset Island -> Outset Under Link's House": "Outset Mesa's House -> Outset Island",
      "Outset Island -> Outset Mesa's House": "Outset Rose's House -> Outset Island"
    });
    const chain = show("entrance", "Outset Island -> Outset Rose's House");
    expect(chain.steps).toHaveLength(3);
    expect(chain.loops).toBe(true);
    record({ "Outset Island -> Outset Mesa's House": "Windfall Island -> Windfall Jail" });
    expect(show("entrance", "Outset Island -> Outset Rose's House").loops).toBe(false);
  });

  it("coupled, goes on through rooms but not back out of them", () => {
    setSeed(false);
    record({
      "Outset Island -> Outset Rose's House": "Headstone Island -> Headstone Island Interior",
      "Headstone Island Interior -> ET First Room": "Windfall Island -> Windfall Jail"
    });
    const labels = ["Outset Rose's House -> Headstone Island Interior", "ET First Room -> Windfall Jail"];
    expect(show("exit", "Windfall Island -> Windfall Jail")).toMatchObject({ labels, current: 1, loops: false });
    expect(show("entrance", "Outset Island -> Outset Rose's House")).toMatchObject({ labels, current: 0 });
  });
});

describe("what can be searched", () => {
  it.each([true, false])("has every entrance and exit once (decoupled: %s)", (decoupled) => {
    setSeed(decoupled);
    record({ "Outset Island -> Outset Rose's House": "Windfall Island -> Windfall Jail" });
    const choices = getPathChoices();
    const listed = entrances.getShuffledEntrances().filter((entrance) => decoupled || !entrance.isReverse).map(({ name }) => name);
    expect(choices.flatMap(({ entrance }) => entrance?.name ?? []).sort()).toEqual([...listed].sort());
    expect(choices.flatMap(({ exit }) => exit?.name ?? []).sort()).toEqual([...listed].sort());
    expect(getPathLabel(choices[0])).toBe("Outset Rose's House -> Windfall Jail");
    choices.forEach(({ entrance, exit }) =>
      expect(getPathChain(entrance ? { side: "entrance", name: entrance.name } : { side: "exit", name: exit!.name })).not.toBeNull()
    );
  });
});

describe("any run at all", () => {
  /** Pairs entrances and exits at random, the same way for the same seed number. */
  function recordAtRandom(seed: number) {
    let state = seed;
    const random = (below: number) => {
      state = (state * 1103515245 + 12345) % 2147483648;
      return Math.floor((state / 2147483648) * below);
    };
    entrances.getShuffledEntrances().forEach((source) => {
      if (entrances.isEntranceConnected(source) || random(4) === 0) return;
      const open = entrances.getExits().filter(({ source: known }) => !known);
      if (open.length) entrances.connectEntrance(source, open[random(open.length)].exit);
    });
  }

  function expectSoundPaths() {
    const choices = getPathChoices();
    expect(new Set(choices.map(getPathKey)).size).toBe(choices.length);
    choices.forEach((choice) => {
      const chain = getPathChain(getPathDoor(choice))!;
      const { side, name } = getPathDoor(choice);
      expect(chain.steps[chain.current][side]?.name).toBe(name);
      // The menu can't show the same row twice, among the steps or beside one.
      expect(new Set(chain.steps.map(getPathKey)).size).toBe(chain.steps.length);
      chain.steps.forEach(({ otherWaysHere, otherWaysOn }) =>
        [otherWaysHere, otherWaysOn].forEach((ways) => expect(new Set(ways.map(getPathKey)).size).toBe(ways.length))
      );
      // Only the ends can be open.
      chain.steps.slice(1).forEach(({ entrance }) => expect(entrance).not.toBeNull());
      chain.steps.slice(0, -1).forEach(({ exit }) => expect(exit).not.toBeNull());
    });
  }

  it.each([1, 2, 3])("shows every path in it (run %i)", (seed) => {
    [true, false].forEach((decoupled) => {
      sphere.entranceConnections = {};
      setSeed(decoupled);
      recordAtRandom(seed);
      expectSoundPaths();
      // The coupling can be changed with paths already recorded.
      setSeed(!decoupled);
      expectSoundPaths();
    });
  });
});

describe("the list a step goes to", () => {
  it("has the entrance or exit in it", () => {
    record(WALK);
    const all = entrances.getShuffledEntrances();
    all.forEach((exit) => {
      const cell = entrances.getExitListCell(exit)!;
      const area = cell.targetKind === "sector" ? entrances.getSectorAreaName(cell.areaName) : cell.areaName;
      expect(entrances.getExits(area).map((row) => row.exit.name)).toContain(exit.name);
    });
    // An entrance in a room nothing leads to yet is in no area's list.
    const listed = all.filter((entrance) => entrances.getEntranceListCell(entrance));
    expect(listed.length).toBeGreaterThan(50);
    listed.forEach((entrance) => {
      const cell = entrances.getEntranceListCell(entrance)!;
      const area = cell.targetKind === "sector" ? entrances.getSectorAreaName(cell.areaName) : cell.areaName;
      expect(entrances.getEntrancesForArea(area).map(({ name }) => name)).toContain(entrance.name);
    });
  });
});
