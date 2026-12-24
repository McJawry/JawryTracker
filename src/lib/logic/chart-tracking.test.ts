import { beforeEach, describe, expect, it, vi } from "vitest";
import locationText from "../../../static/logic/location_data.yaml?raw";
import macroText from "../../../static/logic/macros.yaml?raw";
import worldText from "../../../static/logic/world.yaml?raw";

/**
 * Charts in a seed that shuffles which island each one leads to: recording an
 * island keeps to one chart per island and to charts that are held, and the
 * sunken treasure there opens for the logic only once its chart is known.
 * Until then its requirement names the missing chart, as the randomizer's own
 * tracker does - not an entrance, which a sunken treasure never sits behind.
 *
 * Run against the real logic files, so an island whose rule stopped matching
 * its chart macro would show up here.
 */
const stored = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => stored.set(key, value),
  removeItem: (key: string) => stored.delete(key)
});

const { WWRSphereEngine } = await import("$lib/logic");
const { checked } = await import("$lib/state/checked.svelte");
const { data } = await import("$lib/state/data.svelte");
const { loadSphereState, sphere } = await import("$lib/state/sphere.svelte");
const { IMPLICIT_STARTING_GEAR } = await import("$lib/gameData");
const charts = await import("./chart-tracking");

const parsed = WWRSphereEngine.parseLogicData(worldText, macroText, locationText);
// Location by location, as sphere-logic-loading.ts keeps them.
const rules = Object.fromEntries(parsed.locations.map((entry) => [WWRSphereEngine.normalize(entry.name), entry.need]));
const locationAreas = Object.fromEntries(
  parsed.locations.map((entry) => [WWRSphereEngine.normalize(entry.name), WWRSphereEngine.normalize(entry.area ?? "")])
);
const PAWPRINT = "pawprint isle sunken treasure";

function setSeed(randomized: boolean) {
  data.sphereWorld = parsed.world as typeof data.sphereWorld;
  data.sphereOptions = { randomize_charts: randomized, progression_treasure_charts: true, progression_triforce_charts: false };
}

beforeEach(() => {
  Object.keys(checked).forEach((key) => delete checked[key]);
  sphere.chartMappings = {};
  sphere.placements = [];
  setSeed(true);
});

describe("recording a chart's island", () => {
  it("marks the chart as held, and survives a reload", () => {
    charts.assignChartToSector("Treasure Chart 7", "Pawprint Isle");
    expect(charts.isChartAcquired("Treasure Chart 7")).toBe(true);
    expect(charts.getSectorForChart("Treasure Chart 7")).toBe("Pawprint Isle");
    expect(charts.getChartForSector("Pawprint Isle")).toBe("Treasure Chart 7");
    expect(loadSphereState().chartMappings).toEqual({ "Treasure Chart 7": "Pawprint Isle" });
  });

  it("keeps one chart to an island and one island to a chart", () => {
    charts.assignChartToSector("Treasure Chart 7", "Pawprint Isle");
    charts.assignChartToSector("Treasure Chart 7", "Gale Isle");
    expect(sphere.chartMappings).toEqual({ "Treasure Chart 7": "Gale Isle" });
    charts.assignChartToSector("Treasure Chart 9", "Gale Isle");
    expect(sphere.chartMappings).toEqual({ "Treasure Chart 9": "Gale Isle" });
    // The one that gave the island up was still found.
    expect(charts.isChartAcquired("Treasure Chart 7")).toBe(true);
  });

  it("goes with the chart when it is given up, but can be taken back alone", () => {
    charts.assignChartToSector("Treasure Chart 7", "Pawprint Isle");
    charts.clearChartAssignment("Treasure Chart 7");
    expect(sphere.chartMappings).toEqual({});
    expect(charts.isChartAcquired("Treasure Chart 7")).toBe(true);

    charts.assignChartToSector("Treasure Chart 7", "Pawprint Isle");
    charts.setChartAcquired("Treasure Chart 7", false);
    expect(sphere.chartMappings).toEqual({});
  });

  it("finds the islands the map and the logic name differently", () => {
    charts.assignChartToSector("Treasure Chart 7", "Forsaken Fortress");
    expect(charts.getChartForSector("Forsaken Fortress Sector")).toBe("Treasure Chart 7");
    expect(charts.getLogicChartMappings()).toEqual({ "Treasure Chart 7": "forsaken fortress sector" });
    expect(charts.getIslandName(1)).toBe("Forsaken Fortress Sector");
  });

  it("counts for nothing in a seed that leaves the charts alone", () => {
    charts.assignChartToSector("Treasure Chart 7", "Pawprint Isle");
    setSeed(false);
    expect(charts.areChartsRandomized()).toBe(false);
    expect(charts.getLogicChartMappings()).toEqual({});
    expect(charts.getChartMappingsKey()).toBe("");
  });

  it("isn't asked for when no chart can hold anything", () => {
    data.sphereOptions = { randomize_charts: true, progression_treasure_charts: false, progression_triforce_charts: false };
    expect(charts.areChartsRandomized()).toBe(false);
  });
});

describe("a sunken treasure with the charts shuffled", () => {
  const input = () => ({
    rules,
    macros: parsed.macros,
    world: { ...parsed.world, locationAreas },
    options: data.sphereOptions,
    entranceMappings: {},
    entranceConnections: {},
    chartMappings: charts.getLogicChartMappings(),
    startingIsland: ""
  });
  const requirements = () => WWRSphereEngine.flattenRequirements(input() as never) as Record<string, unknown>;
  const reachable = (items: string[]) =>
    WWRSphereEngine.getReachableLocations({
      ...input(),
      locations: ["Pawprint Isle - Sunken Treasure"],
      placements: [],
      // What every seed starts with, or there is no sailing anywhere.
      items: [...IMPLICIT_STARTING_GEAR, ...items]
    } as never).length > 0;

  it("asks for the island's chart while that is unknown, on all 49 islands", () => {
    const text = JSON.stringify(requirements()[PAWPRINT]);
    expect(text).toContain("Grappling_Hook");
    expect(text).toContain("Chart_For_Island_12");
    const sunken = Object.entries(requirements()).filter(([location]) => location.endsWith("sunken treasure"));
    expect(sunken).toHaveLength(49);
    sunken.forEach(([, requirement]) => {
      expect(JSON.stringify(requirement)).toMatch(/Chart_For_Island_\d+/);
      expect(JSON.stringify(requirement)).not.toContain("impossible");
    });
  });

  it("opens with the chart recorded there, and no other", () => {
    expect(reachable(["Grappling Hook", "Treasure Chart 7", "Treasure Chart 30"])).toBe(false);
    charts.assignChartToSector("Treasure Chart 7", "Pawprint Isle");
    expect(JSON.stringify(requirements()[PAWPRINT])).toContain("Treasure_Chart_7");
    expect(reachable(["Grappling Hook", "Treasure Chart 7"])).toBe(true);
    // Its chart in a seed that doesn't shuffle them.
    expect(reachable(["Grappling Hook", "Treasure Chart 30"])).toBe(false);
    expect(reachable(["Treasure Chart 7"])).toBe(false);
  });

  it("keeps its usual chart in a seed that leaves them alone", () => {
    setSeed(false);
    expect(JSON.stringify(requirements()[PAWPRINT])).toContain("Treasure_Chart_30");
    expect(reachable(["Grappling Hook", "Treasure Chart 30"])).toBe(true);
  });
});
