// Every capture of screenshots/: the stills (stills.mjs) and the GIFs (animations.mjs), each with its dark twin. The
// screenshots test reads it to flag a file of screenshots/ that no script produces any more.
// A light shot and its dark twin, both in English.
const pair = (file, extra = {}) => [
  { file, theme: "light", ...extra },
  { file: `${file}-dark`, theme: "dark", ...extra },
];

export const FULL = 480;
export const MINI = 400;
export const SHOTS = [
  // The full card: one node unavailable (its device blinks red in the banner), one low battery.
  ...pair("card", { tag: "matter-card", config: {} }),
  // Every node online.
  ...pair("card-healthy", { tag: "matter-card", config: {}, hass: { healthy: true } }),
  // The popup of a node, at the top of the card.
  ...pair("card-detail", { tag: "matter-card", config: {}, clicks: ['.tile[data-node="dev_lock"]'] }),
  // The Map tab: the controller in the centre, the bridge and the routers around it, the devices outside; the
  // « Needs attention » list unfolded under it.
  ...pair("card-map", { tag: "matter-card", config: { default_tab: "map", show_bridged: true }, clicks: ['[data-action="attn"]'] }),
  // Without the illustration, issues first.
  ...pair("card-classic", { tag: "matter-card", config: { illustration: false, sort: "status" } }),
  // The mini card, with issues and healthy, and the same card unfolded by its detail button.
  ...pair("mini-card", { tag: "matter-mini-card", config: {}, width: MINI }),
  ...pair("mini-card-healthy", { tag: "matter-mini-card", config: {}, hass: { healthy: true }, width: MINI }),
  ...pair("mini-card-zoom", { tag: "matter-mini-card", config: {}, clicks: [".zoom"] }),
];


export const GIFS = [
  // The banner of a healthy network: the hub and its devices, packets flowing along the links and the strip.
  { name: "banner", tag: "matter-card", width: 480, banner: true, config: {}, hass: { healthy: true } },
  // A node unavailable: its device and its link turn red, the device blinks.
  { name: "banner-unavailable", tag: "matter-card", width: 480, banner: true, config: {} },
];
