import { beforeEach, describe, expect, it, vi } from "vitest";

/** What a color preset remembers, and what loading an older or built-in one leaves alone. */
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });

const { settings } = await import("$lib/state/settings.svelte");
const { DEFAULT_SETTINGS } = await import("$lib/constants");
const { applyColorScheme, BUILT_IN_COLOR_PRESETS, currentColorScheme } = await import("./color-presets");

beforeEach(() => {
  settings.pageBackground = DEFAULT_SETTINGS.pageBackground;
  settings.sectorCrossOpacity = 45;
});

describe("the cross opacity in a color preset", () => {
  it("is saved with the colors and comes back with them, hidden crosses included", () => {
    [0, 20, 100].forEach((opacity) => {
      settings.sectorCrossOpacity = opacity;
      settings.pageBackground = "#123456";
      const saved = JSON.parse(JSON.stringify(currentColorScheme()));
      settings.sectorCrossOpacity = 45;
      settings.pageBackground = "#ffffff";
      expect(applyColorScheme(saved)).toBe(true);
      expect([settings.sectorCrossOpacity, settings.pageBackground]).toEqual([opacity, "#123456"]);
    });
  });

  it("stays as it is for a preset saved without one, a built-in one, or a broken value", () => {
    settings.sectorCrossOpacity = 30;
    applyColorScheme({ pageBackground: "#123456" });
    BUILT_IN_COLOR_PRESETS.forEach(({ scheme }) => applyColorScheme(scheme));
    applyColorScheme({ sectorCrossOpacity: 900 });
    applyColorScheme({ sectorCrossOpacity: "60" as unknown as number });
    expect(settings.sectorCrossOpacity).toBe(30);
  });
});
