import { describe, expect, it } from "vitest";
import { KEY_ICON_COLOR_BLINDNESS_LABELS } from "$lib/constants";
import { DUNGEON_KEY_LOGIC } from "$lib/gameData";
import { blendColor, blendMultiply, KEY_TINTS, tintKeyPixels, type Rgb } from "./key-tint";

const light = ([red, green, blue]: Rgb): number => 0.3 * red + 0.59 * green + 0.11 * blue;

describe("key tints", () => {
  it("has a tint for every dungeon's keys in every set", () => {
    const dungeons = DUNGEON_KEY_LOGIC.map(({ dungeon }) => dungeon).sort();
    expect(Object.keys(KEY_TINTS).sort()).toEqual(Object.keys(KEY_ICON_COLOR_BLINDNESS_LABELS).sort());
    for (const tints of Object.values(KEY_TINTS)) expect(Object.keys(tints).sort()).toEqual(dungeons);
  });

  it("keeps the art's light and shadow in a color blend, whatever the tint", () => {
    const art: Rgb[] = [[0, 0, 0], [60, 40, 10], [169, 128, 73], [250, 240, 200], [255, 255, 255]];
    for (const { color } of Object.values(KEY_TINTS.none)) {
      for (const pixel of art) {
        const tinted = blendColor(pixel, color);
        expect(light(tinted)).toBeCloseTo(light(pixel), 6);
        for (const channel of tinted) {
          expect(channel).toBeGreaterThanOrEqual(-1e-6);
          expect(channel).toBeLessThanOrEqual(255 + 1e-6);
        }
      }
    }
  });

  it("ignores the art's own color in a color blend", () => {
    const grey = light([169, 128, 73]);
    const overGold = blendColor([169, 128, 73], [70, 115, 255]);
    blendColor([grey, grey, grey], [70, 115, 255]).forEach((channel, at) => expect(channel).toBeCloseTo(overGold[at], 6));
  });

  it("never multiplies past the tint itself", () => {
    expect(blendMultiply([255, 255, 255], [170, 26, 50], 1.35)).toEqual([170, 26, 50]);
    expect(blendMultiply([0, 0, 0], [170, 26, 50], 1.35)).toEqual([0, 0, 0]);
  });

  it("leaves transparency alone", () => {
    const pixels = new Uint8ClampedArray([200, 150, 60, 0, 200, 150, 60, 128]);
    tintKeyPixels(pixels, KEY_TINTS.none["Earth Temple"], "Boss Key");
    expect([pixels[3], pixels[7]]).toEqual([0, 128]);
    expect(pixels[6]).toBeGreaterThan(pixels[4]);
  });
});
