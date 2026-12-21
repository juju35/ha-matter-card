// ---------------------------------------------------------------------------
// The network map: Home Assistant's Matter controller in the centre, the bridges and routers on the inner ring, the
// devices outside next to their parent (the same 452 × 214 frame as the Zigbee card's mesh map)
// ---------------------------------------------------------------------------
import { MATTER } from "./core.js";
import { esc } from "./helpers.js";

export const MATTER_MAP_W = 452;
export const MATTER_MAP_H = 214;
export const MATTER_R_IN = 64;
export const MATTER_R_OUT = 96;
// Thread roles that route: such a node stands on the inner ring.
export const THREAD_ROUTER_ROLES = ["router", "leader", "routing_end_device"];

// The map's nodes, from the card's infos: `nodes` are the Matter nodes, `bridged` the bridged devices drawn under each
// bridge (bridge id → infos: none without show_bridged), `counts` how many devices each bridge exposes (its badge,
// drawn or not). Only a bridge and a Thread router are hubs of the inner ring, linked to the controller; every other
// node is a leaf of the outer ring: a Thread node that does not route, linked to the controller (Home Assistant does
// not tell which router a Thread end device is attached to), a Wi-Fi, Ethernet or unknown node, with a grey link to
// the controller, and a bridged device, linked to its bridge. `link` is the line's kind: thread (dashed), bridged or
// ip (Wi-Fi, Ethernet, unknown).
export const matterMapNet = (nodes, bridged, counts = bridged) => {
  const hubs = [];
  const leaves = [];
  for (const i of nodes) {
    const count = (counts.get(i.id) || []).length;
    const thread = i.transport === "thread";
    const router = thread && THREAD_ROUTER_ROLES.includes(i.role);
    const hub = i.isBridge || count > 0 || router;
    const entry = { id: i.id, name: i.name, info: i, level: i.level, parent: null, link: thread ? "thread" : "ip", count };
    (hub ? hubs : leaves).push(entry);
  }
  for (const i of nodes) {
    for (const k of bridged.get(i.id) || []) leaves.push({ id: k.id, name: k.name, info: k, level: k.level, parent: i.id, link: "bridged", count: 0 });
  }
  return { hubs, leaves };
};

// Positions of every node on the map, as the Zigbee card's. The hubs are spread evenly on the inner ring from the
// right; the leaves on the outer ring, in the order of their parent's angle (those of the controller last, together),
// the whole ring turned so that each one sits as close as possible to its parent. Beyond 8 hubs or 24 leaves the rings
// stretch sideways (the map is wider than tall); past about 150 nodes the outer ring gets too crowded to read.
// `loc` is the card's locale: names sort as in the grid, never by the browser's own locale, so the same network gives
// the same map everywhere (ties by id).
export const layoutMatterMap = (net, loc = "en") => {
  const cx = MATTER_MAP_W / 2;
  const cy = MATTER_MAP_H / 2;
  const byName = (a, b) => String(a.name).localeCompare(String(b.name), loc, { sensitivity: "base" }) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const hubs = [...net.hubs].sort(byName);
  const sx = Math.min(2.1, Math.max(1, hubs.length / 8, net.leaves.length / 24));
  const pos = new Map();
  const at = (r, a) => ({ x: +(cx + r * sx * Math.cos(a)).toFixed(1), y: +(cy + r * Math.sin(a)).toFixed(1), a });
  hubs.forEach((n, i) => {
    pos.set(n.id, at(MATTER_R_IN, (i * 2 * Math.PI) / hubs.length));
  });
  const want = (n) => (n.parent ? (pos.get(n.parent)?.a ?? null) : null);
  const sorted = [...net.leaves].sort((a, b) => (want(a) ?? 99) - (want(b) ?? 99) || byName(a, b));
  const step = (2 * Math.PI) / Math.max(1, sorted.length);
  let s = 0;
  let c = 0;
  sorted.forEach((n, i) => {
    const w = want(n);
    if (w === null) return;
    s += Math.sin(w - i * step);
    c += Math.cos(w - i * step);
  });
  const offset = s || c ? Math.atan2(s, c) : 0;
  sorted.forEach((n, i) => {
    pos.set(n.id, at(MATTER_R_OUT, offset + i * step));
  });
  return { pos, sx, cx, cy };
};

// The map's SVG. `labels` holds the accessible texts: the map's, the controller's and the bridges' badge
// (a function of the count). `down`: the controller answers for no node (red, as the Zigbee card's coordinator).
// `loc`: the card's locale, for the order of the nodes.
export const matterMapSvg = (net, labels, down = false, loc = "en") => {
  const { pos, sx, cx, cy } = layoutMatterMap(net, loc);
  const line = (n, flow) => {
    const a = n.parent ? pos.get(n.parent) : { x: cx, y: cy };
    const b = pos.get(n.id);
    const cls = `${n.link}${n.level === "alert" ? " down" : ""}${flow ? " flow" : ""}`;
    return a && b ? `<line class="${cls}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>` : "";
  };
  const node = (n, inner) => {
    const p = pos.get(n.id);
    return `<g class="node" role="button" tabindex="0" data-node="${esc(n.id)}" aria-label="${esc(n.name)}"><title>${esc(n.name)}</title><circle class="hit" cx="${p.x}" cy="${p.y}" r="11"/>${inner(p)}</g>`;
  };
  // What needs a look blinks, not a node offline within its grace period.
  const blink = (n) => (n.level === "ok" || n.info.grace ? "" : " blink");
  // The badge grows with its number: 1 to 9, 10 to 99, then « 99+ » in a smaller type.
  const badge = (n, p) => {
    if (!n.count) return "";
    const wide = n.count > 99;
    const r = wide ? 8 : n.count > 9 ? 7 : 6;
    return `<g class="count${wide ? " wide" : ""}" aria-label="${esc(labels.count(n.count))}"><circle cx="${p.x + 8}" cy="${p.y - 8}" r="${r}"/><text x="${p.x + 8}" y="${p.y - 8}">${wide ? "99+" : n.count}</text></g>`;
  };
  const controller = down && labels.down ? `${labels.controller}, ${labels.down}` : labels.controller;
  return `<svg class="mesh" viewBox="0 0 ${MATTER_MAP_W} ${MATTER_MAP_H}" width="${MATTER_MAP_W}" height="${MATTER_MAP_H}" role="img" aria-label="${esc(labels.map)}">
      <g class="rings"><ellipse cx="${cx}" cy="${cy}" rx="${MATTER_R_IN * sx}" ry="${MATTER_R_IN}"/><ellipse class="outer" cx="${cx}" cy="${cy}" rx="${MATTER_R_OUT * sx}" ry="${MATTER_R_OUT}"/></g>
      <g class="twigs">${net.leaves.map((n) => line(n, false)).join("")}</g>
      <g class="trunk">${net.hubs.map((n) => line(n, true)).join("")}</g>
      <g class="leaves">${net.leaves.map((n) => node(n, (p) => `<circle class="leaf ${n.level}${blink(n)}" cx="${p.x}" cy="${p.y}" r="${n.level === "alert" ? 5 : 4.5}"/>`)).join("")}</g>
      <g class="hubs">${net.hubs.map((n) => node(n, (p) => `<circle class="hub ${n.level}${blink(n)}" cx="${p.x}" cy="${p.y}" r="8"/>${badge(n, p)}`)).join("")}</g>
      <g class="core-node" role="img" aria-label="${esc(controller)}"><title>${esc(controller)}</title>
        <circle class="core${down ? " down" : ""}" cx="${cx}" cy="${cy}" r="15"/>
        <path class="mark" transform="translate(${cx - 8} ${cy - 8}) scale(0.03125)" d="${MATTER}"/></g>
    </svg>`;
};
