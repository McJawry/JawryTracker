// The colors each dungeon's keys are drawn in, and the blending that puts them
// on the plain key art. See state/key-icons.svelte.ts for where it is applied.
import type { KeyIconColorBlindness } from "$lib/constants";

export type Rgb = [red: number, green: number, blue: number];
export type KeyKind = "Small Key" | "Boss Key";

export interface KeyTint {
  color: Rgb;
  /** How bright the key is next to the plain art: 1 as it is, below that darker. */
  light: number;
}

export const KEY_COLORS: Record<string, Rgb> = {
  "Dragon Roost Cavern": [255, 70, 70],
  "Forbidden Woods": [70, 235, 80],
  "Tower of the Gods": [60, 235, 255],
  "Earth Temple": [70, 115, 255],
  "Wind Temple": [255, 232, 50]
};

/**
 * Each kind of color blindness has a set of its own: the same five colors, with
 * the ones that kind confuses told apart by how light or dark they are. Picked
 * by simulating each kind and keeping its closest two keys as far apart as they
 * go, so changing one number can bring it close to another key in that set.
 */
export const KEY_LIGHT: Record<KeyIconColorBlindness, Record<string, number>> = {
  none: {
    "Dragon Roost Cavern": 1,
    "Forbidden Woods": 1,
    "Tower of the Gods": 1,
    "Earth Temple": 1,
    "Wind Temple": 1
  },
  protanopia: {
    "Dragon Roost Cavern": 0.2,
    "Forbidden Woods": 0.45,
    "Tower of the Gods": 1.05,
    "Earth Temple": 0.75,
    "Wind Temple": 1.2
  },
  deuteranopia: {
    "Dragon Roost Cavern": 0.5,
    "Forbidden Woods": 0.2,
    "Tower of the Gods": 1,
    "Earth Temple": 0.75,
    "Wind Temple": 1.25
  },
  tritanopia: {
    "Dragon Roost Cavern": 0.8,
    "Forbidden Woods": 0.55,
    "Tower of the Gods": 1.1,
    "Earth Temple": 0.2,
    "Wind Temple": 1.05
  },
  achromatopsia: {
    "Dragon Roost Cavern": 0.35,
    "Forbidden Woods": 0.55,
    "Tower of the Gods": 0.85,
    "Earth Temple": 0.2,
    "Wind Temple": 1.3
  }
};

export function getKeyTint(dungeon: string, set: KeyIconColorBlindness): KeyTint | null {
  const color = KEY_COLORS[dungeon];
  return color ? { color, light: (KEY_LIGHT[set] ?? KEY_LIGHT.none)[dungeon] } : null;
}

const luminosity = ([red, green, blue]: Rgb): number => 0.3 * red + 0.59 * green + 0.11 * blue;

/**
 * Photoshop's "Color" blend: the tint's color, with the art's own light and
 * shadow. The tint is moved to the pixel's luminosity, and desaturated only as
 * far as it takes to fit in range.
 */
export function blendColor(pixel: Rgb, { color, light }: KeyTint): Rgb {
  const level = Math.min(255, luminosity(pixel) * light);
  const colorLevel = luminosity(color);
  const strength = Math.min(
    1,
    level / (colorLevel - Math.min(...color)),
    (255 - level) / (Math.max(...color) - colorLevel)
  );
  return color.map((channel) => level + (channel - colorLevel) * strength) as Rgb;
}

/** Tints RGBA pixel data in place, leaving its transparency alone. */
export function tintKeyPixels(pixels: Uint8ClampedArray, tint: KeyTint): void {
  for (let at = 0; at < pixels.length; at += 4) {
    pixels.set(blendColor([pixels[at], pixels[at + 1], pixels[at + 2]], tint), at);
  }
}
