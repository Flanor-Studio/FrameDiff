import {
  api,
  approveStatus,
  getSession,
  getVisualStatus,
  triggerSnapshot,
  type CaptureSummaryConfig,
  type StatusBucket,
  type StatusItem,
  type VisualStatusResponse,
} from "../api";
import { onLiveSync } from "../sync";
import { identifier } from "../ui";
import { anchor, button, element, read, select, url, type Project } from "./historyUi";

const BUCKET_META: Array<{ key: StatusBucket; label: string; symbol: string }> = [
  { key: "modified", label: "Modified", symbol: "M" },
  { key: "added", label: "Added", symbol: "A" },
  { key: "removed", label: "Removed", symbol: "D" },
  { key: "missing", label: "Missing", symbol: "?" },
  { key: "attention", label: "Needs attention", symbol: "!" },
  { key: "within_tolerance", label: "Within tolerance", symbol: "~" },
  { key: "unchanged", label: "Unchanged", symbol: "=" },
];

const KIND_OPTIONS: Array<[string, string]> = [
  ["", "All kinds"],
  ["screen", "Screens"],
  ["state", "States / Hover"],
  ["effect", "Effects"],
  ["transition", "Transitions"],
  ["overlay", "Overlays"],
];

function shortRev(rev?: string | null): string {
  if (!rev) return "none";
  if (rev.includes("-dirty-")) {
    const [base, dirty] = rev.split("-dirty-");
    return `${base.slice(0, 8)}-dirty-${dirty.slice(0, 6)}`;
  }
  if (/^[0-9a-f]{40}$/i.test(rev)) return rev.slice(0, 8);
  return rev.length > 26 ? `${rev.slice(0, 23)}…` : rev;
}

function formatMetrics(item: StatusItem): string {
  const m = item.metrics || {};
  const parts: string[] = [];
  if (m.changed_ratio !== undefined) {
    parts.push(`${(m.changed_ratio * 100).toFixed(1)}% changed`);
  }
  if (m.global_luminance_ssim !== undefined) {
    parts.push(`SSIM ${m.global_luminance_ssim.toFixed(3)}`);
  }
  if (m.duration_ms !== undefined) {
    const start = Math.round(m.start_ms ?? 0);
    const end = Math.round(m.end_ms ?? m.duration_ms);
    let clip = `clip ${start}–${end} ms`;
    if (m.duration_delta_ms) {
      clip += ` (${m.duration_delta_ms > 0 ? "+" : ""}${m.duration_delta_ms} ms)`;
    }
    parts.push(clip);
  }
  if (m.onset_delta_ms !== undefined) {
    parts.push(`onset ${m.onset_delta_ms > 0 ? "+" : ""}${m.onset_delta_ms} ms`);
  }
  if (!parts.length && item.head?.is_clip) {
    const start = Math.round(item.head.start_ms ?? 0);
    const end = Math.round(item.head.end_ms ?? 0);
    parts.push(`clip ${start}–${end} ms`);
  }
  if (!parts.length && item.reason) {
    parts.push(item.reason);
  }
  return parts.join(" · ");
}

function renderThumb(obs: StatusItem["head"], label: string, roleLabel: string): HTMLElement {
  const wrap = element("div", "", "status-thumb-slot");
  if (!obs) {
    wrap.append(element("div", roleLabel === "Before" ? "No baseline" : "No capture", "status-thumb-placeholder"));
    return wrap;
  }
  const img = element("img");
  img.loading = "lazy";
  img.alt = `${label} (${roleLabel})`;
  img.src = obs.thumbnail_url;
  wrap.append(img);
  wrap.append(element("span", roleLabel, "status-thumb-role"));
  if (obs.is_clip) {
    const dur = Math.round((obs.end_ms ?? 0) - (obs.start_ms ?? 0));
    wrap.append(element("span", `▶ ${dur} ms`, "clip-badge"));
  }
  return wrap;
}

function renderEmptyState(capture?: CaptureSummaryConfig | null): HTMLElement {
  const box = element("div", "", "status-empty");
  box.append(element("h2", "No visual snapshots yet"));
  const mode = capture?.mode;
  const intro = element(
    "p",
    mode === "web"
      ? "Capture your configured web pages, hover states, and transitions to start tracking visual changes."
      : "Snapshot a folder of screenshots/clips, capture a web app, or record a desktop window to build your baseline."
  );
  box.append(intro);

  const list = element("ul", "", "status-empty-commands");
  const commands: Array<[string, string]> = [];
  if (mode === "web") {
    commands.push(
      ["framediff snapshot --web", "Run Playwright steps configured in framediff.json"],
      ["framediff status", "View Added / Modified / Removed visuals in your terminal"],
      ["framediff approve --all", "Accept current visuals as your branch baseline"]
    );
  } else {
    const dir = capture?.source_dir || "visual-captures";
    commands.push(
      [`framediff snapshot ${dir}`, "Snapshot PNG/WebP stills and MP4/WebM clips from a folder"],
      ["framediff snapshot --web", "Capture web pages, hover states, and effects with Playwright"],
      ["framediff record", "Record a desktop window interactively"]
    );
  }
  for (const [cmd, desc] of commands) {
    const li = element("li");
    li.innerHTML = `${identifier(cmd)} <span>${desc}</span>`;
    list.append(li);
  }
  box.append(list);
  return box;
}

export async function renderStatusView(root: HTMLElement, params: URLSearchParams, signal: AbortSignal) {
  const container = element("div", "", "status-view");
  root.append(container);

  let selectedBucket: StatusBucket | "actionable" | "all" =
    (params.get("bucket") as StatusBucket | "actionable" | "all") || "actionable";
  let selectedKind = params.get("kind") || "";
  let currentProject = params.get("project") || "";
  let currentRev = params.get("rev") || "";
  let currentBaseline = params.get("baseline") || "";
  let currentVariant = params.get("variant") || "";
  let captureBusy = false;
  let approveBusy = false;
  let bannerMsg: { text: string; kind: "info" | "danger" } | null = null;

  const session = await getSession().catch(() => null);
  if (signal.aborted) return;
  const captureCfg = session?.project?.capture ?? null;

  const navigate = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    next.set("mode", "diff");
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    location.hash = "#/map?" + next.toString();
  };

  let refreshInFlight = false;
  let pendingRefresh = false;

  async function loadAndRender() {
    if (!container.isConnected) return;
    if (refreshInFlight) {
      pendingRefresh = true;
      return;
    }
    refreshInFlight = true;
    try {
      const [projects, status] = await Promise.all([
        read<Project[]>("projects").catch(() => [] as Project[]),
        getVisualStatus({
          project: currentProject || undefined,
          head: currentRev || undefined,
          against: currentBaseline || undefined,
          variant: currentVariant || undefined,
        }),
      ]);
      if (!container.isConnected) return;
      draw(projects, status);
    } catch (error) {
      if (!container.isConnected) return;
      container.replaceChildren(
        element("p", `Could not load visual status: ${error instanceof Error ? error.message : String(error)}`, "notice-box danger")
      );
    } finally {
      refreshInFlight = false;
      if (pendingRefresh) {
        pendingRefresh = false;
        void loadAndRender();
      }
    }
  }

  function draw(projects: Project[], status: VisualStatusResponse) {
    container.replaceChildren();

    const activeProj =
      projects.find((p) => p.id === currentProject || p.name === currentProject) ||
      projects.find((p) => p.id === status.project_id || p.name === status.project) ||
      projects[0];

    // Toolbar
    const toolbar = element("div", "", "status-toolbar history-tools");
    if (projects.length) {
      toolbar.append(
        select(
          "Project",
          projects.map((p) => [p.id, p.name]),
          activeProj?.id ?? "",
          (v) => {
            currentProject = v;
            navigate({ project: v, rev: null, baseline: null, variant: null });
          }
        )
      );
    }

    if (activeProj) {
      const revChoices: [string, string][] = [
        ["", `Latest (${shortRev(status.revision)})`],
        ...activeProj.refs.map((r) => [r.name, `${r.kind} · ${r.name}`] as [string, string]),
        ...activeProj.revisions.map((r) => [r, shortRev(r)] as [string, string]),
      ];
      toolbar.append(
        select("Revision", revChoices, currentRev, (v) => {
          currentRev = v;
          navigate({ rev: v || null });
        })
      );

      const baselineChoices: [string, string][] = [
        ["", status.baseline_mode === "approved" ? `Branch approved (${status.branch})` : "Previous observation"],
        ...activeProj.refs.map((r) => [r.name, `${r.kind} · ${r.name}`] as [string, string]),
        ...activeProj.revisions.map((r) => [r, shortRev(r)] as [string, string]),
      ];
      toolbar.append(
        select("Baseline", baselineChoices, currentBaseline, (v) => {
          currentBaseline = v;
          navigate({ baseline: v || null });
        })
      );

      if (activeProj.variants.length) {
        toolbar.append(
          select(
            "Variant",
            [["", "All observed variants"], ...activeProj.variants.map((v) => [v, v] as [string, string])],
            currentVariant,
            (v) => {
              currentVariant = v;
              navigate({ variant: v || null });
            }
          )
        );
      }
    }

    toolbar.append(
      select("Kind", KIND_OPTIONS, selectedKind, (v) => {
        selectedKind = v;
        draw(projects, status);
      })
    );

    // Action buttons on right side of toolbar
    const actions = element("div", "", "status-actions");

    const canRecapture = Boolean(captureCfg && (captureCfg.mode === "folder" || captureCfg.mode === "web"));
    if (canRecapture) {
      const recapBtn = button(captureBusy ? "Capturing…" : "Re-capture", async () => {
        if (captureBusy) return;
        captureBusy = true;
        bannerMsg = { text: "Running capture snapshot…", kind: "info" };
        draw(projects, status);
        try {
          const started = await triggerSnapshot({ web: captureCfg?.mode === "web" });
          const timeout = AbortSignal.timeout(5 * 60 * 1000);
          const polling = AbortSignal.any([signal, timeout]);
          while (!polling.aborted) {
            await new Promise((r) => window.setTimeout(r, 400));
            if (polling.aborted || !container.isConnected) break;
            const { job } = await api.getJob(started.job_id, polling);
            if (job.status === "succeeded") {
              bannerMsg = null;
              return;
            }
            if (job.status === "failed") throw new Error(job.error || "Capture failed");
          }
          if (timeout.aborted) throw new Error("Timed out waiting for capture.");
        } catch (err) {
          bannerMsg = { text: err instanceof Error ? err.message : String(err), kind: "danger" };
        } finally {
          captureBusy = false;
          await loadAndRender();
        }
      });
      recapBtn.disabled = captureBusy;
      recapBtn.className = "btn btn-sm";
      actions.append(recapBtn);
    }

    const approvableCount =
      (status.counts.added || 0) + (status.counts.modified || 0) + (status.counts.within_tolerance || 0);
    if (approvableCount > 0) {
      const approveAllBtn = button(
        approveBusy ? "Approving…" : `Approve all (${approvableCount})`,
        async () => {
          if (approveBusy) return;
          approveBusy = true;
          draw(projects, status);
          try {
            await approveStatus({
              all: true,
              variant: currentVariant || undefined,
              head: status.revision,
              branch: status.branch,
              project: activeProj?.id ?? status.project,
            });
            bannerMsg = null;
          } catch (err) {
            bannerMsg = { text: err instanceof Error ? err.message : String(err), kind: "danger" };
          } finally {
            approveBusy = false;
            await loadAndRender();
          }
        }
      );
      approveAllBtn.disabled = approveBusy;
      approveAllBtn.className = "btn btn-sm btn-primary";
      actions.append(approveAllBtn);
    }

    if (actions.childElementCount) {
      toolbar.append(actions);
    }
    container.append(toolbar);

    if (bannerMsg) {
      container.append(
        element("p", bannerMsg.text, `notice-box ${bannerMsg.kind === "danger" ? "danger" : ""}`)
      );
    }

    // Empty state
    if (!status.revision || status.total === 0) {
      container.append(renderEmptyState(captureCfg));
      return;
    }

    // Context summary line
    const summaryLine = element("p", "", "status-summary-line");
    summaryLine.setAttribute("role", "status");
    const branchText = status.branch || "detached";
    const baseText = status.baseline || "initial";
    summaryLine.append(
      document.createTextNode(
        `On ${branchText} (${shortRev(status.revision)}) · compared against ${baseText} · ${status.checked} checked`
      )
    );
    if (status.counts.missing > 0) {
      const histScope = new URLSearchParams();
      if (activeProj?.id) histScope.set("project", activeProj.id);
      if (status.revision) histScope.set("rev", status.revision);
      summaryLine.append(
        " · ",
        anchor(
          `${status.counts.missing} subject${status.counts.missing === 1 ? "" : "s"} without evidence`,
          url(histScope, { mode: "history", view: "list", status: "uncovered" })
        )
      );
    }
    container.append(summaryLine);

    // Interactive status chip filter strip
    const strip = element("div", "", "status-strip");
    strip.setAttribute("role", "tablist");

    const allChip = element("button", `All (${status.total})`, "status-chip status-chip-all");
    allChip.type = "button";
    allChip.setAttribute("aria-pressed", String(selectedBucket === "all"));
    allChip.onclick = () => {
      selectedBucket = selectedBucket === "all" ? "actionable" : "all";
      draw(projects, status);
    };
    strip.append(allChip);

    for (const meta of BUCKET_META) {
      const count = status.counts[meta.key] || 0;
      const chip = element("button", `${meta.label} (${count})`, `status-chip status-chip-${meta.key}`);
      chip.type = "button";
      chip.dataset.bucket = meta.key;
      chip.setAttribute("aria-pressed", String(selectedBucket === meta.key));
      chip.onclick = () => {
        selectedBucket = selectedBucket === meta.key ? "actionable" : meta.key;
        draw(projects, status);
      };
      strip.append(chip);
    }
    container.append(strip);

    // Filter items
    const kindFilter = (it: StatusItem) => !selectedKind || it.kind === selectedKind;
    const bucketsToShow: StatusBucket[] =
      selectedBucket === "all"
        ? BUCKET_META.map((b) => b.key)
        : selectedBucket === "actionable"
          ? status.clean
            ? ["within_tolerance", "unchanged"]
            : ["modified", "added", "removed", "missing", "attention", "within_tolerance"]
          : [selectedBucket];

    if (status.clean && selectedBucket === "actionable") {
      const cleanBox = element("div", "", "status-clean-banner");
      cleanBox.append(
        element("strong", "Visual workspace clean"),
        element(
          "span",
          ` · All ${status.counts.unchanged} tracked visual${status.counts.unchanged === 1 ? "" : "s"} match the baseline.`
        )
      );
      container.append(cleanBox);
    }

    let renderedCards = 0;
    for (const bucketKey of bucketsToShow) {
      const items = (status.groups[bucketKey] || []).filter(kindFilter);
      if (!items.length) continue;

      const meta = BUCKET_META.find((b) => b.key === bucketKey)!;
      const groupSection = element("section", "", `status-group status-group-${bucketKey}`);
      const heading = element("h2", "", "status-group-heading");
      heading.append(
        element("span", meta.symbol, `status-symbol status-symbol-${bucketKey}`),
        document.createTextNode(` ${meta.label} `),
        element("span", String(items.length), "badge badge-neutral")
      );
      groupSection.append(heading);

      const list = element("ul", "", "status-grid history-items");
      for (const item of items) {
        renderedCards += 1;
        const li = element("li", "", `status-card status-card-${item.status}`);

        const thumbsLink = anchor("", item.compare_url);
        thumbsLink.className = "status-card-media";
        if (item.base && item.head) {
          thumbsLink.append(renderThumb(item.base, item.label, "Before"), renderThumb(item.head, item.label, "After"));
        } else if (item.head) {
          thumbsLink.append(renderThumb(item.head, item.label, "Captured"));
        } else if (item.base) {
          thumbsLink.append(renderThumb(item.base, item.label, "Removed"));
        } else {
          thumbsLink.append(renderThumb(null, item.label, "After"));
        }

        const body = element("div", "", "status-card-body");
        const titleRow = element("div", "", "status-card-title");
        const titleLink = anchor(item.label, item.compare_url);
        titleLink.className = "status-card-name";
        titleRow.append(titleLink, element("span", item.kind, "kind-tag"));
        body.append(titleRow);

        const keyLine = element("div", item.key, "status-card-key");
        body.append(keyLine);

        const metricText = formatMetrics(item);
        if (metricText) {
          body.append(element("div", metricText, "status-card-metrics"));
        }

        const cardActions = element("div", "", "status-card-actions");
        const inspectLink = anchor("Inspect diff", item.compare_url);
        inspectLink.className = "btn btn-sm";
        cardActions.append(inspectLink);

        if (["added", "modified", "within_tolerance"].includes(item.status) && item.head) {
          const approveBtn = button("Approve", async () => {
            approveBtn.disabled = true;
            approveBtn.textContent = "Approving…";
            try {
              await approveStatus({
                subjects: [item.subject],
                variant: item.variant_key || currentVariant || undefined,
                head: status.revision,
                branch: status.branch,
                project: activeProj?.id ?? status.project,
              });
              await loadAndRender();
            } catch (err) {
              bannerMsg = { text: err instanceof Error ? err.message : String(err), kind: "danger" };
              await loadAndRender();
            }
          });
          approveBtn.className = "btn btn-sm btn-primary";
          cardActions.append(approveBtn);
        }

        body.append(cardActions);
        li.append(thumbsLink, body);
        list.append(li);
      }

      groupSection.append(list);
      container.append(groupSection);
    }

    if (renderedCards === 0) {
      container.append(element("p", "No visuals match the selected filters.", "status-empty-filter"));
    }
  }

  const unsubscribe = onLiveSync(() => void loadAndRender());
  signal.addEventListener("abort", unsubscribe, { once: true });

  await loadAndRender();
}
