import { api } from "../api";
import type { Replay } from "../api";
import { anchor, button, element, svgElement } from "./historyUi";

export function recordedRoutes(replay: Replay) {
  // Each column is the shortest distance from the start.
  const order = [replay.start];
  const columns = new Map([[replay.start, 0]]);
  for (const key of order) {
    for (const action of replay.views[key].actions) {
      if (columns.has(action.target)) continue;
      columns.set(action.target, columns.get(key)! + 1);
      order.push(action.target);
    }
  }

  const edges = order.flatMap(source => replay.views[source].actions.map(action => ({
    source, action, forward: columns.get(action.target)! > columns.get(source)!,
  })));
  const forward = edges.filter(edge => edge.forward);
  const returns = edges.filter(edge => !edge.forward);
  const count = (key: string, side: "source" | "target") =>
    forward.filter(({ source, action }) => (side === "source" ? source : action.target) === key).length;
  const cardWidth = 216;
  const cardHeight = 172;
  const gutter = 200;
  const rows = new Map<number, number>();
  const positions = new Map(order.map(key => {
    const column = columns.get(key)!;
    const row = rows.get(column) ?? 0;
    rows.set(column, row + 1);
    return [key, { x: 24 + column * (cardWidth + gutter), y: 24 + row * (cardHeight + 32) }];
  }));
  const width = 48 + rows.size * cardWidth + (rows.size - 1) * gutter;
  const height = 48 + Math.max(...rows.values()) * (cardHeight + 32) - 32;

  const view = element("div", "", "route-view");
  const toolbar = element("div", "", "route-toolbar");
  const panel = element("div", "", "route-panel");
  panel.setAttribute("role", "region");
  panel.setAttribute("aria-label", "Recorded route graph. Use arrow keys to pan.");
  panel.tabIndex = 0;
  const graph = element("div", "", "route-graph");
  graph.style.width = `${width}px`;
  graph.style.height = `${height}px`;
  const lines = svgElement("svg", { width, height, "aria-hidden": "true" });
  const defs = svgElement("defs", {});
  const tip = svgElement("marker", { id: "route-arrow", markerWidth: 8, markerHeight: 8,
    refX: 8, refY: 4, orient: "auto", markerUnits: "userSpaceOnUse" });
  tip.append(svgElement("path", { d: "M0 0 L8 4 L0 8 Z", fill: "currentColor" }));
  defs.append(tip);
  lines.append(defs);
  view.append(toolbar, panel);
  panel.append(graph);
  graph.append(lines);

  const linked: { source: string; target: string; nodes: Element[] }[] = [];
  const selectors = new Map<string, HTMLButtonElement>();
  let hovered: string | undefined;
  let focused: string | undefined;
  let selected: string | undefined;
  function highlight() {
    const key = hovered ?? focused ?? selected;
    for (const { source, target, nodes } of linked) {
      const connected = key === source || key === target;
      for (const node of nodes) {
        node.classList.toggle("route-dimmed", Boolean(key) && !connected);
        node.classList.toggle("route-connected", connected);
      }
    }
  }

  const actionLink = ({ source, action }: typeof edges[number], label: string) => {
    const link = anchor(label, "#/replay?" + new URLSearchParams({ view: source, input: action.input }));
    link.dir = "auto";
    link.title = `${action.label} · ${replay.views[source].label} → ${replay.views[action.target].label}`;
    return link;
  };
  for (const key of order) {
    const entry = replay.views[key];
    const { x, y } = positions.get(key)!;
    const node = element("div", "", "route-node");
    Object.assign(node.style, { left: `${x}px`, top: `${y}px`, width: `${cardWidth}px`, height: `${cardHeight}px` });
    const card = anchor("", entry.link);
    card.className = "route-card";
    const poster = element("img");
    poster.alt = "";
    poster.src = api.getMediaUrl(entry.poster);
    poster.draggable = false;
    const label = element("strong", entry.label);
    label.dir = "auto";
    label.title = entry.label;
    card.append(poster, label);
    if (key === replay.start) card.append(element("span", "Start", "route-start"));
    node.append(card);

    const row = element("div", "", "route-node-controls");
    const select = button("◎", () => {
      selected = selected === key ? undefined : key;
      for (const [id, control] of selectors) control.setAttribute("aria-pressed", String(id === selected));
      highlight();
    });
    select.title = "Isolate edges for " + entry.label;
    select.setAttribute("aria-label", select.title);
    select.setAttribute("aria-pressed", "false");
    selectors.set(key, select);
    row.append(select);
    const back = returns.filter(edge => edge.source === key || edge.action.target === key);
    if (back.length) {
      const details = element("details", "", "route-returns");
      details.append(element("summary", `↩ ${back.length} ${back.length === 1 ? "return" : "returns"}`));
      const menu = element("div");
      for (const edge of back) {
        const outgoing = edge.source === key;
        const other = replay.views[outgoing ? edge.action.target : edge.source];
        const link = actionLink(edge, `${edge.action.label} · ${outgoing ? "→" : "←"} ${other.label}`);
        menu.append(link);
        linked.push({ source: edge.source, target: edge.action.target, nodes: [link] });
      }
      details.append(menu);
      details.ontoggle = () => node.classList.toggle("route-menu-open", details.open);
      row.append(details);
    }
    node.append(row);
    node.onpointerenter = () => { hovered = key; highlight(); };
    node.onpointerleave = () => { hovered = undefined; highlight(); };
    node.addEventListener("focusin", () => { focused = key; highlight(); });
    node.addEventListener("focusout", e => {
      if (!node.contains(e.relatedTarget as Node | null)) { focused = undefined; highlight(); }
    });
    graph.append(node);
  }

  const departures = new Map<string, number>();
  const arrivals = new Map<string, number>();
  const offset = (used: Map<string, number>, key: string, total: number) => {
    const slot = (used.get(key) ?? 0) + 1;
    used.set(key, slot);
    return (slot - (total + 1) / 2) * Math.min(28, (cardHeight - 28) / total);
  };
  for (const edge of forward) {
    const { source, action } = edge;
    const from = positions.get(source)!;
    const to = positions.get(action.target)!;
    const x1 = from.x + cardWidth, x2 = to.x;
    const y1 = from.y + cardHeight / 2 + offset(departures, source, count(source, "source"));
    const y2 = to.y + cardHeight / 2 + offset(arrivals, action.target, count(action.target, "target"));
    const labelX = (x1 + x2) / 2;
    const path = svgElement("path", { d: `M${x1} ${y1} H${labelX} C${x2 - 20} ${y1} ${labelX} ${y2} ${x2} ${y2}`,
      "marker-end": "url(#route-arrow)", class: "route-line" });
    lines.append(path);
    const link = actionLink(edge, action.label);
    link.className = "route-action";
    Object.assign(link.style, { left: `${labelX}px`, top: `${y1}px` });
    graph.append(link);
    linked.push({ source, target: action.target, nodes: [path, link] });
  }

  let scale = 1, x = 0, y = 0;
  const level = element("output", "100%");
  level.setAttribute("aria-label", "Graph zoom");
  const fitScale = () => Math.min(1, panel.clientWidth / width, panel.clientHeight / height);
  const place = () => {
    const constrain = (start: number, room: number) => room >= 0 ? room / 2 : Math.max(room, Math.min(0, start));
    x = constrain(x, panel.clientWidth - width * scale);
    y = constrain(y, panel.clientHeight - height * scale);
    graph.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    level.textContent = `${Math.round(scale * 100)}%`;
  };
  const zoom = (value: number, atX = panel.clientWidth / 2, atY = panel.clientHeight / 2) => {
    const next = Math.max(Math.min(0.25, fitScale() || 0.25), Math.min(2, value));
    x = atX - (atX - x) * next / scale;
    y = atY - (atY - y) * next / scale;
    scale = next;
    place();
  };
  const zoomOut = button("−", () => zoom(scale / 1.25));
  zoomOut.setAttribute("aria-label", "Zoom out");
  const zoomIn = button("+", () => zoom(scale * 1.25));
  zoomIn.setAttribute("aria-label", "Zoom in");
  toolbar.append(button("Fit to Screen", () => zoom(fitScale())), zoomOut, level, zoomIn);
  panel.addEventListener("wheel", event => {
    event.preventDefault();
    const rect = panel.getBoundingClientRect();
    zoom(scale * (event.deltaY < 0 ? 1.12 : 1 / 1.12), event.clientX - rect.left, event.clientY - rect.top);
  }, { passive: false });
  panel.onkeydown = event => {
    if (event.target !== panel) return;
    const delta = { ArrowLeft: [50, 0], ArrowRight: [-50, 0], ArrowUp: [0, 50], ArrowDown: [0, -50] }[event.key];
    if (!delta) return;
    event.preventDefault();
    x += delta[0];
    y += delta[1];
    place();
  };

  let drag: { id: number; startX: number; startY: number; x: number; y: number; moved: boolean } | undefined;
  panel.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0 || (event.target as Element).closest("button, summary, .route-returns")) return;
    drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x, y, moved: false };
  };
  panel.onpointermove = event => {
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.startX, dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    if (!drag.moved) panel.setPointerCapture(drag.id);
    drag.moved = true;
    x = drag.x + dx;
    y = drag.y + dy;
    place();
  };
  panel.onpointerup = panel.onpointercancel = () => { drag = undefined; };
  panel.onpointerleave = () => { if (!drag?.moved) drag = undefined; };
  panel.ondragstart = event => event.preventDefault();
  panel.addEventListener("focusin", event => {
    panel.scrollLeft = panel.scrollTop = 0;
    const target = (event.target as Element).closest(".route-node, .route-action");
    if (!target) return;
    const item = target.getBoundingClientRect(), bounds = panel.getBoundingClientRect();
    x += item.left < bounds.left ? bounds.left - item.left : Math.min(0, bounds.right - item.right);
    y += item.top < bounds.top ? bounds.top - item.top : Math.min(0, bounds.bottom - item.bottom);
    place();
  });
  requestAnimationFrame(place);
  return view;
}
