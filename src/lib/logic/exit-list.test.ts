import { beforeEach, describe, expect, it, vi } from "vitest";
import entranceText from "../../../static/logic/entrance_shuffle_table.yaml?raw";
import locationText from "../../../static/logic/location_data.yaml?raw";
import macroText from "../../../static/logic/macros.yaml?raw";
import worldText from "../../../static/logic/world.yaml?raw";

/**
 * The entrance lists read the other way round: an area's exits, and what
 * leads to each. Run against the real world, where every exit has to be under
 * one area and told apart from the others there.
 */
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });

const { WWRSphereEngine } = await import("$lib/logic");
const { data } = await import("$lib/state/data.svelte");
const { sphere } = await import("$lib/state/sphere.svelte");
const entrances = await import("./entrances");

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

const record = (source: string, target: string) => entrances.connectEntrance(entrance(source), entrance(target));
const labels = (area?: string) => entrances.getExits(area).map(entrances.getExitListLabel);

beforeEach(() => {
  sphere.entranceConnections = {};
  setSeed(true);
});

describe("an area's exits", () => {
  it("say which entrance leads there", () => {
    // The connections of the run this was asked for with.
    record("Windfall Island -> Windfall Bomb Shop", "ET Boss Door Room -> Jalhalla Battle Arena");
    record("Windfall Island -> Windfall Bomb Shop Upper Ledge", "Outset Under Link's House -> Outset Island");
    record("Outset Island -> Outset Under Link's House", "Outset Rose's House -> Outset Island");

    expect(labels("Earth Temple")).toContain("Jalhalla Battle Arena <- Windfall Bomb Shop");
    expect(labels("Outset Island")).toContain("Outset Under Link's House Exit <- Windfall Bomb Shop Upper Ledge");
    expect(labels("Outset Island")).toContain("Outset Rose's House Exit <- Outset Under Link's House");
    expect(labels("Outset Island")).toContain("Outset Mesa's House Exit <- ?");
  });

  it("stay under the area they are normally in, found or not", () => {
    expect(labels("Windfall Island")).toContain("Windfall Jail <- ?");
    record("Outset Island -> Outset Rose's House", "Windfall Island -> Windfall Jail");
    expect(labels("Windfall Island")).toContain("Windfall Jail <- Outset Rose's House");
    expect(labels("Outset Island").filter((label) => label.startsWith("Windfall Jail"))).toEqual([]);
  });

  it("name the way out of a room that leads there as its exit", () => {
    record("Outset Under Link's House -> Outset Island", "Windfall Island -> Windfall Jail");
    expect(labels("Windfall Island")).toContain("Windfall Jail <- Outset Under Link's House Exit");
  });

  it("are each under exactly one area, and told apart in it", () => {
    const all = entrances.getExits();
    expect(all).toHaveLength(entrances.getShuffledEntrances().length);
    const cells = [...data.sectors.map(entrances.getSectorAreaName), "Dragon Roost Cavern", "Forbidden Woods", "Tower of the Gods", "Forsaken Fortress", "Earth Temple", "Wind Temple", "Hyrule"];
    const listed = cells.flatMap((cell) => entrances.getExits(cell).map(({ exit }) => exit.name));
    expect(listed.sort()).toEqual(all.map(({ exit }) => exit.name).sort());
    expect(new Set(labels()).size).toBe(all.length);
  });
});

describe("choosing which entrance leads to an exit", () => {
  const sources = (exit: string) => entrances.getSourceEntrances(entrance(exit)).map(({ name }) => name);
  const jail = "Windfall Island -> Windfall Jail";

  it.each([true, false])("offers the pairings the entrance side does (decoupled: %s)", (decoupled) => {
    setSeed(decoupled);
    record("Outset Island -> Outset Rose's House", jail);
    record("Outset Island -> Outset Mesa's House", "Ice Ring Isle -> Ice Ring Interior");

    // Between what's still open on both sides, each has to offer the other or neither.
    const openEntrances = entrances.getShuffledEntrances().filter((source) => !entrances.isEntranceConnected(source));
    const openExits = entrances.getExits().filter(({ source }) => !source).map(({ exit }) => exit);
    const pairs = (offers: (source: string, exit: string) => boolean) =>
      openEntrances.flatMap((source) => openExits.filter((exit) => offers(source.name, exit.name)).map((exit) => `${source.name} | ${exit.name}`));
    const targetsOf = new Map(openEntrances.map((source) => [source.name, new Set(entrances.getTargetEntrances(source).map(({ name }) => name))]));
    const sourcesOf = new Map(openExits.map((exit) => [exit.name, new Set(sources(exit.name))]));

    const fromEntrances = pairs((source, exit) => targetsOf.get(source)!.has(exit));
    const fromExits = pairs((source, exit) => sourcesOf.get(exit)!.has(source));
    expect(fromEntrances.length).toBeGreaterThan(1000);
    expect(fromExits).toEqual(fromEntrances);
    // Nor is anything already recorded elsewhere offered for an open exit.
    const open = new Set(openEntrances.map(({ name }) => name));
    expect(openExits.flatMap((exit) => sources(exit.name)).filter((source) => !open.has(source))).toEqual([]);
  });

  it("offers the one recorded, and none that lead elsewhere", () => {
    record("Outset Island -> Outset Rose's House", jail);
    record("Outset Island -> Outset Mesa's House", "Ice Ring Isle -> Ice Ring Interior");
    expect(sources(jail)).toContain("Outset Island -> Outset Rose's House");
    expect(sources(jail)).not.toContain("Outset Island -> Outset Mesa's House");
    expect(sources(jail)).not.toContain("Windfall Jail -> Windfall Island");
  });

  it("records it like choosing the exit does, replacing the one before", () => {
    entrances.connectExit(entrance(jail), entrance("Outset Island -> Outset Rose's House"));
    expect(sphere.entranceConnections).toEqual({ "Outset Island -> Outset Rose's House": jail });
    entrances.connectExit(entrance(jail), entrance("Outset Island -> Outset Mesa's House"));
    expect(sphere.entranceConnections).toEqual({ "Outset Island -> Outset Mesa's House": jail });
    // The same one again is no change.
    entrances.connectExit(entrance(jail), entrance("Outset Island -> Outset Mesa's House"));
    expect(sphere.entranceConnections).toEqual({ "Outset Island -> Outset Mesa's House": jail });
  });

  it("forgets it, and nothing else", () => {
    record("Outset Island -> Outset Rose's House", jail);
    // Decoupled, the way out of the jail is a path of its own.
    record("Windfall Jail -> Windfall Island", "Outset Mesa's House -> Outset Island");
    entrances.disconnectExit(entrance(jail));
    expect(sphere.entranceConnections).toEqual({ "Windfall Jail -> Windfall Island": "Outset Mesa's House -> Outset Island" });
  });

  it("replaces and forgets a coupled path recorded walking out", () => {
    setSeed(false);
    record("Windfall Jail -> Windfall Island", "Outset Rose's House -> Outset Island");
    entrances.connectExit(entrance(jail), entrance("Outset Island -> Outset Mesa's House"));
    expect(sphere.entranceConnections).toEqual({ "Outset Island -> Outset Mesa's House": jail });

    sphere.entranceConnections = {};
    record("Windfall Jail -> Windfall Island", "Outset Rose's House -> Outset Island");
    entrances.disconnectExit(entrance(jail));
    expect(sphere.entranceConnections).toEqual({});
  });
});

describe("with coupled entrances", () => {
  beforeEach(() => setSeed(false));

  it("list each passage once, by the way in", () => {
    record("Outset Island -> Outset Rose's House", "Windfall Island -> Windfall Jail");
    expect(labels().filter((label) => !label.endsWith("<- ?"))).toEqual(["Windfall Jail <- Outset Rose's House"]);
    expect(entrances.getExits().some(({ exit }) => exit.isReverse)).toBe(false);
  });

  it("know a path recorded walking out", () => {
    record("Windfall Jail -> Windfall Island", "Outset Rose's House -> Outset Island");
    expect(labels("Windfall Island")).toContain("Windfall Jail <- Outset Rose's House");
  });
});
