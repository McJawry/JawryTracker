import { describe, expect, it } from "vitest";
import { applyRaceEdits, countRaceEdits, diffRaceEdits, dropUpdatedEdits, findRaceEdits, type RaceRunStores } from "./race-edits";
import type { DescribeNoteLine } from "./race-merge";

// Hints by the words they're about, the way the hint parser keys them: the
// same hint with or without its requirement tag is one hint.
const describeLine: DescribeNoteLine = (line) => {
  const text = line.trim();
  return { text, key: text.toLowerCase().replace(/ \(.*\)/, ""), tagged: text.includes("(") };
};

function run(parts: Partial<{ notes: string; checked: object; items: object; sphere: object; dungeonItems: object }> = {}): RaceRunStores {
  return {
    notes: parts.notes ?? "",
    checked: JSON.stringify(parts.checked ?? {}),
    items: JSON.stringify(parts.items ?? {}),
    sphere: JSON.stringify(parts.sphere ?? {}),
    dungeonItems: JSON.stringify(parts.dungeonItems ?? {})
  };
}

const merged = run({
  notes: "hookshot at windfall\n\ndri to gohma",
  checked: { "sphere-location-checked:a": true, "sphere-location-checked:b": true },
  items: { Hookshot: 1, "Progressive Sword": 2 },
  sphere: {
    placements: [{ id: "sphere-placement-1-1", item: "Hookshot", location: "Windfall Island - Jail" }],
    entranceMappings: { "Dragon Roost Cavern": "Dragon Roost Island" },
    highlightedSectors: ["Gale Isle"]
  },
  dungeonItems: { "Tower of the Gods": { smallKeys: 1, bigKey: false, map: false, compass: false } }
});

describe("a race host's edits", () => {
  it("are what the host's tracker shows differently from the combined run, field by field", () => {
    const shown = run({
      notes: "hookshot at windfall\n\ndri to gohma\nbow at outset",
      checked: { "sphere-location-checked:a": true },
      items: { Hookshot: 1, "Progressive Sword": 3, Bait: 1 },
      sphere: {
        placements: [{ id: "sphere-placement-9-9", item: "Bow", location: "Windfall Island - Jail" }],
        entranceMappings: { "Dragon Roost Cavern": "Dragon Roost Island" },
        highlightedSectors: ["Gale Isle", "Forest Haven"]
      },
      dungeonItems: { "Tower of the Gods": { smallKeys: 2, bigKey: false, map: false, compass: false } }
    });
    const edits = findRaceEdits(shown, merged, describeLine);
    expect(edits).toEqual({
      notes: { "bow at outset": JSON.stringify(["bow at outset"]) },
      checked: { "sphere-location-checked:b": null },
      items: { "Progressive Sword": "3", Bait: "1" },
      sphere: {
        "placement|windfall island - jail": JSON.stringify({ item: "Bow", location: "Windfall Island - Jail" }),
        "sector|forest haven": "Forest Haven"
      },
      dungeonItems: { "Tower of the Gods|smallKeys": "2" }
    });
    expect(countRaceEdits(edits)).toBe(7);
    // Put back on the combined run, they give the host's tracker again.
    expect(findRaceEdits(applyRaceEdits(merged, edits, describeLine), merged, describeLine)).toEqual(edits);
  });

  it("keep a corrected hint where it was written, and a removed one out", () => {
    const edits = findRaceEdits({ ...merged, notes: "hookshot (sword) at windfall\n\n" }, merged, describeLine);
    expect(applyRaceEdits(merged, edits, describeLine).notes).toBe("hookshot (sword) at windfall\n");
  });

  it("keep an entrance the host marked useless, and one they brought back", () => {
    const door = "Outset Island -> Outset Rose's House";
    const before = run({ sphere: { uselessEntrances: ["Windfall Island -> Windfall Jail"] } });
    const shown = run({ sphere: { uselessEntrances: [door] } });
    const edits = findRaceEdits(shown, before, describeLine);
    expect(edits).toEqual({
      sphere: { "useless|outset island -> outset rose's house": door, "useless|windfall island -> windfall jail": null }
    });
    expect(JSON.parse(applyRaceEdits(before, edits, describeLine).sphere).uselessEntrances).toEqual([door]);
  });

  it("keep a marker of the hints' that the host took off, until it's put back", () => {
    const shown = { ...merged, sphere: JSON.stringify({ ...JSON.parse(merged.sphere), unmarkedSectors: ["Forest Haven"] }) };
    const edits = findRaceEdits(shown, merged, describeLine);
    expect(edits).toEqual({ sphere: { "unmarked|forest haven": "Forest Haven" } });
    expect(JSON.parse(applyRaceEdits(merged, edits, describeLine).sphere).unmarkedSectors).toEqual(["Forest Haven"]);
    expect(findRaceEdits(merged, shown, describeLine)).toEqual({ sphere: { "unmarked|forest haven": null } });
  });

  it("give way to a runner's tracker sending something new for the same field, and only that", () => {
    const edits = {
      items: { "Progressive Sword": "3", Bait: "1" },
      notes: { "bow at outset": JSON.stringify(["bow at outset"]) }
    };
    const before = { 1: { items: JSON.stringify({ "Progressive Sword": 2 }), notes: "dri to gohma" } };
    // Runner 1 found their third sword stage, and rewrote a hint the host never touched.
    const after = { 1: { items: JSON.stringify({ "Progressive Sword": 3 }), notes: "dri to gohma (dungeon)" } };
    expect(dropUpdatedEdits(edits, before, after, describeLine)).toEqual({
      items: { Bait: "1" },
      notes: { "bow at outset": JSON.stringify(["bow at outset"]) }
    });
    // Sending the same run again changes nothing.
    expect(dropUpdatedEdits(edits, before, before, describeLine)).toEqual(edits);
    // Nor does a run first seen now: a tracker joining late can't tell what changed.
    expect(dropUpdatedEdits(edits, {}, after, describeLine)).toEqual(edits);
  });

  it("tell the room only what changed, a correction to nothing told apart from no correction", () => {
    const before = { items: { Hookshot: null, Bow: "2" }, checked: { a: "true" } };
    const after = { items: { Hookshot: null, Bow: "3" }, notes: { k: JSON.stringify(["k"]) } };
    expect(diffRaceEdits(before, after)).toEqual({
      set: { items: { Bow: "3" }, notes: { k: JSON.stringify(["k"]) } },
      clear: { checked: ["a"] }
    });
    expect(diffRaceEdits(after, after)).toEqual({ set: {}, clear: {} });
  });

  it("put a placement back on the location it names, keeping the runners' own placement's id", () => {
    const edits = { sphere: { "placement|windfall island - jail": JSON.stringify({ item: "Bow", location: "Windfall Island - Jail" }) } };
    const sphere = JSON.parse(applyRaceEdits(merged, edits, describeLine).sphere);
    expect(sphere.placements).toEqual([{ id: "sphere-placement-1-1", item: "Bow", location: "Windfall Island - Jail" }]);
  });

  it("move a chart to another island, off which any other chart goes", () => {
    const before = run({ sphere: { chartMappings: { "Treasure Chart 7": "Pawprint Isle", "Treasure Chart 9": "Gale Isle" } } });
    const shown = run({ sphere: { chartMappings: { "Treasure Chart 7": "Gale Isle" } } });
    const edits = findRaceEdits(shown, before, describeLine);
    expect(edits).toEqual({ sphere: { "chart|Treasure Chart 7": "Gale Isle", "chart|Treasure Chart 9": null } });
    expect(JSON.parse(applyRaceEdits(before, edits, describeLine).sphere).chartMappings).toEqual({ "Treasure Chart 7": "Gale Isle" });
    // Settling a conflict only names the one chart.
    const settled = applyRaceEdits(before, { sphere: { "chart|Treasure Chart 7": "Gale Isle" } }, describeLine);
    expect(JSON.parse(settled.sphere).chartMappings).toEqual({ "Treasure Chart 7": "Gale Isle" });
    // And two charts the wrong way round come out swapped.
    const swapped = run({ sphere: { chartMappings: { "Treasure Chart 7": "Gale Isle", "Treasure Chart 9": "Pawprint Isle" } } });
    const swap = applyRaceEdits(before, findRaceEdits(swapped, before, describeLine), describeLine);
    expect(JSON.parse(swap.sphere).chartMappings).toEqual({ "Treasure Chart 7": "Gale Isle", "Treasure Chart 9": "Pawprint Isle" });
  });
});
