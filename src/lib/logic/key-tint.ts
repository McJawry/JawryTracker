// The colors each dungeon's keys are drawn in, and the blending that puts them
// on the plain key art. See state/key-icons.svelte.ts for where it is applied.
import type { KeyIconColorBlindness } from "$lib/constants";

export type Rgb = [red: number, green: number, blue: number];
export type KeyKind = "Small Key" | "Boss Key";

/** Photoshop's "Color" blend: the tint's color, with the art's own light and shadow. */
interface ColorTint {
  color: Rgb;
}

/**
 * The tint multiplied over a grey copy of the art, brightened by `gain` first.
 * Unlike a color blend, this lets one key be darker than another.
 */
interface MultiplyTint {
  color: Rgb;
  gain: Record<KeyKind, number>;
}

export type KeyTint = ColorTint | MultiplyTint;

const multiply = (color: Rgb, small: number, boss: number): MultiplyTint => ({
  color,
  gain: { "Small Key": small, "Boss Key": boss }
});

/**
 * Red for Dragon Roost Cavern, green for Forbidden Woods, cyan for Tower of the
 * Gods, blue for Earth Temple, yellow for Wind Temple.
 *
 * Each kind of color blindness has a set of its own: the same five colors, with
 * the ones that kind confuses told apart by how light or dark they are. That is
 * why those are multiplied - a color blend leaves all five equally bright.
 */
export const KEY_TINTS: Record<KeyIconColorBlindness, Record<string, KeyTint>> = {
  none: {
    "Dragon Roost Cavern": { color: [255, 70, 70] },
    "Forbidden Woods": { color: [70, 235, 80] },
    "Tower of the Gods": { color: [60, 235, 255] },
    "Earth Temple": { color: [70, 115, 255] },
    "Wind Temple": { color: [255, 232, 50] }
  },
  protanopia: {
    "Dragon Roost Cavern": multiply([170, 26, 50], 1.35, 1.21),
    "Forbidden Woods": multiply([31, 192, 15], 1.15, 1.04),
    "Tower of the Gods": multiply([74, 242, 255], 1.5, 1.3),
    "Earth Temple": multiply([35, 106, 245], 1.4, 1.24),
    "Wind Temple": multiply([255, 248, 58], 1.5, 1.3)
  },
  deuteranopia: {
    "Dragon Roost Cavern": multiply([255, 79, 77], 1.4, 1.24),
    "Forbidden Woods": multiply([6, 115, 22], 1.1, 1),
    "Tower of the Gods": multiply([106, 235, 255], 1.5, 1.3),
    "Earth Temple": multiply([27, 106, 244], 1.3, 1.16),
    "Wind Temple": multiply([255, 249, 68], 1.5, 1.3)
  },
  tritanopia: {
    "Dragon Roost Cavern": multiply([255, 70, 70], 1.2, 1.09),
    "Forbidden Woods": multiply([13, 197, 12], 1.15, 1.04),
    "Tower of the Gods": multiply([63, 255, 255], 1.5, 1.3),
    "Earth Temple": multiply([31, 44, 159], 1.1, 1),
    "Wind Temple": multiply([255, 212, 40], 1.5, 1.3)
  },
  achromatopsia: {
    "Dragon Roost Cavern": multiply([215, 48, 49], 1.15, 1.04),
    "Forbidden Woods": multiply([21, 179, 36], 1.3, 1.16),
    "Tower of the Gods": multiply([80, 222, 251], 1.35, 1.21),
    "Earth Temple": multiply([21, 33, 133], 1.4, 1.24),
    "Wind Temple": multiply([255, 251, 121], 1.5, 1.3)
  }
};

const luminosity = ([red, green, blue]: Rgb): number => 0.3 * red + 0.59 * green + 0.11 * blue;

/** The tint moved to the pixel's luminosity, and desaturated only as far as it takes to fit in range. */
export function blendColor(pixel: Rgb, tint: Rgb): Rgb {
  const light = luminosity(pixel);
  const tintLight = luminosity(tint);
  const strength = Math.min(
    1,
    light / (tintLight - Math.min(...tint)),
    (255 - light) / (Math.max(...tint) - tintLight)
  );
  return tint.map((channel) => light + (channel - tintLight) * strength) as Rgb;
}

/** The tint multiplied over the pixel's grey, which leans on its brightest channel so the boss key's gold stays light. */
export function blendMultiply(pixel: Rgb, tint: Rgb, gain: number): Rgb {
  const grey = Math.min(255, gain * (0.4 * luminosity(pixel) + 0.6 * Math.max(...pixel)));
  return tint.map((channel) => (grey * channel) / 255) as Rgb;
}

/** Tints RGBA pixel data in place, leaving its transparency alone. */
export function tintKeyPixels(pixels: Uint8ClampedArray, tint: KeyTint, kind: KeyKind): void {
  for (let at = 0; at < pixels.length; at += 4) {
    const pixel: Rgb = [pixels[at], pixels[at + 1], pixels[at + 2]];
    pixels.set("gain" in tint ? blendMultiply(pixel, tint.color, tint.gain[kind]) : blendColor(pixel, tint.color), at);
  }
}
