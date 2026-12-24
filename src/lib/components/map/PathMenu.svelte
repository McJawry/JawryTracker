<script lang="ts">
  // Show path: search for an entrance or exit, then the whole recorded chain
  // it's part of, a step per path walked. Over the map in place of a location
  // list, and made to look like one - each step's Go to opens the real one.
  import { getFoolishEntrances } from "$lib/logic/foolish-areas";
  import { getEntranceListCell, getExitListCell } from "$lib/logic/entrances";
  import {
    getPathChain,
    getPathChoices,
    getPathDoor,
    getPathKey,
    getPathLabel,
    isPathUseless,
    type PathLink,
    type PathStep
  } from "$lib/logic/path-steps";
  import { closePathMenu, openDoorInList, showPathOf, ui, type PathDoor } from "$lib/state/ui.svelte";

  // Marked useless by hand, or crossed out by a foolish hint, as in the lists.
  const foolishEntrances = $derived(getFoolishEntrances());
  const isCrossedOut = (link: PathLink) => foolishEntrances.has(link.entrance?.name ?? "") || isPathUseless(link);

  let search = $state("");
  let stepList = $state<HTMLElement | null>(null);

  // Read each time rather than kept, so a path recorded or forgotten while
  // this is open, or since it was last, shows as it is now.
  const chain = $derived(ui.pathMenuDoor ? getPathChain(ui.pathMenuDoor) : null);
  const choices = $derived(
    chain
      ? []
      : getPathChoices().map((link) => ({
          link,
          label: getPathLabel(link),
          known: Boolean(link.entrance && link.exit),
          useless: isCrossedOut(link)
        }))
  );
  // Only the recorded ones until something is typed: the rest are far more,
  // and have little of a path to show. Crossed-out ones last, as in the lists.
  const results = $derived.by(() => {
    const wanted = search.trim().toLowerCase();
    const matching = choices.filter(({ link, label, known }) =>
      wanted
        ? [label, link.entrance?.name, link.exit?.name].some((name) => name?.toLowerCase().includes(wanted))
        : known
    );
    return [...matching.filter(({ useless }) => !useless), ...matching.filter(({ useless }) => useless)];
  });

  // A long path opens at what was looked up, not at its first step.
  $effect(() => {
    ui.pathMenuDoor;
    const row = stepList?.querySelector<HTMLElement>(".path-step.current");
    if (stepList && row) stepList.scrollTop = row.offsetTop - (stepList.clientHeight - row.offsetHeight) / 2;
  });

  /** Kept in one piece where a name runs onto a second line, along with what it points to. */
  function getDisplayLabel(link: PathLink): string {
    return getPathLabel(link).replace(" -> ", " -\u2060>\u00a0");
  }

  function choose(link: PathLink) {
    showPathOf(getPathDoor(link));
  }

  /** The list showing now, unless this step only has the other end. */
  function getTarget(step: PathStep) {
    const door = ui.showExits ? (step.exit ?? step.entrance) : (step.entrance ?? step.exit);
    if (!door) return null;
    const side: PathDoor["side"] = door === step.exit ? "exit" : "entrance";
    const cell = side === "exit" ? getExitListCell(door) : getEntranceListCell(door);
    return { door: { side, name: door.name }, cell };
  }

  function goBack() {
    if (chain) showPathOf(null);
    else closePathMenu();
  }

  function focusOnOpen(input: HTMLInputElement) {
    input.focus();
  }
</script>

<svelte:window
  onkeydown={(event) => event.key === "Escape" && goBack()}
  onmousedown={(event) => {
    // The side "back" button, which would otherwise leave the page.
    if (event.button !== 3) return;
    event.preventDefault();
    goBack();
  }}
  onauxclick={(event) => event.button === 3 && event.preventDefault()}
/>

{#snippet otherWays(label: string, links: PathLink[])}
  {#each links as link (getPathKey(link))}
    <button
      type="button"
      class="location-drop-action path-other-way"
      class:path-useless={isCrossedOut(link)}
      title="Show this path instead"
      onclick={() => choose(link)}
    >
      {label}: {getDisplayLabel(link)}
    </button>
  {/each}
{/snippet}

<div class="location-drop-list" role="dialog" aria-label="Show path">
  <div class="location-drop-title">
    <button type="button" class="location-drop-action" onclick={closePathMenu}>&times; Close</button>
    {#if chain}
      <button type="button" class="location-drop-action" onclick={() => showPathOf(null)}>&larr; Search</button>
    {/if}
  </div>

  {#if chain}
    <ol class="path-steps" bind:this={stepList}>
      {#each chain.steps as step, index (getPathKey(step))}
        {@const target = getTarget(step)}
        <li class="path-step" class:current={index === chain.current}>
          {@render otherWays("Another way here", step.otherWaysHere)}
          <div class="path-step-row">
            <span class="path-step-number">{index + 1}.</span>
            <span
              class="path-step-name"
              class:path-open={!step.entrance || !step.exit}
              class:path-useless={isCrossedOut(step)}
              title={[step.entrance?.name ?? "?", step.exit?.name ?? "?"].join("\ncomes out at ")}
            >
              {getDisplayLabel(step)}
            </span>
            {#if target}
              <button
                type="button"
                class="tool-button map-toolbar-button path-go-to"
                title="Open the {target.door.side === 'exit' ? 'exits' : 'entrances'}{target.cell
                  ? ` of ${target.cell.areaName}`
                  : ''} at this one"
                onclick={() => openDoorInList(target.door, target.cell)}
              >
                Go to
              </button>
            {/if}
          </div>
          {@render otherWays("Another way on", step.otherWaysOn)}
        </li>
      {/each}
    </ol>
    {#if chain.loops}
      <p class="location-drop-empty">Step {chain.steps.length} comes back out at step 1.</p>
    {/if}
  {:else}
    <label class="path-search">
      <span>Search:</span>
      <input
        type="text"
        placeholder="Entrance or exit"
        bind:value={search}
        use:focusOnOpen
        onkeydown={(event) => event.key === "Enter" && results.length && choose(results[0].link)}
      />
    </label>
    {#if !results.length}
      <p class="location-drop-empty">
        {search.trim() ? "No entrance or exit by that name." : "No paths recorded yet. Search for an entrance or exit."}
      </p>
    {/if}
    <div class="location-drop-column path-results">
      {#each results as { link, known, useless } (getPathKey(link))}
        <button
          type="button"
          class="location-drop-option entrance-drop-option"
          class:entrance-known={known}
          class:entrance-useless={useless}
          title="Show the path"
          onclick={() => choose(link)}
        >
          {getDisplayLabel(link)}
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .path-search {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 2px 6px 4px;
    font-size: 12px;
  }

  .path-search input {
    flex: 1;
    min-width: 0;
    padding: 1px 4px;
    font: inherit;
  }

  .path-results,
  .path-steps {
    position: relative;
    overflow-y: auto;
  }

  .path-steps {
    display: grid;
    align-content: start;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .path-step {
    display: grid;
    justify-items: start;
    gap: 2px;
    padding: 2px 4px;
    border-left: 3px solid transparent;
  }

  /* What was looked up, among the steps around it. */
  .path-step.current {
    border-left-color: #2e00ff;
    border-radius: 3px;
    background: rgba(255, 255, 255, 0.45);
  }

  .path-step-row {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    color: #000;
    font-size: 0.78rem;
    font-weight: 700;
    line-height: 1.3;
  }

  .path-step-number {
    flex: 0 0 auto;
    min-width: 1.5em;
    text-align: right;
  }

  .path-step-name {
    flex: 1;
    min-width: 0;
  }

  /* The lists' colors: blue still to be found, struck through once useless. */
  .path-step-name.path-open {
    color: #2e00ff;
  }

  .path-step-name.path-useless,
  .path-other-way.path-useless {
    color: rgba(40, 30, 10, 0.6);
    text-decoration: line-through;
  }

  .path-go-to {
    min-height: 22px;
  }

  .path-other-way {
    margin-left: calc(1.5em + 6px);
    font-size: 0.7rem;
    line-height: 1.3;
    text-align: left;
  }
</style>
