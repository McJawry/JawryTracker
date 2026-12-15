// Ported from dev/app/app.js (itemImage, bossImage, miscImage, getShardNumber,
// getNumberedItemBaseName, getItemNumberBadge).
import { IMAGE_ROOTS } from "$lib/constants";
import { DISPLAY_ITEM_ALIASES, DUNGEON_KEY_LOGIC, ITEM_IMAGE_ALIASES, NUMBERED_ITEM_GROUPS } from "$lib/gameData";
import { trackerAsset } from "$lib/logic/tracker-images";
import { settings } from "$lib/state/settings.svelte";
import type { HintSide } from "$lib/state/hints.svelte";

/**
 * Each dungeon's keys have art of their own, tinted so they can be told apart:
 * red for Dragon Roost Cavern, green for Forbidden Woods, cyan for Tower of the
 * Gods, blue for Earth Temple, yellow for Wind Temple. The tint is multiplied
 * over a grey copy of the plain key - over the big key's own gold, blue came
 * out black and cyan came out green.
 *
 * Each kind of color blindness has a set of its own under assets/images/keys:
 * the same five colors, with the ones that kind confuses told apart by how
 * light or dark they are.
 */
const DUNGEON_KEY_IMAGES = new Map(
  DUNGEON_KEY_LOGIC.flatMap(({ dungeon }): Array<[string, string]> => [
    [`${dungeon} Small Key`.toLowerCase(), `${dungeon} Small Key`],
    [`${dungeon} Boss Key`.toLowerCase(), `${dungeon} Boss Key`],
    // The logic's name for the same key.
    [`${dungeon} Big Key`.toLowerCase(), `${dungeon} Boss Key`]
  ])
);

/**
 * Maps and compasses have no file per dungeon under assets/images/items, so
 * their icon comes from the tracker asset set instead. Without this they
 * resolved to a 404 wherever one was shown by name: a hint card, the sphere
 * board, a map hint icon.
 */
function dungeonItemImage(name: string): string | null {
  const key = DUNGEON_KEY_IMAGES.get(String(name || "").toLowerCase());
  if (key) {
    const set = settings.keyIconColorBlindness;
    return `${set === "none" ? IMAGE_ROOTS.items : `${IMAGE_ROOTS.keys}${set}/`}${encodeURIComponent(key)}.png`;
  }
  const match = /^.+ (dungeon map|compass)$/i.exec(String(name || ""));
  return match ? trackerAsset(match[1].toLowerCase() === "compass" ? "compass_color" : "map_color") : null;
}

export function getShardNumber(name: string): string | null {
  const match = String(name || "").match(/^Triforce Shard\s+([1-8])$/);
  return match ? match[1] : null;
}

export function getNumberedItemBaseName(name: string): string | null {
  const normalizedName = String(name || "");
  const group = NUMBERED_ITEM_GROUPS.find((itemGroup) => {
    const escaped = itemGroup.baseName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`^${escaped}\\s+\\d+$`, "i").test(normalizedName);
  });
  return group ? group.baseName : null;
}

export function itemImage(name: string): string {
  const dungeonItem = dungeonItemImage(name);
  if (dungeonItem) return dungeonItem;
  const imageName = ITEM_IMAGE_ALIASES[name] || DISPLAY_ITEM_ALIASES[name] || getNumberedItemBaseName(name) || name;
  return `${IMAGE_ROOTS.items}${encodeURIComponent(imageName)}.png`;
}

/**
 * The icon for one side of a hint. An item's is looked up as it's drawn rather
 * than kept on the hint, so a key follows the key icon setting right away.
 */
export function hintSideImage(side: HintSide): string | null | undefined {
  return side.kind === "item" ? itemImage(side.name) : side.image;
}

export function bossImage(name: string): string {
  return `${IMAGE_ROOTS.bosses}${encodeURIComponent(name)}.png`;
}

export function miscImage(name: string): string {
  return `${IMAGE_ROOTS.misc}${encodeURIComponent(name)}.png`;
}

export interface ItemNumberBadge {
  className: string;
  number: string;
}

export function getItemNumberBadge(name: string): ItemNumberBadge | null {
  const shardNumber = getShardNumber(name);
  if (shardNumber) return { className: "shard-number", number: shardNumber };

  const chartMatch = String(name || "").match(/^(?:Treasure Chart|Triforce Chart)\s+(\d+)$/i);
  if (chartMatch) return { className: "chart-number", number: chartMatch[1] };

  return null;
}
