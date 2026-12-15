// Dungeon key icons, tinted from the plain key art as they're asked for rather
// than kept as a file per dungeon. The tints are in logic/key-tint.ts.
//
// Tinted images rather than a CSS filter on the <img>: some cards already
// filter their icon (an optional item is greyed out, say), and this way
// everything that draws an item by its image address needs nothing extra.
import { IMAGE_ROOTS } from "$lib/constants";
import { KEY_TINTS, tintKeyPixels, type KeyKind } from "$lib/logic/key-tint";
import { settings } from "$lib/state/settings.svelte";

const plainKeyUrl = (kind: KeyKind): string => `${IMAGE_ROOTS.items}${encodeURIComponent(kind)}.png`;

/** The plain art's pixels, once loaded. Reactive, so icons drawn before then update. */
const plainArt: Partial<Record<KeyKind, ImageData>> = $state({});

const tintedUrls = new Map<string, string>();

async function loadPlainArt(kind: KeyKind): Promise<void> {
  const image = new Image();
  image.src = plainKeyUrl(kind);
  await image.decode();
  const context = createContext(image.naturalWidth, image.naturalHeight);
  context.drawImage(image, 0, 0);
  plainArt[kind] = context.getImageData(0, 0, image.naturalWidth, image.naturalHeight);
}

function createContext(width: number, height: number): CanvasRenderingContext2D {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext("2d")!;
}

// The sphere worker and the tests load this too, and have no images to draw.
if (typeof Image !== "undefined") {
  for (const kind of ["Small Key", "Boss Key"] as const) {
    loadPlainArt(kind).catch((error) => console.warn(`${kind} icons stay untinted:`, error));
  }
}

/** A dungeon's key in its own color, or the plain key until its art has loaded. */
export function dungeonKeyImage(dungeon: string, kind: KeyKind): string {
  const set = settings.keyIconColorBlindness;
  const tint = (KEY_TINTS[set] ?? KEY_TINTS.none)[dungeon];
  const art = plainArt[kind];
  if (!art || !tint) return plainKeyUrl(kind);

  const id = `${set}/${dungeon}/${kind}`;
  let url = tintedUrls.get(id);
  if (!url) {
    const pixels = new ImageData(new Uint8ClampedArray(art.data), art.width, art.height);
    tintKeyPixels(pixels.data, tint, kind);
    const context = createContext(art.width, art.height);
    context.putImageData(pixels, 0, 0);
    url = context.canvas.toDataURL();
    tintedUrls.set(id, url);
  }
  return url;
}
