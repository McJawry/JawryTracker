import { beforeEach, describe, expect, it, vi } from "vitest";
import entranceText from "../../../static/logic/entrance_shuffle_table.yaml?raw";
import locationText from "../../../static/logic/location_data.yaml?raw";
import macroText from "../../../static/logic/macros.yaml?raw";
import worldText from "../../../static/logic/world.yaml?raw";

/**
 * Entrances crossed out as useless. Coupled, a passage is crossed out from
 * either end; decoupled, each side is an entrance of its own. Only the one
 * that was clicked is stored, so what goes with it has to follow the paths as
 * they are recorded and forgotten.
 */
const stored = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => stored.set(key, value),
  removeItem: (key: string) => stored.delete(key)
});

const { WWRSphereEngine } = await import("$lib/logic");
const { data } = await import("$lib/state/data.svelte");
const { loadSphereState, sphere } = await import("$lib/state/sphere.svelte");
const entrances = await import("./entrances");

const parsed = WWRSphereEngine.parseLogicData(worldText, macroText, locationText, entranceText);

const ROSE = "Outset Island -> Outset Rose's House";
const ROSE_BACK = "Outset Rose's House -> Outset Island";
const MESA = "Outset Island -> Outset Mesa's House";
const MESA_BACK = "Outset Mesa's House -> Outset Island";

function setSeed(decoupled: boolean) {
  data.sphereWorld = parsed.world as typeof data.sphereWorld;
  data.sphereOptions = { randomize_door_entrances: true, decouple_entrances: decoupled };
}

function entrance(name: string) {
  const found = entrances.getShuffledEntrances().find((candidate) => candidate.name === name);
  if (!found) throw new Error(`${name} is not shuffled`);
  return found;
}

const mark = (name: string, useless = true) => entrances.setEntranceUseless(entrance(name), useless);
const uselessNames = () =>
  entrances
    .getShuffledEntrances()
    .filter(entrances.isEntranceUseless)
    .map(({ name }) => name)
    .sort();

beforeEach(() => {
  sphere.entranceConnections = {};
  sphere.uselessEntrances = [];
});

describe("with decoupled entrances", () => {
  beforeEach(() => setSeed(true));

  it("crosses out only the side that was marked, and survives a reload", () => {
    mark(ROSE);
    expect(uselessNames()).toEqual([ROSE]);
    expect(loadSphereState().uselessEntrances).toEqual([ROSE]);
    mark(ROSE_BACK);
    expect(uselessNames()).toEqual([ROSE, ROSE_BACK]);
    mark(ROSE, false);
    expect(uselessNames()).toEqual([ROSE_BACK]);
  });

  it("crosses out a recorded path, and not the exit it came out of", () => {
    entrances.connectEntrance(entrance(ROSE), entrance(MESA));
    mark(ROSE);
    expect(uselessNames()).toEqual([ROSE]);
  });
});

describe("with coupled entrances", () => {
  beforeEach(() => setSeed(false));

  it("crosses out both sides of an unexplored entrance, from either one", () => {
    mark(ROSE);
    expect(uselessNames()).toEqual([ROSE, ROSE_BACK]);
    // Brought back from the side that wasn't the one clicked.
    mark(ROSE_BACK, false);
    expect(uselessNames()).toEqual([]);
    expect(sphere.uselessEntrances).toEqual([]);
  });

  it("crosses out both ends of a recorded path: the way in, and the way back from where it led", () => {
    entrances.connectEntrance(entrance(ROSE), entrance(MESA));
    mark(ROSE);
    expect(uselessNames()).toEqual([ROSE, MESA_BACK]);
    mark(MESA_BACK, false);
    expect(uselessNames()).toEqual([]);
    mark(MESA_BACK);
    expect(uselessNames()).toEqual([ROSE, MESA_BACK]);
  });

  it("does the same for a path recorded walking out", () => {
    entrances.connectEntrance(entrance(MESA_BACK), entrance(ROSE_BACK));
    mark(MESA_BACK);
    expect(uselessNames()).toEqual([ROSE, MESA_BACK]);
  });

  it("follows a path recorded or forgotten after the mark", () => {
    mark(ROSE);
    entrances.connectEntrance(entrance(ROSE), entrance(MESA));
    expect(uselessNames()).toEqual([ROSE, MESA_BACK]);
    entrances.disconnectEntrance(entrance(ROSE));
    expect(uselessNames()).toEqual([ROSE, ROSE_BACK]);
  });

  it("leaves a way back alone once it is known to belong to another path", () => {
    entrances.connectEntrance(entrance(MESA), entrance(ROSE));
    mark(ROSE);
    expect(uselessNames()).toEqual([ROSE]);
  });
});

it("changes nothing about what is recorded", () => {
  setSeed(true);
  entrances.connectEntrance(entrance(ROSE), entrance(MESA));
  const before = JSON.stringify(sphere.entranceConnections);
  mark(ROSE);
  expect(JSON.stringify(sphere.entranceConnections)).toBe(before);
  expect(entrances.getEntranceListLabel(entrance(ROSE))).toBe("Outset Rose's House -> Outset Mesa's House");
});
