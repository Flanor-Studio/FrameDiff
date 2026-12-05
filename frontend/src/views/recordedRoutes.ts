import { api } from "../api";
import type { Replay } from "../api";
import { anchor, element, svgElement } from "./historyUi";

export function recordedRoutes(replay: Replay) {
  // Discover each view once so its column is its shortest distance from the start.
  const order = [replay.start];
  const columns = new Map([[replay.start, 0]]);
  for (const key of order) {
    for (const action of replay.views[key].actions) {
      if (columns.has(action.target)) continue;
      columns.set(action.target, columns.get(key)! + 1);
      order.push(action.target);
    }
  }

  const edges = order.flatMap(key => replay.views[key].actions.map(action => ({
    source: key, action, forward: columns.get(action.target)! > columns.get(key)!,
  })));
  const incoming = new Map<string, number>();
  const returns = new Map<number, number>();
  const count = <K>(counts: Map<K, number>, key: K) => {
    const next = (counts.get(key) ?? 0) + 1;
    counts.set(key, next);
    return next;
  };
  let returnCount = 0;
  for (const {source, action, forward} of edges) {
    count(incoming, action.target);
    if (!forward) {
      count(returns, columns.get(source)!);
      count(returns, columns.get(action.target)! - 1);
      returnCount++;
    }
  }

  const cardWidth = 216;
  const cardHeight = Math.max(168, 32 * (1 + Math.max(0, ...incoming.values(),
    ...order.map(key => replay.views[key].actions.length))));
  const gutter = 232 + 10 * Math.max(0, ...returns.values());
  const leftMargin = 24 + 10 * (returns.get(-1) ?? 0);
  const rows = new Map<number, number>();
  const positions = new Map(order.map(key => {
    const column = columns.get(key)!;
    const x = leftMargin + column * (cardWidth + gutter);
    const y = 16 + returnCount * 32 + (count(rows, column) - 1) * (cardHeight + 32);
    return [key, {x, y, column}];
  }));
  const rightMargin = 24 + 10 * (returns.get(rows.size - 1) ?? 0);
  const width = leftMargin + rows.size * cardWidth + (rows.size - 1) * gutter + rightMargin;
  const height = 16 + returnCount * 32 + Math.max(...rows.values()) * (cardHeight + 32);

  const panel = element("div", "", "route-panel");
  panel.setAttribute("role", "region");
  panel.setAttribute("aria-label", "Recorded route graph");
  panel.tabIndex = 0;
  const graph = element("div", "", "route-graph");
  graph.style.width = `${width}px`;
  graph.style.height = `${height}px`;
  const lines = svgElement("svg", {width, height, "aria-hidden": "true"});
  const defs = svgElement("defs", {});
  const tip = svgElement("marker", {id: "route-arrow", markerWidth: 8, markerHeight: 8,
    refX: 8, refY: 4, orient: "auto", markerUnits: "userSpaceOnUse"});
  tip.append(svgElement("path", {d: "M0 0 L8 4 L0 8 Z", fill: "currentColor"}));
  defs.append(tip);
  lines.append(defs);
  panel.append(graph);
  graph.append(lines);

  for (const key of order) {
    const view = replay.views[key];
    const {x, y} = positions.get(key)!;
    const card = anchor("", view.link);
    card.className = "route-card";
    Object.assign(card.style, {left: `${x}px`, top: `${y}px`, width: `${cardWidth}px`, height: `${cardHeight}px`});
    const poster = element("img");
    poster.alt = "";
    poster.src = api.getMediaUrl(view.poster);
    poster.loading = "lazy";
    const label = element("strong", view.label);
    label.title = view.label;
    card.append(poster, label);
    if (key === replay.start) card.append(element("span", "Start", "route-start"));
    graph.append(card);
  }

  const departures = new Map<string, number>();
  const arrivals = new Map<string, number>();
  const lanes = new Map<number, number>();
  let returnLane = 0;
  for (const {source, action, forward} of edges) {
    const from = positions.get(source)!;
    const to = positions.get(action.target)!;
    const x1 = from.x + cardWidth, x2 = to.x;
    const y1 = from.y + cardHeight / 2 + 32 * (count(departures, source) - (replay.views[source].actions.length + 1) / 2);
    const y2 = to.y + cardHeight / 2 + 32 * (count(arrivals, action.target) - (incoming.get(action.target)! + 1) / 2);
    let labelX = (x1 + x2) / 2, labelY = y1;
    let path: string;
    if (forward) {
      path = `M${x1} ${y1} H${labelX} C${x2 - 20} ${y1} ${labelX} ${y2} ${x2} ${y2}`;
    } else {
      // Route through the gutters to give each return and loop its own horizontal lane above the cards.
      const exit = x1 + 16 + count(lanes, from.column) * 10;
      const entry = x2 - 16 - count(lanes, to.column - 1) * 10;
      labelX = (exit + entry) / 2;
      labelY = 24 + returnLane++ * 32;
      path = `M${x1} ${y1} H${exit} V${labelY} H${entry} V${y2} H${x2}`;
    }
    lines.append(svgElement("path", {d: path, "marker-end": "url(#route-arrow)",
      class: forward ? "route-line" : "route-line route-return"}));
    const link = anchor(action.label, "#/replay?" + new URLSearchParams({view: source, input: action.input}));
    link.className = "route-action";
    link.title = `${action.label} · ${replay.views[source].label} → ${replay.views[action.target].label}`;
    link.setAttribute("aria-label", link.title);
    Object.assign(link.style, {left: `${labelX}px`, top: `${labelY}px`});
    graph.append(link);
  }
  return panel;
}
