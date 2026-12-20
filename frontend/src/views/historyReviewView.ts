import { identifier } from "../ui";
import { anchor, element, read, readable, select, url, write } from "./historyUi";
import type { Observation, Project, Subject } from "./historyUi";

interface Decision {
  id: string; branch: string; revision: string; subject: string; variant_key: string; observation: string;
  artifact: string; action: string; reviewer: string; reason: string; created_at: string; address: string;
}
interface Reference {
  status: string; expected: string[]; reference: Decision | null; alternatives: Decision[]; address: string;
}
interface QueueItem {
  subject: string; key: string; observation: Observation; status: string; approved: Reference; decision: Decision | null;
}

const branches = (project: Project) => project.refs.filter(ref => ref.kind === "branch");

function decisionLink(scope: URLSearchParams, d: Decision) {
  return url(scope, {decision:d.id, compare:null, reviewQueue:null});
}

function observationLink(scope: URLSearchParams, d: Decision) {
  return url(scope, {rev:d.revision, subject:d.subject, variant:d.variant_key, obs:d.observation,
    frame:null, pair:null, crop:null, compare:null, decision:null, reviewQueue:null});
}

function describeDecision(scope: URLSearchParams, d: Decision) {
  const item = element("li");
  item.append(anchor(`${readable(d.action)} · ${d.reviewer} · ${d.branch} · ${d.revision}`, decisionLink(scope, d)),
    element("p", d.reason), anchor("Open reviewed evidence", observationLink(scope, d)));
  return item;
}

export async function reviewQueue(root: HTMLElement, scope: URLSearchParams, project: Project) {
  const names = branches(project);
  if (!names.length && !scope.has("decision")) return;
  const panel = element("details", "", "history-review");
  panel.open = scope.has("reviewQueue") || scope.has("decision");
  panel.append(element("summary", "Review queue"));
  root.append(panel);
  const branch = scope.get("reviewBranch") || names.find(r => r.rev === scope.get("rev"))?.name || "";
  const picker = element("div", "", "history-tools");
  picker.append(select("Review branch", [["","Select branch"], ...names.map(r => [r.name,r.name] as [string,string])],
    branch, value => {
      const ref = names.find(r => r.name === value);
      location.hash = url(scope, {reviewBranch:value, rev:ref?.rev ?? scope.get("rev"), reviewQueue:"1",
        decision:null, obs:null, frame:null, pair:null, crop:null});
    }));
  panel.append(picker);
  const oldDecision = scope.get("decision");
  if (oldDecision) {
    try {
      const d = await read<Decision>("decisions/" + encodeURIComponent(oldDecision) + "?" +
        new URLSearchParams({project:project.id}));
      const list = element("ul");
      list.append(describeDecision(scope, d));
      const artifact = element("p");
      artifact.innerHTML = "Artifact SHA-256 " + identifier(d.artifact);
      panel.append(element("h3", "Saved decision"), list, artifact,
        element("p", new Date(d.created_at).toLocaleString()), anchor("Decision JSON", d.address));
    } catch (error) { panel.append(element("p", String(error), "notice-box danger")); }
  }
  if (!branch) return;
  const results = element("div");
  panel.append(results);
  const load = async () => {
    if (!panel.open || results.childElementCount) return;
    results.append(element("p", `Loading ${branch}…`));
    try {
      const q = new URLSearchParams({project:project.id, branch});
      const data = await read<{revision:string; items:QueueItem[]}>("review-queue?" + q);
      const list = element("ul", "", "subject-list");
      for (const item of data.items) {
        const li = element("li");
        li.append(anchor(item.key, url(scope, {rev:data.revision, subject:item.subject, obs:item.observation.id,
          variant:item.observation.variant_key, frame:null, pair:null, crop:null, reviewBranch:branch,
          reviewQueue:null, decision:null, compare:null})),
          element("span", `${readable(item.status)} · ${item.observation.variant_key}`));
        if (item.decision) li.append(anchor("View decision", decisionLink(scope, item.decision)));
        list.append(li);
      }
      results.replaceChildren(element("p", `${branch} · ${data.revision}`),
        data.items.length ? list : element("p", "No observations to review at this branch head."));
    } catch (error) { results.replaceChildren(element("p", String(error), "notice-box danger")); }
  };
  panel.ontoggle = () => { void load(); };
  void load();
}

export async function reviewPanel(root: HTMLElement, scope: URLSearchParams, project: Project,
                                  subject: Pick<Subject, "id" | "history">, observation?: Observation,
                                  saved?: (decision: Decision) => void, refresh?: () => void,
                                  observedReference?: string | null) {
  const names = branches(project);
  if (!names.length) return;
  const revision = scope.get("rev")!;
  const branch = scope.get("reviewBranch") || names.find(r => r.rev === revision)?.name || "";
  const selectedBranch = names.find(r => r.name === branch);
  const variant = scope.get("variant") ?? observation?.variant_key;
  const panel = element("section", "", "history-review");
  panel.append(element("h3", "Approved evidence"));
  root.append(panel);
  if (!selectedBranch || !variant) {
    panel.append(element("p", "Choose a review branch and a variant to see its approved evidence."));
    return;
  }
  const q = new URLSearchParams({project:project.id, branch, subject:subject.id, variant});
  let state: Reference;
  const currentHead = selectedBranch.rev === revision;
  try {
    state = await read<Reference>("approved?" + q);
  } catch (error) { panel.append(element("p", String(error), "notice-box danger")); return; }
  panel.append(element("p", `${branch} · ${readable(state.status)}`), anchor("Current reference JSON", state.address));
  const references = state.reference ? [state.reference] : state.alternatives;
  if (references.length) {
    const refs = element("ul");
    refs.append(...references.map(d => describeDecision(scope, d)));
    panel.append(refs);
  }
  if (!currentHead) {
    panel.append(anchor("Review at branch head", url(scope, {rev:selectedBranch.rev, obs:null, frame:null,
      pair:null, crop:null, compare:null, decision:null})));
    return;
  }
  if (observedReference !== undefined && observedReference !== (state.reference?.id ?? null)) {
    panel.append(element("p", "The reference changed while opening this review."));
    if (refresh) {
      const reload = element("button", "Refresh reference", "btn btn-sm");
      reload.onclick = refresh;
      panel.append(reload);
    }
    return;
  }
  const candidate = observation?.variant_key === variant && subject.history.some(o => o.id === observation.id) ? observation : null;
  const targets = new Map<string, string>();
  if (candidate) targets.set(candidate.id, `Selected evidence from ${candidate.revision} · ${candidate.id}`);
  for (const d of references) if (!targets.has(d.observation)) targets.set(d.observation, `${d.branch} · ${d.observation}`);
  if (!targets.size) return;
  const form = element("form", "", "history-tools");
  const actions: [string, string][] = [];
  if (candidate) actions.push(["request_changes", "Request changes"]);
  if (candidate && (state.status === "unapproved" || state.status === "withdrawn")) actions.push(["approve", "Approve"]);
  if (state.status === "approved" || state.status === "conflict") {
    actions.push(["supersede", state.status === "conflict" ? "Resolve approval conflict" : "Supersede approval"],
      ["withdraw", "Withdraw approval"]);
  }
  if (!actions.length) return;
  let action = actions[0][0];
  let target = targets.keys().next().value!;
  const reviewer = element("input");
  reviewer.required = true;
  reviewer.placeholder = "Reviewer";
  reviewer.setAttribute("aria-label", "Reviewer");
  const reason = element("textarea");
  reason.required = true;
  reason.placeholder = "Reason for decision";
  reason.setAttribute("aria-label", "Decision reason");
  const draftKey = `review-draft:${project.id}:${branch}:${candidate?.id ?? revision}`;
  try {
    const draft = JSON.parse(sessionStorage.getItem(draftKey) ?? "{}");
    reviewer.value = typeof draft?.reviewer === "string" ? draft.reviewer : "";
    reason.value = typeof draft?.reason === "string" ? draft.reason : "";
  } catch {}
  const saveDraft = () => {
    try {
      sessionStorage.setItem(draftKey, JSON.stringify({reviewer:reviewer.value, reason:reason.value}));
    } catch {}
  };
  form.oninput = saveDraft;
  const submit = element("button", "Save decision", "btn btn-sm");
  const result = element("output");
  form.append(select("Review action", actions, action, value => { action = value; }),
    select("Evidence for decision", [...targets], target, value => { target = value; }), reviewer, reason, submit, result);
  form.onsubmit = async event => {
    event.preventDefault();
    submit.disabled = true;
    try {
      const params = new URLSearchParams({project:project.id, rev:revision, branch});
      const d = await write<Decision>("review?" + params, {action, observation:target, subject:subject.id,
        reviewer:reviewer.value.trim(), reason:reason.value.trim(), expected:state.expected});
      try { sessionStorage.removeItem(draftKey); } catch {}
      if (saved) {
        saved(d);
        return;
      }
      const href = decisionLink(scope, d);
      if (location.hash === href) location.reload();
      else location.hash = href;
    } catch (error) {
      result.textContent = String(error);
      submit.disabled = false;
      if (result.textContent.startsWith("Error: Approved evidence changed.")) {
        const reload = element("button", "Refresh reference", "btn btn-sm");
        reload.type = "button";
        reload.onclick = () => {
          saveDraft();
          if (refresh) refresh();
          else location.reload();
        };
        form.append(reload);
      }
    }
  };
  panel.append(form);
}
