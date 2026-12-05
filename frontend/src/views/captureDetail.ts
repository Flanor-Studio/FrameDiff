import { api, Artifact, CaptureDetail, GameplayEvent, ReviewRecord } from "../api";

export async function renderCaptureDetail(container: HTMLElement, captureId: string, initialParams: URLSearchParams) {
  container.innerHTML = `
    <div class="container">
      <div style="text-align: center; padding: 60px; color: var(--text-muted);">
        Loading capture evidence bundle ${captureId}...
      </div>
    </div>
  `;

  let detail: CaptureDetail;
  let reviews: ReviewRecord[] = [];
  try {
    detail = await api.getCapture(captureId);
    reviews = (await api.listReviews({ target_id: captureId })).reviews || [];
  } catch (err: any) {
    container.innerHTML = `
      <div class="container">
        <div style="margin-bottom: 16px;"><a href="#/captures" class="btn btn-sm">&larr; Back to Captures</a></div>
        <div class="notice-box" style="background: var(--danger-bg); color: var(--danger); border-color: var(--danger);">
          Failed to load capture '${captureId}': ${err.message}
        </div>
      </div>
    `;
    return;
  }

  const manifest = detail.manifest;
  const durationMs = detail.video.probe?.duration_ms || (manifest.resolution ? 0 : 0);
  const framesIndex = detail.frames_index || [];
  const hasAudio = Boolean(detail.video.probe?.has_audio);

  // Initial state from URL parameters
  let activeTab: "evidence" | "events" | "runtime" | "reviews" = "evidence";
  let activeArtifact: Artifact | null = null;
  let activeEvent: GameplayEvent | null = null;
  let currentTimeMs = 0;
  let currentSimTick: number | null = null;
  let currentSimTimeMs: number | null = null;

  // Initial time or event from URL
  const initT = initialParams.get("t");
  if (initT) {
    currentTimeMs = parseInt(initT, 10) || 0;
  }
  const initEvent = initialParams.get("event");
  if (initEvent && detail.events) {
    const ev = detail.events.find((e) => e.event === initEvent);
    if (ev) {
      activeEvent = ev;
      currentTimeMs = ev.video_seek_ms ?? currentTimeMs;
    }
  }
  const initArtId = initialParams.get("artifact");
  if (initArtId && detail.artifacts) {
    const art = detail.artifacts.find((a) => a.id === initArtId);
    if (art) {
      activeArtifact = art;
      if (art.timestamp_ms != null) currentTimeMs = art.timestamp_ms;
    }
  }

  // Update sim tick / sim time from frames index
  function syncTimeModel(timeMs: number) {
    currentTimeMs = timeMs;
    if (framesIndex.length > 0) {
      // Find closest frame in frames index
      let closest: (typeof framesIndex)[number] | undefined;
      let minDiff = Infinity;
      for (const f of framesIndex) {
        const fPts = f.encoded_pts_ms;
        if (fPts == null) continue;
        const diff = Math.abs(fPts - timeMs);
        if (diff < minDiff) {
          minDiff = diff;
          closest = f;
        }
      }
      currentSimTick = closest?.sim_tick ?? null;
      currentSimTimeMs = closest?.sim_time_ms ?? null;
    }
  }

  syncTimeModel(currentTimeMs);

  function renderView() {
    const measuredFrame = activeArtifact?.transform_params?.frame;
    container.innerHTML = `
      <div class="container">
        <!-- Top Metadata Header -->
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 16px; flex-wrap: wrap; gap: 12px;">
          <div>
            <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 4px;">
              <a href="#/captures" class="btn btn-sm" style="color: var(--text-muted);">&larr; Captures</a>
              <h1 style="font-size: 18px; font-weight: 700; font-family: var(--font-mono);">${captureId}</h1>
              <span class="badge badge-neutral" style="font-weight: 600;">${manifest.scenario || "default"}</span>
              ${
                reviews.length > 0
                  ? `<span class="badge badge-${reviews[0].decision === "accepted" ? "success" : reviews[0].decision === "needs_work" ? "warning" : "neutral"}">
                      ${reviews[0].decision.toUpperCase()}
                    </span>`
                  : '<span class="badge badge-neutral">UNREVIEWED</span>'
              }
            </div>
            <div style="color: var(--text-muted); font-size: 12px; display: flex; gap: 12px; flex-wrap: wrap;">
              <span><strong>Build:</strong> ${manifest.build || "unknown"}</span>
              <span><strong>Seed:</strong> ${manifest.seed ?? "none"}</span>
              <span><strong>Resolution:</strong> ${manifest.resolution ? `${manifest.resolution[0]}x${manifest.resolution[1]}` : "unknown"}</span>
              <span><strong>Created:</strong> ${new Date(manifest.created_at).toLocaleString()}</span>
            </div>
          </div>
          <div style="display: flex; gap: 8px;">
            <button id="copy-cli-btn" class="btn btn-sm" title="Copy equivalent CLI frame extraction command">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
              Copy CLI Cmd
            </button>
            <a href="#/compare?before=${encodeURIComponent(captureId)}" class="btn btn-sm btn-primary">
              Compare with...
            </a>
          </div>
        </div>

        <!-- Main Layout: Viewer Left, Details Right -->
        <div class="capture-detail-layout">
          <!-- LEFT VIEWER SECTION -->
          <div class="viewer-section">
            <!-- Media Player Viewport -->
            <div class="card" style="padding: 12px;">
              <div class="media-viewport" id="media-viewport-container">
                <!-- Video or Image dynamically loaded -->
              </div>

              <!-- Media Controls Bar -->
              <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 10px; flex-wrap: wrap; gap: 10px;">
                <div style="display: flex; align-items: center; gap: 8px;">
                  <button id="play-pause-btn" class="btn btn-sm">Play</button>
                  <span id="time-display" style="font-family: var(--font-mono); font-size: 12px; color: var(--text-muted);">
                    0:00 / 0:00
                  </span>
                  <select id="playback-rate" class="btn btn-sm" style="padding: 3px 6px;">
                    <option value="0.25">0.25x</option>
                    <option value="0.5">0.5x</option>
                    <option value="1" selected>1.0x</option>
                    <option value="2">2.0x</option>
                  </select>
                </div>
                <div style="display: flex; align-items: center; gap: 8px;">
                  ${
                    hasAudio
                      ? `
                    <label style="font-size: 12px; color: var(--text-muted); display: flex; align-items: center; gap: 4px;">
                      <span>Vol</span>
                      <input type="range" id="volume-slider" min="0" max="1" step="0.1" value="1" style="width: 70px;" />
                    </label>
                  `
                      : '<span class="badge badge-neutral" title="Recording contains no audio stream">No Audio</span>'
                  }
                  <button id="fit-zoom-btn" class="btn btn-sm" title="Toggle 100% Zoom / Fit">Fit / Zoom</button>
                  <button id="view-video-btn" class="btn btn-sm" ${!activeArtifact ? 'style="display:none"' : ""}>View Video</button>
                </div>
              </div>
            </div>

            <!-- Event Timeline -->
            <div class="timeline-track-wrap">
              <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--text-muted);">
                <span>0 ms</span>
                <span style="font-weight: 600;">Event Timeline (${detail.events.length} events)</span>
                <span>${durationMs} ms</span>
              </div>
              <div class="timeline-track" id="timeline-track">
                <div class="timeline-playhead" id="timeline-playhead" style="left: 0%;"></div>
                ${detail.events
                  .map((ev, idx) => {
                    if (ev.video_seek_ms == null || durationMs <= 0) return "";
                    const pct = Math.min(100, Math.max(0, (ev.video_seek_ms / durationMs) * 100));
                    const isActive = activeEvent === ev;
                    return `
                      <div class="timeline-marker ${isActive ? "active" : ""}"
                           data-event-index="${idx}"
                           style="left: ${pct}%;"
                           title="${ev.event} @ ${ev.timestamp_ms}ms (tick ${ev.sim_tick ?? "N/A"})">
                      </div>
                    `;
                  })
                  .join("")}
              </div>
            </div>

            <!-- Frame Stepper & Exact PTS Timing Box -->
            <div class="card" style="padding: 12px;">
              <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 8px;">
                <div style="display: flex; gap: 6px;">
                  <button id="prev-frame-btn" class="btn btn-sm" title="Seek back 50 ms">
                    &larr; 50 ms
                  </button>
                  <button id="extract-frame-btn" class="btn btn-sm btn-primary" title="Extract the first video frame at or after the selected time">
                    Extract Frame @ ${currentTimeMs}ms
                  </button>
                  <button id="next-frame-btn" class="btn btn-sm" title="Seek ahead 50 ms">
                    50 ms &rarr;
                  </button>
                </div>
                <div style="display: flex; gap: 8px;">
                  <button id="open-crop-modal-btn" class="btn btn-sm" ${!activeArtifact || activeArtifact.kind !== "image" ? "disabled" : ""}>
                    Crop Selection...
                  </button>
                  <button id="open-clip-modal-btn" class="btn btn-sm">
                    Clip Interval...
                  </button>
                  <button id="open-audio-modal-btn" class="btn btn-sm" ${!hasAudio ? "disabled" : ""}>
                    Audio Interval...
                  </button>
                </div>
              </div>

              <!-- Timing Uncertainty & Synchronization Details -->
              <div style="display: flex; gap: 12px; font-size: 11px; background: var(--bg-surface-alt); padding: 8px 12px; border-radius: var(--radius-sm); border: 1px solid var(--border-color); flex-wrap: wrap;">
                <div>
                  <span style="color: var(--text-muted);">Seek Time:</span>
                  <span style="font-family: var(--font-mono); font-weight: 600;">${currentTimeMs} ms</span>
                  <span style="color: var(--text-subtle);">(approx HTML video seek)</span>
                </div>
                <div>
                  <span style="color: var(--text-muted);">Decoded frame</span>
                  <span style="font-family: var(--font-mono); font-weight: 600;">${measuredFrame ? `${Number(measuredFrame.actual_ms.toFixed(3))} ms · frame ${measuredFrame.identity.ordinal} · PTS ${measuredFrame.identity.pts}` : "Select an extracted frame"}</span>
                </div>
                <div>
                  <span style="color: var(--text-muted);">Sim Clock:</span>
                  <span style="font-family: var(--font-mono); font-weight: 600;">${currentSimTick !== null ? `Tick ${currentSimTick} (${currentSimTimeMs}ms)` : "N/A"}</span>
                </div>
              </div>
            </div>

            <!-- Interactive Crop Form (visible when image artifact is active) -->
            <div id="crop-toolbar" class="card" style="padding: 12px; ${activeArtifact && activeArtifact.kind === "image" ? "display:block;" : "display:none;"}">
              <div style="font-size: 13px; font-weight: 600; margin-bottom: 8px; display: flex; justify-content: space-between;">
                <span>Interactive Crop Tool (Original Coordinates)</span>
                <span id="crop-ancestry" style="font-size: 11px; color: var(--text-muted);"></span>
              </div>
              <div style="display: flex; gap: 10px; align-items: center; flex-wrap: wrap;">
                <label style="font-size: 12px; display: flex; align-items: center; gap: 4px;">
                  <span>X:</span>
                  <input type="number" id="crop-x" value="0" min="0" style="width: 70px;" />
                </label>
                <label style="font-size: 12px; display: flex; align-items: center; gap: 4px;">
                  <span>Y:</span>
                  <input type="number" id="crop-y" value="0" min="0" style="width: 70px;" />
                </label>
                <label style="font-size: 12px; display: flex; align-items: center; gap: 4px;">
                  <span>W:</span>
                  <input type="number" id="crop-w" value="100" min="1" style="width: 70px;" />
                </label>
                <label style="font-size: 12px; display: flex; align-items: center; gap: 4px;">
                  <span>H:</span>
                  <input type="number" id="crop-h" value="100" min="1" style="width: 70px;" />
                </label>
                <button id="apply-crop-btn" class="btn btn-sm btn-primary">Create Crop</button>
                <span style="font-size: 11px; color: var(--text-muted);">Drag box on frame above or type values</span>
              </div>
            </div>
          </div>

          <!-- RIGHT DETAILS SECTION -->
          <div class="details-section">
            <div class="card" style="padding: 14px;">
              <!-- Detail Tabs -->
              <div class="tabs-header">
                <button class="tab-btn ${activeTab === "evidence" ? "active" : ""}" data-tab="evidence">Evidence</button>
                <button class="tab-btn ${activeTab === "events" ? "active" : ""}" data-tab="events">Events</button>
                <button class="tab-btn ${activeTab === "runtime" ? "active" : ""}" data-tab="runtime">Runtime</button>
                <button class="tab-btn ${activeTab === "reviews" ? "active" : ""}" data-tab="reviews">Reviews (${reviews.length})</button>
              </div>

              <!-- TAB: Evidence / Artifacts -->
              <div id="tab-evidence" style="${activeTab === "evidence" ? "display:block;" : "display:none;"}">
                <div style="margin-bottom: 12px; font-size: 12px; color: var(--text-muted);">
                  ${detail.artifacts.length} derived and source artifacts linked to this capture.
                </div>
                <div style="display: flex; flex-direction: column; gap: 8px; max-height: 480px; overflow-y: auto;">
                  ${detail.artifacts
                    .map((a) => {
                      const isSel = activeArtifact && activeArtifact.id === a.id;
                      const badgeClass = a.kind === "video" ? "badge-info" : a.kind === "diff" ? "badge-danger" : "badge-neutral";
                      return `
                        <div class="card" style="padding: 8px 10px; cursor: pointer; border-color: ${isSel ? "var(--primary)" : "var(--border-color)"}; background: ${isSel ? "var(--bg-surface-alt)" : "var(--bg-surface)"};" data-artifact-id="${a.id}">
                          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                            <span class="badge ${badgeClass}">${a.kind.toUpperCase()}</span>
                            <span style="font-size: 11px; font-family: var(--font-mono); color: var(--text-muted);">${a.legacy ? "Legacy evidence" : a.timestamp_ms != null ? `${a.timestamp_ms} ms` : ""}</span>
                          </div>
                          <div style="font-family: var(--font-mono); font-size: 12px; font-weight: 600; color: var(--primary); margin-bottom: 2px; word-break: break-all;">
                            ${a.id}
                          </div>
                          <div style="font-size: 11px; color: var(--text-muted); display: flex; gap: 8px;">
                            ${a.width && a.height ? `<span>${a.width}x${a.height}</span>` : ""}
                            ${a.source_artifact_id ? `<span>Parent: ${a.source_artifact_id}</span>` : ""}
                            ${a.crop_rect ? `<span>Crop: [${a.crop_rect.join(",")}]</span>` : ""}
                          </div>
                        </div>
                      `;
                    })
                    .join("")}
                </div>
              </div>

              <!-- TAB: Gameplay Events -->
              <div id="tab-events" style="${activeTab === "events" ? "display:block;" : "display:none;"}">
                <div style="margin-bottom: 12px; font-size: 12px; color: var(--text-muted);">
                  Select a mapped event to seek the video. Use the seek controls for events without a video clock.
                </div>
                <div style="display: flex; flex-direction: column; gap: 6px; max-height: 480px; overflow-y: auto;">
                  ${detail.events
                    .map((ev, idx) => {
                      const isSel = activeEvent === ev;
                      // Calculate occurrence count
                      const sameNameEvents = detail.events.filter((e) => e.event === ev.event);
                      const occurrence = ev.occurrence ?? sameNameEvents.indexOf(ev);

                      return `
                        <div class="card" style="padding: 8px 10px; cursor: pointer; border-color: ${isSel ? "var(--accent)" : "var(--border-color)"}; background: ${isSel ? "var(--bg-surface-alt)" : "var(--bg-surface)"};" data-event-list-index="${idx}">
                          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                            <span style="font-weight: 600; font-size: 12px; color: var(--text-main);">${ev.event}</span>
                            <span class="badge badge-neutral">${ev.timestamp_ms}ms</span>
                          </div>
                          <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--text-muted);">
                            <span>Occurrence ${occurrence} · ${ev.video_seek_ms == null ? "No video mapping" : `Seek ${ev.video_seek_ms} ms`}</span>
                            <span>Sim Tick: ${ev.sim_tick ?? "N/A"}</span>
                          </div>
                          ${
                            ev.data && Object.keys(ev.data).length > 0
                              ? `<pre class="code-block" style="margin-top: 6px; padding: 6px; font-size: 11px;">${JSON.stringify(ev.data, null, 2)}</pre>`
                              : ""
                          }
                        </div>
                      `;
                    })
                    .join("")}
                </div>
              </div>

              <!-- TAB: Recorded Runtime Snapshot -->
              <div id="tab-runtime" style="${activeTab === "runtime" ? "display:block;" : "display:none;"}">
                <!-- Provenance & Scope Alert -->
                <div class="notice-box info" style="margin-bottom: 10px; font-size: 12px;">
                  ${
                    detail.runtime_snapshot_timestamped
                      ? `<strong>Recorded Runtime Snapshot (${detail.runtime.timestamp_ms ?? 0}ms, tick ${detail.runtime.sim_tick ?? 0}):</strong> Historical snapshot does not silently interpolate state across frames.`
                      : "<strong>Capture-Level Snapshot:</strong> No specific timestamp recorded; represents overall scenario initial state. Does not update with frame selection."
                  }
                </div>

                <div style="margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center;">
                  <span style="font-weight: 600; font-size: 12px;">Recorded Runtime Objects</span>
                  <span class="badge badge-info">recorded_runtime</span>
                </div>

                <div style="display: flex; flex-direction: column; gap: 8px; max-height: 440px; overflow-y: auto;">
                  ${
                    detail.runtime.objects
                      ? Object.entries(detail.runtime.objects)
                          .map(([name, obj]: [string, any]) => {
                            return `
                            <div class="card" style="padding: 8px 10px;">
                              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                                <span style="font-weight: 600; font-family: var(--font-mono); color: var(--primary); font-size: 12px;">${name}</span>
                                <span class="badge badge-neutral">${obj.provenance || "recorded"}</span>
                              </div>
                              <pre class="code-block" style="padding: 6px; font-size: 11px; max-height: 180px;">${JSON.stringify(obj, null, 2)}</pre>
                            </div>
                          `;
                          })
                          .join("")
                      : '<div style="color: var(--text-muted); font-size: 12px;">No recorded objects in runtime.json</div>'
                  }
                </div>
              </div>

              <!-- TAB: Reviews -->
              <div id="tab-reviews" style="${activeTab === "reviews" ? "display:block;" : "display:none;"}">
                <div class="notice-box warning" style="margin-bottom: 12px; font-size: 12px;">
                  <strong>Human Review Protocol:</strong> Acceptance is an explicit user action. Automated derivation passes and pixel differences never set acceptance.
                </div>

                <!-- Create/Update Review Form -->
                <div class="card" style="padding: 10px; margin-bottom: 14px; background: var(--bg-surface-alt);">
                  <div style="font-weight: 600; font-size: 13px; margin-bottom: 8px;">Record Explicit Review</div>
                  <div style="display: flex; flex-direction: column; gap: 8px;">
                    <div>
                      <label style="font-size: 11px; color: var(--text-muted);">Reviewer Label</label>
                      <input type="text" id="review-author" placeholder="e.g. flanor, agent-evaluator" style="width: 100%;" value="reviewer" />
                    </div>
                    <div>
                      <label style="font-size: 11px; color: var(--text-muted);">Decision Verdict</label>
                      <select id="review-decision" style="width: 100%;">
                        <option value="accepted">Accepted (Evidence Confirmed)</option>
                        <option value="needs_work">Needs Work (Defect Found)</option>
                        <option value="inconclusive">Inconclusive (Ambiguous/Caveats)</option>
                      </select>
                    </div>
                    <div>
                      <label style="font-size: 11px; color: var(--text-muted);">Observations</label>
                      <textarea id="review-obs" rows="2" style="width: 100%;" placeholder="Visual or behavioral observations..."></textarea>
                    </div>
                    <div>
                      <label style="font-size: 11px; color: var(--text-muted);">Hypotheses / Root Cause</label>
                      <textarea id="review-hyp" rows="2" style="width: 100%;" placeholder="Hypotheses regarding changes..."></textarea>
                    </div>
                    <div>
                      <label style="font-size: 11px; color: var(--text-muted);">Known Limitations / Caveats</label>
                      <textarea id="review-lim" rows="2" style="width: 100%;" placeholder="Limitations of this inspection..."></textarea>
                    </div>
                    <button id="save-review-btn" class="btn btn-sm btn-primary" style="margin-top: 4px;">
                      Save Review Record
                    </button>
                  </div>
                </div>

                <!-- Existing Reviews & Revision History -->
                <div style="font-weight: 600; font-size: 12px; margin-bottom: 6px;">Saved Review History</div>
                <div style="display: flex; flex-direction: column; gap: 8px;">
                  ${
                    reviews.length === 0
                      ? '<div style="color: var(--text-muted); font-size: 12px;">No reviews recorded yet for this capture.</div>'
                      : reviews
                          .map((rev) => {
                            return `
                            <div class="card" style="padding: 10px;">
                              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                                <span class="badge badge-${rev.decision === "accepted" ? "success" : rev.decision === "needs_work" ? "danger" : "neutral"}">
                                  ${rev.decision.toUpperCase()}
                                </span>
                                <span style="font-size: 11px; color: var(--text-muted);">${new Date(rev.updated_at).toLocaleString()}</span>
                              </div>
                              <div style="font-size: 12px; font-weight: 600; margin-bottom: 4px;">By: ${rev.reviewer}</div>
                              ${rev.observations ? `<div style="font-size: 12px; margin-bottom: 4px;"><strong>Obs:</strong> ${rev.observations}</div>` : ""}
                              ${rev.hypotheses ? `<div style="font-size: 12px; margin-bottom: 4px;"><strong>Hyp:</strong> ${rev.hypotheses}</div>` : ""}
                              ${rev.limitations ? `<div style="font-size: 12px; margin-bottom: 4px; color: var(--text-muted);"><strong>Lim:</strong> ${rev.limitations}</div>` : ""}

                              ${
                                rev.revisions && rev.revisions.length > 1
                                  ? `
                                <details style="margin-top: 6px; font-size: 11px; color: var(--text-muted);">
                                  <summary style="cursor: pointer;">${rev.revisions.length} revision(s) in history</summary>
                                  <div style="padding-top: 4px; display: flex; flex-direction: column; gap: 4px;">
                                    ${rev.revisions
                                      .map(
                                        (r, rIdx) =>
                                          `<div>#${rIdx + 1} (${r.decision}) by ${r.reviewer} @ ${new Date(r.timestamp).toLocaleTimeString()}: ${r.observations || "no notes"}</div>`
                                      )
                                      .join("")}
                                  </div>
                                </details>
                              `
                                  : ""
                              }
                            </div>
                          `;
                          })
                          .join("")
                  }
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    // DOM Elements binding
    const viewportContainer = container.querySelector("#media-viewport-container") as HTMLElement;
    const playPauseBtn = container.querySelector("#play-pause-btn") as HTMLButtonElement;
    const timeDisplay = container.querySelector("#time-display") as HTMLElement;
    const playbackRate = container.querySelector("#playback-rate") as HTMLSelectElement;
    const volumeSlider = container.querySelector("#volume-slider") as HTMLInputElement | null;
    const fitZoomBtn = container.querySelector("#fit-zoom-btn") as HTMLButtonElement;
    const viewVideoBtn = container.querySelector("#view-video-btn") as HTMLButtonElement;
    const timelineTrack = container.querySelector("#timeline-track") as HTMLElement;
    const timelinePlayhead = container.querySelector("#timeline-playhead") as HTMLElement;
    const prevFrameBtn = container.querySelector("#prev-frame-btn") as HTMLButtonElement;
    const extractFrameBtn = container.querySelector("#extract-frame-btn") as HTMLButtonElement;
    const nextFrameBtn = container.querySelector("#next-frame-btn") as HTMLButtonElement;
    const copyCliBtn = container.querySelector("#copy-cli-btn") as HTMLButtonElement;
    const cropToolbar = container.querySelector("#crop-toolbar") as HTMLElement;
    const cropX = container.querySelector("#crop-x") as HTMLInputElement;
    const cropY = container.querySelector("#crop-y") as HTMLInputElement;
    const cropW = container.querySelector("#crop-w") as HTMLInputElement;
    const cropH = container.querySelector("#crop-h") as HTMLInputElement;
    const applyCropBtn = container.querySelector("#apply-crop-btn") as HTMLButtonElement;
    const cropAncestry = container.querySelector("#crop-ancestry") as HTMLElement;

    let isVideoMode = !activeArtifact || activeArtifact.kind === "video";
    let isZoomed = false;

    // Render viewport media
    function updateViewport() {
      if (isVideoMode) {
        cropToolbar.style.display = "none";
        viewVideoBtn.style.display = "none";
        viewportContainer.innerHTML = `
          <video id="main-video" playsinline preload="auto" style="width: 100%; height: 100%; ${isZoomed ? "object-fit: none;" : "object-fit: contain;"}">
            <source src="${api.getMediaUrl(`${captureId}_video`)}" type="video/mp4" />
          </video>
        `;

        const video = viewportContainer.querySelector("#main-video") as HTMLVideoElement;
        video.currentTime = currentTimeMs / 1000.0;

        video.addEventListener("timeupdate", () => {
          const tMs = Math.round(video.currentTime * 1000);
          currentTimeMs = tMs;
          syncTimeModel(tMs);
          const durS = video.duration || durationMs / 1000.0 || 1;
          const pct = Math.min(100, Math.max(0, (video.currentTime / durS) * 100));
          timelinePlayhead.style.left = `${pct}%`;

          const curM = Math.floor(video.currentTime / 60);
          const curS = Math.floor(video.currentTime % 60);
          const totM = Math.floor(durS / 60);
          const totS = Math.floor(durS % 60);
          timeDisplay.textContent = `${curM}:${curS.toString().padStart(2, "0")} / ${totM}:${totS.toString().padStart(2, "0")}`;

          extractFrameBtn.textContent = `Extract Frame @ ${tMs}ms`;
        });

        video.addEventListener("play", () => {
          playPauseBtn.textContent = "Pause";
        });
        video.addEventListener("pause", () => {
          playPauseBtn.textContent = "Play";
        });

        playPauseBtn.onclick = () => {
          if (video.paused) video.play();
          else video.pause();
        };

        playbackRate.onchange = () => {
          video.playbackRate = parseFloat(playbackRate.value);
        };

        if (volumeSlider) {
          volumeSlider.oninput = () => {
            video.volume = parseFloat(volumeSlider.value);
          };
        }
      } else if (activeArtifact && activeArtifact.kind === "image") {
        viewVideoBtn.style.display = "inline-flex";
        cropToolbar.style.display = "block";
        if (activeArtifact.source_artifact_id) {
          cropAncestry.textContent = `Parent: ${activeArtifact.source_artifact_id}`;
        } else {
          cropAncestry.textContent = "Root Frame";
        }

        viewportContainer.innerHTML = `
          <div style="position: relative; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;">
            <img id="active-image" src="${api.getMediaUrl(activeArtifact.id)}" style="max-width: 100%; max-height: 100%; ${isZoomed ? "object-fit: none;" : "object-fit: contain;"} user-select: none;" />
            <canvas id="crop-canvas" class="crop-overlay-canvas"></canvas>
          </div>
        `;

        setupCropInteraction();
      }
    }

    updateViewport();

    // Toggle Fit / Zoom
    fitZoomBtn.onclick = () => {
      isZoomed = !isZoomed;
      updateViewport();
    };

    viewVideoBtn.onclick = () => {
      isVideoMode = true;
      activeArtifact = null;
      updateViewport();
    };

    // Crop interaction setup
    function setupCropInteraction() {
      const img = viewportContainer.querySelector("#active-image") as HTMLImageElement;
      const canvas = viewportContainer.querySelector("#crop-canvas") as HTMLCanvasElement;
      if (!img || !canvas) return;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      function resizeCanvas() {
        canvas.width = canvas.clientWidth;
        canvas.height = canvas.clientHeight;
        drawSelection();
      }

      window.addEventListener("resize", resizeCanvas);
      img.onload = resizeCanvas;
      resizeCanvas();

      let isDrawing = false;
      let startX = 0;
      let startY = 0;
      let currentX = 0;
      let currentY = 0;

      // Coordinate mapping from screen canvas to image original pixels
      function getImageRenderBox() {
        const cW = canvas.width;
        const cH = canvas.height;
        const nW = img.naturalWidth || 1440;
        const nH = img.naturalHeight || 900;
        const scale = Math.min(cW / nW, cH / nH);
        const rW = nW * scale;
        const rH = nH * scale;
        const offsetX = (cW - rW) / 2;
        const offsetY = (cH - rH) / 2;
        return { nW, nH, scale, offsetX, offsetY, rW, rH };
      }

      function drawSelection() {
        ctx!.clearRect(0, 0, canvas.width, canvas.height);
        const x = parseInt(cropX.value, 10) || 0;
        const y = parseInt(cropY.value, 10) || 0;
        const w = parseInt(cropW.value, 10) || 0;
        const h = parseInt(cropH.value, 10) || 0;

        const box = getImageRenderBox();
        const screenX = box.offsetX + x * box.scale;
        const screenY = box.offsetY + y * box.scale;
        const screenW = w * box.scale;
        const screenH = h * box.scale;

        // Darken outside
        ctx!.fillStyle = "rgba(0, 0, 0, 0.4)";
        ctx!.fillRect(0, 0, canvas.width, canvas.height);
        ctx!.clearRect(screenX, screenY, screenW, screenH);

        // Draw rect border
        ctx!.strokeStyle = "#38bdf8";
        ctx!.lineWidth = 2;
        ctx!.strokeRect(screenX, screenY, screenW, screenH);
      }

      canvas.onmousedown = (e) => {
        const rect = canvas.getBoundingClientRect();
        startX = e.clientX - rect.left;
        startY = e.clientY - rect.top;
        isDrawing = true;
      };

      canvas.onmousemove = (e) => {
        if (!isDrawing) return;
        const rect = canvas.getBoundingClientRect();
        currentX = e.clientX - rect.left;
        currentY = e.clientY - rect.top;

        const box = getImageRenderBox();
        const left = Math.min(startX, currentX);
        const top = Math.min(startY, currentY);
        const w = Math.abs(currentX - startX);
        const h = Math.abs(currentY - startY);

        // Map to original image pixels
        const imgX = Math.max(0, Math.round((left - box.offsetX) / box.scale));
        const imgY = Math.max(0, Math.round((top - box.offsetY) / box.scale));
        const imgW = Math.min(box.nW - imgX, Math.round(w / box.scale));
        const imgH = Math.min(box.nH - imgY, Math.round(h / box.scale));

        if (imgW > 0 && imgH > 0) {
          cropX.value = String(imgX);
          cropY.value = String(imgY);
          cropW.value = String(imgW);
          cropH.value = String(imgH);
          drawSelection();
        }
      };

      canvas.onmouseup = () => {
        isDrawing = false;
        drawSelection();
      };

      [cropX, cropY, cropW, cropH].forEach((input) => {
        input.oninput = drawSelection;
      });

      drawSelection();
    }

    // Apply crop button
    applyCropBtn.onclick = async () => {
      if (!activeArtifact) return;
      const x = parseInt(cropX.value, 10);
      const y = parseInt(cropY.value, 10);
      const w = parseInt(cropW.value, 10);
      const h = parseInt(cropH.value, 10);

      applyCropBtn.disabled = true;
      applyCropBtn.textContent = "Cropping...";

      try {
        const res = await api.deriveCrop(activeArtifact.id, [x, y, w, h]);
        if (res.artifact) {
          detail.artifacts.push(res.artifact);
          activeArtifact = res.artifact;
          renderView();
        }
      } catch (err: any) {
        alert(`Failed to create crop: ${err.message}`);
      } finally {
        applyCropBtn.disabled = false;
        applyCropBtn.textContent = "Create Crop";
      }
    };

    // Timeline seeking click
    timelineTrack.onclick = (e) => {
      const rect = timelineTrack.getBoundingClientRect();
      const clickX = e.clientX - rect.left;
      const pct = Math.max(0, Math.min(1, clickX / rect.width));
      const targetMs = Math.round(pct * durationMs);
      currentTimeMs = targetMs;
      syncTimeModel(targetMs);

      const video = viewportContainer.querySelector("#main-video") as HTMLVideoElement | null;
      if (video) {
        video.currentTime = targetMs / 1000.0;
      }
      timelinePlayhead.style.left = `${pct * 100}%`;
      extractFrameBtn.textContent = `Extract Frame @ ${targetMs}ms`;
    };

    // Timeline marker click
    timelineTrack.querySelectorAll(".timeline-marker").forEach((marker) => {
      marker.addEventListener("click", (e) => {
        e.stopPropagation();
        const idx = parseInt((marker as HTMLElement).dataset.eventIndex || "0", 10);
        const ev = detail.events[idx];
        if (ev) {
          activeEvent = ev;
          if (ev.video_seek_ms != null) {
            syncTimeModel(ev.video_seek_ms);
            const video = viewportContainer.querySelector("#main-video") as HTMLVideoElement | null;
            if (video) video.currentTime = Math.max(0, ev.video_seek_ms) / 1000;
          }
          activeTab = "events";
          renderView();
        }
      });
    });

    // Frame stepping
    prevFrameBtn.onclick = () => {
      const step = 50;
      currentTimeMs = Math.max(0, currentTimeMs - step);
      syncTimeModel(currentTimeMs);
      const video = viewportContainer.querySelector("#main-video") as HTMLVideoElement | null;
      if (video) video.currentTime = currentTimeMs / 1000.0;
      extractFrameBtn.textContent = `Extract Frame @ ${currentTimeMs}ms`;
    };

    nextFrameBtn.onclick = () => {
      const step = 50;
      currentTimeMs = Math.min(durationMs, currentTimeMs + step);
      syncTimeModel(currentTimeMs);
      const video = viewportContainer.querySelector("#main-video") as HTMLVideoElement | null;
      if (video) video.currentTime = currentTimeMs / 1000.0;
      extractFrameBtn.textContent = `Extract Frame @ ${currentTimeMs}ms`;
    };

    // Extract frame button
    extractFrameBtn.onclick = async () => {
      extractFrameBtn.disabled = true;
      extractFrameBtn.textContent = "Extracting...";
      try {
        const res = await api.deriveFrame(captureId, currentTimeMs);
        if (res.artifact) {
          // Add to artifacts if not present
          if (!detail.artifacts.some((a) => a.id === res.artifact!.id)) {
            detail.artifacts.push(res.artifact);
          }
          activeArtifact = res.artifact;
          isVideoMode = false;
          renderView();
        }
      } catch (err: any) {
        alert(`Failed to extract frame: ${err.message}`);
      } finally {
        extractFrameBtn.disabled = false;
      }
    };

    // Copy CLI command
    copyCliBtn.onclick = () => {
      const cmd = `framediff frame ${captureId} --at-ms ${currentTimeMs}`;
      navigator.clipboard.writeText(cmd);
      copyCliBtn.textContent = "Copied!";
      setTimeout(() => {
        copyCliBtn.textContent = "Copy CLI Cmd";
      }, 2000);
    };

    // Tabs switching
    container.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tab = (btn as HTMLElement).dataset.tab as any;
        if (tab) {
          activeTab = tab;
          renderView();
        }
      });
    });

    // Artifact selection in Evidence tab
    container.querySelectorAll("[data-artifact-id]").forEach((el) => {
      el.addEventListener("click", () => {
        const artId = (el as HTMLElement).dataset.artifactId;
        const art = detail.artifacts.find((a) => a.id === artId);
        if (art) {
          activeArtifact = art;
          isVideoMode = art.kind === "video";
          if (art.timestamp_ms != null) {
            currentTimeMs = art.timestamp_ms;
            syncTimeModel(art.timestamp_ms);
          }
          renderView();
        }
      });
    });

    // Event selection in Events tab
    container.querySelectorAll("[data-event-list-index]").forEach((el) => {
      el.addEventListener("click", () => {
        const idx = parseInt((el as HTMLElement).dataset.eventListIndex || "0", 10);
        const ev = detail.events[idx];
        if (ev) {
          activeEvent = ev;
          if (ev.video_seek_ms != null) {
            syncTimeModel(ev.video_seek_ms);
            const video = viewportContainer.querySelector("#main-video") as HTMLVideoElement | null;
            if (video) video.currentTime = Math.max(0, ev.video_seek_ms) / 1000;
          }
          renderView();
        }
      });
    });

    // Save review button
    const saveReviewBtn = container.querySelector("#save-review-btn") as HTMLButtonElement | null;
    if (saveReviewBtn) {
      saveReviewBtn.onclick = async () => {
        const reviewer = (container.querySelector("#review-author") as HTMLInputElement).value || "reviewer";
        const decision = (container.querySelector("#review-decision") as HTMLSelectElement).value as any;
        const observations = (container.querySelector("#review-obs") as HTMLTextAreaElement).value;
        const hypotheses = (container.querySelector("#review-hyp") as HTMLTextAreaElement).value;
        const limitations = (container.querySelector("#review-lim") as HTMLTextAreaElement).value;

        saveReviewBtn.disabled = true;
        saveReviewBtn.textContent = "Saving...";

        try {
          const res = await api.saveReview({
            target_type: "capture",
            target_id: captureId,
            reviewer,
            decision,
            observations,
            hypotheses,
            limitations,
          });
          if (res.ok) {
            reviews = (await api.listReviews({ target_id: captureId })).reviews || [];
            activeTab = "reviews";
            renderView();
          }
        } catch (err: any) {
          alert(`Failed to save review: ${err.message}`);
        } finally {
          saveReviewBtn.disabled = false;
          saveReviewBtn.textContent = "Save Review Record";
        }
      };
    }
  }

  renderView();
}
