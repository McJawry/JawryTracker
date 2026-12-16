// The stream display's own end of a race: follows one runner on the relay as
// a viewer and shows their run, loaded into this page's state. Or, for the
// solo browser source, this machine's tracker's own run, straight from the
// tracker (followSoloDisplay).
//
// This page runs in OBS, not in the tracker, so it has nothing of the run to
// start from. Which race to follow comes from the host's tracker, which
// serves it at /race.json (src-tauri/src/race_display.rs) for as long as it
// hosts one - the page keeps asking, so a new race is picked up without
// touching OBS. The host's tracker also says there how to show it - as the
// grid layout or not, counting the shards or not - and which bosses and
// dungeons the race is known to ask for, so a change there reaches OBS within
// a few seconds too.
// And the race's seed config, for a runner whose tracker never sent its own,
// and how long to hold the runner's updates back for, as far as their stream
// lags behind (race-delay.ts). `?room=` (and `?relay=`) in the address follow
// a room directly instead, shown the tracker's way and without a delay.
//
// The tracker can be closed and opened again with OBS still showing the page.
// Whatever the page asked for in between never came - images, the seed's logic -
// so it loads itself again once the tracker is back, which also gets it the
// display of a tracker that was updated. A page OBS can't load at all waits for
// the tracker too: see src-tauri/src/stream_worker.js.
//
// Nothing here is ever saved. Every source on a stream shares one browser
// profile, so a display that wrote its runner's run to storage would hand it
// to every other display there.
import { RACE_DISPLAY_ORIGIN } from "$lib/constants";
import { toSphereState, type RaceStore } from "$lib/logic/race-merge";
import type { RaceGridCell } from "$lib/logic/race-stream-grid";
import type { BossRequirement, DungeonRequirement } from "$lib/logic/dead-locations";
import { refreshSphereStartingGear } from "$lib/logic/sphere-logic-loading";
import { checked } from "$lib/state/checked.svelte";
import { sphere } from "$lib/state/sphere.svelte";
import { hintNotes, updateHintsFromNotes } from "$lib/state/hints.svelte";
import { itemTrackerState } from "$lib/state/item-tracker.svelte";
import { dungeonItemsState } from "$lib/state/dungeon-items.svelte";
import { settings } from "$lib/state/settings.svelte";
import { streamLook } from "$lib/state/stream-look.svelte";
import { restoreRandoSync } from "./rando-sync";
import { openRelayConnection, type RelayConnection } from "./relay-socket";
import { createRaceDelay } from "./race-delay";

const RACE_POLL_MS = 3000;
// Solo: how long to wait before asking again a tracker that didn't answer.
const SOLO_RETRY_MS = 2000;
/**
 * How long a request to the tracker gets. When the part of OBS's browser that
 * does its networking crashes, the requests under way never end, not even in
 * an error: without a limit, a source waited for such an answer forever. New
 * ones work again, so the request is just made anew, with the run left on
 * screen - a tracker that's closed refuses that one at once.
 */
const ANSWER_WITHIN_MS = 10000;
const isOverdue = (error: unknown) => error instanceof DOMException && error.name === "TimeoutError";

interface DisplayedRace {
  relay: string;
  room: string;
}

/** How the host wants the runner shown: as a grid, with what is known of the bosses. */
export interface RaceDisplayLayout {
  grid: { columns: number; rows: number; cells: RaceGridCell[] };
  bosses: Record<string, BossRequirement>;
}

/** How the page is to look: the grid layout, or null for the tracker's own item grid - with or without its backdrop. */
export interface StreamLook {
  layout: RaceDisplayLayout | null;
  transparent: boolean;
}

interface HostedRace extends DisplayedRace {
  grid?: RaceDisplayLayout["grid"];
  /** What the combined run knows of each boss, for the grid and for go mode. */
  bosses?: RaceDisplayLayout["bosses"];
  /** Count every runner's Triforce shards, whichever way their tracker shows them. */
  genericShards?: boolean;
  /** The tracker's item grid without its backdrop. */
  transparent?: boolean;
  /**
   * The race's seed config - the host's. A runner only ever tracked for by the
   * host or an admin, while their own tracker was offline, never sent one.
   */
  config?: string;
  /** Seconds, by slot: how long to hold each runner's updates back. */
  delays?: Record<string, number>;
  /** What the combined run knows of each dungeon, for the row of dungeons. */
  dungeons?: Record<string, DungeonRequirement>;
}

function replaceContents<T>(target: Record<string, T>, next: Record<string, T>) {
  Object.keys(target).forEach((key) => delete target[key]);
  Object.assign(target, next);
}

function parseRecord<T>(value: string): Record<string, T> {
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

let configQueue = Promise.resolve();
/** The config the page's logic is loaded with - null before it has any. */
let loadedConfig: string | null = null;

// The runner's own seed config, and the race's for when they've sent none.
let runnerConfig = "";
let raceConfig = "";

/**
 * Starting gear lights items on the grid, so the seed's config counts - and go
 * mode takes the logic, which a seed without a config has too.
 */
function applyConfig() {
  const value = runnerConfig.trim() ? runnerConfig : raceConfig;
  configQueue = configQueue.then(async () => {
    if (value === loadedConfig) return;
    settings.randoConfigText = value;
    try {
      await restoreRandoSync();
      loadedConfig = value;
    } catch {
      // The logic comes from the tracker, which is closed. Left to fail, the
      // queue would never take another config.
      settings.randoConfigText = loadedConfig ?? "";
    }
  });
}

// The runner's own way of showing the shards, and whether the host overrides it.
let runnerGenericShards = false;
let hostGenericShards = false;

function showGenericShards() {
  settings.genericTriforceShards = hostGenericShards || runnerGenericShards;
}

/** One store of the runner's run, into this page's state - never into storage. */
function applyStore(store: RaceStore, value: string) {
  switch (store) {
    case "notes":
      hintNotes.value = value;
      updateHintsFromNotes({ save: false });
      break;
    case "checked":
      replaceContents(checked, parseRecord<boolean>(value));
      break;
    case "items":
      replaceContents(itemTrackerState, parseRecord<number>(value));
      break;
    case "dungeonItems":
      replaceContents(dungeonItemsState, parseRecord(value));
      break;
    case "sphere":
      Object.assign(sphere, toSphereState(parseRecord(value)));
      refreshSphereStartingGear();
      break;
    case "config":
      runnerConfig = value;
      applyConfig();
      break;
    case "display": {
      const display = parseRecord<unknown>(value);
      runnerGenericShards = Boolean(display.genericTriforceShards);
      showGenericShards();
      // The tracker's own location counts and dungeon marks, as it shows
      // them - a tracker from before it sent them leaves the row to work
      // them out itself.
      const { areaCounts, dungeons, goMode } = display;
      streamLook.areaCounts = areaCounts && typeof areaCounts === "object" ? (areaCounts as typeof streamLook.areaCounts) : null;
      streamLook.dungeons = dungeons && typeof dungeons === "object" ? (dungeons as typeof streamLook.dungeons) : null;
      streamLook.goMode = typeof goMode === "boolean" ? goMode : null;
      break;
    }
  }
}

// Each store as an empty run has it. The config comes first, as it does when
// the tracker loads: the starting gear it grants is a floor under the items.
const EMPTY_STORES: Record<RaceStore, string> = {
  config: "",
  notes: "",
  checked: "{}",
  items: "{}",
  dungeonItems: "{}",
  sphere: "{}",
  display: "{}"
};
const STORES = Object.keys(EMPTY_STORES) as RaceStore[];

/** A runner's whole run, with what they haven't sent shown empty. */
function applyRun(stores: Record<string, string>) {
  STORES.forEach((store) => applyStore(store, typeof stores[store] === "string" ? stores[store] : EMPTY_STORES[store]));
}

/** The race the host's tracker has on, or null for none. Fails when there's no tracker to ask. */
async function readHostedRace(): Promise<HostedRace | null> {
  const response = await fetch(`${RACE_DISPLAY_ORIGIN}/race.json`, { cache: "no-store", signal: AbortSignal.timeout(ANSWER_WITHIN_MS) });
  const race = JSON.parse((await response.text()) || "null");
  return race?.relay && race.room ? race : null;
}

/** Keeps track of the tracker being there, to load the page again when it's back after being gone. */
function trackerWatch(): { answered: () => boolean; gone: () => void } {
  let seen = false;
  let lost = false;
  return {
    /** The tracker answered. True when the page is loading again for it, so there's nothing left to do here. */
    answered: () => {
      if (lost) window.location.reload();
      seen = true;
      return lost;
    },
    /** It didn't. Only a page that had heard from it has anything to put right. */
    gone: () => {
      lost = seen;
    }
  };
}

/** Calls `onLook` whenever the look changes - not again for the same one. */
function lookShower(onLook: (look: StreamLook) => void): (look: StreamLook) => void {
  let shown = JSON.stringify({ layout: null, transparent: false });
  return (look) => {
    const signature = JSON.stringify(look);
    if (signature === shown) return;
    shown = signature;
    onLook(look);
  };
}

/** What the solo browser source reads from /solo.json - see tauri/solo-display.svelte.ts. */
interface SoloRun extends Partial<RaceDisplayLayout> {
  stores: Record<string, string>;
  genericShards?: boolean;
  transparent?: boolean;
}

/**
 * Shows this machine's tracker's own run - the solo browser source - for as
 * long as the page is open. The tracker answers as soon as its run changes,
 * so this asks again as soon as it has an answer; a tracker that's closed, or
 * has the solo browser source turned off, shows nothing.
 */
export function followSoloDisplay(onLook: (look: StreamLook) => void): () => void {
  let stopped = false;
  /** The run shown, as the tracker numbers them - null to take whatever it has now. */
  let version: number | null = null;
  const shown: Partial<Record<RaceStore, string>> = {};
  const showLook = lookShower(onLook);
  const tracker = trackerWatch();

  // Only what changed is loaded again: the notes are read hint by hint.
  function show(run: SoloRun | null) {
    STORES.forEach((store) => {
      const value = typeof run?.stores?.[store] === "string" ? run.stores[store] : EMPTY_STORES[store];
      if (shown[store] === value) return;
      shown[store] = value;
      applyStore(store, value);
    });
    hostGenericShards = Boolean(run?.genericShards);
    showGenericShards();
    showLook({
      layout: run?.grid?.cells ? { grid: run.grid, bosses: run.bosses ?? {} } : null,
      transparent: Boolean(run?.transparent)
    });
  }

  async function follow() {
    while (!stopped) {
      try {
        const response = await fetch(`${RACE_DISPLAY_ORIGIN}/solo.json${version === null ? "" : `?after=${version}`}`, {
          cache: "no-store",
          signal: AbortSignal.timeout(ANSWER_WITHIN_MS)
        });
        const answer = await response.json();
        if (stopped || tracker.answered()) return;
        version = Number(answer.version);
        show(answer.run ?? null);
      } catch (error) {
        if (stopped) return;
        if (isOverdue(error)) continue;
        tracker.gone();
        version = null;
        show(null);
        await new Promise((resolve) => setTimeout(resolve, SOLO_RETRY_MS));
      }
    }
  }

  void follow();
  return () => {
    stopped = true;
  };
}

/**
 * Shows runner `slot` of whatever race is on, for as long as the page is open.
 * `onLook` hears how the host wants it shown whenever that changes.
 */
export function followRaceDisplay(slot: number, onLook: (look: StreamLook) => void): () => void {
  const params = new URL(window.location.href).searchParams;
  const pinned = params.get("room") ? { room: params.get("room")!.toUpperCase(), relay: params.get("relay") || settings.raceRelayUrl } : null;

  let connection: RelayConnection | null = null;
  let following = "";
  let stopped = false;

  // The runner's updates, held back by the delay the host set for them: one
  // store, or the whole run from the room's snapshot.
  let delaySeconds = 0;
  let online = false;
  const held = createRaceDelay<{ store: RaceStore; value: string } | { stores: Record<string, string> }>({
    delayOf: () => delaySeconds * 1000,
    apply: (_, update) => ("stores" in update ? applyRun(update.stores) : applyStore(update.store, update.value))
  });

  function follow(race: DisplayedRace | null) {
    const signature = race ? `${race.relay}|${race.room}` : "";
    if (signature === following) return;
    following = signature;
    connection?.close();
    connection = null;
    held.clear();
    online = false;
    applyRun({});
    if (!race) return;

    connection = openRelayConnection(
      { relay: race.relay, room: race.room, role: "viewer" },
      {
        onMessage: (message) => {
          if (message.type === "snapshot") {
            // The run as of the runner's last update, due once the delay has passed since then.
            online = message.online.includes(slot);
            const now = Date.now();
            held.push(slot, { stores: message.slots[String(slot)] ?? {} }, { at: Math.min(now, message.updated?.[slot] ?? now) });
          } else if (message.type === "presence" && message.slot === slot) {
            online = message.online;
          } else if (message.type === "state" && message.slot === slot && STORES.includes(message.store as RaceStore)) {
            // With the runner's own tracker offline, it's someone tracking for
            // them - who goes by their stream, so is behind already.
            held.push(slot, { store: message.store as RaceStore, value: message.value }, { delayed: online });
          }
        }
      }
    );
  }

  const showLook = lookShower(onLook);
  const tracker = trackerWatch();

  let pollTimer: ReturnType<typeof setTimeout> | undefined;
  async function poll() {
    let race: HostedRace | null = null;
    try {
      race = await readHostedRace();
      if (stopped || tracker.answered()) return;
    } catch (error) {
      if (isOverdue(error) && !stopped) return void poll();
      tracker.gone();
    }
    if (stopped) return;
    delaySeconds = Math.max(0, Number(race?.delays?.[slot]) || 0);
    // Before following, which loads the logic for whatever config there is.
    const configChanged = (race?.config ?? "") !== raceConfig;
    raceConfig = race?.config ?? "";
    follow(race);
    if (configChanged) applyConfig();
    hostGenericShards = Boolean(race?.genericShards);
    showGenericShards();
    // Asked every few seconds: the row only hears of it when it changes. A
    // host from before it was sent leaves the row to the runner's tracker.
    const dungeons = race?.dungeons && typeof race.dungeons === "object" ? race.dungeons : null;
    if (JSON.stringify(dungeons) !== JSON.stringify(streamLook.raceDungeons)) streamLook.raceDungeons = dungeons;
    // None at all is a host whose logic hasn't loaded yet, not a race without bosses.
    const bosses = race?.bosses && Object.keys(race.bosses).length ? race.bosses : null;
    if (JSON.stringify(bosses) !== JSON.stringify(streamLook.raceBosses)) streamLook.raceBosses = bosses;
    showLook({
      layout: race?.grid?.cells ? { grid: race.grid, bosses: race.bosses ?? {} } : null,
      transparent: Boolean(race?.transparent)
    });
    pollTimer = setTimeout(poll, RACE_POLL_MS);
  }

  if (pinned) follow(pinned);
  else void poll();

  return () => {
    stopped = true;
    clearTimeout(pollTimer);
    held.clear();
    connection?.close();
  };
}
