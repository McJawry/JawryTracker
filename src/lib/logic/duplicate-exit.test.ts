import { beforeEach, describe, expect, it, vi } from "vitest";
import entranceText from "../../../static/logic/entrance_shuffle_table.yaml?raw";
import locationText from "../../../static/logic/location_data.yaml?raw";
import macroText from "../../../static/logic/macros.yaml?raw";
import worldText from "../../../static/logic/world.yaml?raw";

/**
 * Two entrances come out at one exit in a decoupled seed, because Ice Ring
 * Isle's two ways out share a spot. Which exit that is only shows when you come
 * out of it again, so any entrance can be recorded as the second one there.
 */
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });

const { WWRSphereEngine } = await import("$lib/logic");
const { data } = await import("$lib/state/data.svelte");
const { checked } = await import("$lib/state/checked.svelte");
const { sphere } = await import("$lib/state/sphere.svelte");
const entrances = await import("./entrances");
const { getPathChain, getPathChoices, getPathLabel } = await import("./path-steps");
const { forgetPath, forgetPathToExit, recordPath, recordPathToExit, setPathUseless } = await import("./useless-chains");

const parsed = WWRSphereEngine.parseLogicData(worldText, macroText, locationText, entranceText);

function setSeed(options: Record<string, unknown> = {}) {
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
    decouple_entrances: true,
    ...options
  };
}

function entrance(name: string) {
  const found = entrances.getShuffledEntrances().find((candidate) => candidate.name === name);
  if (!found) throw new Error(`${name} is not shuffled`);
  return found;
}

const ICE_RING_OUT = "Ice Ring Interior -> Ice Ring Isle";
const INNER_CAVE_OUT = "Ice Ring Inner Cave -> Ice Ring Isle";
const HEADSTONE = "ET First Room -> Headstone Island Interior";
const JAIL = "Windfall Island -> Windfall Jail";
const ROSES = "Outset Island -> Outset Rose's House";
const MESAS = "Outset Island -> Outset Mesa's House";
const BOMB_SHOP = "Windfall Island -> Windfall Bomb Shop";

const record = (source: string, exit: string) => recordPath(entrance(source), entrance(exit));
const targets = (source: string) => entrances.getTargetEntrances(entrance(source)).map(({ name }) => name);
const used = (source: string) => entrances.getDuplicateTargets(entrance(source)).map(({ exit }) => exit.name);
const others = (exit: string) => entrances.getDuplicateSources(entrance(exit)).map(({ name }) => name);
const leadingTo = (exit: string) =>
  entrances.getExits().filter((row) => row.exit.name === exit).map(({ source }) => source?.name ?? "?");

beforeEach(() => {
  sphere.entranceConnections = {};
  sphere.uselessEntrances = [];
  Object.keys(checked).forEach((key) => delete (checked as Record<string, unknown>)[key]);
  data.locations = [];
  data.filteredLocationKeys = null;
  setSeed();
});

describe("coming out of an exit already recorded", () => {
  it("offers the used exits apart from the usual ones, whichever entrance it is", () => {
    expect(used(ROSES)).toEqual([]);
    record(ICE_RING_OUT, HEADSTONE);
    record(BOMB_SHOP, JAIL);

    expect(targets(ROSES)).not.toContain(HEADSTONE);
    expect(used(ROSES).sort()).toEqual([HEADSTONE, JAIL].sort());
    // Ice Ring's own way out is no different: the other may have been found first.
    forgetPath(entrance(ICE_RING_OUT));
    expect(used(ICE_RING_OUT)).toEqual([JAIL]);
  });

  it("records both, and lists the exit once for each", () => {
    record(ICE_RING_OUT, HEADSTONE);
    record(ROSES, HEADSTONE);
    expect(sphere.entranceConnections).toEqual({ [ICE_RING_OUT]: HEADSTONE, [ROSES]: HEADSTONE });
    expect(leadingTo(HEADSTONE).sort()).toEqual([ICE_RING_OUT, ROSES].sort());
    expect(entrances.getEntranceConnection(entrance(ROSES))).toBe("Headstone Island Interior");
    expect(entrances.getEntranceConnection(entrance(ICE_RING_OUT))).toBe("Headstone Island Interior");
  });

  it("happens once in a seed", () => {
    record(ICE_RING_OUT, HEADSTONE);
    record(BOMB_SHOP, JAIL);
    record(ROSES, HEADSTONE);
    expect(used(MESAS)).toEqual([]);
    expect(others(JAIL)).toEqual([]);
    expect(targets(MESAS)).not.toContain(HEADSTONE);

    // The two it was recorded with can still be changed, and forgetting one frees it up.
    expect(used(ROSES).sort()).toEqual([HEADSTONE, JAIL].sort());
    forgetPath(entrance(ROSES));
    expect(used(MESAS)).toContain(JAIL);
  });

  it("can be an entrance's own way back, which it otherwise never leads to", () => {
    const wayBack = "Outset Rose's House -> Outset Island";
    record(ICE_RING_OUT, wayBack);
    expect(targets(ROSES)).not.toContain(wayBack);
    expect(used(ROSES)).toContain(wayBack);
  });

  it("leaves no second Ice Ring Isle exit to find", () => {
    const iceRingExits = () => entrances.getExits("Ice Ring Isle").filter(({ exit }) => exit.connected === "Ice Ring Isle").map(({ exit }) => exit.name);
    record(ICE_RING_OUT, HEADSTONE);
    record(BOMB_SHOP, INNER_CAVE_OUT);
    expect(iceRingExits().sort()).toEqual([ICE_RING_OUT, INNER_CAVE_OUT].sort());
    expect(targets(MESAS)).toContain(ICE_RING_OUT);

    record(ROSES, HEADSTONE);
    expect(iceRingExits()).toEqual([INNER_CAVE_OUT]);
    expect(targets(MESAS)).not.toContain(ICE_RING_OUT);

    // With neither come out of yet, there's one to find.
    forgetPath(entrance(BOMB_SHOP));
    expect(iceRingExits()).toEqual([ICE_RING_OUT]);
    expect(targets(MESAS).filter((name) => name.endsWith("-> Ice Ring Isle"))).toEqual([ICE_RING_OUT]);
  });

  it("isn't offered where a seed has no such exit", () => {
    // Coupled, the way back follows from the way in.
    setSeed({ decouple_entrances: false });
    record(ROSES, JAIL);
    expect(used(MESAS)).toEqual([]);
    expect(others(JAIL)).toEqual([]);

    // Ice Ring isn't shuffled.
    sphere.entranceConnections = {};
    setSeed({ randomize_cave_entrances: "Disabled" });
    record(ROSES, JAIL);
    expect(used(MESAS)).toEqual([]);

    // Caves are among themselves, so it's between two of them.
    sphere.entranceConnections = {};
    setSeed({ mix_caves: false });
    record(ROSES, JAIL);
    record("Needle Rock Isle -> Needle Rock Cave", "Horseshoe Island Past Tentacles -> Horseshoe Cave");
    expect(used(MESAS)).toEqual([]);
    expect(used(ICE_RING_OUT)).toEqual(["Horseshoe Island Past Tentacles -> Horseshoe Cave"]);
  });
});

describe("from the exit's side", () => {
  it("offers a second entrance only where one is recorded", () => {
    expect(others(HEADSTONE)).toEqual([]);
    record(ICE_RING_OUT, HEADSTONE);
    record(BOMB_SHOP, JAIL);
    expect(others(HEADSTONE)).toContain(ROSES);
    expect(others(HEADSTONE)).not.toContain(BOMB_SHOP);
    expect(others(HEADSTONE)).not.toContain(ICE_RING_OUT);
  });

  it("changes and forgets one of the two, and leaves the other", () => {
    record(ICE_RING_OUT, HEADSTONE);
    record(ROSES, HEADSTONE);
    const exit = entrance(HEADSTONE);
    const sources = entrances.getSourceEntrances(exit, entrance(ROSES)).map(({ name }) => name);
    expect(sources).toContain(ROSES);
    expect(sources).not.toContain(ICE_RING_OUT);

    recordPathToExit(exit, entrance(MESAS), entrance(ROSES));
    expect(sphere.entranceConnections).toEqual({ [ICE_RING_OUT]: HEADSTONE, [MESAS]: HEADSTONE });
    forgetPathToExit(exit, entrance(ICE_RING_OUT));
    expect(sphere.entranceConnections).toEqual({ [MESAS]: HEADSTONE });
  });
});

describe("both ways to the exit", () => {
  const JAIL_OUT = "Windfall Jail -> Windfall Island";

  it("are crossed out when it leads nowhere useful", () => {
    record(ICE_RING_OUT, JAIL);
    record(ROSES, JAIL);
    setPathUseless(entrance(JAIL_OUT), true);
    expect([...sphere.uselessEntrances].sort()).toEqual([ICE_RING_OUT, JAIL_OUT, ROSES].sort());
    setPathUseless(entrance(JAIL_OUT), false);
    expect(sphere.uselessEntrances).toEqual([]);
  });

  it("are in Show path", () => {
    record(ICE_RING_OUT, JAIL);
    record(ROSES, JAIL);
    record(JAIL_OUT, HEADSTONE);
    expect(getPathChoices().filter(({ exit }) => exit?.name === JAIL).map(({ entrance }) => entrance?.name).sort()).toEqual(
      [ICE_RING_OUT, ROSES].sort()
    );
    const step = getPathChain({ side: "entrance", name: JAIL_OUT })!.steps.find((link) => link.entrance?.name === JAIL_OUT)!;
    expect(step.otherWaysHere.map(getPathLabel)).toEqual(["Ice Ring Interior Exit -> Windfall Jail"]);
  });
});
