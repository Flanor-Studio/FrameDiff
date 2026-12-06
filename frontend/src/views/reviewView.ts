import { evidenceFigure, motionPanel } from "./historyComparisonView";
import type { Comparison } from "./historyComparisonView";
import { read, element, anchor, select, readable, url, write } from "./historyUi";
import type { Observation, Project, Params } from "./historyUi";
import { reviewPanel } from "./historyReviewView";
import { subjectHistory } from "./reviewSubjectHistory";
import { reviewContext } from "./reviewContext";
import { reviewNotes } from "./reviewNotes";
import { mediaViewport } from "./mediaViewport";

interface Evidence {
  id: string; revision: string; variant_key: string; event: string | null;
  occurrence: number | null; start_ms: number | null; end_ms: number | null; address: string;
}
interface Item {
  observation: Evidence; baseline: Evidence | null; baseline_decision: string | null;
  label: string; subject: string; comparison: string; status: string; flow: string;
  approval_gate: string; fingerprint: string | null; mute: {author:string; text:string} | null;
}
interface Page {
  revision: string; items: Item[]; next_cursor: string | null;
}
const reviewHref = (scope: URLSearchParams, values: Params) => url(scope, values).replace("#/map?", "#/review?");

export async function renderReviewView(parent: HTMLElement, scope: URLSearchParams) {
  const root = element("section", "", "container review-workspace");
  const header = element("header", "", "workspace-heading");
  const toolbar = element("div", "", "history-tools");
  const status = element("p", "Loading review…");
  status.setAttribute("role", "status");
  header.append(element("h1", "Review"), toolbar);
  root.append(header, status);
  parent.append(root);

  try {
    const projects = await read<Project[]>("projects");
    if (!root.isConnected) return;
    const requestedProject = scope.get("project");
    const project = requestedProject ? projects.find(p => p.id === requestedProject)
      : projects.find(p => p.refs.some(r => r.kind === "branch")) ?? projects[0];
    if (!project) {
      status.replaceChildren(requestedProject
        ? "This project is unavailable. Import the history pack to reopen this link. "
        : "Publish visual history on a branch to review exact evidence. ", anchor("Open Captures", "#/captures"));
      return;
    }
    if (projects.length > 1) toolbar.append(select("Project", projects.map(p => [p.id, p.name]), project.id, value => {
      location.hash = reviewHref(new URLSearchParams(), {project:value});
    }));
    const branches = project?.refs.filter(ref => ref.kind === "branch") ?? [];
    const requestedBranch = scope.get("branch");
    const branch = requestedBranch ? branches.find(ref => ref.name === requestedBranch) : branches[0];
    if (!branch) {
      status.replaceChildren(requestedBranch
        ? "This branch is unavailable in local history. "
        : "Publish visual history on a branch to review exact evidence. ", anchor("Open Captures", "#/captures"));
      return;
    }

    const revision = scope.get("rev") ?? branch.rev;
    const context = new URLSearchParams({project:project.id, branch:branch.name, rev:revision});
    const query = new URLSearchParams(context);
    const submission = scope.get("submission");
    if (submission) {
      context.set("submission", submission);
      query.set("submission", submission);
      toolbar.append(element("code", submission, "review-revision"),
        anchor("Show whole revision", reviewHref(context, {submission:null})));
    }
    const text = scope.get("text") ?? "";
    const variant = scope.get("variant") ?? "";
    if (variant) query.set("variant", variant);
    if (text) query.set("text", text);
    if (scope.has("cursor")) query.set("cursor", scope.get("cursor")!);

    toolbar.append(select("Branch", branches.map(r => [r.name, r.name]), branch.name, value => {
      location.hash = reviewHref(new URLSearchParams(), {project:project.id, branch:value});
    }), element("code", revision, "review-revision"));
    if (revision !== branch.rev) toolbar.append(anchor("Go to branch head", reviewHref(context, {rev:branch.rev, submission:null})));
    const filter = element("form", "", "history-tools");
    const search = element("input");
    search.type = "search";
    search.placeholder = "Find a subject";
    search.setAttribute("aria-label", "Find a subject");
    search.value = text;
    const variants: [string, string][] = [["", "All variants"], ...project.variants.map(v => [v, v] as [string, string])];
    const variantSelect = select("Variant", variants, variant, value => {
      location.hash = reviewHref(context, {text:search.value.trim(), variant:value});
    });
    filter.append(search, variantSelect, element("button", "Search", "btn btn-sm"));
    filter.onsubmit = event => {
      event.preventDefault();
      location.hash = reviewHref(context, {text:search.value.trim(), variant});
    };
    toolbar.append(filter);

    const apiQuery = new URLSearchParams(query);
    apiQuery.delete("submission");
    if (submission) apiQuery.set("record", submission);
    const page = await read<Page>("query/review-items?" + apiQuery);
    if (!root.isConnected) return;
    status.remove();
    const workspace = element("div", "", "review-grid");
    const queue = element("details", "", "review-queue-pane");
    queue.open = !window.matchMedia("(max-width: 950px)").matches;
    queue.append(element("summary", "Evidence queue"));
    const list = element("ul", "", "review-list");
    const stage = element("section", "", "review-evidence");
    const info = element("details", "", "review-info");
    info.open = !window.matchMedia("(max-width: 950px)").matches;
    info.append(element("summary", "Reference and decision"));
    workspace.append(queue, stage, info);
    queue.append(list);
    root.append(workspace);
    const muted = page.items.filter(item => item.mute).length;
    const showMuted = scope.has("showMuted");
    const visible = page.items.filter(item => showMuted || !item.mute || item.observation.id === scope.get("obs"));
    if (muted) queue.append(anchor(showMuted ? "Hide muted" : `Show muted (${muted} on this page)`,
      reviewHref(query, {showMuted:showMuted ? null : "1", obs:scope.get("obs"), baseObs:scope.get("baseObs")})));
    let selected = visible.find(item => item.observation.id === scope.get("obs")) ??
      (!scope.has("obs") ? visible.find(item => item.comparison !== "unchanged" && item.status !== "approved") ?? visible[0] : undefined);
    const itemLink = (item: Item) => reviewHref(query, {obs:item.observation.id, baseObs:item.baseline?.id ?? "none",
      decision:null, showMuted:showMuted ? "1" : null});
    for (const item of visible) {
      const row = element("li");
      const link = anchor(item.label, itemLink(item));
      link.className = "review-item";
      if (item === selected) link.setAttribute("aria-current", "true");
      link.append(element("small", `${readable(item.comparison)} · ${readable(item.status)}${item.mute ? " · muted" : ""}`),
        element("code", item.observation.variant_key));
      row.append(link);
      list.append(row);
    }
    if (page.next_cursor) queue.append(anchor("Next page", reviewHref(query, {cursor:page.next_cursor})));
    if (query.has("cursor")) queue.append(anchor("First page", reviewHref(query, {cursor:null})));

    const requested = scope.get("obs");
    if (!selected && requested) {
      const pinned = new URLSearchParams({project:project.id, branch:branch.name, rev:revision, observation:requested});
      if (submission) pinned.set("record", submission);
      const results = await read<Page>("query/review-items?" + pinned);
      selected = results.items[0];
      if (!selected) throw Error("The requested evidence is outside this review scope.");
    }
    const obsId = selected?.observation.id;
    if (!obsId) {
      stage.append(element("p", "No exact observations match this revision and filter."));
      return;
    }

    const obs = (id: string) => read<Observation>("observations/" + encodeURIComponent(id) + "?" +
      new URLSearchParams({project:project.id}));
    const pinnedBaseline = scope.get("baseObs");
    const baselineId = pinnedBaseline === "none" ? undefined : pinnedBaseline ?? selected?.baseline?.id;
    const activePair = baselineId === selected?.baseline?.id;
    if (!requested && selected && root.isConnected) history.replaceState(null, "", itemLink(selected));
    const [candidate, baseline] = await Promise.all([obs(obsId), baselineId ? obs(baselineId) : null]);
    if (!root.isConnected) return;
    if (candidate.revision !== revision) throw Error("The observation belongs to another revision.");
    const subject = selected?.subject ?? candidate.subject;
    const evidenceScope = new URLSearchParams(context);
    evidenceScope.set("subject", subject);
    evidenceScope.set("variant", candidate.variant_key);
    evidenceScope.set("reviewBranch", branch.name);
    stage.append(element("h2", selected?.label ?? subject));
    const position = selected ? visible.indexOf(selected) : -1;
    const navigation = element("nav", "", "review-navigation");
    navigation.setAttribute("aria-label", "Browse evidence");
    const prev = visible[position-1];
    const next = visible[position+1];
    if (position > 0 && prev) navigation.append(anchor("Previous", itemLink(prev)));
    if (position >= 0 && next) navigation.append(anchor("Next", itemLink(next)));
    const unresolved = visible.slice(position+1).find(item => item.comparison !== "unchanged" && item.status !== "approved");
    if (unresolved && unresolved !== next) navigation.append(anchor("Next to review", itemLink(unresolved)));
    stage.append(navigation);

    const figure = element("div", "", "history-native-pair review-media");
    if (baseline) figure.append(evidenceFigure(project, evidenceScope, baseline, "Baseline", false));
    figure.append(evidenceFigure(project, evidenceScope, candidate, "Candidate", false));
    if (selected?.observation.event) stage.append(element("p", `Event ${selected.observation.event} · occurrence ${selected.observation.occurrence ?? 0}`, "review-revision"));
    stage.append(figure);
    mediaViewport(figure, [...figure.querySelectorAll("img")]);
    if (baseline?.end_ms !== undefined && candidate.end_ms !== undefined) {
      motionPanel(stage, project, baseline, candidate);
    }

    const comparisonStatus = element("p");
    if (selected) {
      if (activePair) comparisonStatus.textContent = `Comparison · ${readable(selected.comparison)}`;
      info.append(comparisonStatus);
      info.append(
      element("p", `Decision · ${readable(selected.status)}`),
      element("p", `CI when approval is required · ${readable(selected.approval_gate)}`));
    }
    if (!activePair) info.append(element("p", "This link opens the original comparison."),
      anchor("Review against current reference", reviewHref(context, {obs:obsId})));
    if (baseline && selected?.baseline_decision && baseline.id === selected.baseline?.id) {
      info.append(anchor("Why this baseline", url(evidenceScope, {decision:selected.baseline_decision})));
    } else if (!baseline) info.append(element("p", "No single approved baseline is available. Inspect the candidate and reference history."));
    if (scope.has("decision")) info.append(anchor("Open saved decision", url(evidenceScope, {decision:scope.get("decision")})));
    if (baseline) {
      const cmp = new URLSearchParams({project:project.id, subject, head:revision, base:baseline.revision,
        mode:"pair", variant:candidate.variant_key, head_observation:candidate.id, base_observation:baseline.id, regions:"true"});
      if (candidate.region) cmp.set("crop", "true");
      void read<Comparison>("compare?" + cmp).then(result => {
        if (!root.isConnected) return;
        if (!activePair) comparisonStatus.textContent = `Pinned comparison · ${readable(result.status)}`;
        if (!result.pixels) return;
        const pixels = result.pixels;
        info.append(element("p", pixels.status === "compared"
          ? `Pixel policy · ${pixels.within_tolerance ? "within tolerance" : "exceeds tolerance"} · ${pixels.changed_pixels} / ${pixels.compared_pixels} pixels changed`
          : `Pixel policy · ${readable(pixels.status)}`));
        for (const [side, sample] of Object.entries(pixels.variation ?? {})) {
          if (!sample.observations?.length) continue;
          const repeats = element("details");
          const percent = (ratio: number | null) => ratio === null ? "—" : (ratio * 100).toPrecision(3) + "%";
          repeats.append(element("summary", `${side} repeats · ${percent(sample.min_changed_ratio)}–${percent(sample.max_changed_ratio)}`));
          for (const [index, id] of sample.observations.entries()) {
            const obs = side === "baseline" ? baseline : candidate;
            repeats.append(anchor(`Open repeat ${index + 1}`, url(evidenceScope, {rev:obs.revision, obs:id})), element("br"));
          }
          info.append(repeats);
        }
        if (pixels.visuals) {
          const diff = element("details", "", "review-diff");
          diff.append(element("summary", "Pixel diff"));
          const img = element("img");
          img.src = pixels.visuals.diff;
          img.loading = "lazy";
          img.alt = "Changed pixels after applying the saved policy";
          const canvas = element("div", "", "review-diff-image");
          const highlight = element("span", "", "region-highlight");
          highlight.hidden = true;
          canvas.append(img, highlight);
          diff.append(canvas);
          const regions = pixels.regions;
          const native = pixels.region;
          if (regions?.items.length && native) {
            diff.append(select("Changed region", [["", "All changes"], ...regions.items.map((region, i) =>
              [String(i), `${i + 1} · ${region.changed_pixels} pixels`] as [string, string])], "", value => {
              const item = value === "" ? undefined : regions.items[Number(value)];
              highlight.hidden = !item;
              if (!item) return;
              const [x, y, w, h] = item.bounds;
              highlight.style.left = (x - native[0]) / native[2] * 100 + "%";
              highlight.style.top = (y - native[1]) / native[3] * 100 + "%";
              highlight.style.width = w / native[2] * 100 + "%";
              highlight.style.height = h / native[3] * 100 + "%";
            }), element("p", regions.truncated ? `Showing 100 of ${regions.total} regions` : `${regions.total} regions`));
          }
          stage.append(diff);
        }
      }).catch(error => info.append(element("p", String(error), "notice-box danger")));
    }
    if (baseline) {
      reviewContext(info, baseline, candidate);
      reviewNotes(info, project.id, baseline, "Baseline");
    }
    reviewNotes(info, project.id, candidate, "Candidate");
    subjectHistory(info, evidenceScope);
    if (selected?.fingerprint && baseline && selected.baseline?.id === baseline.id) {
      const manage = element("details");
      manage.append(element("summary", selected.mute ? "Muted recurrence" : "Mute exact recurrence"));
      if (selected.mute) manage.append(element("p", `${selected.mute.author} · ${selected.mute.text}`));
      const form = element("form", "", "review-note-form");
      const author = element("input");
      author.placeholder = "Author";
      author.setAttribute("aria-label", "Mute author");
      author.required = true;
      author.maxLength = 120;
      const reason = element("input");
      reason.placeholder = "Reason";
      reason.setAttribute("aria-label", "Mute reason");
      reason.required = true;
      const action = element("button", selected.mute ? "Unmute" : "Mute", "btn btn-sm");
      const result = element("output");
      form.append(author, reason, action, result);
      manage.append(form);
      info.append(manage);
      form.onsubmit = async event => {
        event.preventDefault();
        action.disabled = true;
        try {
          await write("annotations?" + new URLSearchParams({project:project.id, request_id:crypto.randomUUID()}), {
            action:selected.mute ? "unmute" : "mute", observation:candidate.id, baseline:baseline.id,
            fingerprint:selected.fingerprint, author:author.value.trim(), text:reason.value.trim(),
          });
          const href = itemLink(selected);
          if (location.hash === href) location.reload();
          else location.hash = href;
        } catch (error) {
          result.textContent = String(error);
          action.disabled = false;
        }
      };
    }
    if (!activePair) return;
    await reviewPanel(info, evidenceScope, project, {id:subject, history:[candidate]}, candidate, decision => {
      location.hash = reviewHref(context, {text, variant, obs:candidate.id, baseObs:baselineId ?? "none", decision:decision.id});
    }, () => {
      const href = reviewHref(query, {obs:candidate.id, baseObs:null, decision:null});
      if (href === location.hash) location.reload();
      else location.hash = href;
    }, selected?.baseline_decision);
  } catch (error) {
    if (root.isConnected) root.append(element("p", String(error), "notice-box danger"),
      anchor("Refresh review", reviewHref(scope, {cursor:null})));
    status.remove();
  }
}
