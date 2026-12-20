import { html, identifier, jsonDetails, reviewBadge, shortId } from "../ui";
import { api, Artifact, CaptureDetail, GameplayEvent, ReviewRecord } from "../api";

export async function renderCaptureDetail(container: HTMLElement, captureId: string, initialParams: URLSearchParams, signal: AbortSignal) {
  container.innerHTML = `
    <div class="container">
      <div style="text-align: center; padding: 60px; color: var(--text-muted);">
        Loading capture evidence bundle ${html(captureId)}...
      </div>
    </div>
  `;

  let detail: CaptureDetail;
  let reviews: ReviewRecord[] = [];
  try {
    detail = await api.getCapture(captureId);
    reviews = (await api.listReviews({ target_type: "capture", target_id: captureId })).reviews || [];
  } catch (err: any) {
    container.innerHTML = `
      <div class="container">
        <div style="margin-bottom: 16px;"><a href="#/captures" class="btn btn-sm">&larr; Back to Captures</a></div>
        <div class="notice-box" style="background: var(--danger-bg); color: var(--danger); border-color: var(--danger);">
          Failed to load capture '${html(captureId)}': ${html(err.message)}
        </div>
      </div>
    `;
    return;
  }

  const manifest = detail.manifest;
  const durationMs = detail.video.probe?.duration_ms ?? 0;
  const framesIndex = detail.frames_index || [];
  const hasAudio = Boolean(detail.video.probe?.has_audio);

  // Initial state from URL parameters
  let activeTab: "evidence" | "events" | "runtime" | "reviews" = "evidence";
  let activeArtifact: Artifact | null = null;
  let activeEvent: GameplayEvent | null = null;
  let currentTimeMs = 0;
  let currentSimTick: number | null = null;
  let currentSimTimeMs: number | null = null;
  let rate = 1;
  let volume = 1;
  let isZoomed = false;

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
      activeArtifact = art.id === detail.video.artifact_id ? null : art;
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

  function evidenceRows() {
    const byId = new Set(detail.artifacts.map(a => a.id));
    const children = new Map<string, Artifact[]>();
    for (const artifact of detail.artifacts) {
      const parent = artifact.source_artifact_id;
      if (!parent || !byId.has(parent)) continue;
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent)!.push(artifact);
    }
    const seen = new Set<string>();
    function row(a: Artifact, depth: number): string {
      if (seen.has(a.id)) return "";
      seen.add(a.id);
      const selected = activeArtifact?.id === a.id || (!activeArtifact && a.id === detail.video.artifact_id);
      const preview = ["image", "diff", "contact_sheet"].includes(a.kind)
        ? `<img src="${api.getMediaUrl(a.id)}" loading="lazy" alt="">` : "";
      return `<div class="evidence-row${selected ? " evidence-selected" : ""}" style="--depth: ${Math.min(depth, 3)}">
        <button class="evidence-select" type="button" data-artifact-id="${html(a.id)}" aria-label="Inspect ${html(a.kind)} ${html(shortId(a.id))}" aria-pressed="${selected}">
          ${preview}<span><span class="badge badge-${a.kind === "video" ? "info" : "neutral"}">${html(a.kind.toUpperCase())}</span>
          ${a.timestamp_ms == null ? "" : `<span class="code-pill">${a.timestamp_ms} ms</span>`}</span>
        </button>
        <div class="evidence-id">${identifier(a.id)}
          ${a.legacy ? '<span class="badge badge-neutral">Legacy evidence</span>' : ""}
          ${a.width && a.height ? `<span>${a.width}×${a.height}</span>` : ""}
          ${a.source_artifact_id && !byId.has(a.source_artifact_id) ? `<span>Parent ${identifier(a.source_artifact_id)}</span>` : ""}
          ${a.crop_rect ? `<span>Crop [${a.crop_rect.join(",")}]</span>` : ""}
        </div>
      </div>${(children.get(a.id) ?? []).map(child => row(child, depth + 1)).join("")}`;
    }
    const roots = detail.artifacts.filter(a => !a.source_artifact_id || !byId.has(a.source_artifact_id));
    return [...roots, ...detail.artifacts].map(a => row(a, 0)).join("");
  }

  let mediaObserver: ResizeObserver | undefined;
  signal.addEventListener("abort", () => mediaObserver?.disconnect(), { once: true });
  function renderView() {
    if (signal.aborted) return;
    mediaObserver?.disconnect();
    const measuredFrame = activeArtifact?.transform_params?.frame;
    container.innerHTML = `
      <div class="container">
        <!-- Top Metadata Header -->
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 16px; flex-wrap: wrap; gap: 12px;">
          <div>
            <div class="capture-location">
              <a href="#/captures" class="btn btn-sm" style="color: var(--text-muted);">&larr; Captures</a>
              <h1 dir="auto">${html(manifest.scenario || "Capture")}</h1>
              ${reviewBadge(reviews[0]?.decision ?? "unreviewed")}
            </div>
            <div style="color: var(--text-muted); font-size: 12px; display: flex; gap: 12px; flex-wrap: wrap;">
              ${identifier(captureId)}
              <span><strong>Build:</strong> ${manifest.build ? identifier(manifest.build) : "unknown"}</span>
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

              <div class="inspector-transport" role="group" aria-label="Media transport">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-top: 10px; flex-wrap: wrap; gap: 10px;">
                  <div style="display: flex; align-items: center; gap: 8px;">
                    <button id="play-pause-btn" class="btn btn-sm">Play</button>
                    <span id="time-display" style="font-family: var(--font-mono); font-size: 12px; color: var(--text-muted);">
                      0:00 / 0:00
                    </span>
                    <select id="playback-rate" aria-label="Playback speed" class="btn btn-sm" style="padding: 3px 6px;">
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
                <div class="timeline-track-wrap">
                  <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--text-muted);">
                    <span>0 ms</span>
                    <span style="font-weight: 600;">Event Timeline (${detail.events.length} events)</span>
                    <span>${durationMs} ms</span>
                  </div>
                  <div class="timeline-track" id="timeline-track">
                    <div class="timeline-playhead" id="timeline-playhead" style="left: ${durationMs ? Math.min(100, Math.max(0, currentTimeMs / durationMs * 100)) : 0}%;"></div>
                    ${detail.events
                      .map((ev, idx) => {
                        if (ev.video_seek_ms == null || durationMs <= 0) return "";
                        const pct = Math.min(100, Math.max(0, (ev.video_seek_ms / durationMs) * 100));
                        const isActive = activeEvent === ev;
                        const kind = ev.event.match(/(?:^|[._-])(view|input|audio|music|sound)(?:$|[._-])/i)?.[1].toLowerCase();
                        const category = kind === "view" || kind === "input" ? kind : kind ? "audio" : "other";
                        const label = `${ev.event} · ${ev.video_seek_ms}ms`;
                        return `
                          <button type="button" class="timeline-marker marker-${category} ${isActive ? "active" : ""}"
                               data-event-index="${idx}" style="left: ${pct}%;"
                               title="${html(label)}" aria-label="${html(label)}" aria-pressed="${isActive}"></button>
                        `;
                      })
                      .join("")}
                  </div>
                  <div class="timeline-legend" aria-label="Timeline event types">
                    <span class="marker-view">View</span><span class="marker-input">Input</span><span class="marker-audio">Audio</span>
                  </div>
                </div>

                <div class="transport-step">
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
                  </div>

                  <div class="transport-clocks">
                    <span class="code-pill" id="seek-clock" title="Approximate HTML video seek"></span>
                    <span class="code-pill" id="sim-clock"></span>
                    ${measuredFrame ? `<span class="code-pill" id="decoded-frame">Decoded ${Number(measuredFrame.actual_ms.toFixed(3))} ms · frame ${html(String(measuredFrame.identity.ordinal))} · PTS ${html(String(measuredFrame.identity.pts))}</span>` : ""}
                  </div>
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
                <div class="evidence-tree">
                  ${evidenceRows()}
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
                      const occurrence = ev.occurrence ?? detail.events.filter(e => e.event === ev.event).indexOf(ev);
                      const label = `${ev.event} · ${ev.timestamp_ms} ms`;
                      const controls = Array.isArray(ev.data?.controls) ? ev.data.controls.length : null;
                      return `
                        <div class="card event-row${isSel ? " event-selected" : ""}">
                          <div class="event-heading">
                            <strong dir="auto">${html(label)}</strong>
                            ${ev.video_seek_ms == null ? "" : `<button type="button" class="btn btn-sm" data-event-list-index="${idx}">Seek</button>`}
                          </div>
                          <div class="event-meta">
                            <span>Occurrence ${occurrence} · ${ev.video_seek_ms == null ? "No video mapping" : `Seek ${ev.video_seek_ms} ms`}</span>
                            <span>Sim tick ${ev.sim_tick ?? "N/A"}</span>
                          </div>
                          ${ev.data && Object.keys(ev.data).length ? jsonDetails(controls === null ? "Event data" : `${controls} controls`, ev.data) : ""}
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
                      ? `<strong>Recorded Runtime Snapshot (${html(String(detail.runtime.timestamp_ms ?? 0))}ms, tick ${html(String(detail.runtime.sim_tick ?? 0))}):</strong> Historical snapshot does not silently interpolate state across frames.`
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
                          .map(([name, obj]: [string, any]) => jsonDetails(`${name} · ${obj?.provenance || "recorded"}`, obj))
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
                        <option value="needs_work">Rejected (Defect Found)</option>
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
                                ${reviewBadge(rev.decision)}
                                <span style="font-size: 11px; color: var(--text-muted);">${new Date(rev.updated_at).toLocaleString()}</span>
                              </div>
                              <div style="font-size: 12px; font-weight: 600; margin-bottom: 4px;">By: ${html(rev.reviewer)}</div>
                              ${rev.observations ? `<div style="font-size: 12px; margin-bottom: 4px;"><strong>Obs:</strong> ${html(rev.observations)}</div>` : ""}
                              ${rev.hypotheses ? `<div style="font-size: 12px; margin-bottom: 4px;"><strong>Hyp:</strong> ${html(rev.hypotheses)}</div>` : ""}
                              ${rev.limitations ? `<div style="font-size: 12px; margin-bottom: 4px; color: var(--text-muted);"><strong>Lim:</strong> ${html(rev.limitations)}</div>` : ""}

                              ${
                                rev.revisions && rev.revisions.length > 1
                                  ? `
                                <details style="margin-top: 6px; font-size: 11px; color: var(--text-muted);">
                                  <summary style="cursor: pointer;">${rev.revisions.length} revision(s) in history</summary>
                                  <div style="padding-top: 4px; display: flex; flex-direction: column; gap: 4px;">
                                    ${rev.revisions
                                      .map(
                                        (r, rIdx) =>
                                          `<div>#${rIdx + 1} (${r.decision}) by ${html(r.reviewer)} @ ${new Date(r.timestamp).toLocaleTimeString()}: ${html(r.observations || "no notes")}</div>`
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

    playbackRate.value = String(rate);
    if (volumeSlider) volumeSlider.value = String(volume);
    const seekClock = container.querySelector<HTMLElement>("#seek-clock")!;
    const simClock = container.querySelector<HTMLElement>("#sim-clock")!;
    function updateClocks() {
      seekClock.textContent = `Seek ${currentTimeMs} ms`;
      simClock.textContent = currentSimTick === null ? "Sim clock N/A"
        : `Sim tick ${currentSimTick}${currentSimTimeMs === null ? "" : ` · ${currentSimTimeMs} ms`}`;
      if (!extractFrameBtn.disabled) extractFrameBtn.textContent = `Extract Frame @ ${currentTimeMs}ms`;
    }
    function seek(targetMs: number, showVideo = false) {
      syncTimeModel(targetMs);
      if (showVideo && activeArtifact) {
        activeArtifact = null;
        container.querySelector("#decoded-frame")?.remove();
        isVideoMode = true;
        updateViewport();
        updateEvidenceSelection();
      }
      const video = viewportContainer.querySelector("video");
      if (video?.readyState) video.currentTime = targetMs / 1000;
      timelinePlayhead.style.left = `${durationMs ? targetMs / durationMs * 100 : 0}%`;
      updateClocks();
    }

    // Render viewport media
    function updateViewport() {
      mediaObserver?.disconnect();
      playPauseBtn.disabled = !isVideoMode || !detail.video.available;
      playbackRate.disabled = playPauseBtn.disabled;
      if (volumeSlider) volumeSlider.disabled = playPauseBtn.disabled;
      if (isVideoMode) {
        cropToolbar.style.display = "none";
        viewVideoBtn.style.display = activeArtifact ? "inline-flex" : "none";
        viewportContainer.innerHTML = `
          <video id="main-video" playsinline preload="auto" style="width: 100%; height: 100%; ${isZoomed ? "object-fit: none;" : "object-fit: contain;"}">
            <source src="${api.getMediaUrl(activeArtifact?.id ?? detail.video.artifact_id ?? `${captureId}_video`)}" type="video/mp4" />
          </video>
        `;

        const video = viewportContainer.querySelector("#main-video") as HTMLVideoElement;
        if (!activeArtifact) {
          const applySeek = () => {
            if (video.isConnected) video.currentTime = currentTimeMs / 1000;
          };
          if (video.readyState) applySeek();
          else video.addEventListener("loadedmetadata", applySeek, { once: true });
        }
        video.playbackRate = rate;
        video.volume = volume;
        playPauseBtn.textContent = "Play";

        video.addEventListener("timeupdate", () => {
          const tMs = Math.round(video.currentTime * 1000);
          const durS = video.duration || durationMs / 1000.0 || 1;
          if (!activeArtifact && video.isConnected) {
            syncTimeModel(tMs);
            const pct = Math.min(100, Math.max(0, (video.currentTime / durS) * 100));
            timelinePlayhead.style.left = `${pct}%`;
          }

          const curM = Math.floor(video.currentTime / 60);
          const curS = Math.floor(video.currentTime % 60);
          const totM = Math.floor(durS / 60);
          const totS = Math.floor(durS % 60);
          timeDisplay.textContent = `${curM}:${curS.toString().padStart(2, "0")} / ${totM}:${totS.toString().padStart(2, "0")}`;

          updateClocks();
        });

        video.addEventListener("play", () => {
          playPauseBtn.textContent = "Pause";
        });
        video.addEventListener("pause", () => {
          playPauseBtn.textContent = "Play";
        });

        playPauseBtn.onclick = () => {
          if (video.paused) void video.play().catch(() => {
            if (video.isConnected) playPauseBtn.textContent = "Play";
          });
          else video.pause();
        };

        playbackRate.onchange = () => {
          video.playbackRate = rate = Number(playbackRate.value);
        };

        if (volumeSlider) {
          volumeSlider.oninput = () => {
            video.volume = volume = Number(volumeSlider.value);
          };
        }
      } else if (activeArtifact && activeArtifact.kind === "image") {
        viewVideoBtn.style.display = "inline-flex";
        cropToolbar.style.display = "block";
        if (activeArtifact.source_artifact_id) {
          cropAncestry.innerHTML = "Parent " + identifier(activeArtifact.source_artifact_id);
        } else {
          cropAncestry.textContent = "Root Frame";
        }

        viewportContainer.innerHTML = `
          <div style="position: relative; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;">
            <img id="active-image" src="${api.getMediaUrl(activeArtifact.id)}" style="width: 100%; height: 100%; ${isZoomed ? "object-fit: none;" : "object-fit: contain;"} user-select: none;" />
            <canvas id="crop-canvas" class="crop-overlay-canvas" style="touch-action: none;"></canvas>
          </div>
        `;

        setupCropInteraction();
      } else if (activeArtifact) {
        cropToolbar.style.display = "none";
        viewVideoBtn.style.display = "inline-flex";
        const media = api.getMediaUrl(activeArtifact.id);
        viewportContainer.innerHTML = activeArtifact.kind === "audio"
          ? `<audio controls src="${media}"></audio>`
          : `<img src="${media}" alt="Derived evidence" style="max-width: 100%; max-height: 100%;">`;
      }
    }

    updateViewport();
    updateClocks();

    // Toggle Fit / Zoom
    fitZoomBtn.onclick = () => {
      isZoomed = !isZoomed;
      const media = viewportContainer.querySelector<HTMLElement>("video, img");
      if (media) media.style.objectFit = isZoomed ? "none" : "contain";
      viewportContainer.querySelector("#crop-canvas")?.dispatchEvent(new Event("crop-resize"));
    };

    viewVideoBtn.onclick = () => {
      isVideoMode = true;
      activeArtifact = null;
      renderView();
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

      mediaObserver = new ResizeObserver(resizeCanvas);
      mediaObserver.observe(canvas);
      canvas.addEventListener("crop-resize", resizeCanvas);
      img.onload = resizeCanvas;

      let isDrawing = false;
      let startX = 0;
      let startY = 0;
      let currentX = 0;
      let currentY = 0;

      // Coordinate mapping from screen canvas to image original pixels
      function getImageRenderBox() {
        const cW = canvas.width;
        const cH = canvas.height;
        const nW = img.naturalWidth;
        const nH = img.naturalHeight;
        const scale = isZoomed ? 1 : Math.min(cW / (nW || 1), cH / (nH || 1));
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

      canvas.onpointerdown = (e) => {
        if (e.button !== 0 || !e.isPrimary || !img.naturalWidth) return;
        canvas.setPointerCapture(e.pointerId);
        const rect = canvas.getBoundingClientRect();
        startX = e.clientX - rect.left;
        startY = e.clientY - rect.top;
        isDrawing = true;
      };

      canvas.onpointermove = (e) => {
        if (!isDrawing || !canvas.hasPointerCapture(e.pointerId)) return;
        const rect = canvas.getBoundingClientRect();
        currentX = e.clientX - rect.left;
        currentY = e.clientY - rect.top;

        const box = getImageRenderBox();
        const left = Math.min(startX, currentX);
        const top = Math.min(startY, currentY);
        const imageX = (x: number) => Math.min(box.nW, Math.max(0, Math.round((x - box.offsetX) / box.scale)));
        const imageY = (y: number) => Math.min(box.nH, Math.max(0, Math.round((y - box.offsetY) / box.scale)));
        const imgX = imageX(left);
        const imgY = imageY(top);
        const imgW = imageX(Math.max(startX, currentX)) - imgX;
        const imgH = imageY(Math.max(startY, currentY)) - imgY;

        if (imgW > 0 && imgH > 0) {
          cropX.value = String(imgX);
          cropY.value = String(imgY);
          cropW.value = String(imgW);
          cropH.value = String(imgH);
          drawSelection();
        }
      };

      canvas.onlostpointercapture = () => {
        isDrawing = false;
        drawSelection();
      };

      [cropX, cropY, cropW, cropH].forEach((input) => {
        input.oninput = drawSelection;
      });

      resizeCanvas();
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

    function showTab(tab: typeof activeTab) {
      activeTab = tab;
      container.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach(button => {
        const active = button.dataset.tab === tab;
        button.classList.toggle("active", active);
        container.querySelector<HTMLElement>("#tab-" + button.dataset.tab)!.style.display = active ? "block" : "none";
      });
    }

    function updateEvidenceSelection() {
      container.querySelectorAll<HTMLButtonElement>("[data-artifact-id]").forEach(button => {
        const selected = button.dataset.artifactId === (activeArtifact?.id ?? detail.video.artifact_id);
        button.setAttribute("aria-pressed", String(selected));
        button.parentElement!.classList.toggle("evidence-selected", selected);
      });
    }

    function chooseEvent(index: number) {
      const event = detail.events[index];
      activeEvent = event;
      if (event.video_seek_ms != null) seek(event.video_seek_ms, true);
      for (const marker of timelineTrack.querySelectorAll<HTMLButtonElement>(".timeline-marker")) {
        const active = Number(marker.dataset.eventIndex) === index;
        marker.classList.toggle("active", active);
        marker.setAttribute("aria-pressed", String(active));
      }
      for (const [i, row] of [...container.querySelectorAll(".event-row")].entries()) {
        row.classList.toggle("event-selected", i === index);
      }
      showTab("events");
    }

    timelineTrack.onclick = event => {
      const marker = (event.target as HTMLElement).closest<HTMLElement>("[data-event-index]");
      if (marker) {
        chooseEvent(Number(marker.dataset.eventIndex));
        return;
      }
      const rect = timelineTrack.getBoundingClientRect();
      const fraction = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
      seek(Math.round(fraction * durationMs), true);
    };
    prevFrameBtn.onclick = () => seek(Math.max(0, currentTimeMs - 50), true);
    nextFrameBtn.onclick = () => seek(Math.min(durationMs, currentTimeMs + 50), true);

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
        updateClocks();
      }
    };

    // Copy CLI command
    copyCliBtn.onclick = async () => {
      const cmd = `framediff frame ${captureId} --at-ms ${currentTimeMs}`;
      try {
        await navigator.clipboard.writeText(cmd);
      } catch {
        copyCliBtn.textContent = "Copy failed";
        return;
      }
      copyCliBtn.textContent = "Copied!";
      setTimeout(() => {
        copyCliBtn.textContent = "Copy CLI Cmd";
      }, 2000);
    };

    container.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach(btn => {
      btn.onclick = () => showTab(btn.dataset.tab as typeof activeTab);
    });

    container.querySelectorAll<HTMLButtonElement>("[data-artifact-id]").forEach(btn => {
      btn.onclick = () => {
        const artifact = detail.artifacts.find(a => a.id === btn.dataset.artifactId);
        if (!artifact) return;
        activeArtifact = artifact.id === detail.video.artifact_id ? null : artifact;
        if (artifact.timestamp_ms != null) syncTimeModel(artifact.timestamp_ms);
        renderView();
        [...container.querySelectorAll<HTMLButtonElement>("[data-artifact-id]")]
          .find(button => button.dataset.artifactId === artifact.id)?.focus({ preventScroll: true });
      };
    });

    container.querySelectorAll<HTMLButtonElement>("[data-event-list-index]").forEach(btn => {
      btn.onclick = () => chooseEvent(Number(btn.dataset.eventListIndex));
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
            reviews = (await api.listReviews({ target_type: "capture", target_id: captureId })).reviews || [];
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
