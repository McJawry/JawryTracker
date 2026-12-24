import { beforeEach, describe, expect, it, vi } from "vitest";

interface FakeHint {
  type: string;
  left: { name: string };
  areas?: string[];
  right: { name: string };
  needsReview: boolean;
  unsureSides?: string[];
}

const state = vi.hoisted(() => ({
  data: { sphereOptions: {} as Record<string, unknown>, requiredBosses: new Set<string>(), sectors: [] as string[] },
  hints: [] as unknown[],
  hintsRevision: { value: 0 },
  sphere: { highlightedSectors: [] as string[], unmarkedSectors: [] as string[] },
  saves: 0
}));

vi.mock("$lib/state/data.svelte", () => ({ data: state.data }));
vi.mock("$lib/state/hints.svelte", () => ({ hints: state.hints, hintsRevision: state.hintsRevision }));
vi.mock("$lib/state/sphere.svelte", () => ({ sphere: state.sphere, saveSphereState: () => (state.saves += 1) }));

const { getBossHints, getHintedSectors, getMarkedSectors, toggleSectorMark } = await import("./boss-markers");

const RACE = { progression_dungeons: "Race Mode", num_required_dungeons: 3 };

function path(left: string, right: string, extra: Partial<FakeHint> = {}): FakeHint {
  return { type: "path", left: { name: left }, right: { name: right }, needsReview: false, ...extra };
}

/** The notes, replaced whole the way setHints does it. */
function write(...next: FakeHint[]) {
  state.hints.splice(0, state.hints.length, ...next);
  state.hintsRevision.value += 1;
}

beforeEach(() => {
  state.data.sphereOptions = { ...RACE };
  state.data.requiredBosses = new Set();
  // As the map names them: two of them with a "Sector" the others don't have.
  state.data.sectors = [
    "Forsaken Fortress Sector",
    "Gale Isle",
    "Windfall Island",
    "Dragon Roost Island",
    "Tower of the Gods Sector",
    "Forest Haven",
    "Headstone Island"
  ];
  state.sphere.highlightedSectors = [];
  state.sphere.unmarkedSectors = [];
  write();
});

describe("the bosses the hints name", () => {
  const read = () => [getBossHints().named, getBossHints().waiting];

  it("are the required ones once there are enough, and wait for hints still to come until then", () => {
    state.data.sphereOptions = { ...RACE, path_hints: 3 };
    write(path("Windfall Island", "Gohma"), path("Outset Island", "Molgera"));
    expect(read()).toEqual([[], true]);
    write(path("Windfall Island", "Gohma"), path("Outset Island", "Molgera"), path("Mailbox", "Jalhalla"));
    expect(read()).toEqual([["Gohma", "Molgera", "Jalhalla"], false]);
  });

  it("wait for nothing once every hint is in, or when there were never enough to go round", () => {
    state.data.sphereOptions = { ...RACE, path_hints: 3 };
    write(path("Windfall Island", "Gohma"), path("Outset Island", "Gohma"), path("Mailbox", "Ganondorf"));
    expect(read()).toEqual([[], false]);
    state.data.sphereOptions = { ...RACE, path_hints: 2 };
    write(path("Windfall Island", "Gohma"));
    expect(read()).toEqual([[], false]);
  });

  it("come from the config when it lists them", () => {
    state.data.requiredBosses = new Set(["gohdan"]);
    write(path("Windfall Island", "Gohma"));
    expect(read()).toEqual([["Gohdan"], false]);
  });
});

describe("the markers the hints place", () => {
  it("are on every required boss's island once the path hints name them all", () => {
    write(path("Windfall Island", "Gohma"), path("Outset Island", "Molgera"), path("Mailbox", "Jalhalla"));
    expect(getMarkedSectors()).toEqual(["Gale Isle", "Dragon Roost Island", "Headstone Island"]);
  });

  it("find the fortress, the tower and Forest Haven", () => {
    write(path("Windfall Island", "Helmaroc King"), path("Outset Island", "Gohdan"), path("Mailbox", "Kalle Demos"));
    expect(getMarkedSectors()).toEqual(["Forsaken Fortress Sector", "Tower of the Gods Sector", "Forest Haven"]);
  });

  it("wait while two hints name the same boss", () => {
    write(path("Windfall Island", "Gohma"), path("Outset Island", "Gohma"), path("Mailbox", "Jalhalla"));
    expect(getMarkedSectors()).toEqual([]);
  });

  it("wait while one of the hints names Ganondorf", () => {
    write(path("Windfall Island", "Gohma"), path("Outset Island", "Ganondorf"), path("Mailbox", "Jalhalla"));
    expect(getMarkedSectors()).toEqual([]);
  });

  it("come with a fourth hint that names the missing boss", () => {
    write(
      path("Windfall Island", "Gohma"),
      path("Outset Island", "Ganondorf"),
      path("Mailbox", "Jalhalla"),
      path("Tingle Island", "Molgera")
    );
    expect(getMarkedSectors()).toEqual(["Gale Isle", "Dragon Roost Island", "Headstone Island"]);
  });

  it("count a dungeon a path hint points into, since race mode leaves path items out of the others", () => {
    write(path("Wind Temple", "Gohma"), path("Outset Island", "Gohma"), path("Mailbox", "Jalhalla"));
    expect(getMarkedSectors()).toEqual(["Gale Isle", "Dragon Roost Island", "Headstone Island"]);
  });

  it("go by the boss alone when only the area was a guess, and not by a guessed boss", () => {
    const sure = [path("Outset Island", "Molgera"), path("Mailbox", "Jalhalla")];
    write(...sure, path("Windfall Island", "Gohma", { needsReview: true, unsureSides: ["left"] }));
    expect(getMarkedSectors()).toHaveLength(3);
    write(...sure, path("Windfall Island", "Gohma", { needsReview: true, unsureSides: ["right"] }));
    expect(getMarkedSectors()).toEqual([]);
  });

  it("are left off when the hints name more bosses than the seed requires", () => {
    write(...["Gohma", "Molgera", "Jalhalla", "Gohdan"].map((boss) => path("Windfall Island", boss)));
    expect(getMarkedSectors()).toEqual([]);
  });

  it("are left off with dungeon or boss entrances shuffled, and outside race mode", () => {
    write(path("Windfall Island", "Gohma"), path("Outset Island", "Molgera"), path("Mailbox", "Jalhalla"));
    expect(getHintedSectors()).toHaveLength(3);
    state.data.sphereOptions = { ...RACE, randomize_dungeon_entrances: true };
    expect(getHintedSectors()).toEqual([]);
    state.data.sphereOptions = { ...RACE, randomize_boss_entrances: true };
    expect(getHintedSectors()).toEqual([]);
    state.data.sphereOptions = { ...RACE, progression_dungeons: "Standard" };
    expect(getHintedSectors()).toEqual([]);
    // The other pools don't move a boss.
    state.data.sphereOptions = { ...RACE, randomize_cave_entrances: "Caves", randomize_door_entrances: true };
    expect(getHintedSectors()).toHaveLength(3);
  });

  it("go when the hint that settled them does, leaving the player's own", () => {
    state.sphere.highlightedSectors = ["Gale Isle"];
    const hints = [path("Windfall Island", "Gohma"), path("Outset Island", "Molgera")];
    write(...hints, path("Mailbox", "Jalhalla"));
    expect(getMarkedSectors()).toEqual(["Gale Isle", "Dragon Roost Island", "Headstone Island"]);
    write(...hints);
    expect(getMarkedSectors()).toEqual(["Gale Isle"]);
  });
});

describe("marking by hand", () => {
  it("marks and unmarks a sector the hints say nothing about", () => {
    toggleSectorMark("Windfall Island");
    expect(state.sphere).toEqual({ highlightedSectors: ["Windfall Island"], unmarkedSectors: [] });
    toggleSectorMark("Windfall Island");
    expect(state.sphere).toEqual({ highlightedSectors: [], unmarkedSectors: [] });
  });

  it("takes off a marker the hints placed, for good, and puts it back", () => {
    const hints = [path("Windfall Island", "Gohma"), path("Outset Island", "Molgera"), path("Mailbox", "Jalhalla")];
    write(...hints);
    toggleSectorMark("Gale Isle");
    expect(getMarkedSectors()).toEqual(["Dragon Roost Island", "Headstone Island"]);
    write(...hints, path("Tingle Island", "Gohma"));
    expect(getMarkedSectors()).toEqual(["Dragon Roost Island", "Headstone Island"]);
    toggleSectorMark("Gale Isle");
    expect(getMarkedSectors()).toEqual(["Gale Isle", "Dragon Roost Island", "Headstone Island"]);
    expect(state.sphere).toEqual({ highlightedSectors: [], unmarkedSectors: [] });
  });

  it("takes off a sector marked both ways in one click", () => {
    state.sphere.highlightedSectors = ["Gale Isle"];
    write(path("Windfall Island", "Gohma"), path("Outset Island", "Molgera"), path("Mailbox", "Jalhalla"));
    toggleSectorMark("Gale Isle");
    expect(getMarkedSectors()).not.toContain("Gale Isle");
  });

  it("marks a sector whose taken-off marker the hints no longer ask for", () => {
    state.sphere.unmarkedSectors = ["Gale Isle"];
    toggleSectorMark("Gale Isle");
    expect(getMarkedSectors()).toEqual(["Gale Isle"]);
  });
});
