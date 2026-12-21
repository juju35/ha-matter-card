import assert from "node:assert/strict";
import { test } from "node:test";
import { mockHass, NOW } from "../scripts/screenshots/mock.mjs";
import { load } from "./load.mjs";

const mc = load([
  "matterId",
  "matterDevices",
  "deviceEntities",
  "nodeInfo",
  "summaryOf",
  "fabricsOf",
  "threadOf",
  "refreshDiagnostics",
  "refreshThread",
  "subscribeRouters",
  "unsubscribeRouters",
  "store",
  "plural",
  "serverVersion",
  "STRINGS",
  "MatterCard",
  "MatterMiniCard",
  "MatterCardEditor",
  "MatterMiniCardEditor",
  "matterMapNet",
  "matterMapSvg",
  "layoutMatterMap",
  "lastRoles",
  "MATTER_MAP_W",
  "MATTER_MAP_H",
  "document",
  "window",
  "history",
]);

// The websocket answers of the mock, in the shared store, as if the cards had asked them.
const settle = () => new Promise((r) => setTimeout(r, 0));
const withData = async (hass = mockHass()) => {
  mc.store.diag.clear();
  mc.store.thread.at = 0;
  mc.store.thread.datasets = null;
  const { nodes } = mc.matterDevices(hass);
  mc.refreshDiagnostics(hass, nodes.map((d) => mc.nodeInfo(hass, d)));
  mc.refreshThread(hass);
  for (let i = 0; i < 10; i++) await settle();
  return hass;
};
const card = (Cls, config = {}, hass = mockHass()) => {
  const el = new Cls();
  el._now = () => NOW;
  el._config = { type: "custom:x", ...config };
  el._hass = hass;
  el._update = () => {};
  return el;
};
const render = (el) => {
  el._collect();
  return el._render();
};
const text = (html) => html.replace(/<style>[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

test("a Matter device identifier gives its node id, and the endpoint of a bridged device", () => {
  assert.deepEqual({ ...mc.matterId({ identifiers: [["matter", "deviceid_8E2F31A4C0B6D795-000000000000000A-MatterNodeDevice"]] }) }, { node: 10, endpoint: null });
  assert.deepEqual({ ...mc.matterId({ identifiers: [["matter", "serial_X"], ["matter", "deviceid_8E2F31A4C0B6D795-000000000000000A-12"]] }) }, { node: 10, endpoint: 12 });
  assert.equal(mc.matterId({ identifiers: [["zha", "00:11"]] }), null);
});

test("the nodes are the Matter devices of the registry; bridged devices go under their bridge; exclude leaves some out", () => {
  const hass = mockHass();
  const { nodes, bridged } = mc.matterDevices(hass);
  assert.equal(nodes.length, 8);
  assert.ok(!nodes.some((d) => d.id === "dev_other"));
  assert.equal(bridged.get("dev_bridge").length, 4);
  assert.equal(mc.matterDevices(hass, { exclude: ["dev_lamp", "desk plug"] }).nodes.length, 6);
});

test("a node's main entity, battery, power, Wi-Fi signal and Thread role", () => {
  const hass = mockHass();
  const lamp = mc.deviceEntities(hass, "dev_lamp");
  assert.equal(lamp.main, "light.living_room_lamp");
  assert.equal(lamp.role, "sensor.living_room_lamp_routing_role");
  const door = mc.deviceEntities(hass, "dev_door");
  assert.equal(door.main, "binary_sensor.patio_door");
  assert.equal(door.battery, "sensor.patio_door_battery");
  assert.equal(mc.deviceEntities(hass, "dev_plug").power, "sensor.desk_plug_power");
  assert.equal(mc.deviceEntities(hass, "dev_lock").rssi, "sensor.entrance_lock_rssi");
  // The temperature, not the battery, is the main entity of a sensor.
  assert.equal(mc.deviceEntities(hass, "dev_kids").main, "sensor.kids_room_temperature");
});

test("levels: unavailable is an alert, a battery under the threshold a warning; the transport without diagnostics", () => {
  const hass = mockHass();
  const info = (id, opts) => mc.nodeInfo(hass, hass.devices[id], opts);
  assert.equal(info("dev_kids").level, "alert");
  const pending = info("dev_kids", { graceHours: 1, now: NOW - 1 });
  assert.equal(pending.level, "warn");
  assert.equal(pending.available, false);
  assert.equal(mc.summaryOf([pending]).issues, 0);
  assert.equal(mc.summaryOf([pending]).online, 0);
  assert.equal(info("dev_kids", { graceHours: 1, now: NOW }).level, "alert");
  assert.equal(info("dev_kids").since, NOW - 60 * 60000);
  // Home Assistant restarted since: the Matter server's last seen ends the grace period (an hour later).
  assert.equal(info("dev_kids", { graceHours: 24, now: NOW, lastSeen: NOW - 24.5 * 3600000 }).grace, true);
  assert.equal(info("dev_kids", { graceHours: 24, now: NOW, lastSeen: NOW - 26 * 3600000 }).level, "alert");
  assert.equal(info("dev_blind").level, "warn");
  assert.equal(info("dev_blind", { threshold: 10 }).level, "ok");
  assert.equal(info("dev_lamp").level, "ok");
  // Read from the diagnostic sensors until the diagnostics are in.
  assert.equal(info("dev_lamp").transport, "thread");
  assert.equal(info("dev_lock").transport, "wifi");
  assert.equal(info("dev_bridge").transport, "unknown");
  assert.equal(info("dev_bridge", { diag: { network_type: "ethernet", node_type: "bridge" } }).transport, "ethernet");
  assert.equal(info("dev_bridge", { bridged: [1, 2] }).isBridge, true);
});

test("`offline_grace_hours`: a device offline for less is counted apart, orange, and no issue (#27)", async () => {
  const hass = await withData();
  const el = card(mc.MatterCard, { offline_grace_hours: 24 }, hass);
  const html = render(el);
  assert.equal(el._summary.unavailable, 0);
  assert.equal(el._summary.recent, 1);
  assert.match(html, /Recently offline: 1/);
  assert.match(html, /class="tile lvl-warn"[^>]*data-node="dev_kids"/);
  assert.doesNotMatch(html, /class="dev down"/);
  const map = render(card(mc.MatterCard, { offline_grace_hours: 24, default_tab: "map" }, hass));
  assert.doesNotMatch(map, /data-key="r-dev_kids"/);
  assert.match(map, /data-node="dev_kids"[^>]*>(?:(?!<\/g>).)*class="(?:leaf|hub) warn"/s);
  assert.match(render(card(mc.MatterMiniCard, { offline_grace_hours: 24 }, hass)), /pill warn">.*Recently offline: 1/s);
  assert.doesNotMatch(render(card(mc.MatterCard, {}, hass)), /Recently offline/);
});

test("node diagnostics are asked once per node through matter/node_diagnostics, then kept", async () => {
  const hass = mockHass();
  const asked = [];
  const call = hass.callWS;
  hass.callWS = (msg) => {
    asked.push(msg);
    return call(msg);
  };
  await withData(hass);
  assert.equal(asked.filter((m) => m.type === "matter/node_diagnostics").length, 8);
  assert.ok(asked.every((m) => m.type !== "matter/node_diagnostics" || typeof m.device_id === "string"));
  assert.equal(mc.store.diag.get("dev_lock").data.network_type, "wifi");
  // Asked again: nothing new.
  const { nodes } = mc.matterDevices(hass);
  mc.refreshDiagnostics(hass, nodes.map((d) => mc.nodeInfo(hass, d)));
  await settle();
  assert.equal(asked.filter((m) => m.type === "matter/node_diagnostics").length, 8);
  assert.ok(asked.some((m) => m.type === "thread/list_datasets"));
});

test("a non-admin user gets no Thread dataset and no commission button", async () => {
  const hass = mockHass({ admin: false });
  const asked = [];
  hass.callWS = async (msg) => {
    asked.push(msg.type);
    return {};
  };
  mc.store.thread.at = 0;
  mc.refreshThread(hass);
  await settle();
  assert.ok(!asked.includes("thread/list_datasets"));
  assert.doesNotMatch(render(card(mc.MatterCard, {}, hass)), /Commission device/);
});

test("summary, fabrics and the Thread network", async () => {
  const hass = await withData();
  const el = card(mc.MatterCard, {}, hass);
  el._collect();
  assert.deepEqual({ ...el._summary, count: { ...el._summary.count } }, {
    total: 8, online: 7, recent: 0, unavailable: 1, lowBattery: 1, issues: 2, count: { thread: 5, wifi: 2, ethernet: 1, unknown: 0 },
  });
  assert.deepEqual([...el._fabrics], ["HA", "Apple Home"]);
  const th = el._thread;
  assert.equal(th.name, "Home-Thread");
  assert.equal(th.channel, 25);
  assert.equal(th.pan, "0x1A2B");
  assert.equal(th.nodes, 5);
  // One Thread node down: the network tile stays neutral.
  assert.equal(th.level, "ok");
});

test("border routers: those of the preferred dataset's extended PAN id, from thread/discover_routers", async () => {
  const hass = mockHass();
  mc.store.routers.failed = false;
  mc.subscribeRouters(hass);
  for (let i = 0; i < 5; i++) await settle();
  assert.equal(mc.store.routers.map.size, 2);
  const infos = [];
  const th = mc.threadOf(infos, { extended_pan_id: "1A2B3C4D5E6F7A8B", network_name: "X" }, [...mc.store.routers.map.values(), { extended_pan_id: "ffff", extended_address: "zz" }], hass);
  assert.equal(th.routers, 2);
  mc.unsubscribeRouters();
  assert.equal(mc.store.routers.map.size, 0);
});

test("the Thread network without the dataset (non-admin): name and channel from the nodes", () => {
  const hass = mockHass();
  hass.states["sensor.lamp_channel"] = { entity_id: "sensor.lamp_channel", state: "15", attributes: {} };
  hass.entities["sensor.lamp_channel"] = { entity_id: "sensor.lamp_channel", device_id: "dev_lamp", platform: "matter", translation_key: "thread_channel", entity_category: "diagnostic" };
  hass.entities = { ...hass.entities };
  const infos = [mc.nodeInfo(hass, hass.devices.dev_lamp, { diag: { network_type: "thread", network_name: "Mesh" } })];
  const th = mc.threadOf(infos, null, null, hass);
  assert.equal(th.name, "Mesh");
  assert.equal(th.channel, 15);
  assert.equal(th.pan, null);
  assert.equal(th.routers, null);
});

test("the full card: banner stats, status chips, fabrics, Thread tile, one tile per node and the commission button", async () => {
  const hass = await withData();
  const html = render(card(mc.MatterCard, {}, hass));
  const txt = text(html);
  assert.match(txt, /Matter devices/);
  assert.match(html, /<span>Server 8\.1<\/span><span>8 nodes<\/span><span>2 fabrics<\/span>/);
  assert.match(txt, /7 \/ 8 online 1 unavailable 1 low battery HA · Apple Home/);
  assert.match(txt, /Thread · Home-Thread Channel 25 · PAN 0x1A2B/);
  assert.equal((html.match(/data-node="/g) || []).length, 8);
  assert.match(txt, /Kids room sensor Unavailable · 1 h Thread/);
  assert.match(txt, /Bedroom blind Battery 18% Thread/);
  assert.match(txt, /Desk plug On · 12\.4 W Thread/);
  assert.match(txt, /Entrance lock Locked · −58 dBm Wi-Fi/);
  assert.match(txt, /Living room lamp On · router Thread/);
  assert.match(txt, /Patio door Closed · 88% Thread/);
  assert.match(txt, /Bridge 4 endpoints Ethernet/);
  assert.match(html, /class="tile lvl-alert"[^>]*data-node="dev_kids"/);
  assert.match(html, /class="tile lvl-warn"[^>]*data-node="dev_blind"/);
  assert.match(html, /Commission device/);
  // The unavailable node blinks red in the banner; a healthy network has none.
  assert.match(html, /class="dev down"/);
  assert.doesNotMatch(render(card(mc.MatterCard, {}, await withData(mockHass({ healthy: true })))), /class="dev down"/);
});

test("sort, columns, show_thread, show_commission, show_bridged and illustration", async () => {
  const hass = await withData();
  const order = (html) => [...html.matchAll(/data-node="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(order(render(card(mc.MatterCard, {}, hass))).slice(0, 2), ["dev_blind", "dev_bridge"]);
  assert.deepEqual(order(render(card(mc.MatterCard, { sort: "status" }, hass))).slice(0, 2), ["dev_kids", "dev_blind"]);
  assert.match(render(card(mc.MatterCard, { columns: 3 }, hass)), /--cols:3/);
  assert.doesNotMatch(render(card(mc.MatterCard, { show_thread: false }, hass)), /data-key="thread"/);
  assert.match(render(card(mc.MatterCard, {}, hass)), /data-key="thread"/);
  assert.doesNotMatch(render(card(mc.MatterCard, { show_commission: false }, hass)), /Commission device/);
  assert.equal((render(card(mc.MatterCard, { show_bridged: true }, hass)).match(/data-node="/g) || []).length, 12);
  const classic = render(card(mc.MatterCard, { illustration: false }, hass));
  assert.doesNotMatch(classic, /class="scene"/);
  assert.match(classic, /<div class="header"><div class="badge s-alert">/);
});

test("the Matter badge's colour is the network's status, on both cards", async () => {
  const issues = await withData();
  const healthy = await withData(mockHass({ healthy: true }));
  assert.match(render(card(mc.MatterCard, {}, issues)), /class="badge s-alert"/);
  assert.match(render(card(mc.MatterCard, {}, healthy)), /class="badge s-ok"/);
  assert.match(render(card(mc.MatterMiniCard, {}, issues)), /class="badge s-alert"/);
  assert.match(render(card(mc.MatterMiniCard, {}, healthy)), /class="badge s-ok"/);
});

test("the mini card: the full card's banner, or its classic layout without the illustration", async () => {
  const hass = await withData();
  const html = render(card(mc.MatterMiniCard, {}, hass));
  assert.match(html, /class="banner"/);
  assert.match(html, /class="scene"/);
  assert.match(html, /class="dev down"/);
  const classic = render(card(mc.MatterMiniCard, { illustration: false }, hass));
  assert.doesNotMatch(classic, /class="scene"/);
  assert.match(render(card(mc.MatterMiniCard, { illustration_theme: "night" }, hass)), /class="banner night"/);
});

test("night banner: the dark theme alone, whatever the sun", () => {
  const sun = (state, dark = false) => {
    const h = mockHass({ dark });
    return { ...h, states: { ...h.states, "sun.sun": { entity_id: "sun.sun", state, attributes: {} } } };
  };
  assert.doesNotMatch(render(card(mc.MatterCard, {}, sun("below_horizon"))), /banner night/);
  assert.match(render(card(mc.MatterCard, {}, sun("below_horizon", true))), /class="banner night"/);
  assert.match(render(card(mc.MatterCard, {}, sun("above_horizon", true))), /class="banner night"/);
  assert.doesNotMatch(render(card(mc.MatterCard, {}, sun("above_horizon"))), /banner night/);
  assert.doesNotMatch(render(card(mc.MatterCard, { illustration_theme: "day" }, sun("above_horizon", true))), /banner night/);
  assert.match(render(card(mc.MatterCard, { illustration_theme: "night" }, sun("above_horizon"))), /class="banner night"/);
  assert.doesNotMatch(render(card(mc.MatterCard, { illustration_theme: "day" }, sun("below_horizon"))), /banner night/);
});

test("night banner: forced, else the dark theme", () => {
  assert.match(render(card(mc.MatterCard, { illustration_theme: "night" })), /class="banner night"/);
  assert.match(render(card(mc.MatterCard, {}, mockHass({ dark: true }))), /class="banner night"/);
  assert.doesNotMatch(render(card(mc.MatterCard, { illustration_theme: "day" }, mockHass({ dark: true }))), /banner night/);
});

test("a click on a node opens its popup at the top of the card; a click elsewhere, Escape or leaving the page closes it", async () => {
  const hass = await withData();
  const el = card(mc.MatterCard, {}, hass);
  el._collect();
  const tile = { dataset: { node: "dev_lock" } };
  el._click({ composedPath: () => [tile], detail: 1 });
  const html = el._render();
  assert.match(html, /class="backdrop"/);
  const txt = text(html);
  assert.match(txt, /Node ID 0x0007 \(7\)/);
  assert.match(txt, /Vendor Keystone/);
  assert.match(txt, /Firmware 5\.0\.3/);
  assert.match(txt, /Network Wi-Fi/);
  assert.match(txt, /IP address 192\.168\.1\.42, fe80::1a2b:3cff:fe4d:5e6f/);
  assert.match(txt, /Signal −58 dBm/);
  assert.match(txt, /Fabrics HA, Apple Home/);
  el._onOutside({ composedPath: () => [] });
  assert.equal(el._detail, null);
  el._click({ composedPath: () => [tile], detail: 1 });
  el._onKey({ key: "Escape", stopPropagation() {} });
  assert.equal(el._detail, null);
  el._click({ composedPath: () => [tile], detail: 1 });
  el.disconnectedCallback();
  assert.equal(el._detail, null);
});

test("the popup of an unavailable node says since when; its button opens the device page", async () => {
  const hass = await withData();
  const el = card(mc.MatterCard, {}, hass);
  el._collect();
  el._click({ composedPath: () => [{ dataset: { node: "dev_kids" } }], detail: 1 });
  const txt = text(el._render());
  assert.match(txt, /Unavailable · 1 h/);
  assert.match(txt, /Last seen 1 hour ago/);
  el._click({ composedPath: () => [{ dataset: { nav: "/config/devices/device/dev_kids" } }], detail: 1 });
  assert.equal(mc.history.last, "/config/devices/device/dev_kids");
  assert.equal(el._detail, null);
});

test("the commission button opens Home Assistant's Matter add-device page; the Thread tile its Thread page", () => {
  const el = card(mc.MatterCard);
  el._click({ composedPath: () => [{ dataset: { nav: "/config/matter/add" } }], detail: 1 });
  assert.equal(mc.history.last, "/config/matter/add");
  assert.match(render(el), /data-nav="\/config\/matter\/add"/);
  assert.match(render(el), /data-nav="\/config\/thread"/);
});

test("no Matter device at all", () => {
  const html = render(card(mc.MatterCard, {}, { ...mockHass(), devices: {} }));
  assert.match(html, /No Matter device found/);
});

test("the mini card: the status, the transport chips and the issues", async () => {
  const html = render(card(mc.MatterMiniCard, {}, await withData()));
  const txt = text(html);
  assert.match(txt, /Matter 2 issues/);
  assert.match(txt, /5 Thread 2 Wi-Fi 1 Ethernet 1 unavailable 1 low battery/);
  // The status pill takes the badge's colour: an unreachable node is an alert.
  assert.match(html, /<div class="trow"><div class="name">Matter<\/div><span class="chip bst s-alert" role="img" title="2 issues" aria-label="2 issues">/);
  assert.match(html, /class="r pill alert"/);
  assert.doesNotMatch(html, /data-node=/);
  const ok = render(card(mc.MatterMiniCard, {}, await withData(mockHass({ healthy: true }))));
  assert.match(text(ok), /Matter Healthy/);
  assert.match(ok, /class="chip bst s-ok"/);
});

test("the mini card's detail button unfolds the full card; a click outside folds it back", () => {
  const el = card(mc.MatterMiniCard);
  el._collect();
  const zoom = { classList: { contains: (c) => c === "zoom" }, dataset: {} };
  el._click({ composedPath: () => [zoom], detail: 1, stopPropagation() {} });
  assert.equal(el._zoomed, true);
  assert.match(el._render(), /data-node=/);
  assert.deepEqual({ ...el.getGridOptions() }, { columns: 12, min_columns: 8 });
  // A node popup open: the click outside only closes the popup.
  el._click({ composedPath: () => [{ dataset: { node: "dev_lamp" } }], detail: 1 });
  const out = { composedPath: () => [] };
  el._onOutside(out);
  el._onFold(out);
  assert.equal(el._detail, null);
  assert.equal(el._zoomed, true);
  el._onFold({ composedPath: () => [] });
  assert.equal(el._zoomed, false);
  assert.deepEqual({ ...el.getGridOptions() }, { columns: 6, min_columns: 6 });
  assert.doesNotMatch(render(card(mc.MatterMiniCard, { zoom: false })), /class="zoom/);
  // Leaving the page folds it back.
  el._setZoom(true);
  el.disconnectedCallback();
  assert.equal(el._zoomed, false);
});

test("the editors keep the YAML minimal and the mini card's editor has the full card's options", () => {
  const ed = new mc.MatterCardEditor();
  let form;
  mc.document.createElement = (tag) => {
    form = { tag, listeners: {}, addEventListener(t, f) { this.listeners[t] = f; } };
    return form;
  };
  ed.appendChild = () => {};
  ed.dispatchEvent = (ev) => {
    ed.last = ev.detail.config;
  };
  ed.setConfig({ type: "custom:matter-card" });
  ed.hass = mockHass();
  assert.equal(form.data.columns, 2);
  assert.equal(form.data.show_thread, true);
  assert.equal(form.data.show_bridged, false);
  form.listeners["value-changed"]({
    stopPropagation() {},
    detail: { value: { type: "custom:matter-card", default_tab: "devices", columns: 2, sort: "status", show_thread: true, show_bridged: false, battery_threshold: 20, illustration_theme: "auto", title: "" } },
  });
  assert.deepEqual({ ...ed.last }, { type: "custom:matter-card", sort: "status" });
  const names = (schema) => schema.flatMap((s) => (s.schema ? names(s.schema) : [s.name]));
  const full = names(ed._schema());
  const mini = new mc.MatterMiniCardEditor();
  mini._config = {};
  const miniNames = names(mini._schema());
  for (const n of full) assert.ok(miniNames.includes(n), n);
  assert.ok(miniNames.includes("zoom") && !full.includes("zoom"));
  // Lists stay YAML only.
  assert.ok(!full.includes("exclude"));
});

test("the editor sets its form's data and schema again only when they change", () => {
  const ed = new mc.MatterCardEditor();
  let form;
  let sets = 0;
  mc.document.createElement = (tag) => {
    form = { tag, listeners: {}, addEventListener(t, f) { this.listeners[t] = f; } };
    let data;
    Object.defineProperty(form, "data", { get: () => data, set: (v) => { sets++; data = v; } });
    return form;
  };
  ed.appendChild = () => {};
  ed.setConfig({ type: "custom:matter-card" });
  ed.hass = mockHass();
  const schema = form.schema;
  const before = sets;
  ed.hass = mockHass();
  assert.equal(sets, before);
  assert.equal(form.schema, schema);
  ed.setConfig({ type: "custom:matter-card", columns: 3 });
  assert.equal(sets, before + 1);
});

test("the editor sets its schema and labels again once the language's translations are in", () => {
  const ed = new mc.MatterCardEditor();
  let form;
  mc.document.createElement = (tag) => (form = { tag, listeners: {}, addEventListener(t, f) { this.listeners[t] = f; } });
  ed.appendChild = () => {};
  // Until its file has loaded, a language reads the English texts (scripts/i18n-split.mjs).
  const fr = { ...mc.STRINGS.fr };
  for (const k of Object.keys(fr)) mc.STRINGS.fr[k] = mc.STRINGS.en[k];
  try {
    const config = { type: "custom:matter-card", language: "fr" };
    ed.setConfig(config);
    ed.hass = mockHass();
    const [schema, label] = [form.schema, form.computeLabel];
    assert.equal(label({ name: "language" }), mc.STRINGS.en.language);
    Object.assign(mc.STRINGS.fr, fr);
    // The redraw the translations loader asks for once the file is in.
    ed.setConfig(config);
    assert.notEqual(form.schema, schema);
    assert.notEqual(form.computeLabel, label);
    assert.ok(JSON.stringify(form.schema).includes(JSON.stringify(fr.lang_auto)));
    assert.equal(form.computeLabel({ name: "language" }), fr.language);
  } finally {
    Object.assign(mc.STRINGS.fr, fr);
  }
});

test("charter: no filled button — an outline on a see-through face, the main actions in the accent colour", async () => {
  const html = render(card(mc.MatterCard, {}, await withData()));
  const css = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");
  assert.ok(css, "the card's styles");
  for (const [, sel, body] of css.matchAll(/([^{}]*(?:button|\.btn|\.close|\.zoom)[^{}]*)\{([^}]*)\}/g)) {
    // Hover tints, and the frosted buttons on the illustrated banner, keep their face (ha-* charter).
    if (/:hover|\.banner/.test(sel)) continue;
    const bg = body.match(/background(?:-color)?:\s*([^;]+)/);
    if (bg) assert.match(bg[1].trim(), /^(none|transparent)$/, `${sel.trim()} is filled: ${bg[1]}`);
  }
  assert.match(css, /\.btn \{[^}]*border-radius: 18px;[^}]*border: 1px solid color-mix\(in srgb, var\(--primary-text-color, #212121\) 18%, transparent\)/);
  assert.match(css, /\.btn\.primary \{ border-color: color-mix\(in srgb, var\(--mc-accent\) 60%, transparent\)/);
  assert.match(html, /<button class="btn primary" data-nav="\/config\/matter\/add">/);
});

test("the device scan is kept per registry and exclude", () => {
  const hass = mockHass();
  const a = mc.matterDevices(hass, {});
  assert.equal(mc.matterDevices(hass, {}), a);
  const name = a.nodes[0].name_by_user || a.nodes[0].name;
  const b = mc.matterDevices(hass, { exclude: [name] });
  assert.notEqual(b, a);
  assert.equal(b.nodes.length, a.nodes.length - 1);
  // A new registry object: scanned again.
  assert.notEqual(mc.matterDevices({ ...hass, devices: { ...hass.devices } }, {}), a);
});

const LANGS = ["en", "fr", "de", "es", "sr", "sr-Latn", "it", "nl", "pt", "pl", "ro", "da", "sv", "bg", "ru", "uk", "hu", "sk", "cs", "sl", "lv", "el"];
const vars = (s) => s.match(/\{\w+\}/g)?.sort() ?? [];
const base = (k) => k.replace(/_(zero|one|two|few|many|other)$/, "");

test("every language has every English text, with the same placeholders", () => {
  assert.deepEqual([...Object.keys(mc.STRINGS)], LANGS);
  const en = mc.STRINGS.en;
  for (const l of LANGS) {
    const tr = mc.STRINGS[l];
    for (const k of Object.keys(en)) {
      if (/_(one|other)$/.test(k)) assert.ok(`${base(k)}_other` in tr, `${l}: ${base(k)}_other`);
      else assert.ok(k in tr, `${l}: ${k}`);
    }
    for (const [k, v] of Object.entries(tr)) {
      const ref = en[k] ?? en[`${base(k)}_other`];
      assert.ok(ref !== undefined, `${l}: unknown key ${k}`);
      assert.deepEqual(vars(v), vars(ref), `${l}: ${k}`);
    }
  }
});

test("plural forms: every category a language uses has its text or falls back to the other form", () => {
  const keys = Object.keys(mc.STRINGS.en).filter((k) => k.endsWith("_other")).map(base);
  for (const l of LANGS) {
    for (const key of keys) {
      for (const n of [0, 1, 2, 3, 5, 11, 21, 22, 25, 101, 1.5]) {
        const out = mc.plural({ language: l }, { language: l }, key, n);
        assert.ok(out.includes(String(n)), `${l} ${key} ${n}: ${out}`);
      }
    }
  }
  const p = (l, k, n) => mc.plural({ language: l }, { language: l }, k, n);
  assert.equal(p("en", "nodes", 1), "1 node");
  assert.equal(p("ru", "nodes", 5), "5 узлов");
  assert.equal(p("pl", "nodes", 3), "3 węzły");
  assert.equal(p("sl", "issues", 2), "2 težavi");
  assert.equal(p("sr", "border_routers", 22), "22 гранична рутера");
});

test("Matter Server version: from its update entity, the registry's update ids listed once", () => {
  const hass = mockHass();
  assert.equal(mc.serverVersion(hass), "8.1");
  // Another states object, the same registry: still found, nothing else walked.
  assert.equal(mc.serverVersion({ ...hass, states: { ...hass.states } }), "8.1");
  assert.equal(mc.serverVersion({ ...hass, states: { ...hass.states, "update.matter_server_update": undefined } }), null);
  // No registry (an old frontend): the states are read.
  assert.equal(mc.serverVersion({ states: hass.states }), "8.1");
  assert.equal(mc.serverVersion(null), null);
});

test("show_title / show_subtitle: hide the header's title and its stats line, the pill stays", () => {
  const el = new mc.MatterCard();
  const attrs = new Set();
  el.toggleAttribute = (n, on) => (on ? attrs.add(n) : attrs.delete(n));
  el._update = () => {};
  el.setConfig({ type: "custom:matter-card", show_title: false, show_subtitle: false });
  assert.deepEqual([...attrs].sort(), ["hide-subtitle", "hide-title"]);
  el.setConfig({ type: "custom:matter-card" });
  assert.deepEqual([...attrs], []);
  const html = render(card(mc.MatterCard));
  assert.match(html, /:host\(\[hide-title\]\) \.titles \.name/);
  assert.match(html, /:host\(\[hide-subtitle\]\) \.titles > \.stats/);
  const ed = new mc.MatterMiniCardEditor();
  ed.setConfig({ type: "custom:matter-mini-card" });
  const names = JSON.stringify(ed._schema.call({ _hass: null, _config: {}, constructor: mc.MatterMiniCardEditor }));
  for (const k of ["show_title", "show_subtitle"]) assert.ok(names.includes(`"${k}"`), k);
  for (const l of Object.keys(mc.STRINGS)) for (const k of ["show_title", "show_subtitle"]) assert.ok(mc.STRINGS[l][k], `${l}.${k}`);
});

test("the map: bridges and Thread routers on the inner ring, the other nodes and the bridged devices outside", async () => {
  const hass = await withData();
  const el = card(mc.MatterCard, { show_bridged: true }, hass);
  el._collect();
  const net = el._net;
  const ids = (list) => [...list.map((n) => n.id).sort()];
  assert.deepEqual(ids(net.hubs), ["dev_bridge", "dev_lamp", "dev_plug"]);
  assert.deepEqual(ids(net.leaves), ["dev_blind", "dev_bridge_1", "dev_bridge_2", "dev_bridge_3", "dev_bridge_4", "dev_door", "dev_kids", "dev_lock", "dev_strip"]);
  const of = (id) => [...net.hubs, ...net.leaves].find((n) => n.id === id);
  assert.equal(of("dev_bridge").count, 4);
  assert.equal(of("dev_bridge").link, "ip");
  assert.equal(of("dev_lamp").link, "thread");
  // A Thread end device and a Wi-Fi node hang from the controller, a bridged device from its bridge.
  assert.equal(of("dev_door").parent, null);
  assert.equal(of("dev_door").link, "thread");
  assert.equal(of("dev_lock").parent, null);
  assert.equal(of("dev_lock").link, "ip");
  assert.equal(of("dev_bridge_2").parent, "dev_bridge");
  assert.equal(of("dev_bridge_2").link, "bridged");
  // The map draws exactly the devices the header counts.
  assert.equal(net.hubs.length + net.leaves.length, el._summary.total);
  // Every node inside the 452 × 214 frame; each bridged device nearer its bridge than the opposite side.
  const { pos } = mc.layoutMatterMap(net);
  for (const [id, p] of pos) assert.ok(p.x > 0 && p.x < mc.MATTER_MAP_W && p.y > 0 && p.y < mc.MATTER_MAP_H, id);
  const b = pos.get("dev_bridge");
  const side = (p) => Math.sign(p.x - mc.MATTER_MAP_W / 2) * 2 + Math.sign(p.y - mc.MATTER_MAP_H / 2);
  for (const k of ["dev_bridge_1", "dev_bridge_2", "dev_bridge_3", "dev_bridge_4"]) {
    const p = pos.get(k);
    assert.ok(Math.hypot(p.x - b.x, p.y - b.y) < Math.hypot(p.x - (mc.MATTER_MAP_W - b.x), p.y - (mc.MATTER_MAP_H - b.y)), `${k} ${side(p)}`);
  }
});

test("without show_bridged, the map draws the nodes the header counts, the bridge's badge still counts its devices", async () => {
  const hass = await withData();
  const el = card(mc.MatterCard, { default_tab: "map" }, hass);
  const html = render(el);
  const net = el._net;
  assert.equal(net.hubs.length + net.leaves.length, el._summary.total);
  assert.equal(el._summary.total, 8);
  assert.ok(!net.leaves.some((n) => n.link === "bridged"));
  assert.equal(net.hubs.find((n) => n.id === "dev_bridge").count, 4);
  assert.match(html, /<g class="count" aria-label="4 endpoints">/);
  assert.doesNotMatch(html, /<line class="bridged/);
  assert.doesNotMatch(html, /class="ln bridged"/);
  // The header and the map tell the same health and count.
  const txt = text(html);
  assert.match(txt, /Matter devices 2 issues 8 nodes 3 bridges and routers/);
  assert.match(txt, /2 issues 75% healthy Thread · Matter/);
  assert.match(html, /aria-label="Network map: the Matter controller in the centre, 8 nodes around it"/);
  assert.equal((html.match(/<g class="node"/g) || []).length, 8);
});

test("a bridged device is drawn only under a drawn bridge: nested under the top one, left out with an excluded bridge", async () => {
  const hass = await withData();
  // A device bridged by a bridged device.
  hass.devices = { ...hass.devices, dev_nested: { ...hass.devices.dev_bridge_1, id: "dev_nested", name: "Nested light", via_device_id: "dev_bridge_1", identifiers: [["matter", "deviceid_8E2F31A4C0B6D795-000000000000000A-40"]] } };
  let el = card(mc.MatterCard, { show_bridged: true }, hass);
  el._collect();
  const nested = el._net.leaves.find((n) => n.id === "dev_nested");
  assert.equal(nested.parent, "dev_bridge");
  assert.equal(el._net.hubs.length + el._net.leaves.length, el._summary.total);
  assert.equal(el._summary.total, 13);
  el = card(mc.MatterCard, { show_bridged: true, exclude: ["dev_bridge"] }, hass);
  el._collect();
  assert.ok(!el._infos.some((i) => i.id.startsWith("dev_bridge") || i.id === "dev_nested"));
  assert.equal(el._net.hubs.length + el._net.leaves.length, el._summary.total);
});

test("a Thread router whose role sensor turns unavailable keeps its last role and its place on the inner ring", () => {
  const hass = mockHass();
  const dev = hass.devices.dev_lamp;
  assert.equal(mc.nodeInfo(hass, dev).role, "router");
  const st = hass.states["sensor.living_room_lamp_routing_role"];
  for (const state of ["unavailable", "unknown"]) {
    hass.states["sensor.living_room_lamp_routing_role"] = { ...st, state };
    assert.equal(mc.nodeInfo(hass, dev).role, "router", state);
  }
  // Never reported: Matter's node type from the diagnostics.
  mc.lastRoles.delete("dev_lamp");
  assert.equal(mc.nodeInfo(hass, dev, { diag: { node_type: "routing_end_device" } }).role, "routing_end_device");
  assert.equal(mc.nodeInfo(hass, dev).role, null);
  const net = mc.matterMapNet([{ id: "a", name: "A", transport: "thread", role: "routing_end_device", level: "alert" }], new Map());
  assert.equal(net.hubs.length, 1);
});

test("the Map tab: default_tab, the health chips, the map, and « Needs attention » folded, unfolded, folded back", async () => {
  const hass = await withData();
  const el = card(mc.MatterCard, { default_tab: "map", show_bridged: true }, hass);
  let html = render(el);
  assert.match(html, /data-tab="map" aria-selected="true" aria-controls="mc-panel" tabindex="0"/);
  assert.match(html, /data-tab="devices" aria-selected="false" aria-controls="mc-panel" tabindex="-1"/);
  assert.match(html, /<svg class="mesh" viewBox="0 0 452 214" width="452" height="214"/);
  let txt = text(html);
  assert.match(txt, /Matter devices 2 issues 12 nodes 3 bridges and routers/);
  assert.match(txt, /2 issues 83% healthy Thread · Matter/);
  assert.match(txt, /Needs attention · 2/);
  assert.doesNotMatch(html, /class="list"/);
  // The bridge's badge counts its bridged devices; the links of the inner ring flow, an unavailable node's is red.
  assert.match(html, /<g class="count" aria-label="4 endpoints">/);
  assert.match(html, /<line class="bridged"/);
  assert.match(html, /<line class="thread down"/);
  assert.match(html, /<line class="thread flow"/);
  assert.match(html, /<line class="ip flow"/);
  assert.match(html, /<line class="ip"/);
  assert.match(html, /class="ln ip"/);
  assert.match(html, /<circle class="core" /);
  el._click({ composedPath: () => [{ dataset: { action: "attn" } }], detail: 1 });
  txt = text(el._render());
  assert.match(txt, /Bedroom blind Battery 18%/);
  assert.match(txt, /Kids room sensor Last seen 1 hour ago Unavailable/);
  el._onOutside({ composedPath: () => [] });
  assert.equal(el._attnOpen, false);
  // A tab click switches; setConfig goes back to default_tab.
  el._click({ composedPath: () => [{ dataset: { tab: "devices" } }], detail: 1 });
  html = el._render();
  assert.match(html, /data-tab="devices" aria-selected="true"/);
  assert.match(html, /class="grid"/);
  assert.match(text(html), /Matter devices 2 issues Server 8\.1 12 nodes/);
  // The arrows move between the tabs.
  el._tabKey({ key: "ArrowRight", preventDefault() {} });
  assert.equal(el._activeTab(), "map");
  el._tabKey({ key: "ArrowRight", preventDefault() {} });
  assert.equal(el._activeTab(), "devices");
  el._tabKey({ key: "End", preventDefault() {} });
  assert.equal(el._activeTab(), "map");
  el._update = () => {};
  el.setConfig({ type: "custom:x", default_tab: "map" });
  assert.equal(el._activeTab(), "map");
  // Without default_tab, the Devices tab.
  assert.match(render(card(mc.MatterCard, {}, hass)), /data-tab="devices" aria-selected="true"/);
});

test("the map's controller turns red when no node answers; no device, no percentage; a badge past 99", async () => {
  const hass = await withData();
  for (const [id, st] of Object.entries(hass.states)) if (hass.entities[id]?.platform === "matter") hass.states[id] = { ...st, state: "unavailable" };
  // (The bridge has no entity of its own: its diagnostics say it answers, so it is left out.)
  let html = render(card(mc.MatterCard, { default_tab: "map", exclude: ["dev_bridge"] }, hass));
  assert.match(html, /<circle class="core down" /);
  assert.match(html, /aria-label="Matter controller, Unavailable"/);
  const el = card(mc.MatterCard, { default_tab: "map", exclude: Object.keys(hass.devices) }, hass);
  html = render(el);
  assert.doesNotMatch(text(html), /healthy/);
  assert.match(text(html), /No devices/);
  const many = new Map([["b", Array.from({ length: 120 }, (_, i) => ({ id: `k${i}`, name: `K${i}`, level: "ok" }))]]);
  const svg = mc.matterMapSvg(mc.matterMapNet([{ id: "b", name: "B", transport: "ethernet", isBridge: true, level: "ok" }], new Map(), many), {
    map: "m",
    controller: "c",
    count: (n) => `${n}`,
  });
  assert.match(svg, /<g class="count wide" aria-label="120"><circle [^>]*r="8"\/><text [^>]*>99\+<\/text>/);
});

test("closing the popup gives the focus back to what opened it", async () => {
  const hass = await withData();
  const el = card(mc.MatterCard, { default_tab: "map" }, hass);
  el._collect();
  let focused = null;
  const opener = { dataset: { node: "dev_lamp" }, isConnected: true, focus: () => (focused = opener) };
  el._click({ composedPath: () => [opener], detail: 0 });
  assert.equal(el._detail, "dev_lamp");
  el._closeDetail(true);
  assert.equal(focused, opener);
});

test("a node of the map opens the popup, a bridged device's with its bridge", async () => {
  const hass = await withData();
  const el = card(mc.MatterCard, { default_tab: "map", show_bridged: true }, hass);
  el._collect();
  el._click({ composedPath: () => [{ dataset: { node: "dev_bridge_2" } }], detail: 1 });
  const txt = text(el._render());
  assert.match(txt, /Porch light/);
  assert.match(txt, /Connected via Bridge/);
  el.disconnectedCallback();
  assert.equal(el._detail, null);
  assert.equal(el._attnOpen, false);
});

test("plural forms: chosen from the count, not from its formatted text (grouping separators from 1,000)", () => {
  const el = (language) => card(mc.MatterCard, { language }, { ...mockHass(), language, locale: { language } });
  const nb = (s) => s.replace(/[\s  ]/g, " ");
  const ru = el("ru");
  assert.equal(nb(ru._p("nodes", 1001)), "1 001 узел");
  assert.equal(nb(ru._p("nodes", 1002)), "1 002 узла");
  assert.equal(nb(ru._p("nodes", 1005)), "1 005 узлов");
  // Polish: 1001 and 1005 take "many", 1002 "few" (shown as Intl formats them: no separator under 10 000).
  const pl = el("pl");
  const f = (n) => new Intl.NumberFormat("pl").format(n);
  assert.equal(pl._p("nodes", 1001), mc.STRINGS.pl.nodes_many.replace("{n}", f(1001)));
  assert.equal(pl._p("nodes", 1002), mc.STRINGS.pl.nodes_few.replace("{n}", f(1002)));
  assert.equal(pl._p("nodes", 1005), mc.STRINGS.pl.nodes_many.replace("{n}", f(1005)));
  assert.equal(nb(pl._p("nodes", 12002)), mc.STRINGS.pl.nodes_few.replace("{n}", "12 002"));
  assert.equal(pl._p("nodes", 1), mc.STRINGS.pl.nodes_one.replace("{n}", "1"));
  // The helper itself: the form from the count, the text shown as given.
  assert.equal(mc.plural({ language: "ru" }, { language: "ru" }, "nodes", 1001, "1 001"), "1 001 узел");
});

test("the map's layout follows the card's locale, never the process's (LANG)", async () => {
  const { execFileSync } = await import("node:child_process");
  const script = `
    import { load } from "./test/load.mjs";
    const mc = load(["layoutMatterMap"]);
    const leaf = (id, name) => ({ id, name, parent: null, link: "ip", count: 0 });
    const net = { hubs: [], leaves: [leaf("z", "Zeta"), leaf("a", "Äpfel"), leaf("y", "Ybis"), leaf("y2", "ybis")] };
    const out = {};
    for (const loc of ["en", "sv"]) out[loc] = Object.fromEntries([...mc.layoutMatterMap(net, loc).pos].map(([k, p]) => [k, [p.x, p.y]]));
    console.log(JSON.stringify(out));`;
  const run = (LANG) =>
    JSON.parse(execFileSync(process.execPath, ["--input-type=module", "-e", script], { cwd: new URL("..", import.meta.url), env: { ...process.env, LANG, LC_ALL: LANG }, encoding: "utf8" }));
  const c = run("C");
  assert.deepEqual(run("sv_SE.UTF-8"), c);
  assert.deepEqual(run("de_DE.UTF-8"), c);
  // The card's locale does decide: Swedish sorts Ä after Z, English next to A.
  assert.notDeepEqual(c.en.a, c.sv.a);
  // Names equal but for case keep a stable order (by id).
  assert.notDeepEqual(c.en.y, c.en.y2);
});
