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

// The map's nodes, from the card's infos: `nodes` are the Matter nodes, `bridged` the devices each bridge exposes
// (bridge id → infos). A bridge, a Thread router or a node on Wi-Fi or Ethernet is a hub of the inner ring, linked to
// the controller; a Thread node that does not route is a leaf of the outer ring, also linked to the controller (Home
// Assistant does not tell which router a Thread end device is attached to); a bridged device is a leaf linked to its
// bridge. `link` is the line's kind: thread (dashed), bridged or ip (Wi-Fi, Ethernet).
export const matterMapNet = (nodes, bridged) => {
  const hubs = [];
  const leaves = [];
  for (const i of nodes) {
    const kids = bridged.get(i.id) || [];
    const thread = i.transport === "thread";
    const router = thread && THREAD_ROUTER_ROLES.includes(i.role);
    const hub = i.isBridge || kids.length > 0 || router || !thread;
    const entry = { id: i.id, name: i.name, info: i, level: i.level, parent: null, link: thread ? "thread" : "ip", count: kids.length };
    (hub ? hubs : leaves).push(entry);
  }
  for (const i of nodes) {
    for (const k of bridged.get(i.id) || []) leaves.push({ id: k.id, name: k.name, info: k, level: k.level, parent: i.id, link: "bridged", count: 0 });
  }
  return { hubs, leaves };
};

// Positions of every node on the map. The hubs are spread evenly on the inner ring; the leaves on the outer ring, in
// the order of their parent's angle (those of the controller last, together), the whole ring turned so that each one
// sits as close as possible to its parent. Beyond 8 hubs or 24 leaves the rings stretch sideways (the map is wider
// than tall).
export const layoutMatterMap = (net) => {
  const cx = MATTER_MAP_W / 2;
  const cy = MATTER_MAP_H / 2;
  const byName = (a, b) => a.name.localeCompare(b.name);
  const hubs = [...net.hubs].sort(byName);
  const sx = Math.min(2.1, Math.max(1, hubs.length / 8, net.leaves.length / 24));
  const pos = new Map();
  const at = (r, a) => ({ x: +(cx + r * sx * Math.cos(a)).toFixed(1), y: +(cy + r * Math.sin(a)).toFixed(1), a });
  hubs.forEach((n, i) => {
    pos.set(n.id, at(MATTER_R_IN, (i * 2 * Math.PI) / hubs.length - Math.PI / 2));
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
  const offset = s || c ? Math.atan2(s, c) : Math.PI / 2;
  sorted.forEach((n, i) => {
    pos.set(n.id, at(MATTER_R_OUT, offset + i * step));
  });
  return { pos, sx, cx, cy };
};

// The map's SVG. `labels` holds the accessible texts: the map's, the controller's and the bridges' badge
// (a function of the count).
export const matterMapSvg = (net, labels) => {
  const { pos, sx, cx, cy } = layoutMatterMap(net);
  const line = (n) => {
    const a = n.parent ? pos.get(n.parent) : { x: cx, y: cy };
    const b = pos.get(n.id);
    const cls = `${n.link}${n.level === "alert" ? " down" : ""}${n.link === "thread" && !n.parent && net.hubs.includes(n) ? " flow" : ""}`;
    return a && b ? `<line class="${cls}" x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}"/>` : "";
  };
  const node = (n, inner) => {
    const p = pos.get(n.id);
    return `<g class="node" role="button" tabindex="0" data-node="${esc(n.id)}" aria-label="${esc(n.name)}"><title>${esc(n.name)}</title><circle class="hit" cx="${p.x}" cy="${p.y}" r="11"/>${inner(p)}</g>`;
  };
  const blink = (n) => (n.level === "ok" ? "" : " blink");
  const badge = (n, p) =>
    n.count
      ? `<g class="count" aria-label="${esc(labels.count(n.count))}"><circle cx="${p.x + 8}" cy="${p.y - 8}" r="6"/><text x="${p.x + 8}" y="${p.y - 8}">${n.count > 99 ? "99+" : n.count}</text></g>`
      : "";
  return `<svg class="mesh" viewBox="0 0 ${MATTER_MAP_W} ${MATTER_MAP_H}" role="img" aria-label="${esc(labels.map)}">
      <g class="rings"><ellipse cx="${cx}" cy="${cy}" rx="${MATTER_R_IN * sx}" ry="${MATTER_R_IN}"/><ellipse class="outer" cx="${cx}" cy="${cy}" rx="${MATTER_R_OUT * sx}" ry="${MATTER_R_OUT}"/></g>
      <g class="twigs">${net.leaves.map(line).join("")}</g>
      <g class="trunk">${net.hubs.map(line).join("")}</g>
      <g class="leaves">${net.leaves.map((n) => node(n, (p) => `<circle class="leaf ${n.level}${blink(n)}" cx="${p.x}" cy="${p.y}" r="${n.level === "alert" ? 5 : 4.5}"/>`)).join("")}</g>
      <g class="hubs">${net.hubs.map((n) => node(n, (p) => `<circle class="hub ${n.level}${blink(n)}" cx="${p.x}" cy="${p.y}" r="8"/>${badge(n, p)}`)).join("")}</g>
      <g class="core-node" aria-label="${esc(labels.controller)}"><title>${esc(labels.controller)}</title>
        <circle class="core" cx="${cx}" cy="${cy}" r="15"/>
        <path class="mark" transform="translate(${cx - 8} ${cy - 8}) scale(0.03125)" d="${MATTER}"/></g>
    </svg>`;
};
