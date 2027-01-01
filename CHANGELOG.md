# Changelog

## 1.5.0 - 2027-01-01

### Features
- **`animations: false`**: stops everything that moves in one card, its animations and its transitions, and keeps its states and its buttons. In YAML and in the visual editor, for the full card and the mini card. Nothing changes without it, and the reduced motion setting of the system still stops them everywhere.

### Performance
- The JavaScript files of the release are minified: they are about a quarter smaller, so dashboards download and read them faster. Nothing else changes.

## 1.4.1 - 2026-12-27

### Fixes
- With the classic header (`illustration: false`), a page scrolled to its end no longer moves up when the card is drawn again.

## 1.4.0 - 2026-12-21

### Features
- `offline_grace_hours` (both cards, also in the visual editor): how long a device may stay offline before it is an issue (#27), for bulbs cut by a wall switch, say. Until then it is orange instead of red, counted apart (*Recently offline: 2*), does not blink on the map, and stays out of the status pill, the banner and **Needs attention**. `0`, the default, alerts at once as before.

## 1.3.2 - 2026-12-12

### Fixes
- Translations: a card built while its language file was loading, before being attached to the page (masonry view, cached view, cold start of the iOS app), is redrawn once the file is in instead of staying in English. A file that fails to load is fetched again (after 1, 2, 4, 8 then 16 s), and the language picked in Home Assistant is fetched as soon as the card loads, along with the page's.
- Visual editor: option labels and choices are translated again once the language's file is in.
- Commission and Open device buttons: an outline in the accent colour on a see-through face, its icon in the accent (ha-* charter, no filled button), 18 px radius, same size.

## 1.3.1 - 2026-11-30

### Fixes
- The **Map** tab places the nodes in the same order whatever the browser's language: names are sorted in the card's language, as in the device grid (equal names by device id).
- Counts from 1,000 take the right plural form in every language (e.g. Russian « 1 001 узел », not « 1 001 узла »): the form is chosen from the number, not from its formatted text.

## 1.3.0 - 2026-11-30

### Features
- A **Map** tab beside the **Devices** tab, like the Zigbee card's (#17): Home Assistant's Matter controller in the centre (red when no node answers), the Matter bridges and the Thread routers (`router`, `leader`, `routing_end_device`) on the inner ring with flowing links (a badge counts each bridge's bridged devices), the other Thread devices (blue dashed links, the Thread tag's colour), the Wi-Fi / Ethernet / unknown nodes (grey links) and, with `show_bridged`, the bridged devices (cyan links, next to their bridge) outside, in the same 452 × 214 frame as the Zigbee card's map. A Thread router keeps its last known role while its role sensor is unavailable. The map, its health chips (« Healthy » or « N issues », « N % healthy », none without a device) and « Thread · Matter », and the header show the same devices; on this tab the subtitle counts them and the bridges and routers. Under the map, a legend and a folding **Needs attention** list of the unavailable and low-battery devices. A click on a node or a row opens the device popup, which now also names a bridged device's bridge; closing it gives the focus back to what opened it. The tabs follow the arrow keys.
- `default_tab` (`devices` or `map`, also in the visual editor of both cards) picks the tab shown first.

### Fixes
- With `show_bridged`, a device bridged by a bridged device is shown under the node at the top of the chain, and one whose bridge is excluded is left out with it.

## 1.2.4 - 2026-11-27

### Fixes
- Tiles have the 10 px corner radius shared by the ha-* cards.

## 1.2.3 - 2026-11-24

### Maintenance
- The card source is split into ES modules: `src/` (entry `src/index.js`), cut at its sections, with the translations in one file per language (`i18n/<lang>.js`). `scripts/bundle.mjs` concatenates them back, in their original order, into the same single file and per-language files as before; the tests evaluate that bundle.

## 1.2.2 - 2026-11-22

### Performance
- Card picker: the previews are back (`preview: true`), and light. Each card's preview is drawn only once it scrolls into view of Home Assistant's card picker, which otherwise builds the preview of every card at once: until then it holds Home Assistant's state (no render, no history request, no animation). On a dashboard or in the card editor the card is drawn as before.

## 1.2.1 - 2026-11-22

### Performance
- Card picker: the cards no longer ask Home Assistant for a live preview (`preview: false` in `window.customCards`). The picker drew every card at once (history requests, animations), which made the list slow to open; it now shows each card's description instead.

## 1.2.0 - 2026-11-20

### Features
- `show_title` and `show_subtitle` (both cards, in the visual editor, every language), as in the other ha-* cards: hide the header's title or its stats line; the status pill stays.

### Performance
- The Matter Server version is read from the update entities only (listed once per entity registry change), instead of walking every state of the home on each render.
- The Matter devices are found once per device registry change (and `exclude`), instead of on every state change of Home Assistant.
- The visual editor no longer redraws its form on every state change while it is open: its data and fields are set again only when they change.

## 1.1.1 - 2026-11-18

### Fixes
- Illustrated header: `auto` now follows the Home Assistant theme alone — a light theme keeps the day picture after sunset, a dark theme still shows the night one.

## 1.1.0 - 2026-11-17

### Features
- Illustrated header, the same on both cards (90 px): a house section with the Matter hub at its centre linked to six devices, packets travelling along the links and a pulsing ping around the hub, on a 10 px purple Matter network ground strip edge to edge (day and night). An unreachable node turns its device and link red, the device blinking.
- The Matter badge's colour follows the network's status (healthy purple, low battery amber, unreachable node red, no node grey), day and night, on the full and mini cards and in the classic header.
- The mini card gets the full card's banner (title and status pill on the sky, the scene at the right, its detail button in the corner), with its chips below; `illustration: false` keeps its compact layout.
- A status pill after the title on both cards and both headers (*Healthy*, *2 issues*, *No devices*): a dot and its label in the badge's colour; beside the title only when the whole title and its whole label fit there (measured, in every language), else on a line of its own under the subtitle (the subtitle then on one line); its dot alone when its label does not fit in the banner above the strip, and on cards of 200 px or less. The mini card's expand / collapse button is a 24 px frosted round in the banner's top-right corner, the scene standing left of it.
- Night banner when the sun is below the horizon (`sun.sun`) or with the dark theme; still forced with `illustration_theme: day | night`.
- Night picture with the dark theme even while the sun is up.

### Fixes
- **Whole device names**: the transport tag (Thread, Wi-Fi, Ethernet) moves to the state line, after the state or under it when both do not fit, so the name has the tile's width and goes on to a second line rather than be cut (« Kids room se… »); the tiles stay two per row down to a 390 px card.

## 1.0.0 - 2026-11-16

### Features
- **Matter Card** (`custom:matter-card`): every node of Home Assistant's [Matter integration](https://www.home-assistant.io/integrations/matter/) (Matter Server), found in the device registry, as a 56 px tile: the icon of its main entity, its name, a state line (its state with its power, Wi-Fi signal, Thread router role or battery), a coloured transport tag (Thread, Wi-Fi, Ethernet) and a status dot. Healthy tiles stay neutral; only issues are coloured: a low battery in amber, an unavailable node in red (« Unavailable · 1 h »).
- Animated banner: the Matter hub linked to its devices by flowing dashes, packets pulsing along the strip; when a node is unavailable, a device and its link turn red and blink. Night banner with the dark theme, or forced with `illustration_theme: day | night`; `illustration: false` gives a classic header; `prefers-reduced-motion` is honoured.
- Banner statistics: Matter Server version (from its update entity), node count and fabric count; status chips under the banner (online, unavailable, low battery) with the fabrics' names on the right.
- Thread network tile: network name, channel, PAN ID and border routers of the preferred dataset of the [Thread integration](https://www.home-assistant.io/integrations/thread/) (`thread/list_datasets`, `thread/discover_routers`), else what the Thread nodes report; its node count.
- Node popup at the top of the card, from the Matter integration's `matter/node_diagnostics` command: node ID, vendor and product, firmware, network, role, IP and MAC addresses, Wi-Fi signal, last seen, fabrics, and a button to the device page; closed by a click elsewhere, Escape, or when the card leaves the page.
- « Commission device » button (administrators), opening Home Assistant's Matter add-device dialog.
- **Matter Mini Card** (`custom:matter-mini-card`): the Matter badge, the network status (« Healthy », « 2 issues »), the Thread / Wi-Fi / Ethernet counts and the issues as chips, with a detail button that unfolds the full card and folds back on a click elsewhere.
- Options: `title`, `sort` (by name or issues first), `columns`, `battery_threshold`, `show_thread`, `show_commission`, `show_bridged`, `illustration`, `illustration_theme`, `zoom`, `language`, and `exclude` (YAML only).
- Visual editors for both cards, the mini card's with the full card's options; 22 languages, with only English in the bundle and each other language loaded on demand.
