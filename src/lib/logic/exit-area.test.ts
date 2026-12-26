import { beforeEach, describe, expect, it, vi } from "vitest";
import entranceText from "../../../static/logic/entrance_shuffle_table.yaml?raw";
import locationText from "../../../static/logic/location_data.yaml?raw";
import macroText from "../../../static/logic/macros.yaml?raw";
import worldText from "../../../static/logic/world.yaml?raw";

/**
 * Whose list "Go to exit area" opens. Run against the real world, so an island
 * whose name stopped matching its sector would show up here.
 */
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });

const { WWRSphereEngine } = await import("$lib/logic");
const { TRACKED_AREAS } = await import("$lib/gameData");
const { data } = await import("$lib/state/data.svelte");
const { sphere } = await import("$lib/state/sphere.svelte");
const entrances = await import("./entrances");

const parsed = WWRSphereEngine.parseLogicData(worldText, macroText, locationText, entranceText);
const OUTSET = { areaName: "Outset Island", targetKind: "sector" } as const;
const ROSE = "Outset Island -> Outset Rose's House";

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

function record(source: string, target: string) {
  entrances.connectEntrance(entrance(source), entrance(target));
  return entrance(source);
}

beforeEach(() => {
  sphere.entranceConnections = {};
  setSeed(true);
});

describe("the area an exit leads on to", () => {
  it("is the island or dungeon come out in", () => {
    const jail = record(ROSE, "Windfall Jail -> Windfall Island");
    expect(entrances.getExitAreaCell(jail, OUTSET)).toEqual({ areaName: "Windfall Island", targetKind: "sector" });
    const temple = record(ROSE, "Headstone Island Interior -> ET First Room");
    expect(entrances.getExitAreaCell(temple, OUTSET)).toEqual({ areaName: "Earth Temple", targetKind: "area" });
  });

  it("is nowhere new when the exit is on the same island", () => {
    const back = record(ROSE, "Outset Mesa's House -> Outset Island");
    expect(entrances.getExitAreaCell(back, OUTSET)).toBeNull();
  });

  it("is the open list for a house or cave, whose doors are now listed there", () => {
    const inside = record(ROSE, "Windfall Island -> Windfall Jail");
    expect(entrances.getExitAreaCell(inside, OUTSET)).toBeNull();
    expect(entrances.getEntrancesForArea("Outset Island").map(({ name }) => name)).toContain("Windfall Jail -> Windfall Island");
    // From the list of every entrance, that island's list is still somewhere to go.
    expect(entrances.getExitAreaCell(inside)).toEqual(OUTSET);
  });

  it("is the open list for a boss arena too, whose way out is listed there", () => {
    const arena = record(ROSE, "ET Boss Door Room -> Jalhalla Battle Arena");
    expect(entrances.getExitAreaCell(arena, OUTSET)).toBeNull();
    expect(entrances.getEntrancesForArea("Outset Island").map(({ name }) => name)).toContain("Jalhalla Battle Arena -> ET Boss Door Room");
  });

  it("is the list just left, for a cave another island leads into as well", () => {
    record("Windfall Island -> Windfall Bomb Shop", "Windfall Island -> Windfall Jail");
    const inside = record(ROSE, "Windfall Island -> Windfall Jail");
    expect(entrances.getExitAreaCell(inside)).toEqual(OUTSET);
  });

  it("goes with the path when it is forgotten", () => {
    const jail = record(ROSE, "Windfall Jail -> Windfall Island");
    entrances.disconnectEntrance(jail);
    expect(entrances.getExitAreaCell(jail, OUTSET)).toBeNull();
  });

  it("works for coupled entrances, walking in or out", () => {
    setSeed(false);
    const into = record(ROSE, "Headstone Island Interior -> ET First Room");
    expect(entrances.getExitAreaCell(into, OUTSET)).toEqual({ areaName: "Earth Temple", targetKind: "area" });
    const out = record("Outset Mesa's House -> Outset Island", "Windfall Jail -> Windfall Island");
    expect(entrances.getExitAreaCell(out, OUTSET)).toEqual({ areaName: "Windfall Island", targetKind: "sector" });
  });

  it("has a list for every exit in the game", () => {
    const missing = entrances.getShuffledEntrances().flatMap((target) => {
      if (target.name === ROSE) return [];
      sphere.entranceConnections = { [ROSE]: target.name };
      const cell = entrances.getExitAreaCell(entrance(ROSE));
      const known =
        cell &&
        (cell.targetKind === "sector"
          ? data.sectors.includes(cell.areaName)
          : TRACKED_AREAS.some((area) => area.name === cell.areaName));
      return known ? [] : [target.name];
    });
    expect(missing).toEqual([]);
  });
});
