import { mediaViewport } from "./mediaViewport";
import { anchor, element, image, mediaUrl, read, readable, select, svgElement, url, write } from "./historyUi";
import type { Observation, Project, Subject } from "./historyUi";

interface Side {
  revision?: string; exact: Observation | null; nearest_ancestors: Observation[];
}
interface Variation {
  repeats: number; observations?: string[]; min_changed_ratio: number | null; max_changed_ratio: number | null;
}
interface Policy {
  masks: number[][]; channel_tolerance: number; allowed_changed_ratio: number; reason: string; revision: string;
}
interface Pixels {
  status: string; dimensions?: number[]; region?: number[]; policy?: Policy;
  regions?: {total:number; truncated:boolean; items:{bounds:number[]; changed_pixels:number}[]}; changed_pixels?: number; compared_pixels?: number;
  global_luminance_ssim?: number; masked_pixels?: number; within_tolerance?: boolean; nominate_for_review?: boolean;
  visuals?: {diff: string; overlay: string}; variation?: {baseline: Variation; candidate: Variation}; reason?: string;
}
export interface Comparison {
  status: string; reason?: string; base?: Side; head: Side; pixels?: Pixels;
  first_observed_changes: {revision: string; address: string; previous_revisions: string[]; unobserved_revisions: string[]}[];
  approved_reference?: { alternatives:{id:string; branch:string; observation:string; revision:string; action:string}[] };
}
interface MotionSide {
  change_centroids?: {aligned_ms:number; x:number; y:number}[];
  recorded_pacing?: {mean_ms:number; p95_ms:number};
  anchor_ms: number; onset_ms: number | null; duration_ms: number | null;
  recovery_ms: number | null; timing_domain: string; onset_range_ms: number[] | null; recovery_range_ms: number[] | null;
  sampling_gaps: {from_ms:number; to_ms:number; duration_ms:number; missing_sim_ticks?:number}[];
  frames: {ordinal:number; video_ms:number; aligned_ms:number}[];
}
interface Motion {
  status: string; reason?:string; alignment_method: string; manual_label?:string;
  before: MotionSide | null; after: MotionSide | null; onset_delta_ms: number | null;
}

function evidenceLink(scope: URLSearchParams, s: Observation) {
  return url(scope, {rev:s.revision, obs:s.id, variant:s.variant_key, compare:null,
    frame:null, pair:null, crop:null, decision:null});
}

export function evidenceFigure(project: Project, scope: URLSearchParams, item: Observation, label: string, crop: boolean) {
  const figure = element("figure");
  const time = item.frame?.actual_ms ?? item.at_ms;
  if (item.end_ms !== undefined) {
    const video = element("video");
    video.controls = true;
    video.preload = "metadata";
    const start = (time ?? 0) / 1000;
    const end = item.end_ms / 1000;
    video.src = mediaUrl(project.id, item) + `#t=${start},${end}`;
    video.ontimeupdate = () => { if (video.currentTime >= end) video.pause(); };
    video.onplay = () => { if (video.currentTime < start || video.currentTime >= end - .01) video.currentTime = start; };
    figure.append(video);
  } else figure.append(image(project.id, item, undefined, crop));
  const timing = time === undefined ? "" : ` · ${time.toFixed(1)}${item.end_ms === undefined ? "" : "–" + item.end_ms} ms`;
  const caption = element("figcaption", `${label} · ${item.revision}${timing} · `);
  caption.append(anchor("Open original", evidenceLink(scope, item)));
  figure.append(caption);
  return figure;
}

function numberField(name: string, value = "", min?: string, max?: string) {
  const field = element("input");
  field.type = "number";
  field.step = "any";
  if (min !== undefined) field.min = min;
  if (max !== undefined) field.max = max;
  field.value = value;
  field.setAttribute("aria-label", name);
  const label = element("label", name);
  label.append(field);
  return {field, label};
}

function textField(name: string, value = "") {
  const field = element("input");
  field.value = value;
  field.setAttribute("aria-label", name);
  const label = element("label", name);
  label.append(field);
  return {field, label};
}

export function motionPanel(root: HTMLElement, project: Project, before: Observation, after: Observation) {
  const form = element("form", "", "history-tools");
  const mode = element("select");
  mode.setAttribute("aria-label", "Motion alignment");
  mode.add(new Option("Common input or event", "event"));
  mode.add(new Option("Manual anchors", "manual"));
  const event = textField("Input or event", before.event === after.event ? before.event : "");
  const occurrence = numberField("Event occurrence (zero-based)", "0", "0");
  occurrence.field.step = "1";
  const a = numberField("Baseline anchor (ms)", "", "0");
  const b = numberField("Candidate anchor (ms)", "", "0");
  const label = textField("Manual anchor label");
  const gap = numberField("Maximum sample gap (ms)", "", "0");
  const switchMode = () => {
    const manual = mode.value === "manual";
    for (const field of [a,b,label]) { field.label.hidden = !manual; field.field.required = manual; }
    for (const field of [event,occurrence]) { field.label.hidden = manual; field.field.required = !manual; }
  };
  switchMode();
  mode.onchange = switchMode;
  const submit = element("button", "Align motion", "btn btn-sm");
  const path = element("input");
  path.type = "checkbox";
  const plot = element("label", "Plot center of visual changes ");
  plot.append(path);
  form.append(mode, event.label, occurrence.label, a.label, b.label, label.label, gap.label, plot, submit);
  const output = element("div");
  form.onsubmit = async input => {
    input.preventDefault();
    const params = new URLSearchParams({project:project.id, before:before.id, after:after.id});
    if (mode.value === "manual") {
      params.set("before_anchor_ms", a.field.value);
      params.set("after_anchor_ms", b.field.value);
      params.set("manual_label", label.field.value.trim());
    } else {
      params.set("event", event.field.value.trim());
      params.set("occurrence", occurrence.field.value);
    }
    if (path.checked) params.set("trajectory", "true");
    if (gap.field.value) params.set("max_gap_ms", gap.field.value);
    submit.disabled = true;
    output.replaceChildren(element("p", "Aligning original timelines…"));
    try {
      const motion = await read<Motion>("motion?" + params);
      const duration = (n?: number | null) => n == null ? "Unknown" : `${Number(n.toFixed(3))} ms`;
      const alignment = motion.alignment_method ? ` · ${readable(motion.alignment_method)}` : "";
      output.replaceChildren(element("p", `${readable(motion.status)}${alignment}${motion.manual_label ? " · " + motion.manual_label : ""}`));
      if (motion.reason) output.append(element("p", motion.reason));
      if (motion.onset_delta_ms != null) output.append(element("p", `Candidate onset shift ${duration(motion.onset_delta_ms)}`));
      const table = element("table", "", "history-motion-table");
      const headers = element("tr");
      for (const name of ["Measure", "Baseline", "Candidate"]) headers.append(element("th", name));
      const head = element("thead");
      head.append(headers);
      const body = element("tbody");
      const rows = [motion.before, motion.after];
      const videos = [...root.querySelectorAll("video")];
      if (motion.before && motion.after && videos.length === 2) {
        const anchors = [motion.before.anchor_ms, motion.after.anchor_ms];
        const starts = [before, after].map((item, i) => (item.frame?.actual_ms ?? item.at_ms ?? 0) - anchors[i]);
        const start = Math.max(...starts);
        const end = Math.min(before.end_ms! - anchors[0], after.end_ms! - anchors[1]);
        if (end > start) {
          const play = element("button", "Play aligned intervals", "btn btn-sm");
          play.onclick = async () => {
            const stop = () => videos.forEach(video => video.pause());
            videos.forEach((video, i) => {
              video.currentTime = (start + anchors[i]) / 1000;
              video.addEventListener("pause", stop, {once:true});
            });
            try {
              await Promise.all(videos.map(video => video.play()));
              const sync = () => {
                if (videos.some(video => video.paused) || !play.isConnected) return stop();
                const elapsed = videos[0].currentTime * 1000 - anchors[0];
                if (elapsed >= end) return stop();
                const target = (elapsed + anchors[1]) / 1000;
                if (Math.abs(videos[1].currentTime - target) > .05 && !videos[1].seeking) videos[1].currentTime = target;
                requestAnimationFrame(sync);
              };
              sync();
            } catch (error) { stop(); output.append(element("p", String(error))); }
          };
          output.append(play);
        }
      }
      const range = (r: number[] | null) => r ? r.map(duration).join(" to ") : "Unknown";
      const fields: [string, (s: MotionSide) => string][] = [
        ["Recorded frame interval (mean / p95)", s => [s.recorded_pacing?.mean_ms, s.recorded_pacing?.p95_ms].map(duration).join(" / ")],
        ["Original timeline", s => readable(s.timing_domain ?? "unknown")],
        ["Anchor", s => duration(s.anchor_ms)], ["Onset after anchor", s => duration(s.onset_ms)],
        ["Onset sampling bounds", s => range(s.onset_range_ms)],
        ["Active duration", s => duration(s.duration_ms)], ["Recovery after anchor", s => duration(s.recovery_ms)],
        ["Recovery sampling bounds", s => range(s.recovery_range_ms)],
        ["Sampling gaps (original timeline)", s => s.sampling_gaps.map(g => range([g.from_ms,g.to_ms])).join(", ") || "None"],
      ];
      for (const [name, cell] of fields) {
        const tr = element("tr");
        const th = element("th", name);
        th.scope = "row";
        tr.append(th, ...rows.map(s => element("td", s ? cell(s) : "Unknown")));
        body.append(tr);
      }
      table.append(head, body);
      output.append(table);
      for (const [index, side] of rows.entries()) {
        if (!side) continue;
        const details = element("details");
        const name = index === 0 ? "Baseline" : "Candidate";
        const item = index === 0 ? before : after;
        if (side.change_centroids?.length) {
          const {width, height} = item.media;
          const figure = element("figure");
          const caption = element("figcaption", name + " · Center of changes relative to pre-event frame");
          const chart = svgElement("svg", {viewBox:"0 0 " + width + " " + height, width:"100%", role:"img",
            "aria-label":caption.textContent!});
          chart.style.maxWidth = "32rem";
          chart.append(svgElement("image", {href:mediaUrl(project.id, item, item.frame!.identity.ordinal), width, height}),
            svgElement("polyline", {points:side.change_centroids.map(p => [p.x,p.y].join(",")).join(" "),
              fill:"none", stroke:"#ffbd3f", "stroke-width":width/300}));
          for (const point of side.change_centroids) {
            const dot = svgElement("circle", {cx:point.x, cy:point.y, r:width/150, fill:"#00dbff"});
            dot.append(svgElement("title", {}, duration(point.aligned_ms)));
            chart.append(dot);
          }
          figure.append(caption, chart);
          output.append(figure);
        }
        const list = element("ul");
        for (const f of side.frames) {
          const li = element("li", `${duration(f.video_ms)} original · ${duration(f.aligned_ms)} aligned · `);
          li.append(anchor(`Frame ${f.ordinal}`, mediaUrl(project.id, item, f.ordinal)));
          // Frames before the mark provide context to the measurement; the original clip exposes them.
          if (f.ordinal < (item.frame?.identity.ordinal ?? 0)) li.lastChild?.remove();
          list.append(li);
        }
        details.append(element("summary", `${name} original and aligned frame times`), list);
        output.append(details);
      }
    } catch (error) { output.replaceChildren(element("p", String(error), "notice-box danger")); }
    finally { submit.disabled = false; }
  };
  root.append(element("h4", "Motion alignment"), form, output);
}

function policyPanel(root: HTMLElement, project: Project, candidate: Observation, subject: string,
                     revision: string, policy?: Policy) {
  const details = element("details", "", "history-edit");
  details.append(element("summary", "Set pixel masks and tolerances"));
  const form = element("form", "", "history-tools");
  const masks = textField("Native masks [x, y, width, height]", JSON.stringify(policy?.masks ?? []));
  const channel = numberField("Channel tolerance (0–255)", String(policy?.channel_tolerance ?? 0), "0", "255");
  channel.field.step = "1";
  const ratio = numberField("Allowed changed pixels (%)", String((policy?.allowed_changed_ratio ?? 0) * 100), "0", "100");
  const reason = textField("Policy reason");
  reason.field.required = true;
  const result = element("output");
  const submit = element("button", "Save pixel policy", "btn btn-sm");
  form.append(masks.label, channel.label, ratio.label, reason.label, submit, result);
  form.onsubmit = async event => {
    event.preventDefault();
    submit.disabled = true;
    try {
      await write("policy?" + new URLSearchParams({project:project.id, rev:revision}), {
        subject, variant:candidate.variant, masks:JSON.parse(masks.field.value),
        channel_tolerance:Number(channel.field.value), allowed_changed_ratio:Number(ratio.field.value) / 100,
        reason:reason.field.value.trim()
      });
      location.reload();
    } catch (error) { result.textContent = String(error); submit.disabled = false; }
  };
  details.append(form);
  root.append(details);
}

export async function comparisonPanel(root: HTMLElement, scope: URLSearchParams, project: Project, subject: Subject,
                                      observation?: Observation) {
  const head = scope.get("rev")!;
  const panel = element("details", "", "history-comparison");
  panel.open = scope.has("compare");
  panel.append(element("summary", "Compare revisions"));
  root.append(panel);
  const form = element("form", "", "history-tools");
  const mode = element("select");
  mode.setAttribute("aria-label", "Comparison mode");
  for (const [v, text] of [["previous","Previous recorded version"], ["pair","Revision pair"],
    ["merge_base","Against merge base"], ["approved","Against approved evidence"]]) {
    mode.add(new Option(text, v));
  }
  mode.value = scope.get("compare") || "previous";
  const base = element("select");
  base.setAttribute("aria-label", "Comparison target");
  const updateTargets = () => {
    base.hidden = mode.value === "previous";
    const refs = mode.value === "approved" ? project.refs.filter(r => r.kind === "branch") : project.refs;
    const options = refs.map(r => [r.name, `${r.kind} · ${r.name}`]);
    if (mode.value !== "approved") options.push(...project.revisions.filter(r => r !== head).map(r => [r,r]));
    base.replaceChildren(...options.map(([value, label]) => new Option(label, value)));
    if (options.some(([value]) => value === scope.get("against"))) base.value = scope.get("against")!;
  };
  updateTargets();
  mode.onchange = updateTargets;
  const submit = element("button", "Compare", "btn btn-sm");
  form.append(mode, base, submit);
  form.onsubmit = event => {
    event.preventDefault();
    if (base.hidden || base.value) location.hash = url(scope, {compare:mode.value,
      against:base.hidden ? null : base.value, pixelView:null, pair:null});
  };
  panel.append(form);
  const modeValue = scope.get("compare");
  const target = scope.get("against");
  if (!modeValue || (modeValue !== "previous" && !target)) return;
  let pixelView = scope.get("pixelView");
  const query = new URLSearchParams({project:project.id, head, subject:subject.id, mode:modeValue});
  if (pixelView === "pair" || pixelView === "crop") query.set("crop", String(pixelView === "crop"));
  if (target) query.set(modeValue === "approved" ? "branch" : "base", target);
  if (scope.has("variant")) query.set("variant", scope.get("variant")!);
  if (observation?.revision === head && subject.history.some(o => o.id === observation.id) &&
      (!scope.has("variant") || scope.get("variant") === observation.variant_key)) {
    query.set("head_observation", observation.id);
  }
  try {
    const result = await read<Comparison>("compare?" + query);
    panel.append(element("p", `Comparison · ${readable(result.status)}`));
    if (result.reason) panel.append(element("p", result.reason));
    for (const first of result.first_observed_changes) {
      const gap = first.unobserved_revisions?.length ? ` · Unsampled revisions ${first.unobserved_revisions.join(", ")}` : "";
      const previous = first.previous_revisions.join(", ");
      const line = element("p", "First observed change at ");
      line.append(anchor(first.revision, first.address), ` · Previous samples ${previous}${gap}`);
      panel.append(line);
    }
    if (result.status === "conflict" && result.approved_reference?.alternatives.length) {
      const list = element("ul");
      for (const d of result.approved_reference.alternatives) {
        const li = element("li");
        li.append(anchor(`${d.branch} · ${readable(d.action)} · ${d.observation}`,
          url(scope, {decision:d.id, compare:null})));
        list.append(li);
      }
      panel.append(list);
    }
    for (const [label, side] of [["Baseline", result.base], ["Candidate", result.head]] as const) {
      if (side?.exact) continue;
      const missing = element("p", `${label} · No exact evidence${side?.revision ? ` at ${side.revision}` : ""}. `, "history-gap");
      for (const [index, ancestor] of (side?.nearest_ancestors ?? []).entries()) {
        if (index) missing.append(" · ");
        missing.append(anchor("View ancestor at " + ancestor.revision, evidenceLink(scope, ancestor)));
      }
      panel.append(missing);
    }
    const before = result.base?.exact;
    const after = result.head.exact;
    if (!before || !after) return;
    const pair = element("div", "", "history-native-pair");
    const pixels = result.pixels;
    const crop = pixels?.status === "compared" && !!after.region &&
      JSON.stringify(pixels.region) === JSON.stringify(after.region) && pixelView !== "pair";
    pixelView ||= crop ? "crop" : "pair";
    const motion = before.end_ms !== undefined && after.end_ms !== undefined;
    if (pixels) panel.append(select("Pixel view", [["pair","Full frame"],["overlay","Overlay"],["swipe","Swipe"],["diff","Diff"],["crop","Marked region"]],
      pixelView, value => { location.hash = url(scope, {pixelView:value}); }));
    const blended = pixels?.visuals && (pixelView === "overlay" || pixelView === "swipe");
    if (blended) {
      pair.className = "compare-stage";
      const stage = element("div", "", "swipe-images");
      const target = image(project.id, after, undefined, crop);
      const slider = element("input");
      slider.type = "range";
      slider.value = "50";
      stage.append(image(project.id, before, undefined, crop), target);
      if (pixelView === "swipe") {
        target.className = "swipe-after";
        slider.className = "swipe-handle";
        slider.setAttribute("aria-label", "Baseline and candidate split");
        slider.oninput = () => stage.style.setProperty("--split", slider.value + "%");
        stage.append(element("div", "", "swipe-line"), slider);
      } else {
        const label = element("label", "Candidate opacity ");
        target.style.opacity = "0.5";
        slider.oninput = () => { target.style.opacity = String(slider.valueAsNumber / 100); };
        label.append(slider);
        panel.append(label);
      }
      pair.append(stage);
    } else if (pixels?.visuals && pixelView === "diff") {
      const img = element("img");
      img.alt = "Pixel differences above tolerance";
      img.src = pixels.visuals[pixelView];
      pair.append(img);
    } else pair.append(evidenceFigure(project, scope, before, "Baseline", crop && pixels?.status === "compared"),
      evidenceFigure(project, scope, after, "Candidate", crop && pixels?.status === "compared"));
    panel.append(pair);
    if (!blended) mediaViewport(pair, [...pair.querySelectorAll("img")]);
    if (motion) motionPanel(panel, project, before, after);
    if (pixels) {
      if (pixels.status === "compared") {
        panel.append(element("p", `${pixels.dimensions?.join(" × ")} native pixels · ${pixels.changed_pixels} of ${pixels.compared_pixels} changed · ${pixels.masked_pixels} masked`),
          element("p", pixels.nominate_for_review ? "Pixel changes exceed the review tolerance." : "Pixel changes within tolerance."));
        if (pixels.global_luminance_ssim != null) {
          panel.append(element("p", "Global luminance SSIM · " + pixels.global_luminance_ssim.toFixed(4)));
        }
        for (const [side, sample] of Object.entries(pixels.variation ?? {})) {
          if (!sample.repeats) continue;
          const percent = (n: number) => `${(n * 100).toPrecision(3)}%`;
          panel.append(element("p", `${side} repeat variation · ${sample.repeats} independent runs · ${percent(sample.min_changed_ratio!)}–${percent(sample.max_changed_ratio!)}`));
        }
      } else panel.append(element("p", `Pixels · ${readable(pixels.status)}${pixels.reason ? " · " + pixels.reason : ""}`, "history-gap"));
      if (pixels.policy) panel.append(element("p", `Policy from ${pixels.policy.revision} · ${pixels.policy.reason}`));
      policyPanel(panel, project, after, subject.id, head, pixels.policy);
    }
  } catch (error) { panel.append(element("p", String(error), "notice-box danger")); }
}
