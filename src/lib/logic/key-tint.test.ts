import { describe, expect, it } from "vitest";
import { KEY_ICON_COLOR_BLINDNESS_LABELS, type KeyIconColorBlindness } from "$lib/constants";
import { DUNGEON_KEY_LOGIC } from "$lib/gameData";
import { blendColor, getKeyTint, KEY_COLORS, KEY_LIGHT, tintKeyPixels, type Rgb } from "./key-tint";

const level = ([red, green, blue]: Rgb): number => 0.3 * red + 0.59 * green + 0.11 * blue;
const dungeons = DUNGEON_KEY_LOGIC.map(({ dungeon }) => dungeon);
const sets = Object.keys(KEY_ICON_COLOR_BLINDNESS_LABELS) as KeyIconColorBlindness[];

describe("key tints", () => {
  it("has a color and a lightness for every dungeon's keys in every set", () => {
    expect(Object.keys(KEY_COLORS).sort()).toEqual([...dungeons].sort());
    expect(Object.keys(KEY_LIGHT).sort()).toEqual([...sets].sort());
    for (const light of Object.values(KEY_LIGHT)) expect(Object.keys(light).sort()).toEqual([...dungeons].sort());
  });

  it("keeps the art's light and shadow, darkened or brightened as the set says", () => {
    const art: Rgb[] = [[0, 0, 0], [60, 40, 10], [169, 128, 73], [250, 240, 200], [255, 255, 255]];
    for (const set of sets) {
      for (const dungeon of dungeons) {
        const tint = getKeyTint(dungeon, set)!;
        for (const pixel of art) {
          const tinted = blendColor(pixel, tint);
          expect(level(tinted)).toBeCloseTo(Math.min(255, level(pixel) * tint.light), 6);
          for (const channel of tinted) {
            expect(channel).toBeGreaterThanOrEqual(-1e-6);
            expect(channel).toBeLessThanOrEqual(255 + 1e-6);
          }
        }
      }
    }
  });

  it("ignores the art's own color", () => {
    const tint = getKeyTint("Earth Temple", "none")!;
    const grey = level([169, 128, 73]);
    const overGold = blendColor([169, 128, 73], tint);
    blendColor([grey, grey, grey], tint).forEach((channel, at) => expect(channel).toBeCloseTo(overGold[at], 6));
  });

  // With no color to go by, brightness is all that tells the keys apart.
  it("gives every key a brightness of its own for achromatopsia", () => {
    const light = Object.values(KEY_LIGHT.achromatopsia).sort((a, b) => a - b);
    for (let at = 1; at < light.length; at++) expect(light[at] - light[at - 1]).toBeGreaterThanOrEqual(0.15 - 1e-9);
  });

  it("falls back to the ordinary colors for a set it doesn't know", () => {
    expect(getKeyTint("Wind Temple", "gone" as KeyIconColorBlindness)).toEqual(getKeyTint("Wind Temple", "none"));
    expect(getKeyTint("Forsaken Fortress", "none")).toBeNull();
  });

  it("leaves transparency alone", () => {
    const pixels = new Uint8ClampedArray([200, 150, 60, 0, 200, 150, 60, 128]);
    tintKeyPixels(pixels, getKeyTint("Earth Temple", "none")!);
    expect([pixels[3], pixels[7]]).toEqual([0, 128]);
    expect(pixels[6]).toBeGreaterThan(pixels[4]);
  });
});
