import { getReplay } from "../api";
import { identifier } from "../ui";
import { anchor, button, element, image, mediaUrl, read, readable, select, svgElement, url, write } from "./historyUi";
import type { Observation, Params, Project, Subject } from "./historyUi";
import { reviewPanel, reviewQueue } from "./historyReviewView";
import { comparisonPanel } from "./historyComparisonView";

const statuses = ["uncovered", "observed", "added", "changed", "unchanged", "missing", "never_observed", "retired"];

function subjectUrl(params: URLSearchParams, s: Subject) {
  return url(params, {subject: s.id, obs: s.observation?.id ?? null, frame: null, pair: null, crop: null});
}

function thumbnail(project: string, observation: string, label: string) {
  const img = element("img");
  img.loading = "lazy";
  img.alt = label;
  img.src = "/api/v1/history/observations/" + encodeURIComponent(observation) + "/thumbnail?" + new URLSearchParams({project});
  return img;
}

function diagram(group: Subject[], all: Subject[], params: URLSearchParams, previews = true) {
  const byId = new Map(all.map(s => [s.id, s]));
  const visible = new Set(group.map(s => s.id));
  function include(id?: string) {
    if (!id) return;
    const subject = byId.get(id);
    if (!subject) return;
    visible.add(id);
    subject.inside.forEach(include);
  }
  for (const s of group) {
    s.inside.forEach(include);
    include(s.source);
    include(s.target);
  }
  const cards = all.filter(s => visible.has(s.id) && s.kind !== "transition");
  const cardIds = new Set(cards.map(s => s.id));
  const children = new Map<string, Subject[]>();
  for (const card of cards) {
    for (const id of card.inside) {
      if (!children.has(id)) children.set(id, []);
      children.get(id)!.push(card);
    }
  }
  const edges = group.filter(s => s.kind === "transition");
  const rows = new Map<string, number>();
  let y = 16;
  const svg = svgElement("svg", {xmlns: "http://www.w3.org/2000/svg", role: "group", "aria-label": "Screen map"});
  const nodes = svgElement("g", {});
  function link(s: Subject) {
    return svgElement("a", {href: subjectUrl(params, s), tabindex: 0, "aria-label": s.label + ", " + readable(s.coverage)});
  }
  const nodeWidth = Math.max(320, ...cards.map(s => s.label.length * 9 + 72)) + (previews ? 84 : 0);
  function draw(s: Subject, depth: number) {
    const x = 12 + Math.min(depth, 3) * 16;
    const dest = link(s);
    if (rows.has(s.id)) {
      dest.append(svgElement("text", {x: x + 9, y: y + 15, fill: "#2455a1", "font-size": 13},
        "↳ " + s.label + " (shared)"));
      nodes.append(dest);
      y += 27;
      return;
    }
    rows.set(s.id, y + 22);
    const textX = x + (previews && s.observation ? 92 : 10);
    dest.append(svgElement("rect", {x, y, width: nodeWidth - x, height: 54, rx: 6,
      fill: s.coverage === "observed" ? "#f1f5f9" : "#fdf8ed", stroke: "#94a3b8",
      "stroke-dasharray": s.status === "proposed" ? "4 3" : ""}),
      svgElement("text", {x: textX, y: y + 22, fill: "#172338", "font-size": 15}, s.label),
      svgElement("text", {x: textX, y: y + 41, fill: "#475569", "font-size": 11},
        [s.kind, s.status, readable(s.coverage), s.change].filter(Boolean).join(" · ")));
    if (previews && s.observation) {
      const box = svgElement("foreignObject", {x:x+5, y:y+4, width:80, height:46});
      const img = thumbnail(params.get("project")!, s.observation.id, s.observation.revision);
      img.style.cssText = "width:100%;height:100%;object-fit:contain";
      box.append(img);
      dest.append(box);
    }
    nodes.append(dest);
    y += 66;
    for (const child of children.get(s.id) ?? []) draw(child, depth + 1);
  }
  for (const s of cards.filter(s => !s.inside.some(id => cardIds.has(id)))) draw(s, 0);
  const width = nodeWidth + 40 + edges.length * 22 + Math.max(160, ...edges.map(s => s.label.length * 9));
  edges.forEach((s, i) => {
    const start = rows.get(s.source ?? "");
    const end = rows.get(s.target ?? "");
    if (start === undefined || end === undefined) return;
    const lane = nodeWidth + 22 + i * 22;
    const a = link(s);
    const finish = end + 12;
    const line = `M${nodeWidth} ${start} H${lane} V${finish} H${nodeWidth + 2} m7 -4 -7 4 7 4`;
    const label = s.label + " · " + readable(s.coverage);
    a.append(svgElement("path", {d: line, fill: "none", stroke: "#4d75ad", "stroke-width": 2}),
      svgElement("path", {d: line, fill: "none", stroke: "transparent", "stroke-width": 12}),
      svgElement("text", {x: lane + 5, y: (start + finish) / 2, fill: "#2455a1", "font-size": 12,
        stroke: "#fff", "stroke-width": 3, "paint-order": "stroke"}, label));
    svg.append(a);
  });
  svg.setAttribute("viewBox", `0 0 ${width} ${y}`);
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(y));
  svg.append(nodes);
  return svg;
}

function exportDiagram(groups: Map<string, Subject[]>, all: Subject[], params: URLSearchParams, name: string) {
  const svg = svgElement("svg", {xmlns: "http://www.w3.org/2000/svg", "font-family": "sans-serif"});
  const lines = ["Visual map · " + name + " · " + params.get("rev"),
    ["variant", "q", "status", "flow"].filter(k => params.has(k)).map(k => k + "=" + params.get(k)).join(" · "),
    "Coverage: observed here · missing here · never observed · retired"];
  let y = 24, width = 720;
  for (const line of lines.filter(Boolean)) {
    svg.append(svgElement("text", {x: 12, y}, line));
    width = Math.max(width, line.length * 9);
    y += 25;
  }
  for (const [name, group] of groups) {
    svg.append(svgElement("text", {x: 12, y}, name));
    const graphic = diagram(group, all, params, false);
    graphic.querySelectorAll("a").forEach(a => a.removeAttribute("href"));
    graphic.setAttribute("y", String(y += 8));
    svg.append(graphic);
    y += Number(graphic.getAttribute("height")) + 20;
    width = Math.max(width, Number(graphic.getAttribute("width")));
  }
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(y));
  const blob = new Blob([new XMLSerializer().serializeToString(svg)], {type: "image/svg+xml"});
  const download = anchor("Download diagram", URL.createObjectURL(blob));
  download.download = "visual-map.svg";
  download.click();
  setTimeout(() => URL.revokeObjectURL(download.href), 1000);
}

function inbox(params: URLSearchParams) {
  const panel = element("details", "", "history-group");
  const summary = element("summary", "Unassigned recordings");
  panel.append(summary);
  const query = new URLSearchParams();
  if (params.has("project")) query.set("project", params.get("project")!);
  const rows = read<{capture_id: string; scenario: string | null}[]>("inbox?" + query);
  void rows.then(items => {
    summary.append(" ", element("span", String(items.length), "badge badge-neutral"));
  }, error => {
    if (panel.children.length === 1) panel.append(element("p", String(error), "notice-box danger"));
  });
  panel.ontoggle = async () => {
    if (!panel.open || panel.children.length > 1) return;
    panel.ontoggle = null;
    const status = element("p", "Loading recordings…");
    panel.append(status);
    try {
      const items = await rows;
      if (!items.length) {
        status.textContent = "All indexed recordings have an assignment.";
        return;
      }
      const groups = new Map<string, typeof items>();
      for (const item of items) {
        const key = item.scenario || "Unspecified";
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(item);
      }
      const links = new Map<string, string>();
      const recordingRows: {row: HTMLLIElement; id: string}[] = [];
      for (const [scenario, captures] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
        const group = element("details", "", "recording-group");
        const heading = element("summary", scenario);
        heading.append(" ", element("span", String(captures.length), "badge badge-neutral"));
        const list = element("ul", "", "subject-list");
        for (const {capture_id} of captures) {
          const row = element("li");
          row.innerHTML = identifier(capture_id, "#/captures/" + encodeURIComponent(capture_id));
          recordingRows.push({row, id: capture_id});
          list.append(row);
        }
        group.append(heading, list);
        panel.append(group);
      }
      status.remove();
      const replay = await getReplay().catch(() => null);
      for (const view of Object.values(replay?.views ?? {})) {
        const id = view.capture_id ?? view.capture_link.split("?")[0].split("/").pop();
        if (id && !links.has(id)) links.set(id, view.link);
      }
      for (const {row, id} of recordingRows) {
        const link = links.get(id);
        if (link) row.append(anchor("Replay", link));
      }
    } catch (error) {
      status.textContent = String(error);
      status.className = "notice-box danger";
    }
  };
  return panel;
}

interface DiffEvidence {
  id: string; revision: string; variant_key: string;
}
interface DiffRow {
  label: string; status: string; address: string; reason?: string;
  candidate?: DiffEvidence | null; baseline?: DiffEvidence | null;
}

async function visualDiff(root: HTMLElement, scope: URLSearchParams) {
  const query = new URLSearchParams({project:scope.get("project")!, head:scope.get("rev")!});
  if (scope.has("variant")) query.set("variant", scope.get("variant")!);
  const base = scope.get("baseline");
  async function page() {
    if (!base) return read<{items:DiffRow[]; next_cursor:string|null; checked:number; missing_coverage:number}>("query/diff?" + query);
    query.set("base", base);
    const result = await read<{items:{
      key:string; status:string; address:string; reason?:string;
      base?:{exact:DiffEvidence|null}; head?:{exact:DiffEvidence|null};
    }[]; next_cursor:string|null}>("query/changes?" + query);
    const items: DiffRow[] = [];
    for (const row of result.items) {
      if (row.status === "unchanged") continue;
      const candidate = row.head?.exact;
      const baseline = row.base?.exact;
      const address = new URL(row.address, location.href);
      const params = new URLSearchParams(address.hash.split("?")[1]);
      const status = row.status === "missing" && candidate && !baseline ? "new" : row.status;
      items.push({label:row.key, status, candidate, baseline, reason:status === "new" ? undefined : row.reason,
        address:url(params, {compare:"pair", against:base, variant:scope.get("variant")})});
    }
    return {items, checked:result.items.length, next_cursor:result.next_cursor, missing_coverage:0};
  }
  const status = element("p");
  status.setAttribute("role", "status");
  const rows = element("ul", "", "history-items");
  let checked = 0;
  let changed = 0;
  const more = button("Load more comparisons", () => { void load(); });
  root.append(status, rows, more);

  async function load() {
    more.disabled = true;
    status.textContent = "Checking stored observations…";
    try {
      const result = await page();
      for (const item of result.items) {
        const row = element("li");
        const link = anchor("", item.address);
        for (const evidence of [item.baseline, item.candidate]) {
          if (!evidence) continue;
          link.append(thumbnail(scope.get("project")!, evidence.id, evidence.revision));
        }
        link.append(element("span", item.label));
        row.append(link, element("small", [readable(item.status), item.candidate?.variant_key ?? item.baseline?.variant_key, item.reason]
          .filter(Boolean).join(" · ")));
        rows.append(row);
        if (item.status === "changed") changed += 1;
      }
      checked += result.checked;
      status.textContent = checked ? `${changed} changed · ${checked} checked` : "No recorded observations for this selection.";
      if (result.missing_coverage) {
        status.append(" · ", anchor(result.missing_coverage + " subjects without evidence",
          url(scope, {mode:"history", view:"list", status:"uncovered"})));
      }
      more.hidden = !result.next_cursor;
      if (result.next_cursor) query.set("cursor", result.next_cursor);
    } catch (error) {
      status.textContent = String(error);
      more.textContent = "Retry";
    } finally { more.disabled = false; }
  }
  await load();
}

type VisualMap = {revision: string; subjects: Subject[]};
let lastMap: {key: string; data: VisualMap} | undefined;

export function invalidateHistoryCache() {
  lastMap = undefined;
}

export async function renderHistoryView(root: HTMLElement, params: URLSearchParams) {
  try {
    const projects = await read<Project[]>("projects");
    if (!projects.length) {
      const empty = element("p");
      empty.innerHTML = "No mapped subjects yet. Record a game window with " + identifier("framediff record") + " or ";
      empty.append(anchor("browse imported recordings", "#/captures"));
      root.append(empty, inbox(params));
      return;
    }
    const requestedProject = params.get("project");
    const project = requestedProject
      ? projects.find(p => p.id === requestedProject || p.name === requestedProject)
      : projects[0];
    if (!project) throw Error("Unknown project");
    const name = project.name;
    const requestedRev = params.get("rev") || project.revisions[0];
    const scope = new URLSearchParams(params);
    scope.set("project", project.id);
    scope.set("rev", requestedRev);
    const selectedRef = project.refs.find(r => r.name === requestedRev && r.kind === "branch");
    if (selectedRef) scope.set("reviewBranch", selectedRef.name);
    const reset = {obs: null, frame: null, pair: null, crop: null};
    const navigate = (changes: Params) => { location.hash = url(scope, changes); };
    const bar = element("div", "", "history-tools");
    bar.append(select("Project", projects.map(p => [p.id,p.name]), project.id,
      v => { location.hash = url(new URLSearchParams(), {project: v, mode:params.get("mode")}); }),
      select("Revision", [...project.revisions.map(r => [r,r] as [string,string]),
        ...project.refs.map(r => [r.name, r.kind + " · " + r.name] as [string,string])], requestedRev,
        rev => navigate({...reset, rev, reviewBranch:project.refs.find(r => r.name === rev && r.kind === "branch")?.name ?? null})),
      select("Variant", [["","All observed variants"], ...project.variants.map(v => [v,v] as [string,string])],
        params.get("variant") ?? "", v => navigate({...reset, variant: v})));
    root.append(bar);
    if (params.get("mode") === "diff") {
      bar.append(select("Baseline", [["","Previous observation"],
        ...project.refs.map(r => [r.name,r.kind + " · " + r.name] as [string,string]),
        ...project.revisions.map(r => [r,r] as [string,string])],
        params.get("baseline") ?? "", value => navigate({baseline:value})));
      await visualDiff(root, scope);
      return;
    }
    const query = new URLSearchParams({project: project.id, rev: requestedRev});
    if (params.has("variant")) query.set("variant", params.get("variant")!);
    const key = JSON.stringify([query.toString(), project.heads]);
    const map = lastMap?.key === key ? lastMap.data : await read<VisualMap>("map?" + query);
    if (!root.isConnected) return;
    lastMap = {key, data:map};
    scope.set("rev", map.revision);
    await reviewQueue(root, scope, project);
    let selected: Subject | undefined;
    if (params.has("subject")) {
      selected = map.subjects.find(s => s.id === params.get("subject"));
      if (selected) {
        query.set("subject", selected.id);
        const branch = scope.get("reviewBranch") || project.refs.find(r => r.kind === "branch" && r.rev === map.revision)?.name;
        if (branch && project.refs.some(r => r.kind === "branch" && r.name === branch && r.rev === map.revision)) {
          query.set("branch", branch);
        }
        const detail = await read<Subject>("map?" + query);
        await drawer(root, scope, detail, map.subjects, project);
      } else {
        root.append(element("p", "This subject is absent from the selected revision."));
      }
    }
    const form = element("form", "", "history-tools");
    const search = element("input");
    search.type = "search";
    search.placeholder = "Search labels, keys and aliases";
    search.setAttribute("aria-label", "Search subjects");
    search.value = params.get("q") ?? "";
    form.onsubmit = e => { e.preventDefault(); navigate({q: search.value.trim()}); };
    const flow = params.get("flow") ?? "";
    const flows = [...new Set(map.subjects.map(s => s.flow || "Ungrouped"))].sort();
    const status = params.get("status") ?? "";
    form.append(search, select("Flow", [["","All flows"], ...flows.map(s => [s,s] as [string,string])], flow,
      v => navigate({flow: v})), select("Coverage", [["","All coverage"], ...statuses.map(s => [s,readable(s)] as [string,string])],
      status, v => navigate({status: v})), select("View", [["graph","Graph"],["list","List"]],
      params.get("view") || "graph", v => navigate({view: v})));
    root.append(form);
    const groups = new Map<string, Subject[]>();
    for (const s of map.subjects) {
      const group = s.flow || "Ungrouped";
      if (flow && flow !== group) continue;
      if (status === "uncovered" ? !["missing","never_observed"].includes(s.coverage)
        : status && status !== s.coverage && status !== s.change) continue;
      if (![s.label,s.key,...s.aliases].join(" ").toLowerCase().includes(search.value.toLowerCase())) continue;
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group)!.push(s);
    }
    if (!groups.size) root.append(element("p", "No mapped subjects match these filters."));
    else root.append(button("Export diagram", () => exportDiagram(groups, map.subjects, scope, name)));
    for (const [group, items] of groups) {
      const panel = element("details", "", "history-group");
      const storage = JSON.stringify(["gobs-flow", name, group]);
      panel.open = true;
      try { panel.open = sessionStorage.getItem(storage) !== "closed"; } catch {}
      panel.append(element("summary", group + " · " + items.length));
      const body = element("div");
      panel.append(body);
      let count = 100;
      const renderItems = () => {
        body.replaceChildren();
        const visible = items.slice(0, count);
        if (params.get("view") === "list") {
          const ul = element("ul", "", "subject-list");
          for (const s of visible) {
            const li = element("li");
            li.append(anchor(s.label, subjectUrl(scope, s)), element("span", [s.kind, s.status, readable(s.coverage), s.change].filter(Boolean).join(" · ")));
            ul.append(li);
          }
          body.append(ul);
        } else body.append(diagram(visible, map.subjects, scope));
        if (items.length > count) {
          body.append(button(`Show more subjects (${count} of ${items.length})`, () => {
            count += 100;
            renderItems();
          }));
        }
      };
      panel.ontoggle = () => {
        try { sessionStorage.setItem(storage, panel.open ? "open" : "closed"); } catch {}
        if (panel.open && !body.hasChildNodes()) renderItems();
      };
      if (panel.open) renderItems();
      root.append(panel);
    }
    root.append(inbox(scope));
  } catch (error) {
    root.append(element("p", String(error), "notice-box danger"));
  }
}

async function drawer(root: HTMLElement, scope: URLSearchParams, s: Subject, all: Subject[], info: Project) {
  const project = scope.get("project")!;
  const box = element("article", "", "history-drawer");
  const clear = {subject: null, obs: null, frame: null, pair: null, crop: null};
  const crumbs = element("nav", "", "history-crumbs");
  crumbs.setAttribute("aria-label", "Breadcrumb");
  crumbs.append(anchor("Map", url(scope, clear)), document.createTextNode(" / "),
    anchor(s.flow || "Ungrouped", url(scope, {...clear, flow: s.flow || "Ungrouped"})));
  for (const id of s.inside) {
    const parent = all.find(x => x.id === id);
    if (parent) crumbs.append(document.createTextNode(" / "), anchor(parent.label, subjectUrl(scope, parent)));
  }
  crumbs.append(document.createTextNode(" / " + s.label));
  box.append(crumbs, element("h2", s.label), element("p", [s.key, s.kind, s.status, readable(s.coverage), s.change]
    .filter(Boolean).join(" · ")));
  root.append(box);
  for (const [label, ids] of [["From", s.source ? [s.source] : []], ["To", s.target ? [s.target] : []],
      ["Contained in", s.inside], ["Predecessors", s.predecessors]] as [string,string[]][]) {
    if (!ids.length) continue;
    const group = element("p", label + " ");
    ids.forEach(id => {
      const related = all.find(x => x.id === id);
      if (related) group.append(anchor(related.label, subjectUrl(scope, related)), document.createTextNode(" "));
    });
    box.append(group);
  }
  const requested = scope.get("obs");
  let obs = requested ? s.history.find(o => o.id === requested) : s.observation;
  if (requested && !obs) {
    try {
      const archived = await read<Observation>("observations/" + encodeURIComponent(requested) + "?" +
        new URLSearchParams({project}));
      obs = archived;
      box.append(element("p", "Bookmarked evidence with a different current assignment.", "history-gap"));
    } catch {
      // The selected immutable evidence may have been removed from the local store.
    }
  }
  if (requested && !obs) {
    box.append(element("p", "This observation is unavailable in the selected subject history."));
  }
  if (obs) {
    // Pin discovery links to the immutable observation before the user copies the URL.
    scope.set("obs", obs.id);
    if (root.isConnected) history.replaceState(null, "", url(scope));
    const first = obs.frame?.identity.ordinal ?? 0;
    const last = obs.last_frame ?? 0;
    const frame = Number(scope.get("frame") ?? first);
    if (!Number.isInteger(frame) || frame < first || frame > last) throw Error("Frame outside marked interval");
    const crop = scope.get("crop") === "1";
    const origin = obs.revision !== scope.get("rev") ? "Inherited from " + obs.revision : "Observed at " + obs.revision;
    const otherVariant = scope.has("variant") && obs.variant_key !== scope.get("variant");
    box.append(element("p", origin + (otherVariant ? " · Alternate variant " + obs.variant_key : ""),
      obs.revision !== scope.get("rev") || otherVariant ? "history-gap" : ""));
    if (obs.assignment) box.append(element("p", "Assignment correction · " + obs.assignment.reason));
    const controls = element("div", "", "history-actions");
    const pair = s.history.find(o => o.id === scope.get("pair"));
    if (scope.has("pair") && !pair) throw Error("Unknown comparison observation");
    if (pair) {
      const previews = element("div", "", "history-pair");
      for (const item of [pair, obs]) {
        const figure = element("figure");
        figure.append(image(project, item, item === obs ? frame : undefined, crop),
          element("figcaption", item.revision + " · " + item.variant_key));
        previews.append(figure);
      }
      box.append(previews);
      controls.append(anchor("Back to observation", url(scope, {pair: null})));
    } else if (obs.end_ms !== undefined && !scope.has("frame") && !crop) {
      const video = element("video");
      video.controls = true;
      video.preload = "metadata";
      const start = Math.max(0, (obs.at_ms ?? 0) - 250) / 1000;
      const end = Math.min(obs.media.duration_ms ?? obs.end_ms, obs.end_ms + 250) / 1000;
      video.src = mediaUrl(project, obs) + `#t=${start},${end}`;
      video.ontimeupdate = () => { if (video.currentTime >= end) video.pause(); };
      video.onplay = () => { if (video.currentTime < start || video.currentTime >= end - .01) video.currentTime = start; };
      box.append(video, element("p", `Marked interval ${obs.at_ms}–${obs.end_ms} ms · playback ${start * 1000}–${Math.round(end * 1000)} ms`));
    } else box.append(image(project, obs, frame, crop));
    if (obs.frame) {
      if (frame > first) controls.append(anchor("Previous frame", url(scope, {frame: String(frame - 1)})));
      controls.append(anchor("Frame " + frame, url(scope, {frame: String(frame)})));
      if (frame < last) controls.append(anchor("Next frame", url(scope, {frame: String(frame + 1)})));
      if (obs.end_ms !== undefined) controls.append(anchor("Play interval", url(scope, {frame: null, crop: null, pair: null})));
    }
    if (obs.region) controls.append(anchor(crop ? "Full frame" : "Crop to region", url(scope, {crop: crop ? null : "1"})));
    const branch = scope.get("reviewBranch") || info.refs.find(ref =>
      ref.kind === "branch" && ref.rev === obs.revision)?.name;
    if (branch) {
      const review = new URLSearchParams({project, branch, rev:obs.revision, obs:obs.id});
      controls.append(anchor("Open in Review", "#/review?" + review));
    }
    box.append(controls);
  }
  if (s.history.length) {
    box.append(element("h3", "Observation history"));
    const history = element("ul", "", "history-items");
    for (const item of s.history) {
      const li = element("li");
      const dest = anchor("", url(scope, {obs: item.id, frame: null, crop: null, pair: null}));
      dest.append(image(project, item), element("span", item.revision + " · " + item.variant_key));
      const time = item.captured_at || item.created_at;
      const review = item.branch_review ? `${readable(item.branch_review.status)} on ${item.branch_review.branch}` : undefined;
      const legacyReview = item.review ? `Earlier review · ${readable(item.review.decision)}` : undefined;
      li.append(dest, element("small", [item.method, review ?? legacyReview ?? "No review in this view",
        (item.captured_at ? "captured " : "indexed ") + new Date(time).toLocaleString()].join(" · ")));
      if (obs && item.id !== obs.id) li.append(anchor("Compare frames", url(scope, {pair: item.id})));
      history.append(li);
    }
    box.append(history);
  }
  await reviewPanel(box, scope, info, s, obs);
  await comparisonPanel(box, scope, info, s, obs);
  const edit = element("details", "", "history-edit");
  edit.append(element("summary", "Correct subject or links"));
  const form = element("form", "", "history-tools");
  const input = element("input");
  input.value = s.label;
  input.required = true;
  input.setAttribute("aria-label", "Subject label");
  form.append(input);
  const linkFields: Record<string, string | string[]> = {};
  if (s.kind === "transition") {
    for (const field of ["source","target"] as const) {
      form.append(select(field === "source" ? "From" : "To", all.map(n => [n.id,n.label]), s[field] ?? "",
        value => { linkFields[field] = value; }));
    }
  } else {
    const label = element("label", "Contained in");
    const list = element("select");
    list.multiple = true;
    for (const parent of all.filter(n => n.id !== s.id && n.kind !== "transition")) {
      list.add(new Option(parent.label, parent.id, false, s.inside.includes(parent.id)));
    }
    list.onchange = () => { linkFields.inside = [...list.selectedOptions].map(option => option.value); };
    label.append(list);
    form.append(label);
  }
  const save = element("button", "Save correction", "btn btn-sm");
  const message = element("output");
  form.append(save, message);
  form.onsubmit = async event => {
    event.preventDefault();
    save.disabled = true;
    try {
      await write("subject?" + new URLSearchParams({project, rev: scope.get("rev")!}),
        {op:"relink", subject:s.id, label:input.value, ...linkFields});
      location.reload();
    } catch (error) { message.textContent = String(error); save.disabled = false; }
  };
  edit.append(form);
  box.append(edit);
  if (obs && s.history.some(item => item.id === obs.id)) {
    const target = obs;
    const correction = element("details", "", "history-edit");
    const form = element("form", "", "history-tools");
    const destination = element("select");
    destination.setAttribute("aria-label", "New subject");
    for (const item of all.filter(item => item.id !== s.id && item.coverage !== "retired")) {
      destination.add(new Option(item.label, item.id));
    }
    if (!destination.options.length) return;
    correction.append(element("summary", "Correct evidence assignment"));
    const reason = element("input");
    reason.setAttribute("aria-label", "Correction reason");
    reason.placeholder = "Reason for reassignment";
    reason.required = true;
    const save = element("button", "Reassign observation", "btn btn-sm");
    const result = element("output");
    form.append(destination, reason, save, result);
    form.onsubmit = async event => {
      event.preventDefault();
      save.disabled = true;
      try {
        await write("assignment?" + new URLSearchParams({project, rev: scope.get("rev")!}),
          {observation:target.id,subject:destination.value,reason:reason.value});
        location.hash = url(scope, {subject:destination.value, pair:null});
      } catch (error) { result.textContent = String(error); save.disabled = false; }
    };
    correction.append(form);
    box.append(correction);
  }
}
