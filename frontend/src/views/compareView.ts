import { html, identifier } from "../ui";
import { comparisonMedia } from "./compareMedia";
import { api, Artifact, CaptureSummary, ReviewRecord } from "../api";

export async function renderCompareView(container: HTMLElement, initialParams: URLSearchParams) {
  container.innerHTML = `
    <div class="container">
      <div style="text-align: center; padding: 60px; color: var(--text-muted);">
        Loading comparison tool...
      </div>
    </div>
  `;

  let captures: CaptureSummary[] = [];
  try {
    const res = await api.listCaptures({ limit: 100 });
    captures = res.captures;
  } catch (err: any) {
    container.innerHTML = `<div class="container"><div class="notice-box danger">Failed to list captures: ${html(err.message)}</div></div>`;
    return;
  }

  let beforeId = initialParams.get("before") || (captures[0]?.capture_id || "");
  let afterId = initialParams.get("after") || (captures[1]?.capture_id || captures[0]?.capture_id || "");
  let alignmentMode: "event" | "sim_tick" | "manual" = initialParams.has("event") ? "event" : "manual";
  let selectedEvent = initialParams.get("event") || "fountain_observed";
  let eventOccurrence = 0;
  let afterOccurrence: number | undefined;
  let manualMs = 0;
  let afterMs: number | undefined;
  let simTick = 36;
  let isComparing = false;

  let artifacts: Artifact[] = [];
  let metadata: Record<string, any> | null = null;
  let comparisonReviews: ReviewRecord[] = [];

  async function loadComparisonReviews() {
    if (!beforeId || !afterId) return;
    const targetId = `${beforeId}:${afterId}`;
    try {
      const res = await api.listReviews({ target_type: "comparison", target_id: targetId });
      comparisonReviews = res.reviews || [];
    } catch {}
  }

  async function runCompare() {
    if (!beforeId || !afterId) return;
    isComparing = true;
    metadata = null;
    render();

    try {
      const params: any = {
        before_capture_id: beforeId,
        after_capture_id: afterId,
        generate_clip: true,
        generate_diff: true,
      };

      if (alignmentMode === "event") {
        params.event_name = selectedEvent;
        params.before_occurrence = eventOccurrence;
        params.after_occurrence = afterOccurrence ?? eventOccurrence;
      } else if (alignmentMode === "sim_tick") {
        params.sim_tick = simTick;
      } else {
        params.before_ms = manualMs;
        params.after_ms = afterMs ?? manualMs;
      }

      const res = await api.deriveCompare(params);
      artifacts = res.artifacts || [];
      metadata = res.metadata || null;
      await loadComparisonReviews();
    } catch (err: any) {
      alert(`Comparison error: ${err.message}`);
    } finally {
      isComparing = false;
      render();
    }
  }

  function reviewHistory() {
    if (!comparisonReviews.length) return "";
    return `<div class="compare-review-history">
      <h3>Previous Comparison Reviews</h3>
      ${comparisonReviews.map(review => `<div class="card">
        <div class="compare-review-meta">
          <span class="badge badge-${review.decision === "accepted" ? "success" : review.decision === "needs_work" ? "danger" : "neutral"}">
            ${html(review.decision.toUpperCase())}
          </span>
          <time>${new Date(review.updated_at).toLocaleString()}</time>
        </div>
        <div dir="auto">${html(review.reviewer)}</div>
        ${review.observations ? `<div dir="auto">${html(review.observations)}</div>` : ""}
        ${review.hypotheses ? `<div dir="auto">${html(review.hypotheses)}</div>` : ""}
        ${review.limitations ? `<div dir="auto">${html(review.limitations)}</div>` : ""}
      </div>`).join("")}
    </div>`;
  }

  function render() {
    const beforeCap = captures.find((c) => c.capture_id === beforeId);
    const afterCap = captures.find((c) => c.capture_id === afterId);

    // Compute compatibility caveats
    const caveats: Array<{ severity: "warning" | "info"; msg: string; markup?: boolean }> = [];
    if (beforeCap && afterCap) {
      if (beforeCap.scenario !== afterCap.scenario) {
        caveats.push({
          severity: "warning",
          msg: `Scenario mismatch: '${beforeCap.scenario}' vs '${afterCap.scenario}'`,
        });
      }
      if (beforeCap.build !== afterCap.build) {
        caveats.push({
          severity: "info",
          msg: `Different builds: ${beforeCap.build ? identifier(beforeCap.build, undefined, 7) : "unknown"} vs ${afterCap.build ? identifier(afterCap.build, undefined, 7) : "unknown"}`,
          markup: true,
        });
      }
      if (beforeCap.resolution && afterCap.resolution) {
        if (beforeCap.resolution[0] !== afterCap.resolution[0] || beforeCap.resolution[1] !== afterCap.resolution[1]) {
          caveats.push({
            severity: "warning",
            msg: `Resolution mismatch: ${beforeCap.resolution.join("x")} vs ${afterCap.resolution.join("x")}`,
          });
        }
      }
      if (beforeCap.seed !== afterCap.seed) {
        caveats.push({
          severity: "info",
          msg: `Different RNG seed: ${beforeCap.seed} vs ${afterCap.seed}`,
        });
      }
    }

    const sbsArt = artifacts.find((a) => a.id.includes("cmp_sbs"));
    const diffArt = artifacts.find((a) => a.id.includes("cmp_diff") || a.kind === "diff");
    const clipArt = artifacts.find((a) => a.kind === "video" && a.id.includes("cmp_clip"));

    container.innerHTML = `
      <div class="container">
        <!-- Header -->
        <header class="workspace-heading"><h1>Capture Comparison</h1></header>

        <!-- Capture Selectors and Alignment Toolbar -->
        <details class="compare-setup" ${metadata ? "" : "open"}>
          <summary>${metadata ? "Edit alignment and captures" : "Captures and alignment"}</summary>
          <div class="compare-setup-fields">
          <div style="display: flex; gap: 16px; flex-wrap: wrap; margin-bottom: 16px;">
            <div style="flex: 1 1 240px;">
              <label for="before-select" style="font-size: 12px; font-weight: 600; display: block; margin-bottom: 4px;">Before (Baseline) Capture</label>
              <select id="before-select" ${isComparing ? "disabled" : ""} style="width: 100%;">
                ${captures
                  .map(
                    (c) =>
                      `<option dir="auto" value="${html(c.capture_id)}" ${c.capture_id === beforeId ? "selected" : ""}>
                        ${html(c.scenario || "default")} · ${html(c.capture_id)}
                      </option>`
                  )
                  .join("")}
              </select>
            </div>
            <div style="flex: 1 1 240px;">
              <label for="after-select" style="font-size: 12px; font-weight: 600; display: block; margin-bottom: 4px;">After (Target) Capture</label>
              <select id="after-select" ${isComparing ? "disabled" : ""} style="width: 100%;">
                ${captures
                  .map(
                    (c) =>
                      `<option dir="auto" value="${html(c.capture_id)}" ${c.capture_id === afterId ? "selected" : ""}>
                        ${html(c.scenario || "default")} · ${html(c.capture_id)}
                      </option>`
                  )
                  .join("")}
              </select>
            </div>
            <div style="flex: 1 1 200px;">
              <label for="align-mode-select" style="font-size: 12px; font-weight: 600; display: block; margin-bottom: 4px;">Alignment Mode</label>
              <select id="align-mode-select" ${isComparing ? "disabled" : ""} style="width: 100%;">
                <option value="event" ${alignmentMode === "event" ? "selected" : ""}>By Gameplay Event</option>
                <option value="sim_tick" ${alignmentMode === "sim_tick" ? "selected" : ""}>By Simulation Tick</option>
                <option value="manual" ${alignmentMode === "manual" ? "selected" : ""}>By Manual Timestamp</option>
              </select>
            </div>
          </div>

          <!-- Alignment Parameters -->
          <div style="display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin-bottom: 16px; background: var(--bg-surface-alt); padding: 10px 14px; border-radius: var(--radius-md); border: 1px solid var(--border-color);">
            ${
              alignmentMode === "event"
                ? `
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Event Name:</span>
                <input type="text" id="event-name-input" value="${html(selectedEvent)}" style="width: 180px;" placeholder="e.g. fountain_observed" />
              </label>
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Before occurrence</span>
                <input type="number" id="event-occ-input" value="${eventOccurrence}" min="0" style="width: 70px;" />
              </label>
              <label style="font-size: 12px;">After occurrence
                <input type="number" id="after-occ-input" value="${afterOccurrence ?? ""}" min="0" placeholder="Same as before" />
              </label>
            `
                : alignmentMode === "sim_tick"
                ? `
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Simulation Tick:</span>
                <input type="number" id="sim-tick-input" value="${simTick}" min="0" style="width: 90px;" />
              </label>
            `
                : `
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Before time (ms)</span>
                <input type="number" id="manual-ms-input" value="${manualMs}" min="0" style="width: 100px;" />
              </label>
              <label style="font-size: 12px;">After time (ms)
                <input type="number" id="after-ms-input" value="${afterMs ?? ""}" min="0" placeholder="Same as before" />
              </label>
            `
            }
            <button id="run-compare-btn" class="btn btn-primary" ${isComparing ? "disabled" : ""} style="margin-left: auto;">
              ${isComparing ? "Generating Comparison..." : "Generate Aligned Comparison"}
            </button>
          </div>

          <!-- Compatibility Caveats Banner -->
          ${
            caveats.length > 0
              ? `
            <div style="display: flex; flex-direction: column; gap: 6px;">
              ${caveats
                .map(
                  (cav) => `
                <div class="notice-box ${cav.severity}" style="margin-bottom: 0; padding: 6px 12px; font-size: 12px;">
                  <span>&bull;</span>
                  <span>${cav.markup ? cav.msg : html(cav.msg)}</span>
                </div>
              `
                )
                .join("")}
            </div>
          `
              : ""
          }
          </div>
        </details>

        <!-- Comparison Results Area -->
        ${
          metadata
            ? `
          <div style="display: flex; flex-direction: column; gap: 20px;">
            <!-- Alignment Metadata Bar -->
            <div class="compare-context">
              <a href="#/captures/${encodeURIComponent(beforeId)}">Baseline · ${html(beforeCap?.build?.slice(0, 8) ?? beforeCap?.scenario ?? beforeId)}</a>
              <a href="#/captures/${encodeURIComponent(afterId)}">Candidate · ${html(afterCap?.build?.slice(0, 8) ?? afterCap?.scenario ?? afterId)}</a>
              <div><strong>Alignment Basis:</strong> <code>${html(metadata.alignment_basis)}</code></div>
              <div><strong>Before decoded frame</strong> <code>${html(metadata.before_timestamp_ms)}ms</code></div>
              <div><strong>After decoded frame</strong> <code>${html(metadata.after_timestamp_ms)}ms</code></div>
            </div>

            <div class="compare-results">
              <div id="compare-media" class="card"></div>
              <details class="card compare-review" open>
                <summary>Record Comparison Review</summary>
              <div style="display: flex; flex-direction: column; gap: 10px; max-width: 600px;">
                <div>
                  <label for="cmp-reviewer" style="font-size: 12px; font-weight: 600;">Reviewer Label</label>
                  <input type="text" id="cmp-reviewer" value="reviewer" style="width: 100%;" />
                </div>
                <div>
                  <label for="cmp-decision" style="font-size: 12px; font-weight: 600;">Decision Verdict</label>
                  <select id="cmp-decision" style="width: 100%;">
                    <option value="accepted">Accepted (Changes Verified)</option>
                    <option value="needs_work">Needs Work (Regression Detected)</option>
                    <option value="inconclusive">Inconclusive (Requires Investigation)</option>
                  </select>
                </div>
                <div>
                  <label for="cmp-obs" style="font-size: 12px; font-weight: 600;">Observations</label>
                  <textarea id="cmp-obs" rows="2" style="width: 100%;" placeholder="Specific visual differences observed..."></textarea>
                </div>
                <div>
                  <label for="cmp-hyp" style="font-size: 12px; font-weight: 600;">Hypotheses / Root Cause</label>
                  <textarea id="cmp-hyp" rows="2" style="width: 100%;" placeholder="Hypotheses regarding changes..."></textarea>
                </div>
                <div>
                  <label for="cmp-lim" style="font-size: 12px; font-weight: 600;">Limitations</label>
                  <textarea id="cmp-lim" rows="2" style="width: 100%;" placeholder="Known limitations or caveats..."></textarea>
                </div>
                <button id="save-cmp-review-btn" class="btn btn-primary" style="align-self: flex-start;">
                  Save Comparison Review
                </button>
              </div>

                <div id="cmp-review-status" role="status"></div>
                <div id="cmp-previous-reviews">${reviewHistory()}</div>
              </details>
            </div>
          </div>
        `
            : `
          <div class="card" style="text-align: center; padding: 48px 20px; color: var(--text-muted);">
            ${isComparing ? "Generating aligned media…" : 'Select captures and click "Generate Aligned Comparison" to begin.'}
          </div>
        `
        }
      </div>
    `;

    const media = container.querySelector<HTMLElement>("#compare-media");
    if (media && metadata) {
      comparisonMedia(media, metadata.before_frame_artifact_id, metadata.after_frame_artifact_id, sbsArt, diffArt, clipArt);
    }

    // Bind event handlers
    const beforeSelect = container.querySelector("#before-select") as HTMLSelectElement;
    const afterSelect = container.querySelector("#after-select") as HTMLSelectElement;
    const alignModeSelect = container.querySelector("#align-mode-select") as HTMLSelectElement;
    const runCompareBtn = container.querySelector("#run-compare-btn") as HTMLButtonElement;

    beforeSelect.onchange = () => {
      beforeId = beforeSelect.value;
      metadata = null;
      render();
    };

    afterSelect.onchange = () => {
      afterId = afterSelect.value;
      metadata = null;
      render();
    };

    alignModeSelect.onchange = () => {
      alignmentMode = alignModeSelect.value as typeof alignmentMode;
      render();
    };

    runCompareBtn.onclick = () => {
      if (alignmentMode === "event") {
        selectedEvent = (container.querySelector("#event-name-input") as HTMLInputElement).value;
        eventOccurrence = parseInt((container.querySelector("#event-occ-input") as HTMLInputElement).value, 10) || 0;
        const afterValue = (container.querySelector("#after-occ-input") as HTMLInputElement).value;
        afterOccurrence = afterValue === "" ? undefined : Number(afterValue);
      } else if (alignmentMode === "sim_tick") {
        simTick = parseInt((container.querySelector("#sim-tick-input") as HTMLInputElement).value, 10) || 0;
      } else {
        manualMs = parseInt((container.querySelector("#manual-ms-input") as HTMLInputElement).value, 10) || 0;
        const afterValue = (container.querySelector("#after-ms-input") as HTMLInputElement).value;
        afterMs = afterValue === "" ? undefined : Number(afterValue);
      }
      runCompare();
    };

    const saveCmpRevBtn = container.querySelector("#save-cmp-review-btn") as HTMLButtonElement | null;
    if (saveCmpRevBtn) {
      saveCmpRevBtn.onclick = async () => {
        const reviewer = (container.querySelector("#cmp-reviewer") as HTMLInputElement).value || "reviewer";
        const decision = (container.querySelector("#cmp-decision") as HTMLSelectElement).value as any;
        const observations = (container.querySelector("#cmp-obs") as HTMLTextAreaElement).value;
        const hypotheses = (container.querySelector("#cmp-hyp") as HTMLTextAreaElement).value;
        const limitations = (container.querySelector("#cmp-lim") as HTMLTextAreaElement).value;

        const status = container.querySelector<HTMLElement>("#cmp-review-status")!;
        const history = container.querySelector<HTMLElement>("#cmp-previous-reviews")!;
        const targetId = `${metadata!.before_capture_id ?? beforeId}:${metadata!.after_capture_id ?? afterId}`;
        status.textContent = "";
        saveCmpRevBtn.disabled = true;
        saveCmpRevBtn.textContent = "Saving...";
        try {
          const { review } = await api.saveReview({
            target_type: "comparison",
            target_id: targetId,
            reviewer,
            decision,
            observations,
            hypotheses,
            limitations,
          });
          if (history.isConnected) {
            comparisonReviews = [review, ...comparisonReviews.filter(item => item.id !== review.id)];
            history.innerHTML = reviewHistory();
            status.textContent = "Review saved.";
          }
        } catch (err: any) {
          status.textContent = `Failed saving review: ${err.message}`;
        } finally {
          saveCmpRevBtn.textContent = "Save Comparison Review";
          saveCmpRevBtn.disabled = false;
        }
      };
    }
  }

  render();
}
