import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  data: { sphereOptions: {} as Record<string, unknown>, randomStartingItemCount: 0 },
  settings: { randoConfigText: "" }
}));

vi.mock("$lib/state/data.svelte", () => ({ data: state.data }));
vi.mock("$lib/state/settings.svelte", () => ({ settings: state.settings }));
vi.mock("$lib/state/hints.svelte", () => ({ hints: [], appendHintLine: () => {}, removeHintLine: () => {} }));

const { marksStartingItems, startsInMarkMode } = await import("./foolish-marks");

beforeEach(() => {
  state.settings.randoConfigText = "korl_hints: false";
  state.data.sphereOptions = { korl_hints: false };
  state.data.randomStartingItemCount = 0;
});

describe("startsInMarkMode", () => {
  it("stays off for a seed with neither random starting items nor KorL hints", () => {
    expect(startsInMarkMode()).toBe(false);
  });

  it("is on for KorL hints alone, with item clicks left as they are", () => {
    state.data.sphereOptions = { korl_hints: true };
    expect(startsInMarkMode()).toBe(true);
    expect(marksStartingItems()).toBe(false);
  });

  it("is on for random starting items alone", () => {
    state.data.randomStartingItemCount = 1;
    expect(startsInMarkMode()).toBe(true);
    expect(marksStartingItems()).toBe(true);
  });

  it("is on with no config synced", () => {
    state.settings.randoConfigText = "";
    state.data.sphereOptions = {};
    expect(startsInMarkMode()).toBe(true);
  });
});
