# JawryTracker

A Wind Waker HD Randomizer tracker with an expanded featureset.

JawryTracker is a desktop tracker for the
[Wind Waker HD Randomizer](https://github.com/SuperDude88/TWWHD-Randomizer). Alongside the
usual item and location tracking, it reads the hints you type, works out logical spheres from
what you have found, and shows where each boss path can still lead.

## Contents

- [Getting started](#getting-started)
- [Windows and layout](#windows-and-layout)
- [Main Tracker](#main-tracker)
  - [Toolbar](#toolbar)
  - [Item Tracker](#item-tracker)
  - [Sea chart](#sea-chart)
  - [Location lists](#location-lists)
  - [Recording where an item was found](#recording-where-an-item-was-found)
  - [Shard and dungeon entrance column](#shard-and-dungeon-entrance-column)
  - [Dungeons and other areas](#dungeons-and-other-areas)
  - [Charts](#charts)
- [Notes](#notes)
  - [Writing hints](#writing-hints)
  - [Sphere Tracking notes](#sphere-tracking-notes)
- [Hint Panel](#hint-panel)
- [Sphere Tracker](#sphere-tracker)
  - [Columns](#columns)
  - [Cards](#cards)
  - [Lines](#lines)
  - [Boss path cards](#boss-path-cards)
  - [Boss path icons](#boss-path-icons)
  - [Filters](#filters)
- [Settings](#settings)
- [Saving your run](#saving-your-run)
- [Race Tracking](#race-tracking)
- [Mouse and keyboard reference](#mouse-and-keyboard-reference)
- [Building from source](#building-from-source)

---

## Getting started

1. Download the latest release and put `JawryTracker.exe` in a folder of its own. The app
   keeps its data in a `data` folder beside the exe, so the whole folder can be moved or copied
   to another computer.
2. Open the **Main Tracker** settings menu (⚙️ in the toolbar, which shows ⚠️ until a folder is
   set), choose **Change folder** under *Randomizer app folder*, and pick the folder where the randomizer app is located.
3. Picking the folder syncs it: the tracker reads the settings from `config.yaml` to learn your starting gear, excluded locations, required bosses and the seed's
   settings. If you generate a new seed later, ⚙️ and its **Sync** button show ⚠️ until you
   press **Sync**. Your current run never changes on its own.
4. Press **Start New Tracker** in the Control Panel when you start a new seed. If the seed gives
   you random starting items or has KorL hints, the tracker switches to *KorL+Starting* mode so you
   can mark those items and the areas KorL calls foolish (see [Toolbar](#toolbar)).

---

## Windows and layout

The tracker is split into sections: **Control Panel**, **Main Tracker**, **Sphere Tracker**,
**Notes** and **Hint Panel**.

- **Control Panel** shows the version and holds **Start New Tracker** and **Settings**.
- Under **Panels**, each section has two buttons. **Dock** shows it in the main window's
  layout, and **Undock** opens it in its own window. They are independent, so a section can be
  docked, undocked, both, or neither.
- Drag a section by its title bar to move it, and drag its right edge to resize it. The title
  bar's ⬚ button pops the section out into its own window and × hides it.
- Popped-out windows remember their size and position. With **Group popout windows** on
  (Settings → General), focusing any tracker window brings the others forward with it.
- The sphere tracker and popped-out windows have their own scale sliders.

---

## Main Tracker

### Toolbar

| Control | What it does |
|---|---|
| **↩︎** (red) | Undo the last action. Undo covers everything that changes the run: notes, checked locations, items, dungeon items, charts, placements, entrances and marked sectors, including actions taken in other windows. Typing in the notes undoes a line at a time. Settings, layout and menus aren't affected. The history lasts while the app is open. |
| **↪︎** (green) | Redo the last undone action. |
| **⚙️** | Tracker settings: see below. Shows ⚠️ when no randomizer folder is set, or when the randomizer's `config.yaml` has changed since the last sync. |
| **KorL+Starting** | While it's on, right-clicking an area on the map, or clicking a location in a location list, marks it foolish: the tracker adds a `no` line for it to the hint notes, just as if you'd typed it. Do the same again to take the line out. **Clear All** in a location list marks the whole area. If the seed gives out random starting items, clicking an item in the Item Tracker marks it as one of them, and the item grid flashes. Click the button again, or **>DONE MARKING<** under the item grid, to stop. |
| **Clear dead** | Checks off every location that can't hold anything the seed needs (see [Clear dead](#clear-dead) below). One undo puts them all back, and the tooltip lists what the last press cleared. |
| Ho Ho / Blue Chu checkboxes | Show or hide the Old Man Ho Ho and Blue Chu Jelly markers on the map, when the seed tracks them. |
| **Mark sectors leading to a required boss** | Click sectors on the map to flag them with a marker. While you're marking, sectors where the seed's entrance settings can't put a required boss are shaded and can't be clicked. The marker spins once you can open the door on that sector, and settles once the boss behind it is found. With dungeon or boss entrances mixed in with the others, a boss that isn't required can be there too. So when the seed has at least as many path hints as required bosses, only a boss your path hints name settles it, unless you have every path hint and they still leave one unnamed. Right-click the map to stop marking. In race mode with neither dungeon nor boss entrances shuffled, the markers place themselves once your path hints settle every required boss: by naming it, or by pointing into its dungeon. Until then (two hints name the same boss, say, or one names Ganondorf) none are placed. You can still take one off by clicking it. |
| **Showing: Entrances / Exits** | Switches what the entrance lists show, when entrances are shuffled. **Exits** turns them around: every exit, and which entrance leads to it. See [Location lists](#location-lists). |
| **Show path** | Opens a search over the map, when entrances are shuffled. Pick an entrance or exit to see the whole path you've recorded through it, step by step: what led there, and where it goes next. What you looked up is highlighted. **Go to** on a step opens the list it's in, entrances or exits depending on **Showing**. When a place can be reached or left another way you've recorded, that's listed too, and clicking it shows that path instead. |
| **Locations: Entrance / Vanilla** | Switches which area locations are listed under, when entrances are shuffled. **Entrance** lists them under the area that leads to them, once you've recorded it. **Vanilla** lists them under their original area, as if entrances weren't shuffled. See [Location lists](#location-lists). |

**Tracker settings (⚙️)**

- **Sphere calculation**: turns the sphere logic on or off. With it off, the Sphere Tracker shows
  a message instead.
- **Right click clears dependent locations**: when you right-click an area to clear it, also
  clear the locations that can only be reached through it. This works like the randomizer
  tracker's *Clear All Includes Dependent Locations*.
- **Highlighting location clears it** (off by default): right-clicking a location to highlight it
  for an item also checks it off. Right-clicking it again removes the highlight but leaves it
  checked.
- **Generic Triforce shards**: count shards as a plain 0–8 total on the Triforce instead of
  tracking which shard is which.
- **Display item on location list**: show the icon of the item recorded at each location in the
  location lists.
- **Location tooltip size**: how large the requirement tooltip is drawn.
- **Cross opacity**: how strongly the crosses over sectors on the [map](#sea-chart) are drawn. At
  0% they're hidden. It's saved with your color presets in **Settings → Appearance**.
- **Randomizer app folder** (⚠️ while none is set): **Change folder** picks the folder the
  randomizer app is in and syncs from it. **Sync** re-reads `config.yaml` from that folder, and
  the result shows underneath.

#### Clear dead

Each press checks off what the seed's settings, your hints and your boss marks rule out:

- **Race mode dungeons that aren't required**, with the letters their bosses send. This waits
  until the tracker knows enough: path hints naming every required boss, every required dungeon
  found, or every boss marker from the sea chart placed on the map. Once all the markers are
  placed, a dungeon recorded on an unmarked island is ruled out even before you know the rest.
  A path hint that names a dungeon, like `DRC to Gohdan`, counts that dungeon as required,
  whichever boss it points to: race mode leaves path items out of the other dungeons.
- **Race mode dungeons a `no` line names**, like `no earth temple`, with the boss found behind
  them. Write one when the King of Red Lions tells you on entering a dungeon that it's
  unrequired. A dungeon the tracker knows is required keeps its boss, whatever the line says.
  If an Old Man Ho Ho calls a dungeon foolish instead, write `earth temple foolish`: in race mode
  they only say that about required dungeons, so that line leaves the boss for you to beat.
- **Race mode bosses that aren't required**, wherever they are, once every required boss is
  known.
- **Foolish areas**, from `foolish` lines and from `no` lines naming an area: every location in
  the area, plus any dungeon whose entrance is on a foolish island, as the randomizer counts it,
  and the letters elsewhere that hang on those locations.
- **Not-required items**: the location a location hint names, and every location that needs
  that item to reach. For an item with several copies, only locations that need every copy are
  cleared. An item counts as not required when a hint says so (`n`), or when it's known to be
  somewhere foolish: an item or location hint puts it in a foolish area or at a location a `no`
  line names, or it's recorded at such a location. The randomizer only hints an area foolish
  when none of its items are needed. Two exceptions, which can still matter in a foolish area:
  - a small or big key kept to its own dungeon
  - with **Require Boss Items** on, the item at a required dungeon's boss, which the randomizer
    places there whether or not the dungeon is foolish

  A hint that calls the item required or possibly required wins. This part waits while any cave,
  door or misc entrance is still unrecorded, since one of those could open another way in. It
  also skips an item the tracker thinks beating the seed needs: either a hint is wrong, or the
  tracker doesn't know yet which race mode bosses are left out.

With dungeon or boss entrances mixed in with the others, a boss can be anywhere, so the tracker
needs more to go on:

- Boss markers don't rule out dungeons, and knowing the required bosses only does once you've
  found all of them. Then a dungeon with only unrequired bosses behind it is ruled out. A `no`
  line rules one out right away.
- An unrequired boss that sends a letter is left alone while that letter could still hold
  something useful. It's cleared once the letter is checked, or ruled out along with the dungeon
  the boss is behind.

Foolish areas, unrequired dungeons and unrequired bosses show in the same color as locations a
`no` line checks off, so you can tell them from the ones you've done. A dungeon's entrances are
never marked useless because the dungeon is foolish or unrequired: they can still lead somewhere
useful.

Apart from unrequired bosses, a location behind an entrance you haven't recorded is never
cleared. Neither is a location a hint says holds a required or possibly required item.

### Item Tracker

The inventory grid is where you track what you own.

- **Left-click** an item to get it, or to advance it to its next stage (swords, bows, wallets
  and other progressive items).
- **Right-click** to step it back or remove it. If you hold multiple of an upgradeable item and at least one of
  them is recorded at a location, a picker asks which copy you meant, so the right location is
  freed.
- **Drag** an item onto a map cell to record a hint for it. This adds `Item at Area` to your
  notes. Right-click mid-drag to open that area's location list, then drop the item on the exact
  location instead.
- The **Triforce** follows the shard column and builds up from the shards you have marked.
  Shards you started with are tinted red. With *Generic Triforce shards* on, it becomes a
  clickable 0–8 counter.
- The **Blue Chu Jelly** counter shows how many jellies you have marked on the map.
- The **chart button** (under Progressive Magic) opens the [chart menu](#charts).
- **GO MODE** appears over the grid once everything needed to beat the game is in hand and
  every required boss is beaten (its heart container checked). While the tracker doesn't know
  which bosses are required, it waits for every boss it hasn't ruled out.
- The row under the grid shows the full name of whatever is under the pointer. This includes
  map areas and location names that the lists shorten.

Below the grid, the summary panel counts locations checked, accessible and remaining.
**View all locations** lists the locations of every area in one list. **View all entrances**
does the same for entrances, and only appears when entrances are shuffled.

### Sea chart

The map shows all 49 sectors of the Great Sea.

- Each sector shows **accessible / remaining** locations:
  - **Blue**: something can be checked now.
  - **Red**: nothing left can be reached yet.
  - **Black**: everything is checked.
  - A **?** in place of the remaining count means the sector has entrances you haven't recorded
    yet.
  - A **-** means the seed puts no locations there, and it has no shuffled entrances either.
- **Hint icons** show the items your notes place in that sector. **Ho Ho** and **Blue Chu**
  markers sit along the top and fade once marked.
- A **red cross** over a sector means there's no point in going there, or in going back in when
  another entrance brings you out there. A sector gets one when nothing is left there: all its
  locations are checked, and each of its entrances is marked useless or has nothing left behind it.
  One the seed puts nothing in is crossed out from the start. Uncheck something, or bring an
  entrance back, and the cross is gone. It stays uncrossed while:
  - An entrance there isn't explored, unless nothing it could still lead to has anything left.
  - It's marked as leading to a required boss that hasn't been found yet.
  - Its **Ho Ho** isn't marked. **Blue Chu** markers don't count, as no single jelly is needed.
  - Something left elsewhere sends you there, like Forest Haven's water for the withered trees.
- A **foolish** sector, from a `foolish` line or a `no` line naming it, is crossed out before all of
  that is done, as nothing useful is there or behind its entrances. These ones aren't:
  - One marked as leading to a required boss, or known to, until that boss is beaten.
  - One with an entrance, in it or in a room behind it, that leads or could still lead to a part of
    another area you can't sail to, like the top of Overlook Island. The hint says nothing about
    what's there, or behind the entrances there. With entrances fully mixed and decoupled, that
    keeps most foolish sectors uncrossed until you've explored them, or marked what's left useless.
    It ends early if there's nothing left to do on any such spot that hasn't been found yet.
  - Any of them, in race mode, when the seed has fewer path hints than required bosses. A boss
    nothing hints at could be behind any of them, so one is only crossed out once every entrance
    in it and behind it is explored or marked useless, and nothing useful turned up.
- **Left-click** a sector to open its [location list](#location-lists).
- **Right-click** a sector to clear it: every location in it is marked checked.
- Dungeon abbreviations on a sector show which dungeon entrance you placed there. Right-click
  one to clear it.

### Location lists

Clicking a sector or area fills the map with its location list. Clicking a location here
toggles it, and right-clicking it starts recording an item.

- **Left-click** a location to mark it checked or unchecked.
- **Right-click** a location to arm it: it and its sector pulse purple, ready for you to say
  what was there. See [Recording where an item was found](#recording-where-an-item-was-found).
- **Hover** a location to see its requirements. Each part is colored by whether you have it,
  and entrance paths are included when entrances are shuffled.
  - A path through several entrances is numbered, in the order you take them. One through Hyrule
    starts with how you get in there.
  - A location listed under several areas shows each one its own path, starting there. So do the
    entrances in an entrance list.
  - If that path is blocked for now but another isn't, **Blocked for now. Open path** shows the
    one you can take.
- **Colors:**
  - Red: out of reach.
  - Faded: checked.
  - Teal: checked by a `no` line in your notes.
- The number left of a name is its **sphere**. **?** means it depends on an item you haven't
  placed, and **-** means the logic can't reach it.
- **Clear All** marks the whole list checked.
- With **Locations: Vanilla** picked above the map, each area lists the locations it has without
  entrance randomizer, for finding one by where it normally is: Horseshoe Cave's chest is under
  Horseshoe Island, whichever entrance leads there.
  - Locations behind entrances you haven't recorded are listed too. Hover one for the entrances to
    take, once you've found a way there.
  - The counts on the map and right-clicking an area to clear it follow the lists, so no area's
    total is a **?**.
  - Hints, foolish areas and **Clear dead** still go by the area that leads to a location, and so
    do the counts on a stream.
  - The tracker remembers which one you picked.
- **Entrances** switches to the area's entrance list when entrances are shuffled. Click an
  entrance, then choose where it led. **×** forgets a recorded entrance, and **Filter** narrows
  long lists.
  - **Right-click** an entrance, recorded or not, to mark it useless: it's crossed out and moves
    to the bottom of the list. Right-click it again to bring it back. This is only a reminder, and
    changes nothing about what the tracker thinks you can reach.
  - When choosing where an entrance led, right-click the exit instead to record it and mark the
    entrance useless in one go.
  - With coupled entrances, both sides are marked. With decoupled entrances, only the one you
    marked is.
  - The mark carries back along the path you recorded: the entrance that led there is marked too,
    then the one that led to that, and so on. It stops at a place that still has a location to
    check or another entrance that isn't marked. Bringing an entrance back brings those back too.
  - A path you record later that leads straight to a useless entrance is marked by itself, when
    there's nothing else left where it comes out. Changing or forgetting that path brings the
    entrance back.
  - The entrances of a foolish area that's [crossed out on the map](#sea-chart) are crossed out
    too, with the ones in the rooms behind it, and so is any path you've recorded that only leads
    there. They come back if you take the hint away, or if the area stops being crossed out.
    Right-clicking one only takes off a mark of your own.
  - **Duplicate exit?** is for when you come out of an exit you've already recorded. It swaps the
    list for the exits you've used, each with the entrance that leads there. With caves shuffled
    and entrances decoupled, one exit has two entrances leading to it, because Ice Ring Isle's two
    ways out share a spot. The button is there on every entrance until you've recorded those two,
    and then the Ice Ring Isle exit that's left over goes from the lists.
  - After you choose where an entrance led, **Go to exit area →** opens the entrance list of the
    island or dungeon you came out in. It isn't shown when the exit's own entrances are already in
    the list you have open, as they are for a house, cave or boss arena.
- With **Showing: Exits** picked above the map, **Entrances** becomes **Exits**, for when you've
  forgotten how you got somewhere. It lists the area's exits as `exit <- entrance that leads to
  it`: black when you've recorded what leads there, blue with a **?** when you haven't.
  - An exit is always listed under the area it's normally in: Windfall's jail is under Windfall
    Island, wherever its entrance turned out to be.
  - A room's **Exit** is the way out of it. Coming out of Rose's House onto Outset is
    `Outset Rose's House Exit`. These are only listed when entrances are decoupled.
  - Click an exit to set which entrance leads there, or to change it. Entrances you can reach come
    first, and ones you've already recorded as leading somewhere else aren't offered. Right-click
    an entrance there to pick it and mark it useless. The **x** next to an exit forgets the path.
  - **Duplicate exit?** adds a second entrance to an exit instead of changing the one it has. The
    exit is then listed twice, once for each.
  - Hover an exit for the way to the entrance that leads there. Right-click it to mark that
    entrance useless, along with the ones that led to it.
- **Chart: ?** sets which chart leads to the island, when [charts are randomized](#charts).
- Every area opens, even one the seed puts nothing in. The list says when there are no locations
  or shuffled entrances there.
- Ho Ho and Blue Chu markers for a sector are marked here, even on sectors with no locations.
- Clicking **x Close**, pressing **Escape** on the keyboard or your mouse's back button goes back a step, then closes the list.

### Recording where an item was found

In a location list, right-click a location to arm it, then click
what was there:

- an item in the Item Tracker
- a shard in the shard column
- a dungeon key, map or compass
- a chart in the chart menu
- an acquired item on the Sphere Tracker that has no location yet

The item is recorded at that location, counted as acquired, and the location is marked checked.
If you already hold every copy of that item, the tracker asks which copy it was and moves it.
Right-click an item in the Item Tracker to cancel instead.

### Shard and dungeon entrance column

The narrow column beside the map:

- **Triforce shards**:
  - Click to mark one found.
  - Right-click to mark one as starting gear (crossed out).
  - Drag one onto the map to record a hint.
  - The tooltip says whether the shard has been hinted.
- **Dungeon entrances** (dungeon entrance randomizer): drag a dungeon's button onto the sector
  its entrance is on, or click the button and then the sector. While you place one, sectors
  where the seed's settings can't put that dungeon are shaded and won't take it. Placing a
  dungeon somewhere new moves it. Right-click a button to clear it.
  - When you record a dungeon entrance, the map offers to fill in any entrance left that can
    only be one dungeon, with **Yes** and **No**. That's the last entrance once all the
    other dungeons are placed. In race mode the sea chart markers narrow it down further: a
    marked island's entrance leads into a required dungeon, and once every marker is placed,
    an unmarked island's entrance leads into one that isn't. So once the other two required
    dungeons are placed, the last marked island gets offered the last required dungeon, even
    with other entrances still open.

### Dungeons and other areas

The row under the map holds the six dungeons and four other areas: **Mailbox**, **Great Sea**,
**Hyrule** and **Ganon's Tower**. They work like map sectors: click one for its location list,
right-click to clear it.

- A foolish area here is dimmed and crossed out when a foolish sector would be. So is a foolish dungeon, or
  one entered from a foolish island, except in race mode: a foolish dungeon there still has a
  required boss to beat.
- The dungeons show what race mode is known to ask of them, as the race grid layout does. A
  dungeon left out is dimmed and crossed out, once path hints, chart marks or the seed's number
  of required dungeons show which ones they are. A required dungeon gets dimmed with a green
  check once its boss is beaten (its heart container checked). Any other checked heart
  container just dims it, since **Clear dead** checks off the heart containers of dungeons it
  rules out. With boss entrances shuffled, a dungeon's boss is whichever one is behind its boss
  door. Ganon's Tower still changes to its defeated art.
- Above each dungeon are its **small keys** (counted up to that dungeon's total), **big key**,
  **map** and **compass**. Click to add or cycle, right-click to step back, and drag one onto the
  map to record a hint.

### Charts

The chart menu is a 7×7 sea chart with one cell per sector, so a chart's position shows which
island it maps.

- Click a chart to mark it held.
- Drag it onto the map to record a hint.
- Click it while a location is armed to record it there.
- The toggle at the top orders charts by number instead, which works as a checklist of missing
  charts.

**When the seed randomizes charts**, no chart's island is known up front, so the menu is always in
number order and each chart shows the island you recorded for it, or **?** if you hold it without
one.

- **Click** a chart to mark it held. The map then asks which island it leads to: click that
  sector, or right-click or press **Escape** to skip. Islands that already have a chart are shaded.
- Recording a chart at an armed location asks the same question right after.
- Click a chart that has an island to move it, or **right-click** it to clear both the chart and
  its island.
- While the menu is open, the map shows each island's chart number and fades its other icons. With
  it closed, hover a sector to see its chart.
- You can also start from the island: **Chart: ?** in its [location list](#location-lists).
- An island's sunken treasure counts as reachable once you've recorded its chart.

---

## Notes

The Notes section has two tabs: **Hint Notes**, for the hints you collect, and **Sphere
Tracking**, a text view of every item recorded at a location. **Grow with text** lets the box
grow as you write. Untick it to keep a fixed height you can drag to resize.

### Writing hints

Write one hint per line. Names don't have to be exact: the tracker matches what you type to the
closest item, area, location or boss, so short forms work.

| You write | Meaning |
|---|---|
| `dragon roost to gohma` | **Path hint**: an item on the path to Gohma is somewhere on Dragon Roost Island. |
| `pawprint and forest haven to gohdan` | Path hint naming two areas: one item, somewhere both areas lead to. |
| `hookshot at needle rock` | **Item hint**: the Hookshot is somewhere in an area. `in` and `on` work too. |
| `bombs in windfall jail maze chest` | **Location hint**: when the text matches a single location, the hint points at that location. |
| `sword r at headstone` | Item hint marked **required**. Add `r`, `p` or `n` after the item for *required*, *possibly required* or *not required*. |
| `no ganon maze` | Marks an area or a single location as **foolish**, and checks it off without visiting it. Several areas can be named at once, and the line shows in red. With entrances shuffled, it also checks off what you find behind the area's entrances as you record them, dungeons included, up to where they come out on another island. **KorL+Starting** mode writes these lines for you (see [Toolbar](#toolbar)). It doesn't show in the Hint Panel, unless the tracker can't tell what it names: then it shows under **Review**. In race mode, a line naming a dungeon leaves its boss unchecked until you press **Clear dead**, which takes the dungeon as unrequired unless it knows better (see [Clear dead](#clear-dead)). |

Common abbreviations work for areas, for example **FF**, **DRI**, **DRC**, **FW**, **FH**,
**GT**, **NFI** and **SFI**, and for bosses, for example **KD**. Small and big keys can be written
**SK** and **BK**, with or without their dungeon: `drc sk at needle rock`. A line the tracker can't read
confidently shows up under **Review** in the Hint Panel, with the guessed name in orange in stream
mode; hover it to see what else it could mean. The part it is sure of still counts: `wind to kal`
could be Windfall Island or the Wind Temple, but it still makes Kalle Demos a required boss.

Right-clicking a hint card in the Hint Panel, or a hint card on the Sphere Tracker, deletes its
line from the notes.

### Sphere Tracking notes

Each line is `Item at Location`. The tab lists everything recorded on the map and the sphere tracker, and
you can edit it as text to add, change or remove placements in bulk.

---

## Hint Panel

The Hint Panel shows your notes as cards: what was hinted on one side, where it is on the other.

- **Filters** shows or hides the tabs: **All**, **Path**, **Items**, **Locations** and
  **Review**.
- Click an item hint's requirement tag to cycle *required*, *possibly required*, *not required*
  and back. This rewrites the line in your notes.
- Right-click a card to delete its line.
- **Hint arrow position** in Settings → Appearance moves the arrow on the cards.

---

## Sphere Tracker

The Sphere Tracker lays out your recorded finds in **logical spheres**, the order the logic says
you could have collected them in. It shows what each item opened, and where each boss path can
still go.

### Columns

- **Start**: your starting gear.
- **Sphere 0, 1, 2 …**: each column holds the items found at locations reachable in that sphere,
  plus **Available** area groups listing the unchecked locations reachable there.
  - A dungeon key counted on the dungeon row but not recorded at a chest still opens its doors.
    It counts from the sphere where every chest that could have held it has been reached, which
    can be later than the key really came. Record it at its chest for the exact sphere.
  - A required boss counts as beaten from the sphere after its arena is reached, as in the
    spoiler log. So nothing that needs it, like Ganondorf, can come earlier than that sphere.
- **Sphere ?**: items with no known sphere. That includes items acquired without a location,
  hinted items and shards, and out-of-logic finds.
- **After sphere ?**, **2 steps after ?** …: locations and items that open up once the unknowns
  resolve, in order.
- **Paths**: boss path cards whose boss isn't reachable yet.

### Cards

- **Placement cards**: an item and the location it was found at.
  - The card shows its sphere, **Optional** when the minimal playthrough doesn't need it, and
    **Out of logic** when nothing recorded yet reaches that location.
  - Right-click a placement card to remove the placement and un-acquire the item.
- **Available area groups**: unchecked locations grouped by area. Click a location to arm it for
  recording an item. **Expand all / Collapse all** in the Start column opens or closes every
  group.
- **No location cards**: items you acquired without saying where. Click one while a location is
  armed to place it, or right-click it to un-acquire it.
- **Hinted item cards**: an item hint whose exact location isn't known yet. The card shows which
  spheres its remaining locations fall into.

### Lines

- A line from one card to another means the second needed the first.
- **Purple lines** mark a boss path: the chain from the item found in a hinted area up to that
  boss's card. They are dashed when the card still has several candidates.
- A line is left out when the same connection already runs through other cards, so a card's full
  ancestry is always there, just with fewer lines.
- **Hover** a card to highlight its chain and dim everything else.

### Boss path cards

Each path hint gets a card with the boss, the hinted area and where the boss currently sits:
a sphere, a relative step, or *Sphere unknown*.

- While the boss can't be reached, the card lists **candidates**: items found in the hinted area
  that could be its path item.
- Once the boss can be reached, the card lists the **linked items** that opened it, plus the path
  item if it sits further back.
- A **solid purple ring** marks the path item. **Dashed rings** mark each item it could still be.
- A hint written twice shows once, with **×2** after the area: two path items in the same area.
- Right-click a path card to delete its hint line.

### Boss path icons

Small boss icons on locations and area headers mark the places where that boss's path item could
still be. Two icons of the same boss mean two of its path items are still unfound there. The
icons disappear as path items are found and as the boss's sphere becomes known. Turn them off
with **Path icons** next to the Filters button.

### Filters

The **Filters** menu narrows the board to what matters:

- **Paths**:
  - Shows only the boss paths (the purple cards).
  - Also shows items that could still turn out to be on one. These are items found after a
    candidate for a boss that isn't reached yet, or out-of-logic items, whose branch still leads
    to unchecked locations.
  - They hide again once their branch is a dead end.
- **Paths + required**: the boss paths, plus every item that beating the seed depends on.
  Items with unexplored branches stay visible until those branches are checked (or until
  everything needed to beat the game is in hand). Cards marked *Optional* are hidden.
- **Show keys**: keeps dungeon keys visible whatever the other filters say.

**Locations**, next to Path icons, hides the locations each sphere opens up, leaving only the
items and their lines. A sphere with nothing else in it is hidden too. The Filters work the same
either way: an item whose branch still leads to unchecked locations stays visible under Paths.

The **Scale** slider zooms the board.

A spinning circle is displayed in the corner when the sphere calculation is running.

---

## Settings

Open **Settings** from the Control Panel.

- **General**:
  - **Group popout windows** brings every tracker window forward together.
  - **Browser source for OBS** shows your items on stream when you play on your own. Turn it
    on, open **Addresses and options** under it, and add an address to OBS as a
    **Browser Source**. It follows what you track, on a
    transparent background, scaled to the source's size. There are three:
    - `http://127.0.0.1:4747/?stream=solo`: the item grid and the dungeons together.
    - `http://127.0.0.1:4747/?stream=solo&part=items`: the item grid alone.
    - `http://127.0.0.1:4747/?stream=solo&part=areas`: the whole row of dungeons and misc
      areas (Mailbox, Great Sea, Hyrule, Ganon's Tower), as the tracker shows it, location
      counts included.

    **GO MODE** flashes over the items when it does in your tracker, in the grid layout too.

    The first one can use the grid layout; the other two keep the tracker's look. Each address
    has the size to set its Browser Source to above it, like `387 × 295` for the item grid. A
    source draws everything at the size it's set to, and at that size the boss portraits are
    drawn at their own resolution, neither shrunk nor stretched. **Grid layout**,
    **Transparent background** and **Generic Triforce shards** work the same as a race's browser sources (see
    [Race Tracking](#race-tracking)) and share their settings. It shows whatever your tracker
    shows, in a race too. Turned off, the tracker listens on no port at all.

    OBS and the tracker can be opened in any order, and the tracker restarted: a source waits
    for the tracker and comes back by itself. That takes one load with the tracker open, so add
    the source with the tracker running. A source added with version 0.7.0 or older needs its
    **Refresh** button in OBS pressed once. Only press **Refresh** while the tracker is open,
    and leave the source's **Refresh browser when scene becomes active** off: OBS then skips the
    part that waits, and a source refreshed with the tracker closed stays empty until it's
    refreshed again.
- **Appearance**:
  - Page background and panel colors, item icon size and hint arrow position.
  - Each dungeon's keys have their own color on the hint cards, the map and the Sphere Tracker:
    red for DRC, green for FW, cyan for TotG, blue for ET and yellow for WT. **Key icon color
    blindness** switches to colors made for protanopia, deuteranopia, tritanopia or achromatopsia.
  - **Stream mode** makes the Hint Panel see-through and paints a **stream backdrop** color
    behind the hint panel, item grid and dungeon row, ready for a chroma key.
  - **Presets** has built-in color sets.
  - **Custom Color Presets** saves your own, with the map's **Cross opacity** from the tracker
    settings (⚙️).
- **Layout**:
  - Save and load window layouts, or **Reset layout to default**.
  - **Import portable preferences…** copies the layout and every preset from an older copy of
    the app. Point it at that copy's folder or its `data` folder. Your run isn't included: to
    carry that over, copy the whole `data` folder before the first launch, or use the autosave
    (see [Saving your run](#saving-your-run)).
- **Load saves**: named saves of your run, and loading a spoiler log. See
  [Saving your run](#saving-your-run).
- **Race Tracking**: links trackers for a race shown on one stream. See
  [Race Tracking](#race-tracking).

Presets and saves can live in the **app folder** (portable, beside the exe) or the **user
folder** (`Documents/JawryTracker`, shared by every copy of the app on the computer).

---

## Saving your run

- Your run is saved automatically as you play. A copy is mirrored to `data/autosave.json` beside
  the exe.
- If the app ever starts with an empty run, it restores from `autosave.json`. To move a run to
  another copy of the app, copy that file into the other copy's `data` folder before starting it,
  or use **Load autosave file…**.
- If the part of Windows that draws the tracker's windows (WebView2) crashes, the tracker restarts
  itself with your run. A USB drive that disconnects for a moment can cause that when the tracker
  runs from it. The tracker then waits for the drive to come back before it restarts. After three
  restarts in a row it stops and says so.
- **Load saves → Save as** keeps a named copy that the autosave never overwrites. **Load run from
  savefile** brings it back.
- **Refresh Autosave** re-reads this copy's `autosave.json`, for example after you swapped the
  file in by hand.
- **Load spoiler log…** replaces the run with a spoiler log's seed:
  - its settings, starting island and random starting items
  - its entrances
  - its hints, written into the notes in the log's order. A hint several Old Man Ho Hos repeat
    word for word is written once, but a repeated path hint stays: it means a second path item
    in that area. A foolish area, and a location hinted to hold something the seed doesn't need,
    are written as `no` lines.
  - every item its playthrough finds, recorded at its location, with the location checked
  - when charts are randomized, the island each chart it finds leads to
  - in Race Mode, the sectors leading to the bosses the playthrough beats
  - if the playthrough buys from the Potion Shop, enough Blue Chu Jellies to make 15. The log
    doesn't say which ones the run picked up, so the first ones on the map are marked.

  Then it runs [Clear dead](#clear-dead).
- The tracker keeps its working data in the `data` folder next to the exe. Keep that folder on a
  drive that stays connected while you play.

---

## Race Tracking

For a race shown on one stream: each runner's tracker operator links their JawryTracker to the
stream host's. All of it is in **Settings → Race Tracking**, and a tracker that isn't racing
shows none of it.

- **Hosting**:
  - Sync your seed settings first: runners take the host's. Then pick how many runners (2 to 4)
    and **Create race room**. This replaces your run, so save it first if you want to keep it.
  - Send each runner's tracker operator their **runner code**. If the runner is already using
  JawryTracker and placing items on locations, send the runner code to the runner.
  - The **admin code** is for anyone helping run the race, like a commentator, or for a tracker
  operator who wants a full overview as well. Their tracker gets the same combined run and runner
    views as yours, and can correct the combined run too.
    See **Helping as an admin** below.
  - Your tracker combines the runners' runs into one: every item placement, checked location,
    entrance and hint line any of them has recorded. Your Sphere Tracker works from that, so it
    shows everything known about the seed.
  - If a runner's tracker has something wrong, correct it in your tracker as usual. Your
    corrections stay through every update and decide the bosses the stream shows, but they never
    reach the runners. Admins see them, and theirs show for you. When a runner's tracker changes
    the same thing again (the same item, location, hint, placement or entrance), theirs replaces
    the correction.
  - Hint lines that mean the same thing are merged, however each runner typed them, and your
    notes show them spelled out in full: `diamond to jalh` becomes `Diamond Steppe Island to
    Jalhalla`. Dungeons keep their abbreviations, like `ET to Gohma`. Lines that aren't hints,
    or that the tracker can't read for certain, stay as the runner typed them.
  - The same hint from two runners is kept once. One runner writing a hint twice keeps it twice,
    since a seed can give the same path hint twice.
  - **Conflicts**, after the runner buttons above the map, flashes red while the runners'
    trackers disagree, and opens the **Race conflicts** window. Click a line there to settle it
    in the merged view, the same way the tracker asks which copy you meant:
    - Two trackers with different items at one location: pick which is there, or neither. Until
      then, the newer one is kept.
    - An item placed more often than the seed has it, like one Hookshot at two locations or a
      fifth bottle: pick the right placement, or remove one at a time. **Somewhere else** removes
      them all, for you to place it yourself.
    - An entrance sent two places: pick where it leads.
    - A runner's tracker on other seed settings is listed too, but settles itself.

    Settling a conflict is a correction like any other: the host and admins see it, the runners
    don't, and a runner's tracker changing its answer brings the conflict back.
  - The tab shows which runners are connected and when each last sent an update.
  - Give each runner a **name** to tell them apart. It shows in the tab, on the buttons above
    the map, and for your admins.
  - Turn on **Editable when offline** for a runner to let you or an admin track for them while
    their own tracker is offline: their view above the map can then be changed, and what you
    change goes out as their run, to the stream and everyone's trackers. When their tracker
    comes back, it takes the run that was tracked for it.
  - Set a runner's **Delay** to how many seconds their stream lags behind their game. Their
    updates are held back that long on their browser source and in your and your admins'
    trackers, so the stream never shows an item before the runner's own stream does. What you or
    an admin track for them while they're offline shows right away, since you're going by their
    stream already. A browser source added with its own `?room=` address has no delay.
  - Buttons above the map switch your tracker between **Merged**, the combined run, and
    each runner's run as their own tracker has it. A runner's run is only for looking at,
    unless you're tracking for them (see **Editable when offline**). Anything changed there is
    put back, and undo is off. Which one you're looking at doesn't change the stream.
- **Stream display**: each runner has an address like `http://127.0.0.1:4747/?stream=1`. Add it
  to OBS as a **Browser Source**, at the size shown above the address. It shows that runner's own items and dungeon row on a
  transparent background, scaled to the source's size. The address stays the same from one race
  to the next, so the OBS scene only needs setting up once. It shows while your tracker is
  hosting, and waits for it otherwise, the same way as the solo browser source (see
  [Settings](#settings)). Add it to OBS while you're hosting.
  - The dungeon row's crosses and checks go by what the host's tracker knows from all the runs
    together, as every runner races the same dungeons. A runner's own green checks come from
    the boss heart containers checked in their run.
  - **GO MODE** flashes over a runner's items once they have everything needed to beat the game
    and every required boss is beaten in their run. It goes by what the host knows of the
    bosses too, and works in either layout, also while you or an admin track for them.
- **Grid layout**: turn on **Grid layout** under **Browser sources** to show each runner's
  items as a grid of square black cells instead, like race restreams use. Set how many columns
  and rows it has, and the tab says whether this seed's items fit.
  - The grid is always 800 pixels wide, so it looks the same on every stream. The tab gives the
    size to set each Browser Source to in OBS, like `800 × 398` for 8 by 4.
  - The items are the ones the seed's settings leave to find. Items the seed starts you with
    in full are left out, as is the sword in swordless. The bosses are along the bottom in race
    mode. If the grid is too small, the least important items are left out first.
  - Items not found yet are dimmed. The Triforce shows the runner's shards the way their
    tracker does, as pieces or as a count.
  - Every runner races the same bosses, so the host works them out from all the runs
    together. Path hints, chart marks and the seed's number of required dungeons show which
    bosses are required. Bosses that aren't required are dimmed and crossed out. A runner's
    beaten bosses get a green check once the race knows they're required. Until then a checked
    heart container could just be **Clear dead** ruling the dungeon out.
- **Transparent background**: with the grid layout off, turn it on under **Browser sources**
  to leave out the item grid's backdrop, so only the items show over the stream.
- **Generic Triforce shards**: turn it on under **Browser sources** to make every runner's
  Triforce show a shard count, in either layout, even when their tracker shows which shards
  they have.
- **Tracking for a runner**: paste the runner code into **Join a race** and press
  **Join**. If your seed settings differ from the host's, joining syncs them to the host's
  first. From then on, your run is sent to the host as you track, and your tracker keeps the
  host's seed settings until you leave: a Sync from the ⚙️ menu only updates the logic. Start a
  new tracker before joining if it still holds another seed.
- **Helping as an admin**: paste the admin code into **Join a race** and press **Join**. Like
  joining as a runner, it syncs your seed settings to the host's first, and keeps them until you
  leave. Your tracker's run is replaced by the runners' combined run. From then on it works as
  the host's does: the **Merged** and **Runner** buttons above the map, and corrections to the
  combined run that the host and other admins see too. Only the host's tracker serves the stream
  displays.
- **End race** or **Leave race** disconnects. The host and admins keep the combined run.
- Trackers reconnect by themselves if the connection drops, and after a restart. Rooms expire
  two days after they're created.
- A tracker disconnects after an hour without activity: nothing changed in it, and nothing
  came in from the race. A runner's tracker left open then stops showing as online. The main
  window asks whether to **Stay connected** or **Disconnect**, which ends the race for the host
  and leaves it for anyone else. Starting the tracker more than an hour after the race's last
  activity asks the same before connecting, so an old race isn't picked back up by accident.
- Races go through a small relay server, the `relay` folder in this repository. Trackers use a
  public one by default. A tournament can run its own copy (see [relay/README.md](relay/README.md))
  and enter its address under **Relay server**. Everyone in a race has to use the same one.
  Admin codes need a relay updated for them. On an older one, the host's tab says so and the
  host's corrections stay in the host's tracker.

---

## Mouse and keyboard reference

| Where | Left-click | Right-click | Drag |
|---|---|---|---|
| Item Tracker | Get / next stage (or record at the armed location) | Step back / remove (or cancel the armed location) | Onto the map: record a hint (right-click mid-drag to pick a location) |
| Map sector or area cell | Open location list | Clear the area | Drop items and dungeon entrances here |
| Location list | Check / uncheck | Arm for recording an item | Drop a dragged item on an exact location |
| Shard column | Mark found | Mark as starting gear | Onto the map: record a hint |
| Dungeon key, map, compass | Add / cycle | Step back | Onto the map: record a hint |
| Dungeon entrance button | Arm, then click a sector | Clear | Onto its sector |
| Sphere Tracker placement card | | Remove placement, un-acquire | |
| Sphere Tracker area group location | Arm for recording an item | | |
| Hint card / path card | Cycle requirement (on the tag) | Delete the hint line | |

**Escape** or the mouse back button steps back out of a location list.

---

## Building from source

See [BUILDING.md](BUILDING.md).

## License

[MIT](LICENSE)
