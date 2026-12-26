import { beforeEach, describe, expect, it, vi } from "vitest";
import entranceText from "../../../static/logic/entrance_shuffle_table.yaml?raw";
import locationText from "../../../static/logic/location_data.yaml?raw";
import macroText from "../../../static/logic/macros.yaml?raw";
import worldText from "../../../static/logic/world.yaml?raw";

/** Locations: Vanilla - the lists and counts as they are without entrance randomizer. */
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });

const { WWRSphereEngine } = await import("$lib/logic");
const { TRACKED_AREAS } = await import("$lib/gameData");
const { data } = await import("$lib/state/data.svelte");
const { settings } = await import("$lib/state/settings.svelte");
const { sphere } = await import("$lib/state/sphere.svelte");
const entrances = await import("./entrances");
const locations = await import("./locations");

const parsed = WWRSphereEngine.parseLogicData(worldText, macroText, locationText, entranceText);
const world = parsed.world!;
const names = (world.locations as unknown as Array<{ name: string }>).map(({ name }) => name);
const islands = Object.values(world.areas)
  .filter((area) => area.island && area.island === area.name)
  .map((area) => area.name.replace(/^Forsaken Fortress Sector$/, "Forsaken Fortress"));

function setSeed(shuffled: boolean) {
  data.sphereWorld = world as typeof data.sphereWorld;
  data.sectors = islands;
  data.locations = names;
  data.sphereOptions = {
    randomize_dungeon_entrances: shuffled,
    randomize_boss_entrances: shuffled,
    randomize_miniboss_entrances: shuffled,
    randomize_cave_entrances: shuffled ? "Caves and Fairies" : "Disabled",
    randomize_door_entrances: shuffled,
    randomize_misc_entrances: shuffled,
    mix_dungeons: shuffled,
    mix_bosses: shuffled,
    mix_minibosses: shuffled,
    mix_caves: shuffled,
    mix_doors: shuffled,
    mix_misc: shuffled,
    decouple_entrances: shuffled
  };
}

const cells = [
  ...islands.map((name) => ({ name, kind: "sector" as const })),
  ...TRACKED_AREAS.map(({ name }) => ({ name, kind: "area" as const }))
];
const listAll = () => Object.fromEntries(cells.map(({ name, kind }) => [`${kind} ${name}`, locations.getListedAreaLocations(name, kind)]));

function record(source: string, exit: string) {
  const byName = new Map(entrances.getShuffledEntrances().map((entrance) => [entrance.name, entrance]));
  entrances.connectEntrance(byName.get(source)!, byName.get(exit)!);
}

beforeEach(() => {
  sphere.entranceConnections = {};
  data.filteredLocationKeys = null;
  settings.vanillaLocationLists = false;
  setSeed(true);
});

describe("locations listed by their vanilla area", () => {
  it("are what every list has with no entrance shuffled", () => {
    setSeed(false);
    const unshuffled = listAll();
    expect(entrances.hasShuffledEntrances()).toBe(false);
    settings.vanillaLocationLists = true;
    expect(listAll()).toEqual(unshuffled);

    // The same in a seed that shuffles them all, with nothing found and with something.
    setSeed(true);
    expect(entrances.hasShuffledEntrances()).toBe(true);
    expect(listAll()).toEqual(unshuffled);
    record("Windfall Island -> Windfall Bomb Shop", "Horseshoe Island Past Tentacles -> Horseshoe Cave");
    expect(listAll()).toEqual(unshuffled);

    // Every location is somewhere, so none can be lost by switching.
    expect(new Set(Object.values(unshuffled).flat()).size).toBe(
      new Set(locations.getAvailableLocations()).size
    );
  });

  it("move to the area that leads to them only when listed by entrance", () => {
    record("Windfall Island -> Windfall Bomb Shop", "Horseshoe Island Past Tentacles -> Horseshoe Cave");
    const inCave = (listed: string[]) => listed.filter((name) => entrances.getLocationWorldArea(name) === "Horseshoe Cave");
    expect(inCave(names).length).toBeGreaterThan(0);
    expect(inCave(locations.getListedAreaLocations("Windfall Island", "sector"))).toEqual(inCave(names));
    expect(inCave(locations.getListedAreaLocations("Horseshoe Island", "sector"))).toEqual([]);

    settings.vanillaLocationLists = true;
    expect(inCave(locations.getListedAreaLocations("Windfall Island", "sector"))).toEqual([]);
    expect(inCave(locations.getListedAreaLocations("Horseshoe Island", "sector"))).toEqual(inCave(names));
  });

  it("are counted with a known total", () => {
    expect(locations.getAreaCount("Windfall Island", "sector").text).toMatch(/\/\?$/);
    settings.vanillaLocationLists = true;
    const total = locations.getListedAreaLocations("Windfall Island", "sector").length;
    expect(locations.getAreaCount("Windfall Island", "sector").text).toMatch(new RegExp(`/${total}$`));
  });

  it("read as a dash only where there are no entrances either", () => {
    // A seed that puts nothing on either island. Only Star Island has an entrance.
    data.filteredLocationKeys = new Set(
      names.filter((name) => !/^(Star Island|Cyclops Reef) - /.test(name)).map(WWRSphereEngine.normalize)
    );
    const count = (name: string) => locations.getAreaCount(name, "sector").text;
    expect([count("Star Island"), count("Cyclops Reef")]).toEqual(["0/?", "-"]);
    settings.vanillaLocationLists = true;
    expect([count("Star Island"), count("Cyclops Reef")]).toEqual(["0/0", "-"]);

    // Every entrance found, and nothing behind it.
    settings.vanillaLocationLists = false;
    entrances.getEntrancesForArea("Star Island").forEach(({ name }) => record(name, "Outset Rose's House -> Outset Island"));
    expect(count("Star Island")).toBe("0/0");

    // With no entrances shuffled there is nothing there at all.
    setSeed(false);
    expect([count("Star Island"), count("Cyclops Reef")]).toEqual(["-", "-"]);
  });

  it("change nothing about what a hint means by an area, or what a stream shows", () => {
    record("Windfall Island -> Windfall Bomb Shop", "Horseshoe Island Past Tentacles -> Horseshoe Cave");
    const read = () => ({
      hinted: cells.map(({ name }) => locations.getSphereHintAreaLocations(name)),
      stream: locations.getTrackedAreaCounts()
    });
    const before = read();
    settings.vanillaLocationLists = true;
    expect(read()).toEqual(before);
  });
});
