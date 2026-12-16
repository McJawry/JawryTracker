import { describe, expect, it } from "vitest";
import { WWRSphereEngine } from "$lib/logic";

/**
 * Spheres of the locations only a dropped item opens.
 *
 * Once Ganondorf can be reached, the playthrough drops every item it can be
 * won without. Dropping the early of two Bottles makes everything behind a
 * Bottle wait for the later one. The Delivery Bag's chest moves with it, and
 * the letter that needs the Delivery Bag has to stay behind it.
 */
const RULES: Record<string, string> = {
  "Early Chest": "Nothing",
  "Hook Chest": "Nothing",
  "Late Chest": "Hookshot",
  "Bottle Chest": "Empty_Bottle",
  "Bag Chest": "Grappling_Hook",
  "Letter": "Delivery_Bag",
  "Ganon's Tower - Defeat Ganondorf": "Grappling_Hook"
};

const PLACEMENTS = [
  { id: "early-bottle", item: "Empty Bottle", location: "Early Chest" },
  { id: "hookshot", item: "Hookshot", location: "Hook Chest" },
  { id: "late-bottle", item: "Empty Bottle", location: "Late Chest" },
  { id: "grapple", item: "Grappling Hook", location: "Bottle Chest" },
  { id: "bag", item: "Delivery Bag", location: "Bag Chest" },
  { id: "letter-item", item: "Cabana Deed", location: "Letter" }
];

function calculate() {
  const normalize = WWRSphereEngine.normalize;
  return WWRSphereEngine.calculate({
    locations: Object.keys(RULES),
    rules: Object.fromEntries(Object.entries(RULES).map(([location, need]) => [normalize(location), need])),
    macros: {},
    placements: PLACEMENTS,
    startingGear: [],
    options: {}
  } as unknown as Parameters<typeof WWRSphereEngine.calculate>[0]);
}

describe("locations only a dropped item opens", () => {
  it("drops the early copy, which moves what is behind it a sphere later", () => {
    const result = calculate();
    expect(result.prunedPlacementIds).toEqual(expect.arrayContaining(["early-bottle", "bag"]));
    expect(result.placementSpheres).toMatchObject({ "early-bottle": 0, "late-bottle": 1, grapple: 2, bag: 3 });
  });

  it("puts them a sphere after the item they need, as its card shows it", () => {
    const result = calculate();
    expect(result.locationSpheres["letter"]).toBe(4);
    expect(result.sphereLocations[4]).toEqual(["Letter"]);
  });

  it("gives them what they depend on, and the item there its sphere", () => {
    const result = calculate();
    expect(result.dependencies["letter"]).toEqual(["bag"]);
    expect(result.placementSpheres["letter-item"]).toBe(4);
  });
});
