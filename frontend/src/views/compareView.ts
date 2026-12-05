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
    container.innerHTML = `<div class="container"><div class="notice-box danger">Failed to list captures: ${err.message}</div></div>`;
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
      const res = await api.listReviews({ target_id: targetId });
      comparisonReviews = res.reviews || [];
    } catch {}
  }

  async function runCompare() {
    if (!beforeId || !afterId) return;
    isComparing = true;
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

  function render() {
    const beforeCap = captures.find((c) => c.capture_id === beforeId);
    const afterCap = captures.find((c) => c.capture_id === afterId);

    // Compute compatibility caveats
    const caveats: Array<{ severity: "warning" | "info"; msg: string }> = [];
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
          msg: `Different builds: '${beforeCap.build || "unknown"}' vs '${afterCap.build || "unknown"}' (informative for before/after comparison)`,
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
        <div style="margin-bottom: 20px;">
          <h1 style="font-size: 20px; font-weight: 700; margin-bottom: 4px;">Capture Comparison</h1>
          <p style="color: var(--text-muted); font-size: 13px;">
            Align two captures by gameplay event, simulation tick, or timestamp to inspect visual differences and verify regressions.
          </p>
        </div>

        <!-- Capture Selectors and Alignment Toolbar -->
        <div class="card" style="margin-bottom: 20px; padding: 16px;">
          <div style="display: flex; gap: 16px; flex-wrap: wrap; margin-bottom: 16px;">
            <div style="flex: 1 1 240px;">
              <label style="font-size: 12px; font-weight: 600; display: block; margin-bottom: 4px;">Before (Baseline) Capture</label>
              <select id="before-select" style="width: 100%;">
                ${captures
                  .map(
                    (c) =>
                      `<option value="${c.capture_id}" ${c.capture_id === beforeId ? "selected" : ""}>
                        ${c.capture_id} (${c.scenario || "default"})
                      </option>`
                  )
                  .join("")}
              </select>
            </div>
            <div style="flex: 1 1 240px;">
              <label style="font-size: 12px; font-weight: 600; display: block; margin-bottom: 4px;">After (Target) Capture</label>
              <select id="after-select" style="width: 100%;">
                ${captures
                  .map(
                    (c) =>
                      `<option value="${c.capture_id}" ${c.capture_id === afterId ? "selected" : ""}>
                        ${c.capture_id} (${c.scenario || "default"})
                      </option>`
                  )
                  .join("")}
              </select>
            </div>
            <div style="flex: 1 1 200px;">
              <label style="font-size: 12px; font-weight: 600; display: block; margin-bottom: 4px;">Alignment Mode</label>
              <select id="align-mode-select" style="width: 100%;">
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
                <input type="text" id="event-name-input" value="${selectedEvent}" style="width: 180px;" placeholder="e.g. fountain_observed" />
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
                  <span>${cav.msg}</span>
                </div>
              `
                )
                .join("")}
            </div>
          `
              : ""
          }
        </div>

        <!-- Comparison Results Area -->
        ${
          metadata
            ? `
          <div style="display: flex; flex-direction: column; gap: 20px;">
            <!-- Alignment Metadata Bar -->
            <div class="card" style="padding: 10px 16px; font-size: 12px; display: flex; gap: 20px; flex-wrap: wrap; background: var(--bg-surface-alt);">
              <div><strong>Alignment Basis:</strong> <code>${metadata.alignment_basis}</code></div>
              <div><strong>Before decoded frame</strong> <code>${metadata.before_timestamp_ms}ms</code></div>
              <div><strong>After decoded frame</strong> <code>${metadata.after_timestamp_ms}ms</code></div>
            </div>

            <!-- Side-by-Side and Pixel Difference -->
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: 20px;">
              <!-- Side-by-Side Still -->
              <div class="card" style="padding: 14px;">
                <div class="card-header">
                  <div class="card-title">Side-by-Side Aligned Still</div>
                  ${sbsArt ? `<a href="${api.getMediaUrl(sbsArt.id)}" target="_blank" class="btn btn-sm">Full Size</a>` : ""}
                </div>
                <div style="background: #000; border-radius: var(--radius-md); overflow: hidden; display: flex; align-items: center; justify-content: center; aspect-ratio: 16/9;">
                  ${
                    sbsArt
                      ? `<img src="${api.getMediaUrl(sbsArt.id)}" style="max-width: 100%; max-height: 100%; object-fit: contain;" />`
                      : '<div style="color: var(--text-muted);">No still generated</div>'
                  }
                </div>
              </div>

              <!-- Diagnostic Pixel Difference -->
              <div class="card" style="padding: 14px;">
                <div class="card-header">
                  <div class="card-title">Diagnostic Pixel Difference</div>
                  ${diffArt ? `<a href="${api.getMediaUrl(diffArt.id)}" target="_blank" class="btn btn-sm">Full Size</a>` : ""}
                </div>
                <div style="background: #000; border-radius: var(--radius-md); overflow: hidden; display: flex; align-items: center; justify-content: center; aspect-ratio: 16/9;">
                  ${
                    diffArt
                      ? `<img src="${api.getMediaUrl(diffArt.id)}" style="max-width: 100%; max-height: 100%; object-fit: contain;" />`
                      : '<div style="color: var(--text-muted);">No difference generated</div>'
                  }
                </div>
                <div style="margin-top: 8px; font-size: 11px; color: var(--text-muted);">
                  Differences measure visual change across frames, not quality scores. Red/highlighted pixels indicate color distance.
                </div>
              </div>
            </div>

            <!-- Synchronized Video Clip -->
            ${
              clipArt
                ? `
              <div class="card" style="padding: 14px;">
                <div class="card-header">
                  <div class="card-title">Synchronized Side-by-Side Playback Clip</div>
                  <span class="badge badge-info">${clipArt.duration_ms ? `${clipArt.duration_ms}ms` : "video"}</span>
                </div>
                <div style="background: #000; border-radius: var(--radius-md); overflow: hidden; max-width: 900px; margin: 0 auto; aspect-ratio: 16/9;">
                  <video controls playsinline style="width: 100%; height: 100%; object-fit: contain;">
                    <source src="${api.getMediaUrl(clipArt.id)}" type="video/mp4" />
                  </video>
                </div>
              </div>
            `
                : ""
            }

            <!-- Comparison Review Form -->
            <div class="card" style="padding: 16px;">
              <div class="card-header">
                <div class="card-title">Record Comparison Review</div>
              </div>
              <div style="display: flex; flex-direction: column; gap: 10px; max-width: 600px;">
                <div>
                  <label style="font-size: 12px; font-weight: 600;">Reviewer Label</label>
                  <input type="text" id="cmp-reviewer" value="reviewer" style="width: 100%;" />
                </div>
                <div>
                  <label style="font-size: 12px; font-weight: 600;">Decision Verdict</label>
                  <select id="cmp-decision" style="width: 100%;">
                    <option value="accepted">Accepted (Changes Verified)</option>
                    <option value="needs_work">Needs Work (Regression Detected)</option>
                    <option value="inconclusive">Inconclusive (Requires Investigation)</option>
                  </select>
                </div>
                <div>
                  <label style="font-size: 12px; font-weight: 600;">Observations</label>
                  <textarea id="cmp-obs" rows="2" style="width: 100%;" placeholder="Specific visual differences observed..."></textarea>
                </div>
                <div>
                  <label style="font-size: 12px; font-weight: 600;">Hypotheses / Root Cause</label>
                  <textarea id="cmp-hyp" rows="2" style="width: 100%;" placeholder="Hypotheses regarding changes..."></textarea>
                </div>
                <div>
                  <label style="font-size: 12px; font-weight: 600;">Limitations</label>
                  <textarea id="cmp-lim" rows="2" style="width: 100%;" placeholder="Known limitations or caveats..."></textarea>
                </div>
                <button id="save-cmp-review-btn" class="btn btn-primary" style="align-self: flex-start;">
                  Save Comparison Review
                </button>
              </div>

              ${
                comparisonReviews.length > 0
                  ? `
                <div style="margin-top: 16px; border-top: 1px solid var(--border-color); padding-top: 12px;">
                  <div style="font-weight: 600; font-size: 13px; margin-bottom: 8px;">Previous Comparison Reviews</div>
                  <div style="display: flex; flex-direction: column; gap: 8px;">
                    ${comparisonReviews
                      .map(
                        (r) => `
                      <div class="card" style="padding: 10px; background: var(--bg-surface-alt);">
                        <div style="display: flex; justify-content: space-between;">
                          <span class="badge badge-${r.decision === "accepted" ? "success" : r.decision === "needs_work" ? "danger" : "neutral"}">
                            ${r.decision.toUpperCase()}
                          </span>
                          <span style="font-size: 11px; color: var(--text-muted);">${new Date(r.updated_at).toLocaleString()}</span>
                        </div>
                        <div style="font-size: 12px; font-weight: 600; margin: 4px 0;">By: ${r.reviewer}</div>
                        ${r.observations ? `<div style="font-size: 12px;"><strong>Obs:</strong> ${r.observations}</div>` : ""}
                        ${r.hypotheses ? `<div style="font-size: 12px;"><strong>Hyp:</strong> ${r.hypotheses}</div>` : ""}
                      </div>
                    `
                      )
                      .join("")}
                  </div>
                </div>
              `
                  : ""
              }
            </div>
          </div>
        `
            : `
          <div class="card" style="text-align: center; padding: 48px 20px; color: var(--text-muted);">
            Select captures and click "Generate Aligned Comparison" to begin.
          </div>
        `
        }
      </div>
    `;

    // Bind event handlers
    const beforeSelect = container.querySelector("#before-select") as HTMLSelectElement;
    const afterSelect = container.querySelector("#after-select") as HTMLSelectElement;
    const alignModeSelect = container.querySelector("#align-mode-select") as HTMLSelectElement;
    const runCompareBtn = container.querySelector("#run-compare-btn") as HTMLButtonElement;

    beforeSelect.onchange = () => {
      beforeId = beforeSelect.value;
      render();
    };

    afterSelect.onchange = () => {
      afterId = afterSelect.value;
      render();
    };

    alignModeSelect.onchange = () => {
      alignmentMode = alignModeSelect.value as any;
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

        saveCmpRevBtn.disabled = true;
        saveCmpRevBtn.textContent = "Saving...";
        try {
          await api.saveReview({
            target_type: "comparison",
            target_id: `${beforeId}:${afterId}`,
            reviewer,
            decision,
            observations,
            hypotheses,
            limitations,
          });
          await loadComparisonReviews();
          render();
        } catch (err: any) {
          alert(`Failed saving review: ${err.message}`);
        } finally {
          saveCmpRevBtn.disabled = false;
        }
      };
    }
  }

  render();
}
