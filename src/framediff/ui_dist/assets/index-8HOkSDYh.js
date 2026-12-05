(function(){const e=document.createElement("link").relList;if(e&&e.supports&&e.supports("modulepreload"))return;for(const r of document.querySelectorAll('link[rel="modulepreload"]'))o(r);new MutationObserver(r=>{for(const a of r)if(a.type==="childList")for(const p of a.addedNodes)p.tagName==="LINK"&&p.rel==="modulepreload"&&o(p)}).observe(document,{childList:!0,subtree:!0});function n(r){const a={};return r.integrity&&(a.integrity=r.integrity),r.referrerPolicy&&(a.referrerPolicy=r.referrerPolicy),r.crossOrigin==="use-credentials"?a.credentials="include":r.crossOrigin==="anonymous"?a.credentials="omit":a.credentials="same-origin",a}function o(r){if(r.ep)return;r.ep=!0;const a=n(r);fetch(r.href,a)}})();let we=null,xe=null;async function Le(){return xe||(xe=fetch("/api/v1/session").then(t=>{if(!t.ok)throw new Error(`Failed to bootstrap session: ${t.statusText}`);return t.json()}).then(t=>(we=t.csrf_token,{token:t.csrf_token,project:t.project})),xe)}class Oe extends Error{constructor(e,n){super(e),this.status=n}}async function X(t,e={}){const n=(e.method||"GET").toUpperCase(),o=new Headers(e.headers||{});["POST","PUT","DELETE","PATCH"].includes(n)&&(we||await Le(),we&&o.set("X-CSRF-Token",we),!o.has("Content-Type")&&e.body&&typeof e.body=="string"&&o.set("Content-Type","application/json"));const r=await fetch(t,{...e,headers:o});if(!r.ok){let a=`${r.status} ${r.statusText}`;try{const p=await r.json();p.detail?a=p.detail.message||p.detail:p.error&&(a=p.error)}catch{}throw new Oe(a,r.status)}return r.json()}const N={getMediaUrl(t){return`/api/v1/media/${encodeURIComponent(t)}`},async listCaptures(t={}){const e=new URLSearchParams;return t.scenario&&e.set("scenario",t.scenario),t.query&&e.set("query",t.query),t.sort_by&&e.set("sort_by",t.sort_by),t.sort_desc!==void 0&&e.set("sort_desc",String(t.sort_desc)),t.limit!==void 0&&e.set("limit",String(t.limit)),t.offset!==void 0&&e.set("offset",String(t.offset)),X(`/api/v1/captures?${e.toString()}`)},async getCapture(t){return(await X(`/api/v1/captures/${encodeURIComponent(t)}`)).data},async deriveFrame(t,e,n=!1){return X("/api/v1/derivations/frame",{method:"POST",body:JSON.stringify({capture_id:t,at_ms:e,run_async:n})})},async deriveCrop(t,e,n=!1){return X("/api/v1/derivations/crop",{method:"POST",body:JSON.stringify({frame_ref:t,rect:e,run_async:n})})},async deriveClip(t,e,n,o=!1){return X("/api/v1/derivations/clip",{method:"POST",body:JSON.stringify({capture_id:t,from_ms:e,to_ms:n,run_async:o})})},async deriveAudio(t,e,n){return X("/api/v1/derivations/audio",{method:"POST",body:JSON.stringify({capture_id:t,from_ms:e,to_ms:n})})},async deriveCompare(t){return X("/api/v1/derivations/compare",{method:"POST",body:JSON.stringify(t)})},async getJob(t){return X(`/api/v1/jobs/${encodeURIComponent(t)}`)},async listOperations(t={}){const e=new URLSearchParams;return t.capture_id&&e.set("capture_id",t.capture_id),t.limit&&e.set("limit",String(t.limit)),t.offset&&e.set("offset",String(t.offset)),X(`/api/v1/operations?${e.toString()}`)},async listReviews(t={}){const e=new URLSearchParams;return t.target_type&&e.set("target_type",t.target_type),t.target_id&&e.set("target_id",t.target_id),X(`/api/v1/reviews?${e.toString()}`)},async saveReview(t){return X("/api/v1/reviews",{method:"POST",body:JSON.stringify(t)})},async inspect(t){const e=new URLSearchParams;return t.capture_id&&e.set("capture_id",t.capture_id),t.object_name&&e.set("object_name",t.object_name),t.scope&&e.set("scope",t.scope),X(`/api/v1/inspect?${e.toString()}`)}};async function Ue(){return(await X("/api/v1/replay")).data}function Je(t){return X("/api/v1/replay/capture",{method:"POST",body:JSON.stringify({view:t})})}function Xe(t){let e=[],n=0,o=0;const r=15;let a="",p="",$="created_at",S=!0,x=null;t.innerHTML=`
    <div class="container">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 12px;">
        <div>
          <h1 style="font-size: 20px; font-weight: 700; margin-bottom: 4px;">Capture Bundles</h1>
          <p style="color: var(--text-muted); font-size: 13px;">Historical game session evidence, media, and derivations.</p>
        </div>
        <div style="display: flex; gap: 10px; align-items: center;">
          <button id="refresh-btn" class="btn" title="Scan disk for newly completed captures">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
            Refresh
          </button>
        </div>
      </div>

      <!-- Filters & Search Toolbar -->
      <div class="card" style="margin-bottom: 20px; padding: 12px;">
        <div style="display: flex; gap: 12px; align-items: center; flex-wrap: wrap;">
          <input type="text" id="search-input" placeholder="Search capture ID, scenario, build..." style="flex: 1 1 240px;" />
          <select id="scenario-filter" style="flex: 0 1 180px;">
            <option value="">All Scenarios</option>
          </select>
          <select id="sort-filter" style="flex: 0 1 160px;">
            <option value="created_at:desc">Newest First</option>
            <option value="created_at:asc">Oldest First</option>
            <option value="duration_ms:desc">Longest Duration</option>
          </select>
        </div>
      </div>

      <!-- Captures List Container -->
      <div id="captures-content">
        <div style="text-align: center; padding: 40px; color: var(--text-muted);">Loading captures...</div>
      </div>

      <!-- Pagination -->
      <div id="pagination-controls" style="display: flex; justify-content: space-between; align-items: center; margin-top: 16px;"></div>
    </div>
  `;const l=t.querySelector("#refresh-btn"),y=t.querySelector("#search-input"),f=t.querySelector("#scenario-filter"),h=t.querySelector("#sort-filter"),j=t.querySelector("#captures-content"),L=t.querySelector("#pagination-controls");async function T(){try{const v=await N.listCaptures({scenario:p||void 0,query:a.trim()||void 0,sort_by:$,sort_desc:S,limit:r,offset:o*r});if(e=v.captures,n=v.total,f.options.length<=1){const w=new Set;e.forEach(b=>{b.scenario&&w.add(b.scenario)}),w.forEach(b=>{const s=document.createElement("option");s.value=b,s.textContent=b,f.appendChild(s)})}z()}catch(v){j.innerHTML=`
        <div class="notice-box" style="background: var(--danger-bg); color: var(--danger); border-color: var(--danger);">
          Error loading captures: ${v.message}
        </div>
      `}}function z(){var b,s;if(e.length===0){j.innerHTML=`
        <div class="card" style="text-align: center; padding: 48px 20px;">
          <div style="margin-bottom: 12px; color: var(--text-muted);">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>
          </div>
          <h3 style="font-size: 16px; font-weight: 600; margin-bottom: 6px;">No Capture Bundles Found</h3>
          <p style="color: var(--text-muted); font-size: 13px; max-width: 480px; margin: 0 auto 20px;">
            Run a scenario via adapter or ingest a video recording using the framediff CLI:
          </p>
          <div style="display: inline-flex; flex-direction: column; gap: 8px; text-align: left;">
            <code class="code-pill" style="font-size: 12px; padding: 6px 12px;">framediff capture &lt;scenario_name&gt;</code>
            <code class="code-pill" style="font-size: 12px; padding: 6px 12px;">framediff ingest &lt;path/to/video.mp4&gt; --scenario &lt;name&gt;</code>
          </div>
        </div>
      `,L.innerHTML="";return}let v=e.map(u=>{const k=u.duration_ms?`${(u.duration_ms/1e3).toFixed(1)}s`:"unknown dur",R=u.resolution?`${u.resolution[0]}x${u.resolution[1]}`:"unknown res",d=u.status==="completed"?'<span class="badge badge-success">Completed</span>':'<span class="badge badge-warning">Incomplete</span>';return`
          <tr>
            <td>
              <a href="#/captures/${encodeURIComponent(u.capture_id)}" style="font-weight: 600; text-decoration: none; color: var(--primary); font-family: var(--font-mono);">
                ${u.capture_id}
              </a>
            </td>
            <td>
              <span class="badge badge-neutral" style="font-weight: 600;">${u.scenario||"unspecified"}</span>
            </td>
            <td style="color: var(--text-muted); font-size: 12px;">
              ${new Date(u.created_at).toLocaleString()}
            </td>
            <td>
              <span class="badge badge-neutral">${R}</span>
              <span class="badge badge-neutral">${k}</span>
            </td>
            <td style="font-family: var(--font-mono); font-size: 12px; color: var(--text-muted);">
              ${u.build||"unknown"}
            </td>
            <td>
              ${d}
            </td>
            <td style="font-size: 12px; color: var(--text-muted);">
              <span>${u.events_count} events</span> &middot;
              <span>${u.derived_count} derived</span>
            </td>
            <td style="text-align: right; white-space: nowrap;">
              <a href="#/captures/${encodeURIComponent(u.capture_id)}" class="btn btn-sm btn-primary">Inspect</a>
              <a href="#/compare?before=${encodeURIComponent(u.capture_id)}" class="btn btn-sm">Compare</a>
            </td>
          </tr>
        `}).join("");j.innerHTML=`
      <div class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Capture ID</th>
              <th>Scenario</th>
              <th>Date</th>
              <th>Format</th>
              <th>Build</th>
              <th>Status</th>
              <th>Evidence</th>
              <th style="text-align: right;">Action</th>
            </tr>
          </thead>
          <tbody>
            ${v}
          </tbody>
        </table>
      </div>
    `;const w=Math.ceil(n/r)||1;L.innerHTML=`
      <div style="font-size: 12px; color: var(--text-muted);">
        Showing ${o*r+1}–${Math.min((o+1)*r,n)} of ${n} captures
      </div>
      <div style="display: flex; gap: 8px;">
        <button id="prev-page" class="btn btn-sm" ${o===0?"disabled":""}>Previous</button>
        <span style="font-size: 12px; display: flex; align-items: center; color: var(--text-muted);">
          Page ${o+1} of ${w}
        </span>
        <button id="next-page" class="btn btn-sm" ${o+1>=w?"disabled":""}>Next</button>
      </div>
    `,(b=t.querySelector("#prev-page"))==null||b.addEventListener("click",()=>{o>0&&(o--,T())}),(s=t.querySelector("#next-page"))==null||s.addEventListener("click",()=>{(o+1)*r<n&&(o++,T())})}l.addEventListener("click",()=>{T()}),y.addEventListener("input",()=>{a=y.value,o=0,T()}),f.addEventListener("change",()=>{p=f.value,o=0,T()}),h.addEventListener("change",()=>{const[v,w]=h.value.split(":");$=v,S=w==="desc",o=0,T()}),T(),x=window.setInterval(()=>{T()},5e3);const c=new MutationObserver(()=>{!document.contains(t)&&x!==null&&(clearInterval(x),c.disconnect())});c.observe(document.body,{childList:!0,subtree:!0})}async function Ye(t,e,n){var w,b;t.innerHTML=`
    <div class="container">
      <div style="text-align: center; padding: 60px; color: var(--text-muted);">
        Loading capture evidence bundle ${e}...
      </div>
    </div>
  `;let o,r=[];try{o=await N.getCapture(e),r=(await N.listReviews({target_id:e})).reviews||[]}catch(s){t.innerHTML=`
      <div class="container">
        <div style="margin-bottom: 16px;"><a href="#/captures" class="btn btn-sm">&larr; Back to Captures</a></div>
        <div class="notice-box" style="background: var(--danger-bg); color: var(--danger); border-color: var(--danger);">
          Failed to load capture '${e}': ${s.message}
        </div>
      </div>
    `;return}const a=o.manifest,p=((w=o.video.probe)==null?void 0:w.duration_ms)||(a.resolution,0),$=o.frames_index||[],S=!!((b=o.video.probe)!=null&&b.has_audio);let x="evidence",l=null,y=null,f=0,h=null,j=null;const L=n.get("t");L&&(f=parseInt(L,10)||0);const T=n.get("event");if(T&&o.events){const s=o.events.find(u=>u.event===T);s&&(y=s,f=s.video_seek_ms??f)}const z=n.get("artifact");if(z&&o.artifacts){const s=o.artifacts.find(u=>u.id===z);s&&(l=s,s.timestamp_ms!=null&&(f=s.timestamp_ms))}function c(s){if(f=s,$.length>0){let u,k=1/0;for(const R of $){const d=R.encoded_pts_ms;if(d==null)continue;const m=Math.abs(d-s);m<k&&(k=m,u=R)}h=(u==null?void 0:u.sim_tick)??null,j=(u==null?void 0:u.sim_time_ms)??null}}c(f);function v(){var Te;const s=(Te=l==null?void 0:l.transform_params)==null?void 0:Te.frame;t.innerHTML=`
      <div class="container">
        <!-- Top Metadata Header -->
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 16px; flex-wrap: wrap; gap: 12px;">
          <div>
            <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 4px;">
              <a href="#/captures" class="btn btn-sm" style="color: var(--text-muted);">&larr; Captures</a>
              <h1 style="font-size: 18px; font-weight: 700; font-family: var(--font-mono);">${e}</h1>
              <span class="badge badge-neutral" style="font-weight: 600;">${a.scenario||"default"}</span>
              ${r.length>0?`<span class="badge badge-${r[0].decision==="accepted"?"success":r[0].decision==="needs_work"?"warning":"neutral"}">
                      ${r[0].decision.toUpperCase()}
                    </span>`:'<span class="badge badge-neutral">UNREVIEWED</span>'}
            </div>
            <div style="color: var(--text-muted); font-size: 12px; display: flex; gap: 12px; flex-wrap: wrap;">
              <span><strong>Build:</strong> ${a.build||"unknown"}</span>
              <span><strong>Seed:</strong> ${a.seed??"none"}</span>
              <span><strong>Resolution:</strong> ${a.resolution?`${a.resolution[0]}x${a.resolution[1]}`:"unknown"}</span>
              <span><strong>Created:</strong> ${new Date(a.created_at).toLocaleString()}</span>
            </div>
          </div>
          <div style="display: flex; gap: 8px;">
            <button id="copy-cli-btn" class="btn btn-sm" title="Copy equivalent CLI frame extraction command">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
              Copy CLI Cmd
            </button>
            <a href="#/compare?before=${encodeURIComponent(e)}" class="btn btn-sm btn-primary">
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
                  ${S?`
                    <label style="font-size: 12px; color: var(--text-muted); display: flex; align-items: center; gap: 4px;">
                      <span>Vol</span>
                      <input type="range" id="volume-slider" min="0" max="1" step="0.1" value="1" style="width: 70px;" />
                    </label>
                  `:'<span class="badge badge-neutral" title="Recording contains no audio stream">No Audio</span>'}
                  <button id="fit-zoom-btn" class="btn btn-sm" title="Toggle 100% Zoom / Fit">Fit / Zoom</button>
                  <button id="view-video-btn" class="btn btn-sm" ${l?"":'style="display:none"'}>View Video</button>
                </div>
              </div>
            </div>

            <!-- Event Timeline -->
            <div class="timeline-track-wrap">
              <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--text-muted);">
                <span>0 ms</span>
                <span style="font-weight: 600;">Event Timeline (${o.events.length} events)</span>
                <span>${p} ms</span>
              </div>
              <div class="timeline-track" id="timeline-track">
                <div class="timeline-playhead" id="timeline-playhead" style="left: 0%;"></div>
                ${o.events.map((g,A)=>{if(g.video_seek_ms==null||p<=0)return"";const E=Math.min(100,Math.max(0,g.video_seek_ms/p*100));return`
                      <div class="timeline-marker ${y===g?"active":""}"
                           data-event-index="${A}"
                           style="left: ${E}%;"
                           title="${g.event} @ ${g.timestamp_ms}ms (tick ${g.sim_tick??"N/A"})">
                      </div>
                    `}).join("")}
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
                    Extract Frame @ ${f}ms
                  </button>
                  <button id="next-frame-btn" class="btn btn-sm" title="Seek ahead 50 ms">
                    50 ms &rarr;
                  </button>
                </div>
                <div style="display: flex; gap: 8px;">
                  <button id="open-crop-modal-btn" class="btn btn-sm" ${!l||l.kind!=="image"?"disabled":""}>
                    Crop Selection...
                  </button>
                  <button id="open-clip-modal-btn" class="btn btn-sm">
                    Clip Interval...
                  </button>
                  <button id="open-audio-modal-btn" class="btn btn-sm" ${S?"":"disabled"}>
                    Audio Interval...
                  </button>
                </div>
              </div>

              <!-- Timing Uncertainty & Synchronization Details -->
              <div style="display: flex; gap: 12px; font-size: 11px; background: var(--bg-surface-alt); padding: 8px 12px; border-radius: var(--radius-sm); border: 1px solid var(--border-color); flex-wrap: wrap;">
                <div>
                  <span style="color: var(--text-muted);">Seek Time:</span>
                  <span style="font-family: var(--font-mono); font-weight: 600;">${f} ms</span>
                  <span style="color: var(--text-subtle);">(approx HTML video seek)</span>
                </div>
                <div>
                  <span style="color: var(--text-muted);">Decoded frame</span>
                  <span style="font-family: var(--font-mono); font-weight: 600;">${s?`${Number(s.actual_ms.toFixed(3))} ms · frame ${s.identity.ordinal} · PTS ${s.identity.pts}`:"Select an extracted frame"}</span>
                </div>
                <div>
                  <span style="color: var(--text-muted);">Sim Clock:</span>
                  <span style="font-family: var(--font-mono); font-weight: 600;">${h!==null?`Tick ${h} (${j}ms)`:"N/A"}</span>
                </div>
              </div>
            </div>

            <!-- Interactive Crop Form (visible when image artifact is active) -->
            <div id="crop-toolbar" class="card" style="padding: 12px; ${l&&l.kind==="image"?"display:block;":"display:none;"}">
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
                <button class="tab-btn ${x==="evidence"?"active":""}" data-tab="evidence">Evidence</button>
                <button class="tab-btn ${x==="events"?"active":""}" data-tab="events">Events</button>
                <button class="tab-btn ${x==="runtime"?"active":""}" data-tab="runtime">Runtime</button>
                <button class="tab-btn ${x==="reviews"?"active":""}" data-tab="reviews">Reviews (${r.length})</button>
              </div>

              <!-- TAB: Evidence / Artifacts -->
              <div id="tab-evidence" style="${x==="evidence"?"display:block;":"display:none;"}">
                <div style="margin-bottom: 12px; font-size: 12px; color: var(--text-muted);">
                  ${o.artifacts.length} derived and source artifacts linked to this capture.
                </div>
                <div style="display: flex; flex-direction: column; gap: 8px; max-height: 480px; overflow-y: auto;">
                  ${o.artifacts.map(g=>{const A=l&&l.id===g.id,E=g.kind==="video"?"badge-info":g.kind==="diff"?"badge-danger":"badge-neutral";return`
                        <div class="card" style="padding: 8px 10px; cursor: pointer; border-color: ${A?"var(--primary)":"var(--border-color)"}; background: ${A?"var(--bg-surface-alt)":"var(--bg-surface)"};" data-artifact-id="${g.id}">
                          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                            <span class="badge ${E}">${g.kind.toUpperCase()}</span>
                            <span style="font-size: 11px; font-family: var(--font-mono); color: var(--text-muted);">${g.legacy?"Legacy evidence":g.timestamp_ms!=null?`${g.timestamp_ms} ms`:""}</span>
                          </div>
                          <div style="font-family: var(--font-mono); font-size: 12px; font-weight: 600; color: var(--primary); margin-bottom: 2px; word-break: break-all;">
                            ${g.id}
                          </div>
                          <div style="font-size: 11px; color: var(--text-muted); display: flex; gap: 8px;">
                            ${g.width&&g.height?`<span>${g.width}x${g.height}</span>`:""}
                            ${g.source_artifact_id?`<span>Parent: ${g.source_artifact_id}</span>`:""}
                            ${g.crop_rect?`<span>Crop: [${g.crop_rect.join(",")}]</span>`:""}
                          </div>
                        </div>
                      `}).join("")}
                </div>
              </div>

              <!-- TAB: Gameplay Events -->
              <div id="tab-events" style="${x==="events"?"display:block;":"display:none;"}">
                <div style="margin-bottom: 12px; font-size: 12px; color: var(--text-muted);">
                  Select a mapped event to seek the video. Use the seek controls for events without a video clock.
                </div>
                <div style="display: flex; flex-direction: column; gap: 6px; max-height: 480px; overflow-y: auto;">
                  ${o.events.map((g,A)=>{const E=y===g,U=o.events.filter(G=>G.event===g.event),D=g.occurrence??U.indexOf(g);return`
                        <div class="card" style="padding: 8px 10px; cursor: pointer; border-color: ${E?"var(--accent)":"var(--border-color)"}; background: ${E?"var(--bg-surface-alt)":"var(--bg-surface)"};" data-event-list-index="${A}">
                          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                            <span style="font-weight: 600; font-size: 12px; color: var(--text-main);">${g.event}</span>
                            <span class="badge badge-neutral">${g.timestamp_ms}ms</span>
                          </div>
                          <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--text-muted);">
                            <span>Occurrence ${D} · ${g.video_seek_ms==null?"No video mapping":`Seek ${g.video_seek_ms} ms`}</span>
                            <span>Sim Tick: ${g.sim_tick??"N/A"}</span>
                          </div>
                          ${g.data&&Object.keys(g.data).length>0?`<pre class="code-block" style="margin-top: 6px; padding: 6px; font-size: 11px;">${JSON.stringify(g.data,null,2)}</pre>`:""}
                        </div>
                      `}).join("")}
                </div>
              </div>

              <!-- TAB: Recorded Runtime Snapshot -->
              <div id="tab-runtime" style="${x==="runtime"?"display:block;":"display:none;"}">
                <!-- Provenance & Scope Alert -->
                <div class="notice-box info" style="margin-bottom: 10px; font-size: 12px;">
                  ${o.runtime_snapshot_timestamped?`<strong>Recorded Runtime Snapshot (${o.runtime.timestamp_ms??0}ms, tick ${o.runtime.sim_tick??0}):</strong> Historical snapshot does not silently interpolate state across frames.`:"<strong>Capture-Level Snapshot:</strong> No specific timestamp recorded; represents overall scenario initial state. Does not update with frame selection."}
                </div>

                <div style="margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center;">
                  <span style="font-weight: 600; font-size: 12px;">Recorded Runtime Objects</span>
                  <span class="badge badge-info">recorded_runtime</span>
                </div>

                <div style="display: flex; flex-direction: column; gap: 8px; max-height: 440px; overflow-y: auto;">
                  ${o.runtime.objects?Object.entries(o.runtime.objects).map(([g,A])=>`
                            <div class="card" style="padding: 8px 10px;">
                              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                                <span style="font-weight: 600; font-family: var(--font-mono); color: var(--primary); font-size: 12px;">${g}</span>
                                <span class="badge badge-neutral">${A.provenance||"recorded"}</span>
                              </div>
                              <pre class="code-block" style="padding: 6px; font-size: 11px; max-height: 180px;">${JSON.stringify(A,null,2)}</pre>
                            </div>
                          `).join(""):'<div style="color: var(--text-muted); font-size: 12px;">No recorded objects in runtime.json</div>'}
                </div>
              </div>

              <!-- TAB: Reviews -->
              <div id="tab-reviews" style="${x==="reviews"?"display:block;":"display:none;"}">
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
                  ${r.length===0?'<div style="color: var(--text-muted); font-size: 12px;">No reviews recorded yet for this capture.</div>':r.map(g=>`
                            <div class="card" style="padding: 10px;">
                              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                                <span class="badge badge-${g.decision==="accepted"?"success":g.decision==="needs_work"?"danger":"neutral"}">
                                  ${g.decision.toUpperCase()}
                                </span>
                                <span style="font-size: 11px; color: var(--text-muted);">${new Date(g.updated_at).toLocaleString()}</span>
                              </div>
                              <div style="font-size: 12px; font-weight: 600; margin-bottom: 4px;">By: ${g.reviewer}</div>
                              ${g.observations?`<div style="font-size: 12px; margin-bottom: 4px;"><strong>Obs:</strong> ${g.observations}</div>`:""}
                              ${g.hypotheses?`<div style="font-size: 12px; margin-bottom: 4px;"><strong>Hyp:</strong> ${g.hypotheses}</div>`:""}
                              ${g.limitations?`<div style="font-size: 12px; margin-bottom: 4px; color: var(--text-muted);"><strong>Lim:</strong> ${g.limitations}</div>`:""}

                              ${g.revisions&&g.revisions.length>1?`
                                <details style="margin-top: 6px; font-size: 11px; color: var(--text-muted);">
                                  <summary style="cursor: pointer;">${g.revisions.length} revision(s) in history</summary>
                                  <div style="padding-top: 4px; display: flex; flex-direction: column; gap: 4px;">
                                    ${g.revisions.map((A,E)=>`<div>#${E+1} (${A.decision}) by ${A.reviewer} @ ${new Date(A.timestamp).toLocaleTimeString()}: ${A.observations||"no notes"}</div>`).join("")}
                                  </div>
                                </details>
                              `:""}
                            </div>
                          `).join("")}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;const u=t.querySelector("#media-viewport-container"),k=t.querySelector("#play-pause-btn"),R=t.querySelector("#time-display"),d=t.querySelector("#playback-rate"),m=t.querySelector("#volume-slider"),_=t.querySelector("#fit-zoom-btn"),C=t.querySelector("#view-video-btn"),q=t.querySelector("#timeline-track"),P=t.querySelector("#timeline-playhead"),O=t.querySelector("#prev-frame-btn"),M=t.querySelector("#extract-frame-btn"),H=t.querySelector("#next-frame-btn"),W=t.querySelector("#copy-cli-btn"),K=t.querySelector("#crop-toolbar"),te=t.querySelector("#crop-x"),Y=t.querySelector("#crop-y"),ae=t.querySelector("#crop-w"),se=t.querySelector("#crop-h"),fe=t.querySelector("#apply-crop-btn"),Ae=t.querySelector("#crop-ancestry");let be=!l||l.kind==="video",ye=!1;function Re(){if(be){K.style.display="none",C.style.display="none",u.innerHTML=`
          <video id="main-video" playsinline preload="auto" style="width: 100%; height: 100%; ${ye?"object-fit: none;":"object-fit: contain;"}">
            <source src="${N.getMediaUrl(`${e}_video`)}" type="video/mp4" />
          </video>
        `;const g=u.querySelector("#main-video");g.currentTime=f/1e3,g.addEventListener("timeupdate",()=>{const A=Math.round(g.currentTime*1e3);f=A,c(A);const E=g.duration||p/1e3||1,U=Math.min(100,Math.max(0,g.currentTime/E*100));P.style.left=`${U}%`;const D=Math.floor(g.currentTime/60),G=Math.floor(g.currentTime%60),me=Math.floor(E/60),ge=Math.floor(E%60);R.textContent=`${D}:${G.toString().padStart(2,"0")} / ${me}:${ge.toString().padStart(2,"0")}`,M.textContent=`Extract Frame @ ${A}ms`}),g.addEventListener("play",()=>{k.textContent="Pause"}),g.addEventListener("pause",()=>{k.textContent="Play"}),k.onclick=()=>{g.paused?g.play():g.pause()},d.onchange=()=>{g.playbackRate=parseFloat(d.value)},m&&(m.oninput=()=>{g.volume=parseFloat(m.value)})}else l&&l.kind==="image"&&(C.style.display="inline-flex",K.style.display="block",l.source_artifact_id?Ae.textContent=`Parent: ${l.source_artifact_id}`:Ae.textContent="Root Frame",u.innerHTML=`
          <div style="position: relative; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;">
            <img id="active-image" src="${N.getMediaUrl(l.id)}" style="max-width: 100%; max-height: 100%; ${ye?"object-fit: none;":"object-fit: contain;"} user-select: none;" />
            <canvas id="crop-canvas" class="crop-overlay-canvas"></canvas>
          </div>
        `,We())}Re(),_.onclick=()=>{ye=!ye,Re()},C.onclick=()=>{be=!0,l=null,Re()};function We(){const g=u.querySelector("#active-image"),A=u.querySelector("#crop-canvas");if(!g||!A)return;const E=A.getContext("2d");if(!E)return;function U(){A.width=A.clientWidth,A.height=A.clientHeight,he()}window.addEventListener("resize",U),g.onload=U,U();let D=!1,G=0,me=0,ge=0,Me=0;function ze(){const Q=A.width,ne=A.height,J=g.naturalWidth||1440,oe=g.naturalHeight||900,Z=Math.min(Q/J,ne/oe),re=J*Z,le=oe*Z,de=(Q-re)/2,ce=(ne-le)/2;return{nW:J,nH:oe,scale:Z,offsetX:de,offsetY:ce,rW:re,rH:le}}function he(){E.clearRect(0,0,A.width,A.height);const Q=parseInt(te.value,10)||0,ne=parseInt(Y.value,10)||0,J=parseInt(ae.value,10)||0,oe=parseInt(se.value,10)||0,Z=ze(),re=Z.offsetX+Q*Z.scale,le=Z.offsetY+ne*Z.scale,de=J*Z.scale,ce=oe*Z.scale;E.fillStyle="rgba(0, 0, 0, 0.4)",E.fillRect(0,0,A.width,A.height),E.clearRect(re,le,de,ce),E.strokeStyle="#38bdf8",E.lineWidth=2,E.strokeRect(re,le,de,ce)}A.onmousedown=Q=>{const ne=A.getBoundingClientRect();G=Q.clientX-ne.left,me=Q.clientY-ne.top,D=!0},A.onmousemove=Q=>{if(!D)return;const ne=A.getBoundingClientRect();ge=Q.clientX-ne.left,Me=Q.clientY-ne.top;const J=ze(),oe=Math.min(G,ge),Z=Math.min(me,Me),re=Math.abs(ge-G),le=Math.abs(Me-me),de=Math.max(0,Math.round((oe-J.offsetX)/J.scale)),ce=Math.max(0,Math.round((Z-J.offsetY)/J.scale)),Ee=Math.min(J.nW-de,Math.round(re/J.scale)),qe=Math.min(J.nH-ce,Math.round(le/J.scale));Ee>0&&qe>0&&(te.value=String(de),Y.value=String(ce),ae.value=String(Ee),se.value=String(qe),he())},A.onmouseup=()=>{D=!1,he()},[te,Y,ae,se].forEach(Q=>{Q.oninput=he}),he()}fe.onclick=async()=>{if(!l)return;const g=parseInt(te.value,10),A=parseInt(Y.value,10),E=parseInt(ae.value,10),U=parseInt(se.value,10);fe.disabled=!0,fe.textContent="Cropping...";try{const D=await N.deriveCrop(l.id,[g,A,E,U]);D.artifact&&(o.artifacts.push(D.artifact),l=D.artifact,v())}catch(D){alert(`Failed to create crop: ${D.message}`)}finally{fe.disabled=!1,fe.textContent="Create Crop"}},q.onclick=g=>{const A=q.getBoundingClientRect(),E=g.clientX-A.left,U=Math.max(0,Math.min(1,E/A.width)),D=Math.round(U*p);f=D,c(D);const G=u.querySelector("#main-video");G&&(G.currentTime=D/1e3),P.style.left=`${U*100}%`,M.textContent=`Extract Frame @ ${D}ms`},q.querySelectorAll(".timeline-marker").forEach(g=>{g.addEventListener("click",A=>{A.stopPropagation();const E=parseInt(g.dataset.eventIndex||"0",10),U=o.events[E];if(U){if(y=U,U.video_seek_ms!=null){c(U.video_seek_ms);const D=u.querySelector("#main-video");D&&(D.currentTime=Math.max(0,U.video_seek_ms)/1e3)}x="events",v()}})}),O.onclick=()=>{f=Math.max(0,f-50),c(f);const A=u.querySelector("#main-video");A&&(A.currentTime=f/1e3),M.textContent=`Extract Frame @ ${f}ms`},H.onclick=()=>{f=Math.min(p,f+50),c(f);const A=u.querySelector("#main-video");A&&(A.currentTime=f/1e3),M.textContent=`Extract Frame @ ${f}ms`},M.onclick=async()=>{M.disabled=!0,M.textContent="Extracting...";try{const g=await N.deriveFrame(e,f);g.artifact&&(o.artifacts.some(A=>A.id===g.artifact.id)||o.artifacts.push(g.artifact),l=g.artifact,be=!1,v())}catch(g){alert(`Failed to extract frame: ${g.message}`)}finally{M.disabled=!1}},W.onclick=()=>{const g=`framediff frame ${e} --at-ms ${f}`;navigator.clipboard.writeText(g),W.textContent="Copied!",setTimeout(()=>{W.textContent="Copy CLI Cmd"},2e3)},t.querySelectorAll(".tab-btn").forEach(g=>{g.addEventListener("click",()=>{const A=g.dataset.tab;A&&(x=A,v())})}),t.querySelectorAll("[data-artifact-id]").forEach(g=>{g.addEventListener("click",()=>{const A=g.dataset.artifactId,E=o.artifacts.find(U=>U.id===A);E&&(l=E,be=E.kind==="video",E.timestamp_ms!=null&&(f=E.timestamp_ms,c(E.timestamp_ms)),v())})}),t.querySelectorAll("[data-event-list-index]").forEach(g=>{g.addEventListener("click",()=>{const A=parseInt(g.dataset.eventListIndex||"0",10),E=o.events[A];if(E){if(y=E,E.video_seek_ms!=null){c(E.video_seek_ms);const U=u.querySelector("#main-video");U&&(U.currentTime=Math.max(0,E.video_seek_ms)/1e3)}v()}})});const pe=t.querySelector("#save-review-btn");pe&&(pe.onclick=async()=>{const g=t.querySelector("#review-author").value||"reviewer",A=t.querySelector("#review-decision").value,E=t.querySelector("#review-obs").value,U=t.querySelector("#review-hyp").value,D=t.querySelector("#review-lim").value;pe.disabled=!0,pe.textContent="Saving...";try{(await N.saveReview({target_type:"capture",target_id:e,reviewer:g,decision:A,observations:E,hypotheses:U,limitations:D})).ok&&(r=(await N.listReviews({target_id:e})).reviews||[],x="reviews",v())}catch(G){alert(`Failed to save review: ${G.message}`)}finally{pe.disabled=!1,pe.textContent="Save Review Record"}})}v()}async function Ge(t,e){var v,w,b;t.innerHTML=`
    <div class="container">
      <div style="text-align: center; padding: 60px; color: var(--text-muted);">
        Loading comparison tool...
      </div>
    </div>
  `;let n=[];try{n=(await N.listCaptures({limit:100})).captures}catch(s){t.innerHTML=`<div class="container"><div class="notice-box danger">Failed to list captures: ${s.message}</div></div>`;return}let o=e.get("before")||((v=n[0])==null?void 0:v.capture_id)||"",r=e.get("after")||((w=n[1])==null?void 0:w.capture_id)||((b=n[0])==null?void 0:b.capture_id)||"",a=e.has("event")?"event":"manual",p=e.get("event")||"fountain_observed",$=0,S,x=0,l,y=36,f=!1,h=[],j=null,L=[];async function T(){if(!o||!r)return;const s=`${o}:${r}`;try{L=(await N.listReviews({target_id:s})).reviews||[]}catch{}}async function z(){if(!(!o||!r)){f=!0,c();try{const s={before_capture_id:o,after_capture_id:r,generate_clip:!0,generate_diff:!0};a==="event"?(s.event_name=p,s.before_occurrence=$,s.after_occurrence=S??$):a==="sim_tick"?s.sim_tick=y:(s.before_ms=x,s.after_ms=l??x);const u=await N.deriveCompare(s);h=u.artifacts||[],j=u.metadata||null,await T()}catch(s){alert(`Comparison error: ${s.message}`)}finally{f=!1,c()}}}function c(){const s=n.find(M=>M.capture_id===o),u=n.find(M=>M.capture_id===r),k=[];s&&u&&(s.scenario!==u.scenario&&k.push({severity:"warning",msg:`Scenario mismatch: '${s.scenario}' vs '${u.scenario}'`}),s.build!==u.build&&k.push({severity:"info",msg:`Different builds: '${s.build||"unknown"}' vs '${u.build||"unknown"}' (informative for before/after comparison)`}),s.resolution&&u.resolution&&(s.resolution[0]!==u.resolution[0]||s.resolution[1]!==u.resolution[1])&&k.push({severity:"warning",msg:`Resolution mismatch: ${s.resolution.join("x")} vs ${u.resolution.join("x")}`}),s.seed!==u.seed&&k.push({severity:"info",msg:`Different RNG seed: ${s.seed} vs ${u.seed}`}));const R=h.find(M=>M.id.includes("cmp_sbs")),d=h.find(M=>M.id.includes("cmp_diff")||M.kind==="diff"),m=h.find(M=>M.kind==="video"&&M.id.includes("cmp_clip"));t.innerHTML=`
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
                ${n.map(M=>`<option value="${M.capture_id}" ${M.capture_id===o?"selected":""}>
                        ${M.capture_id} (${M.scenario||"default"})
                      </option>`).join("")}
              </select>
            </div>
            <div style="flex: 1 1 240px;">
              <label style="font-size: 12px; font-weight: 600; display: block; margin-bottom: 4px;">After (Target) Capture</label>
              <select id="after-select" style="width: 100%;">
                ${n.map(M=>`<option value="${M.capture_id}" ${M.capture_id===r?"selected":""}>
                        ${M.capture_id} (${M.scenario||"default"})
                      </option>`).join("")}
              </select>
            </div>
            <div style="flex: 1 1 200px;">
              <label style="font-size: 12px; font-weight: 600; display: block; margin-bottom: 4px;">Alignment Mode</label>
              <select id="align-mode-select" style="width: 100%;">
                <option value="event" ${a==="event"?"selected":""}>By Gameplay Event</option>
                <option value="sim_tick" ${a==="sim_tick"?"selected":""}>By Simulation Tick</option>
                <option value="manual" ${a==="manual"?"selected":""}>By Manual Timestamp</option>
              </select>
            </div>
          </div>

          <!-- Alignment Parameters -->
          <div style="display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin-bottom: 16px; background: var(--bg-surface-alt); padding: 10px 14px; border-radius: var(--radius-md); border: 1px solid var(--border-color);">
            ${a==="event"?`
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Event Name:</span>
                <input type="text" id="event-name-input" value="${p}" style="width: 180px;" placeholder="e.g. fountain_observed" />
              </label>
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Before occurrence</span>
                <input type="number" id="event-occ-input" value="${$}" min="0" style="width: 70px;" />
              </label>
              <label style="font-size: 12px;">After occurrence
                <input type="number" id="after-occ-input" value="${S??""}" min="0" placeholder="Same as before" />
              </label>
            `:a==="sim_tick"?`
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Simulation Tick:</span>
                <input type="number" id="sim-tick-input" value="${y}" min="0" style="width: 90px;" />
              </label>
            `:`
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Before time (ms)</span>
                <input type="number" id="manual-ms-input" value="${x}" min="0" style="width: 100px;" />
              </label>
              <label style="font-size: 12px;">After time (ms)
                <input type="number" id="after-ms-input" value="${l??""}" min="0" placeholder="Same as before" />
              </label>
            `}
            <button id="run-compare-btn" class="btn btn-primary" ${f?"disabled":""} style="margin-left: auto;">
              ${f?"Generating Comparison...":"Generate Aligned Comparison"}
            </button>
          </div>

          <!-- Compatibility Caveats Banner -->
          ${k.length>0?`
            <div style="display: flex; flex-direction: column; gap: 6px;">
              ${k.map(M=>`
                <div class="notice-box ${M.severity}" style="margin-bottom: 0; padding: 6px 12px; font-size: 12px;">
                  <span>&bull;</span>
                  <span>${M.msg}</span>
                </div>
              `).join("")}
            </div>
          `:""}
        </div>

        <!-- Comparison Results Area -->
        ${j?`
          <div style="display: flex; flex-direction: column; gap: 20px;">
            <!-- Alignment Metadata Bar -->
            <div class="card" style="padding: 10px 16px; font-size: 12px; display: flex; gap: 20px; flex-wrap: wrap; background: var(--bg-surface-alt);">
              <div><strong>Alignment Basis:</strong> <code>${j.alignment_basis}</code></div>
              <div><strong>Before decoded frame</strong> <code>${j.before_timestamp_ms}ms</code></div>
              <div><strong>After decoded frame</strong> <code>${j.after_timestamp_ms}ms</code></div>
            </div>

            <!-- Side-by-Side and Pixel Difference -->
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: 20px;">
              <!-- Side-by-Side Still -->
              <div class="card" style="padding: 14px;">
                <div class="card-header">
                  <div class="card-title">Side-by-Side Aligned Still</div>
                  ${R?`<a href="${N.getMediaUrl(R.id)}" target="_blank" class="btn btn-sm">Full Size</a>`:""}
                </div>
                <div style="background: #000; border-radius: var(--radius-md); overflow: hidden; display: flex; align-items: center; justify-content: center; aspect-ratio: 16/9;">
                  ${R?`<img src="${N.getMediaUrl(R.id)}" style="max-width: 100%; max-height: 100%; object-fit: contain;" />`:'<div style="color: var(--text-muted);">No still generated</div>'}
                </div>
              </div>

              <!-- Diagnostic Pixel Difference -->
              <div class="card" style="padding: 14px;">
                <div class="card-header">
                  <div class="card-title">Diagnostic Pixel Difference</div>
                  ${d?`<a href="${N.getMediaUrl(d.id)}" target="_blank" class="btn btn-sm">Full Size</a>`:""}
                </div>
                <div style="background: #000; border-radius: var(--radius-md); overflow: hidden; display: flex; align-items: center; justify-content: center; aspect-ratio: 16/9;">
                  ${d?`<img src="${N.getMediaUrl(d.id)}" style="max-width: 100%; max-height: 100%; object-fit: contain;" />`:'<div style="color: var(--text-muted);">No difference generated</div>'}
                </div>
                <div style="margin-top: 8px; font-size: 11px; color: var(--text-muted);">
                  Differences measure visual change across frames, not quality scores. Red/highlighted pixels indicate color distance.
                </div>
              </div>
            </div>

            <!-- Synchronized Video Clip -->
            ${m?`
              <div class="card" style="padding: 14px;">
                <div class="card-header">
                  <div class="card-title">Synchronized Side-by-Side Playback Clip</div>
                  <span class="badge badge-info">${m.duration_ms?`${m.duration_ms}ms`:"video"}</span>
                </div>
                <div style="background: #000; border-radius: var(--radius-md); overflow: hidden; max-width: 900px; margin: 0 auto; aspect-ratio: 16/9;">
                  <video controls playsinline style="width: 100%; height: 100%; object-fit: contain;">
                    <source src="${N.getMediaUrl(m.id)}" type="video/mp4" />
                  </video>
                </div>
              </div>
            `:""}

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

              ${L.length>0?`
                <div style="margin-top: 16px; border-top: 1px solid var(--border-color); padding-top: 12px;">
                  <div style="font-weight: 600; font-size: 13px; margin-bottom: 8px;">Previous Comparison Reviews</div>
                  <div style="display: flex; flex-direction: column; gap: 8px;">
                    ${L.map(M=>`
                      <div class="card" style="padding: 10px; background: var(--bg-surface-alt);">
                        <div style="display: flex; justify-content: space-between;">
                          <span class="badge badge-${M.decision==="accepted"?"success":M.decision==="needs_work"?"danger":"neutral"}">
                            ${M.decision.toUpperCase()}
                          </span>
                          <span style="font-size: 11px; color: var(--text-muted);">${new Date(M.updated_at).toLocaleString()}</span>
                        </div>
                        <div style="font-size: 12px; font-weight: 600; margin: 4px 0;">By: ${M.reviewer}</div>
                        ${M.observations?`<div style="font-size: 12px;"><strong>Obs:</strong> ${M.observations}</div>`:""}
                        ${M.hypotheses?`<div style="font-size: 12px;"><strong>Hyp:</strong> ${M.hypotheses}</div>`:""}
                      </div>
                    `).join("")}
                  </div>
                </div>
              `:""}
            </div>
          </div>
        `:`
          <div class="card" style="text-align: center; padding: 48px 20px; color: var(--text-muted);">
            Select captures and click "Generate Aligned Comparison" to begin.
          </div>
        `}
      </div>
    `;const _=t.querySelector("#before-select"),C=t.querySelector("#after-select"),q=t.querySelector("#align-mode-select"),P=t.querySelector("#run-compare-btn");_.onchange=()=>{o=_.value,c()},C.onchange=()=>{r=C.value,c()},q.onchange=()=>{a=q.value,c()},P.onclick=()=>{if(a==="event"){p=t.querySelector("#event-name-input").value,$=parseInt(t.querySelector("#event-occ-input").value,10)||0;const M=t.querySelector("#after-occ-input").value;S=M===""?void 0:Number(M)}else if(a==="sim_tick")y=parseInt(t.querySelector("#sim-tick-input").value,10)||0;else{x=parseInt(t.querySelector("#manual-ms-input").value,10)||0;const M=t.querySelector("#after-ms-input").value;l=M===""?void 0:Number(M)}z()};const O=t.querySelector("#save-cmp-review-btn");O&&(O.onclick=async()=>{const M=t.querySelector("#cmp-reviewer").value||"reviewer",H=t.querySelector("#cmp-decision").value,W=t.querySelector("#cmp-obs").value,K=t.querySelector("#cmp-hyp").value,te=t.querySelector("#cmp-lim").value;O.disabled=!0,O.textContent="Saving...";try{await N.saveReview({target_type:"comparison",target_id:`${o}:${r}`,reviewer:M,decision:H,observations:W,hypotheses:K,limitations:te}),await T(),c()}catch(Y){alert(`Failed saving review: ${Y.message}`)}finally{O.disabled=!1}})}c()}const V=t=>t.replaceAll("_"," ");function B(t,e={}){const n=new URLSearchParams(t);for(const[o,r]of Object.entries(e))r===null||r===""?n.delete(o):n.set(o,r);return"#/map?"+n}function i(t,e="",n=""){const o=document.createElement(t);return e&&(o.textContent=e),n&&(o.className=n),o}function F(t,e,n=""){const o=document.createElementNS("http://www.w3.org/2000/svg",t);for(const[r,a]of Object.entries(e))o.setAttribute(r,String(a));return o.textContent=n,o}function I(t,e){const n=i("a",t);return n.href=e,n}function ve(t,e){const n=i("button",t,"btn btn-sm");return n.onclick=e,n}function ee(t,e,n,o){const r=i("label",t),a=i("select");a.setAttribute("aria-label",t);for(const[p,$]of e)a.add(new Option($,p));return a.value=n,a.onchange=()=>o(a.value),r.append(a),r}async function Be(t){const e=await t.json();if(!t.ok){const n=e.detail??e.error??t.statusText;if((n==null?void 0:n.code)==="reference_conflict"){const o=r=>r.length?r.join(", "):"none";throw Error(`Approved evidence changed. Expected ${o(n.expected)}. Current ${o(n.actual)}. Reload before reviewing again.`)}throw(n==null?void 0:n.code)==="branch_head_conflict"?Error(`Branch moved from ${n.expected_revision} to ${n.actual_revision}. Reload before reviewing again.`):(n==null?void 0:n.code)==="assignment_conflict"?Error("The evidence assignment changed. Reload before reviewing again."):Error(typeof n=="string"?n:JSON.stringify(n))}return e}async function ie(t){return Be(await fetch("/api/v1/history/"+t))}async function Se(t,e){const n=await Le();return Be(await fetch("/api/v1/history/"+t,{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":n.token},body:JSON.stringify(e)}))}function Ce(t,e,n,o=!1){const r=new URLSearchParams({project:t});return n!==void 0&&r.set("frame",String(n)),o&&r.set("crop","true"),"/api/v1/history/observations/"+encodeURIComponent(e.id)+"/media?"+r}function $e(t,e,n=(r=>(r=e.frame)==null?void 0:r.identity.ordinal)()??0,o=!1){const a=i("img");return a.alt=e.revision+" · frame "+n,a.src=Ce(t,e,n,o),a.loading="lazy",a}async function Ne(t,e){const n=window.location.hash,o=i("section","","replay-page");t.replaceChildren(o),o.append(i("h1","Game replay"));const r=i("p","Loading replay…");r.setAttribute("role","status"),o.append(r);try{const a=await Ue();if(!o.isConnected)return;r.textContent="",a.build&&r.before(i("p",`Recorded build ${a.build}`,"recorded-build"));const p=e.get("view")||a.start,$=Object.prototype.hasOwnProperty.call(a.views,p)?a.views[p]:void 0,S=i("div","","replay-layout"),x=i("aside","","replay-directory"),l=i("input");l.type="search",l.placeholder="Find a view",l.setAttribute("aria-label","Find a view");const y=i("ul"),f=Object.values(a.views).map(d=>{const m=i("li"),_=I(d.label,d.link);return d.key===p&&_.setAttribute("aria-current","page"),m.append(_),{row:m,text:`${d.label} ${d.key} ${d.screen} ${d.phase||""}`.toLowerCase()}});y.append(...f.map(({row:d})=>d)),l.oninput=()=>{const d=l.value.trim().toLowerCase();for(const{row:m,text:_}of f)m.hidden=!_.includes(d)};const h=i("details");h.append(i("summary","Full recordings"));for(const d of a.journeys)h.append(I(d.key.replaceAll("-"," "),d.link));x.append(l,y,h);const j=i("div","","replay-player");if(S.append(x,j),o.append(S),!$){r.textContent="Choose a recorded view from the list.";return}const L=i("div","","replay-stage"),[T,z]=$.size;L.style.aspectRatio=`${T} / ${z}`;const c=i("img");c.src=N.getMediaUrl($.poster),c.alt=$.label,L.append(c);const v=i("div","","replay-controls"),w=i("div","","replay-controls"),b=i("span");b.setAttribute("role","status");const s=ve("Recapture this view",async()=>{s.disabled=!0,b.textContent="Recording view…";try{const{job_id:d}=await Je($.key);for(;o.isConnected;){const{job:m}=await N.getJob(d);if(m.status==="failed")throw new Error(m.error);if(m.status==="succeeded"){b.replaceChildren(I("Open fresh capture",m.result.capture_link));break}await new Promise(_=>setTimeout(_,1e3))}}catch(d){b.textContent=String(d instanceof Error?d.message:d)}finally{s.disabled=!1}});w.append(I("Open source capture",$.capture_link),s,b),j.append(i("h2",$.label),L,v,w);let u;const k=d=>{if(u)return;const m=a.views[d.target];r.textContent=`Loading ${d.label}…`;const _=i("video");u=_,_.src=N.getMediaUrl(d.clip),_.playsInline=!0,_.controls=!0;const C=()=>{!o.isConnected||window.location.hash!==n||(n===m.link?Ne(t,new URLSearchParams({view:m.key})):window.location.hash=m.link)};_.onended=C,_.onplaying=()=>{r.textContent=`Playing ${d.label}…`};const q=I(`Continue to ${m.label}`,m.link);q.className="btn btn-sm",q.onclick=O=>{n!==m.link||O.metaKey||O.ctrlKey||O.shiftKey||O.altKey||(O.preventDefault(),C())};const P=()=>{r.textContent="Playback failed. You can still open the recorded destination."};_.onerror=P,L.replaceChildren(_),v.replaceChildren(q),_.focus({preventScroll:!0}),_.play().catch(O=>{O.name==="NotAllowedError"&&!_.error?r.textContent=`Press Play to watch ${d.label}.`:P()})};for(const d of $.actions){const m=a.views[d.target],_=()=>k(d),C=ve(d.label,_);if(C.title=`Open ${m.label}`,v.append(C),!d.rect)continue;const[q,P,O,M]=d.rect,H=ve("",_);H.className="replay-hotspot",H.tabIndex=-1,H.setAttribute("aria-label",d.label),H.title=d.label,Object.assign(H.style,{left:`${q/T*100}%`,top:`${P/z*100}%`,width:`${O/T*100}%`,height:`${M/z*100}%`}),L.append(H)}const R=e.get("input");if(R!==null){const d=$.actions.find(m=>m.input===R);d?k(d):r.textContent="This action is no longer recorded for this view."}}catch(a){r.textContent=String(a instanceof Error?a.message:a)}}function Ke(t){let e=[],n=null,o="",r="";t.innerHTML=`
    <div class="container">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 12px;">
        <div>
          <h1 style="font-size: 20px; font-weight: 700; margin-bottom: 4px;">Activity & Operation History</h1>
          <p style="color: var(--text-muted); font-size: 13px;">
            Auditable log of CLI and UI derivation, inspection, and comparison operations.
          </p>
        </div>
        <button id="refresh-ops-btn" class="btn">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
          Refresh Log
        </button>
      </div>

      <!-- Historical Provenance Notice -->
      <div class="notice-box info" style="margin-bottom: 16px; font-size: 12px;">
        <strong>Auditability Note:</strong> Older bundles or manual file additions retain immutable manifest metadata but lack service-layer operation logs. Interrupted operations from previous server runs are automatically reconciled.
      </div>

      <!-- Filters Toolbar -->
      <div class="card" style="margin-bottom: 16px; padding: 12px;">
        <div style="display: flex; gap: 12px; align-items: center; flex-wrap: wrap;">
          <select id="caller-filter" style="width: 140px;">
            <option value="">All Callers</option>
            <option value="cli">CLI Commands</option>
            <option value="ui">UI Actions</option>
          </select>
          <select id="status-filter" style="width: 160px;">
            <option value="">All Statuses</option>
            <option value="succeeded">Succeeded</option>
            <option value="failed">Failed</option>
            <option value="running">Running</option>
            <option value="interrupted">Interrupted</option>
            <option value="queued">Queued</option>
          </select>
        </div>
      </div>

      <!-- Content Area -->
      <div id="ops-content">
        <div style="text-align: center; padding: 40px; color: var(--text-muted);">Loading activity log...</div>
      </div>
    </div>
  `;const a=t.querySelector("#refresh-ops-btn"),p=t.querySelector("#caller-filter"),$=t.querySelector("#status-filter"),S=t.querySelector("#ops-content");async function x(){try{e=(await N.listOperations({limit:100})).operations||[],l()}catch(y){S.innerHTML=`<div class="notice-box danger">Failed loading operations: ${y.message}</div>`}}function l(){const y=e.filter(h=>!(o&&h.caller!==o||r&&h.status!==r));if(y.length===0){S.innerHTML=`
        <div class="card" style="text-align: center; padding: 40px 20px; color: var(--text-muted);">
          No operations recorded matching filters.
        </div>
      `;return}const f=y.map(h=>{const j=n===h.id;let L=`<span class="badge badge-neutral">${h.status}</span>`;h.status==="succeeded"?L='<span class="badge badge-success">SUCCEEDED</span>':h.status==="failed"?L='<span class="badge badge-danger">FAILED</span>':h.status==="running"?L='<span class="badge badge-warning">RUNNING</span>':h.status==="interrupted"&&(L='<span class="badge badge-danger">INTERRUPTED</span>');const T=h.caller==="cli"?'<span class="badge badge-neutral" style="font-weight: 600;">CLI</span>':'<span class="badge badge-info" style="font-weight: 600;">UI</span>',z=h.duration_ms!==null&&h.duration_ms!==void 0?`${h.duration_ms}ms`:"-";return`
          <tr style="cursor: pointer;" data-op-row-id="${h.id}">
            <td style="font-family: var(--font-mono); font-size: 11px; color: var(--primary); font-weight: 600;">
              ${h.id}
            </td>
            <td>
              <span style="font-weight: 600; font-size: 12px;">${h.name}</span>
            </td>
            <td>${T}</td>
            <td>
              ${h.capture_id?`<a href="#/captures/${encodeURIComponent(h.capture_id)}" style="font-family: var(--font-mono); font-size: 11px; color: var(--primary);">
                      ${h.capture_id}
                    </a>`:'<span style="color: var(--text-muted);">-</span>'}
            </td>
            <td>${L}</td>
            <td style="font-size: 11px; color: var(--text-muted);">${h.stage||"-"}</td>
            <td style="font-family: var(--font-mono); font-size: 11px;">${z}</td>
            <td style="font-size: 11px; color: var(--text-muted); white-space: nowrap;">
              ${new Date(h.started_at).toLocaleTimeString()}
            </td>
          </tr>
          ${j?`
            <tr style="background-color: var(--bg-surface-alt);">
              <td colspan="8" style="padding: 14px;">
                <div style="display: flex; flex-direction: column; gap: 8px;">
                  <div style="display: flex; gap: 16px; flex-wrap: wrap;">
                    <div style="flex: 1 1 300px;">
                      <div style="font-weight: 600; font-size: 11px; margin-bottom: 4px; color: var(--text-muted);">INPUT PARAMETERS:</div>
                      <pre class="code-block">${JSON.stringify(h.inputs,null,2)}</pre>
                    </div>
                    <div style="flex: 1 1 300px;">
                      <div style="font-weight: 600; font-size: 11px; margin-bottom: 4px; color: var(--text-muted);">OUTPUT RESULTS:</div>
                      <pre class="code-block">${JSON.stringify(h.outputs,null,2)}</pre>
                    </div>
                  </div>
                  ${h.error?`
                    <div class="notice-box danger" style="margin-bottom: 0;">
                      <strong>Error:</strong> ${h.error}
                    </div>
                  `:""}
                  ${h.artifact_ids&&h.artifact_ids.length>0?`
                    <div style="font-size: 12px;">
                      <strong>Generated Artifacts:</strong>
                      ${h.artifact_ids.map(c=>`<a href="${N.getMediaUrl(c)}" target="_blank" class="code-pill" style="margin-right: 6px; text-decoration: none; color: var(--primary);">${c}</a>`).join("")}
                    </div>
                  `:""}
                </div>
              </td>
            </tr>
          `:""}
        `}).join("");S.innerHTML=`
      <div class="data-table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Operation ID</th>
              <th>Name</th>
              <th>Caller</th>
              <th>Capture</th>
              <th>Status</th>
              <th>Stage</th>
              <th>Duration</th>
              <th>Started At</th>
            </tr>
          </thead>
          <tbody>
            ${f}
          </tbody>
        </table>
      </div>
    `,S.querySelectorAll("[data-op-row-id]").forEach(h=>{h.addEventListener("click",()=>{const j=h.dataset.opRowId;n=n===j?null:j||null,l()})})}a.onclick=()=>x(),p.onchange=()=>{o=p.value,l()},$.onchange=()=>{r=$.value,l()},x()}const De=t=>t.refs.filter(e=>e.kind==="branch");function je(t,e){return B(t,{decision:e.id,compare:null,reviewQueue:null})}function Qe(t,e){return B(t,{rev:e.revision,subject:e.subject,variant:e.variant_key,obs:e.observation,frame:null,pair:null,crop:null,compare:null,decision:null,reviewQueue:null})}function Fe(t,e){const n=i("li");return n.append(I(`${V(e.action)} · ${e.reviewer} · ${e.branch} · ${e.revision}`,je(t,e)),i("p",e.reason),I("Open reviewed evidence",Qe(t,e))),n}async function Ze(t,e,n){var l;const o=De(n);if(!o.length&&!e.has("decision"))return;const r=i("details","","history-review");r.open=e.has("reviewQueue")||e.has("decision"),r.append(i("summary","Review queue")),t.append(r);const a=e.get("reviewBranch")||((l=o.find(y=>y.rev===e.get("rev")))==null?void 0:l.name)||"",p=i("div","","history-tools");p.append(ee("Review branch",[["","Select branch"],...o.map(y=>[y.name,y.name])],a,y=>{const f=o.find(h=>h.name===y);location.hash=B(e,{reviewBranch:y,rev:(f==null?void 0:f.rev)??e.get("rev"),reviewQueue:"1",decision:null,obs:null,frame:null,pair:null,crop:null})})),r.append(p);const $=e.get("decision");if($)try{const y=await ie("decisions/"+encodeURIComponent($)+"?"+new URLSearchParams({project:n.id})),f=i("ul");f.append(Fe(e,y)),r.append(i("h3","Saved decision"),f,i("p",`Artifact SHA-256 ${y.artifact}`),i("p",new Date(y.created_at).toLocaleString()),I("Decision JSON",y.address))}catch(y){r.append(i("p",String(y),"notice-box danger"))}if(!a)return;const S=i("div");r.append(S);const x=async()=>{if(!(!r.open||S.childElementCount)){S.append(i("p",`Loading ${a}…`));try{const y=new URLSearchParams({project:n.id,branch:a}),f=await ie("review-queue?"+y),h=i("ul","","subject-list");for(const j of f.items){const L=i("li");L.append(I(j.key,B(e,{rev:f.revision,subject:j.subject,obs:j.observation.id,variant:j.observation.variant_key,frame:null,pair:null,crop:null,reviewBranch:a,reviewQueue:null,decision:null,compare:null})),i("span",`${V(j.status)} · ${j.observation.variant_key}`)),j.decision&&L.append(I("View decision",je(e,j.decision))),h.append(L)}S.replaceChildren(i("p",`${a} · ${f.revision}`),f.items.length?h:i("p","No observations to review at this branch head."))}catch(y){S.replaceChildren(i("p",String(y),"notice-box danger"))}}};r.ontoggle=()=>{x()},x()}async function et(t,e,n,o,r){var R;const a=De(n);if(!a.length)return;const p=e.get("rev"),$=e.get("reviewBranch")||((R=a.find(d=>d.rev===p))==null?void 0:R.name)||"",S=a.find(d=>d.name===$),x=e.get("variant")??(r==null?void 0:r.variant_key),l=i("section","","history-review");if(l.append(i("h3","Approved evidence")),t.append(l),!S||!x){l.append(i("p","Choose a review branch and a variant to see its approved evidence."));return}const y=new URLSearchParams({project:n.id,branch:$,subject:o.id,variant:x});let f;const h=S.rev===p;try{f=await ie("approved?"+y)}catch(d){l.append(i("p",String(d),"notice-box danger"));return}l.append(i("p",`${$} · ${V(f.status)}`),I("Current reference JSON",f.address));const j=f.reference?[f.reference]:f.alternatives;if(j.length){const d=i("ul");d.append(...j.map(m=>Fe(e,m))),l.append(d)}if(!h){l.append(I("Review at branch head",B(e,{rev:S.rev,obs:null,frame:null,pair:null,crop:null,compare:null,decision:null})));return}const L=(r==null?void 0:r.variant_key)===x&&o.history.some(d=>d.id===r.id)?r:null,T=new Map;L&&T.set(L.id,`Selected evidence from ${L.revision} · ${L.id}`);for(const d of j)T.has(d.observation)||T.set(d.observation,`${d.branch} · ${d.observation}`);if(!T.size)return;const z=i("form","","history-tools"),c=[];if(L&&c.push(["request_changes","Request changes"]),L&&(f.status==="unapproved"||f.status==="withdrawn")&&c.push(["approve","Approve"]),(f.status==="approved"||f.status==="conflict")&&c.push(["supersede",f.status==="conflict"?"Resolve approval conflict":"Supersede approval"],["withdraw","Withdraw approval"]),!c.length)return;let v=c[0][0],w=T.keys().next().value;const b=i("input");b.required=!0,b.placeholder="Reviewer",b.setAttribute("aria-label","Reviewer");const s=i("textarea");s.required=!0,s.placeholder="Reason for decision",s.setAttribute("aria-label","Decision reason");const u=i("button","Save decision","btn btn-sm"),k=i("output");z.append(ee("Review action",c,v,d=>{v=d}),ee("Evidence for decision",[...T],w,d=>{w=d}),b,s,u,k),z.onsubmit=async d=>{d.preventDefault(),u.disabled=!0;try{const m=new URLSearchParams({project:n.id,rev:p,branch:$}),_=await Se("review?"+m,{action:v,observation:w,subject:o.id,reviewer:b.value.trim(),reason:s.value.trim(),expected:f.expected}),C=je(e,_);location.hash===C?location.reload():location.hash=C}catch(m){k.textContent=String(m),u.disabled=!1}},l.append(z)}function He(t,e){return B(t,{rev:e.revision,obs:e.id,variant:e.variant_key,compare:null,frame:null,pair:null,crop:null,decision:null})}function Ie(t,e,n,o,r){const a=i("figure");if(n.end_ms!==void 0){const $=i("video");$.controls=!0,$.preload="metadata",$.src=Ce(t.id,n)+`#t=${(n.at_ms??0)/1e3},${n.end_ms/1e3}`,a.append($)}else a.append($e(t.id,n,void 0,r));const p=i("figcaption",`${o} · ${n.revision} · `);return p.append(I("Open original",He(e,n))),a.append(p),a}function ue(t,e="",n,o){const r=i("input");r.type="number",r.step="any",r.min=n,o!==void 0&&(r.max=o),r.value=e,r.setAttribute("aria-label",t);const a=i("label",t);return a.append(r),{field:r,label:a}}function _e(t,e=""){const n=i("input");n.value=e,n.setAttribute("aria-label",t);const o=i("label",t);return o.append(n),{field:n,label:o}}function tt(t,e,n,o){const r=i("form","","history-tools"),a=i("select");a.setAttribute("aria-label","Motion alignment"),a.add(new Option("Common input or event","event")),a.add(new Option("Manual anchors","manual"));const p=_e("Input or event",n.event===o.event?n.event:""),$=ue("Event occurrence (zero-based)","0","0");$.field.step="1";const S=ue("Baseline anchor (ms)","","0"),x=ue("Candidate anchor (ms)","","0"),l=_e("Manual anchor label"),y=ue("Maximum sample gap (ms)","","0"),f=()=>{const L=a.value==="manual";for(const T of[S,x,l])T.label.hidden=!L,T.field.required=L;for(const T of[p,$])T.label.hidden=L,T.field.required=!L};f(),a.onchange=f;const h=i("button","Align motion","btn btn-sm");r.append(a,p.label,$.label,S.label,x.label,l.label,y.label,h);const j=i("div");r.onsubmit=async L=>{var z,c;L.preventDefault();const T=new URLSearchParams({project:e.id,before:n.id,after:o.id});a.value==="manual"?(T.set("before_anchor_ms",S.field.value),T.set("after_anchor_ms",x.field.value),T.set("manual_label",l.field.value.trim())):(T.set("event",p.field.value.trim()),T.set("occurrence",$.field.value)),y.field.value&&T.set("max_gap_ms",y.field.value),h.disabled=!0,j.replaceChildren(i("p","Aligning original timelines…"));try{const v=await ie("motion?"+T),w=C=>C==null?"Unknown":`${Number(C.toFixed(3))} ms`,b=v.alignment_method?` · ${V(v.alignment_method)}`:"";j.replaceChildren(i("p",`${V(v.status)}${b}${v.manual_label?" · "+v.manual_label:""}`)),v.reason&&j.append(i("p",v.reason)),v.onset_delta_ms!=null&&j.append(i("p",`Candidate onset shift ${w(v.onset_delta_ms)}`));const s=i("table","","history-motion-table"),u=i("tr");for(const C of["Measure","Baseline","Candidate"])u.append(i("th",C));const k=i("thead");k.append(u);const R=i("tbody"),d=[v.before,v.after],m=C=>C?C.map(w).join(" to "):"Unknown",_=[["Original timeline",C=>V(C.timing_domain??"unknown")],["Anchor",C=>w(C.anchor_ms)],["Onset after anchor",C=>w(C.onset_ms)],["Onset sampling bounds",C=>m(C.onset_range_ms)],["Active duration",C=>w(C.duration_ms)],["Recovery after anchor",C=>w(C.recovery_ms)],["Recovery sampling bounds",C=>m(C.recovery_range_ms)],["Sampling gaps (original timeline)",C=>C.sampling_gaps.map(q=>m([q.from_ms,q.to_ms])).join(", ")||"None"]];for(const[C,q]of _){const P=i("tr"),O=i("th",C);O.scope="row",P.append(O,...d.map(M=>i("td",M?q(M):"Unknown"))),R.append(P)}s.append(k,R),j.append(s);for(const[C,q]of d.entries()){if(!q)continue;const P=i("details"),O=C===0?"Baseline":"Candidate",M=C===0?n:o,H=i("ul");for(const W of q.frames){const K=i("li",`${w(W.video_ms)} original · ${w(W.aligned_ms)} aligned · `);K.append(I(`Frame ${W.ordinal}`,Ce(e.id,M,W.ordinal))),W.ordinal<(((z=M.frame)==null?void 0:z.identity.ordinal)??0)&&((c=K.lastChild)==null||c.remove()),H.append(K)}P.append(i("summary",`${O} original and aligned frame times`),H),j.append(P)}}catch(v){j.replaceChildren(i("p",String(v),"notice-box danger"))}finally{h.disabled=!1}},t.append(i("h4","Motion alignment"),r,j)}function nt(t,e,n,o,r,a){const p=i("details","","history-edit");p.append(i("summary","Set pixel masks and tolerances"));const $=i("form","","history-tools"),S=_e("Native masks [x, y, width, height]",JSON.stringify((a==null?void 0:a.masks)??[])),x=ue("Channel tolerance (0–255)",String((a==null?void 0:a.channel_tolerance)??0),"0","255");x.field.step="1";const l=ue("Allowed changed pixels (%)",String(((a==null?void 0:a.allowed_changed_ratio)??0)*100),"0","100"),y=_e("Policy reason");y.field.required=!0;const f=i("output"),h=i("button","Save pixel policy","btn btn-sm");$.append(S.label,x.label,l.label,y.label,h,f),$.onsubmit=async j=>{j.preventDefault(),h.disabled=!0;try{await Se("policy?"+new URLSearchParams({project:e.id,rev:r}),{subject:o,variant:n.variant,masks:JSON.parse(S.field.value),channel_tolerance:Number(x.field.value),allowed_changed_ratio:Number(l.field.value)/100,reason:y.field.value.trim()}),location.reload()}catch(L){f.textContent=String(L),h.disabled=!1}},p.append($),t.append(p)}async function it(t,e,n,o,r){var z,c,v,w;const a=e.get("rev"),p=i("details","","history-comparison");p.open=e.has("compare"),p.append(i("summary","Compare revisions")),t.append(p);const $=i("form","","history-tools"),S=i("select");S.setAttribute("aria-label","Comparison mode");for(const[b,s]of[["pair","Revision pair"],["merge_base","Against merge base"],["approved","Against approved evidence"]])S.add(new Option(s,b));S.value=e.get("compare")||"pair";const x=i("select");x.setAttribute("aria-label","Comparison target");const l=()=>{const s=(S.value==="approved"?n.refs.filter(u=>u.kind==="branch"):n.refs).map(u=>[u.name,`${u.kind} · ${u.name}`]);S.value!=="approved"&&s.push(...n.revisions.filter(u=>u!==a).map(u=>[u,u])),x.replaceChildren(...s.map(([u,k])=>new Option(k,u))),s.some(([u])=>u===e.get("against"))&&(x.value=e.get("against"))};l(),S.onchange=l;const y=i("button","Compare","btn btn-sm");if($.append(S,x,y),$.onsubmit=b=>{b.preventDefault(),x.value&&(location.hash=B(e,{compare:S.value,against:x.value,pixelView:null,pair:null}))},p.append($),!e.has("compare")||!e.has("against"))return;const f=e.get("against"),h=e.get("pixelView")||"pair",j=h==="crop",L=e.get("compare"),T=new URLSearchParams({project:n.id,head:a,subject:o.id,mode:L,[L==="approved"?"branch":"base"]:f,crop:String(j)});e.has("variant")&&T.set("variant",e.get("variant")),(r==null?void 0:r.revision)===a&&o.history.some(b=>b.id===r.id)&&(!e.has("variant")||e.get("variant")===r.variant_key)&&T.set("head_observation",r.id);try{const b=await ie("compare?"+T);p.append(i("p",`Comparison · ${V(b.status)}`)),b.reason&&p.append(i("p",b.reason));for(const m of b.first_observed_changes){const _=(z=m.unobserved_revisions)!=null&&z.length?` · Unsampled revisions ${m.unobserved_revisions.join(", ")}`:"",C=m.previous_revisions.join(", "),q=i("p","First observed change at ");q.append(I(m.revision,m.address),` · Previous samples ${C}${_}`),p.append(q)}if(b.status==="conflict"&&((c=b.approved_reference)!=null&&c.alternatives.length)){const m=i("ul");for(const _ of b.approved_reference.alternatives){const C=i("li");C.append(I(`${_.branch} · ${V(_.action)} · ${_.observation}`,B(e,{decision:_.id,compare:null}))),m.append(C)}p.append(m)}for(const[m,_]of[["Baseline",b.base],["Candidate",b.head]]){if(_!=null&&_.exact)continue;const C=i("p",`${m} · No exact evidence${_!=null&&_.revision?` at ${_.revision}`:""}. `,"history-gap");for(const[q,P]of((_==null?void 0:_.nearest_ancestors)??[]).entries())q&&C.append(" · "),C.append(I("View ancestor at "+P.revision,He(e,P)));p.append(C)}const s=(v=b.base)==null?void 0:v.exact,u=b.head.exact;if(!s||!u)return;const k=i("div","","history-native-pair"),R=b.pixels,d=s.end_ms!==void 0&&u.end_ms!==void 0;if(R&&p.append(ee("Pixel view",[["pair","Side by side"],["overlay","Overlay"],["diff","Diff"],["crop","Marked region"]],h,m=>{location.hash=B(e,{pixelView:m})})),R!=null&&R.visuals&&(h==="overlay"||h==="diff")){const m=i("img");m.alt=h==="overlay"?"Baseline and candidate blended equally":"Pixel differences above tolerance",m.src=R.visuals[h],k.append(m)}else k.append(Ie(n,e,s,"Baseline",j&&(R==null?void 0:R.status)==="compared"),Ie(n,e,u,"Candidate",j&&(R==null?void 0:R.status)==="compared"));if(p.append(k),d&&tt(p,n,s,u),R){if(R.status==="compared"){p.append(i("p",`${(w=R.dimensions)==null?void 0:w.join(" × ")} native pixels · ${R.changed_pixels} of ${R.compared_pixels} changed · ${R.masked_pixels} masked`),i("p",R.nominate_for_review?"Pixel changes exceed the review tolerance.":"Pixel changes within tolerance."));for(const[m,_]of Object.entries(R.variation??{})){if(!_.repeats)continue;const C=q=>`${(q*100).toPrecision(3)}%`;p.append(i("p",`${m} repeat variation · ${_.repeats} independent runs · ${C(_.min_changed_ratio)}–${C(_.max_changed_ratio)}`))}}else p.append(i("p",`Pixels · ${V(R.status)}${R.reason?" · "+R.reason:""}`,"history-gap"));R.policy&&p.append(i("p",`Policy from ${R.policy.revision} · ${R.policy.reason}`)),nt(p,n,u,o.id,a,R.policy)}}catch(b){p.append(i("p",String(b),"notice-box danger"))}}const at=["observed","added","changed","unchanged","missing","never_observed","retired"];function ke(t,e){var n;return B(t,{subject:e.id,obs:((n=e.observation)==null?void 0:n.id)??null,frame:null,pair:null,crop:null})}function Ve(t,e,n){const o=new Map(e.map(c=>[c.id,c])),r=new Set(t.map(c=>c.id));function a(c){if(!c)return;const v=o.get(c);v&&(r.add(c),v.inside.forEach(a))}for(const c of t)c.inside.forEach(a),a(c.source),a(c.target);const p=e.filter(c=>r.has(c.id)&&c.kind!=="transition"),$=new Set(p.map(c=>c.id)),S=new Map;for(const c of p)for(const v of c.inside)S.has(v)||S.set(v,[]),S.get(v).push(c);const x=t.filter(c=>c.kind==="transition"),l=new Map;let y=16;const f=F("svg",{xmlns:"http://www.w3.org/2000/svg",role:"group","aria-label":"Screen map"}),h=F("g",{});function j(c){return F("a",{href:ke(n,c),tabindex:0,"aria-label":c.label+", "+V(c.coverage)})}const L=Math.max(284,...p.map(c=>c.label.length*9+72));function T(c,v){const w=12+Math.min(v,3)*16,b=j(c);if(l.has(c.id)){b.append(F("text",{x:w+9,y:y+15,fill:"#2455a1","font-size":13},"↳ "+c.label+" (shared)")),h.append(b),y+=27;return}l.set(c.id,y+22),b.append(F("rect",{x:w,y,width:L-w,height:54,rx:6,fill:c.coverage==="observed"?"#f1f5f9":"#fdf8ed",stroke:"#94a3b8","stroke-dasharray":c.status==="proposed"?"4 3":""}),F("text",{x:w+10,y:y+22,fill:"#172338","font-size":15},c.label),F("text",{x:w+10,y:y+41,fill:"#475569","font-size":11},[c.kind,c.status,V(c.coverage)].join(" · "))),h.append(b),y+=66;for(const s of S.get(c.id)??[])T(s,v+1)}for(const c of p.filter(v=>!v.inside.some(w=>$.has(w))))T(c,0);const z=L+40+x.length*22+Math.max(160,...x.map(c=>c.label.length*9));return x.forEach((c,v)=>{const w=l.get(c.source??""),b=l.get(c.target??"");if(w===void 0||b===void 0)return;const s=L+22+v*22,u=j(c),k=b+12,R=`M${L} ${w} H${s} V${k} H${L+2} m7 -4 -7 4 7 4`,d=c.label+" · "+V(c.coverage);u.append(F("path",{d:R,fill:"none",stroke:"#4d75ad","stroke-width":2}),F("path",{d:R,fill:"none",stroke:"transparent","stroke-width":12}),F("text",{x:s+5,y:(w+k)/2,fill:"#2455a1","font-size":12,stroke:"#fff","stroke-width":3,"paint-order":"stroke"},d)),f.append(u)}),f.setAttribute("viewBox",`0 0 ${z} ${y}`),f.setAttribute("width",String(z)),f.setAttribute("height",String(y)),f.append(h),f}function st(t,e,n,o){const r=F("svg",{xmlns:"http://www.w3.org/2000/svg","font-family":"sans-serif"}),a=["Visual map · "+o+" · "+n.get("rev"),["variant","q","status","flow"].filter(l=>n.has(l)).map(l=>l+"="+n.get(l)).join(" · "),"Coverage: observed here · missing here · never observed · retired"];let p=24,$=720;for(const l of a.filter(Boolean))r.append(F("text",{x:12,y:p},l)),$=Math.max($,l.length*9),p+=25;for(const[l,y]of t){r.append(F("text",{x:12,y:p},l));const f=Ve(y,e,n);f.querySelectorAll("a").forEach(h=>h.removeAttribute("href")),f.setAttribute("y",String(p+=8)),r.append(f),p+=Number(f.getAttribute("height"))+20,$=Math.max($,Number(f.getAttribute("width")))}r.setAttribute("width",String($)),r.setAttribute("height",String(p));const S=new Blob([new XMLSerializer().serializeToString(r)],{type:"image/svg+xml"}),x=I("Download diagram",URL.createObjectURL(S));x.download="visual-map.svg",x.click(),setTimeout(()=>URL.revokeObjectURL(x.href),1e3)}function Pe(t){const e=i("details","","history-group");return e.append(i("summary","Unassigned recordings")),e.ontoggle=async()=>{if(!(!e.open||e.children.length>1))try{const n=new URLSearchParams;t.has("project")&&n.set("project",t.get("project"));const o=await ie("inbox?"+n);if(!o.length){e.append(i("p","All indexed recordings have an assignment."));return}const r=i("ul","","subject-list");for(const a of o){const p=i("li");p.append(I(a.scenario||a.capture_id,"#/captures/"+encodeURIComponent(a.capture_id))),a.scenario&&p.append(i("span",a.capture_id)),r.append(p)}e.append(r)}catch(n){e.append(i("p",String(n),"notice-box danger"))}},e}async function ot(t,e){var n;try{const o=await ie("projects");if(!o.length){t.append(i("p","No mapped subjects yet. Import a map with framediff history apply."),Pe(e));return}const r=e.get("project"),a=r?o.find(s=>s.id===r||s.name===r):o[0];if(!a)throw Error("Unknown project");const p=a.name,$=e.get("rev")||a.revisions[0],S=new URLSearchParams({project:a.id,rev:$});e.has("variant")&&S.set("variant",e.get("variant"));const x=await ie("map?"+S),l=new URLSearchParams(e);l.set("project",a.id),l.set("rev",x.revision);const y=a.refs.find(s=>s.name===$&&s.kind==="branch");y&&l.set("reviewBranch",y.name);const f={obs:null,frame:null,pair:null,crop:null},h=s=>{location.hash=B(l,s)},j=i("div","","history-tools");j.append(ee("Project",o.map(s=>[s.id,s.name]),a.id,s=>{location.hash=B(new URLSearchParams,{project:s})}),ee("Revision",[...a.revisions.map(s=>[s,s]),...a.refs.map(s=>[s.name,s.kind+" · "+s.name])],$,s=>{var u;return h({...f,rev:s,reviewBranch:((u=a.refs.find(k=>k.name===s&&k.kind==="branch"))==null?void 0:u.name)??null})}),ee("Variant",[["","All observed variants"],...a.variants.map(s=>[s,s])],e.get("variant")??"",s=>h({...f,variant:s}))),t.append(j),await Ze(t,l,a);let L;if(e.has("subject"))if(L=x.subjects.find(s=>s.id===e.get("subject")),L){S.set("subject",L.id);const s=l.get("reviewBranch")||((n=a.refs.find(k=>k.kind==="branch"&&k.rev===x.revision))==null?void 0:n.name);s&&a.refs.some(k=>k.kind==="branch"&&k.name===s&&k.rev===x.revision)&&S.set("branch",s);const u=await ie("map?"+S);await rt(t,l,u,x.subjects,a)}else t.append(i("p","This subject is absent from the selected revision."));const T=i("form","","history-tools"),z=i("input");z.type="search",z.placeholder="Search labels, keys and aliases",z.setAttribute("aria-label","Search subjects"),z.value=e.get("q")??"",T.onsubmit=s=>{s.preventDefault(),h({q:z.value.trim()})};const c=e.get("flow")??"",v=[...new Set(x.subjects.map(s=>s.flow||"Ungrouped"))].sort(),w=e.get("status")??"";T.append(z,ee("Flow",[["","All flows"],...v.map(s=>[s,s])],c,s=>h({flow:s})),ee("Coverage",[["","All coverage"],...at.map(s=>[s,V(s)])],w,s=>h({status:s})),ee("View",[["graph","Graph"],["list","List"]],e.get("view")||"graph",s=>h({view:s}))),t.append(T);const b=new Map;for(const s of x.subjects){const u=s.flow||"Ungrouped";c&&c!==u||w&&w!==s.coverage&&w!==s.change||[s.label,s.key,...s.aliases].join(" ").toLowerCase().includes(z.value.toLowerCase())&&(b.has(u)||b.set(u,[]),b.get(u).push(s))}b.size?t.append(ve("Export diagram",()=>st(b,x.subjects,l,p))):t.append(i("p","No mapped subjects match these filters."));for(const[s,u]of b){const k=i("details","","history-group"),R=JSON.stringify(["gobs-flow",p,s]);k.open=sessionStorage.getItem(R)!=="closed",k.append(i("summary",s+" · "+u.length));const d=i("div");k.append(d);let m=100;const _=()=>{d.replaceChildren();const C=u.slice(0,m);if(e.get("view")==="list"){const q=i("ul","","subject-list");for(const P of C){const O=i("li");O.append(I(P.label,ke(l,P)),i("span",[P.kind,P.status,V(P.coverage),P.change].filter(Boolean).join(" · "))),q.append(O)}d.append(q)}else d.append(Ve(C,x.subjects,l));u.length>m&&d.append(ve(`Show more subjects (${m} of ${u.length})`,()=>{m+=100,_()}))};k.ontoggle=()=>{sessionStorage.setItem(R,k.open?"open":"closed"),k.open&&!d.hasChildNodes()&&_()},k.open&&_(),t.append(k)}t.append(Pe(l))}catch(o){t.append(i("p",String(o),"notice-box danger"))}}async function rt(t,e,n,o,r){var z;const a=e.get("project"),p=i("article","","history-drawer"),$={subject:null,obs:null,frame:null,pair:null,crop:null},S=i("nav","","history-crumbs");S.setAttribute("aria-label","Breadcrumb"),S.append(I("Map",B(e,$)),document.createTextNode(" / "),I(n.flow||"Ungrouped",B(e,{...$,flow:n.flow||"Ungrouped"})));for(const c of n.inside){const v=o.find(w=>w.id===c);v&&S.append(document.createTextNode(" / "),I(v.label,ke(e,v)))}S.append(document.createTextNode(" / "+n.label)),p.append(S,i("h2",n.label),i("p",[n.key,n.kind,n.status,V(n.coverage),n.change].filter(Boolean).join(" · "))),t.append(p);for(const[c,v]of[["From",n.source?[n.source]:[]],["To",n.target?[n.target]:[]],["Contained in",n.inside],["Predecessors",n.predecessors]]){if(!v.length)continue;const w=i("p",c+" ");v.forEach(b=>{const s=o.find(u=>u.id===b);s&&w.append(I(s.label,ke(e,s)),document.createTextNode(" "))}),p.append(w)}const x=e.get("obs");let l=x?n.history.find(c=>c.id===x):n.observation;if(x&&!l)try{l=await ie("observations/"+encodeURIComponent(x)+"?"+new URLSearchParams({project:a})),p.append(i("p","Bookmarked evidence with a different current assignment.","history-gap"))}catch{}if(x&&!l&&p.append(i("p","This observation is unavailable in the selected subject history.")),l){e.set("obs",l.id),t.isConnected&&history.replaceState(null,"",B(e));const c=((z=l.frame)==null?void 0:z.identity.ordinal)??0,v=l.last_frame??0,w=Number(e.get("frame")??c);if(!Number.isInteger(w)||w<c||w>v)throw Error("Frame outside marked interval");const b=e.get("crop")==="1",s=l.revision!==e.get("rev")?"Inherited from "+l.revision:"Observed at "+l.revision,u=e.has("variant")&&l.variant_key!==e.get("variant");p.append(i("p",s+(u?" · Alternate variant "+l.variant_key:""),l.revision!==e.get("rev")||u?"history-gap":"")),l.assignment&&p.append(i("p","Assignment correction · "+l.assignment.reason));const k=i("div","","history-actions"),R=n.history.find(d=>d.id===e.get("pair"));if(e.has("pair")&&!R)throw Error("Unknown comparison observation");if(R){const d=i("div","","history-pair");for(const m of[R,l]){const _=i("figure");_.append($e(a,m,m===l?w:void 0,b),i("figcaption",m.revision+" · "+m.variant_key)),d.append(_)}p.append(d),k.append(I("Back to observation",B(e,{pair:null})))}else if(l.end_ms!==void 0&&!e.has("frame")&&!b){const d=i("video");d.controls=!0,d.preload="metadata";const m=Math.max(0,(l.at_ms??0)-250)/1e3,_=Math.min(l.media.duration_ms??l.end_ms,l.end_ms+250)/1e3;d.src=Ce(a,l)+`#t=${m},${_}`,d.ontimeupdate=()=>{d.currentTime>=_&&d.pause()},d.onplay=()=>{(d.currentTime<m||d.currentTime>=_-.01)&&(d.currentTime=m)},p.append(d,i("p",`Marked interval ${l.at_ms}–${l.end_ms} ms · playback ${m*1e3}–${Math.round(_*1e3)} ms`))}else p.append($e(a,l,w,b));l.frame&&(w>c&&k.append(I("Previous frame",B(e,{frame:String(w-1)}))),k.append(I("Frame "+w,B(e,{frame:String(w)}))),w<v&&k.append(I("Next frame",B(e,{frame:String(w+1)}))),l.end_ms!==void 0&&k.append(I("Play interval",B(e,{frame:null,crop:null,pair:null})))),l.region&&k.append(I(b?"Full frame":"Crop to region",B(e,{crop:b?null:"1"}))),p.append(k)}if(n.history.length){p.append(i("h3","Observation history"));const c=i("ul","","history-items");for(const v of n.history){const w=i("li"),b=I("",B(e,{obs:v.id,frame:null,crop:null,pair:null}));b.append($e(a,v),i("span",v.revision+" · "+v.variant_key));const s=v.captured_at||v.created_at,u=v.branch_review?`${V(v.branch_review.status)} on ${v.branch_review.branch}`:void 0,k=v.review?`Earlier review · ${V(v.review.decision)}`:void 0;w.append(b,i("small",[v.method,u??k??"No review in this view",(v.captured_at?"captured ":"indexed ")+new Date(s).toLocaleString()].join(" · "))),l&&v.id!==l.id&&w.append(I("Compare frames",B(e,{pair:v.id}))),c.append(w)}p.append(c)}await et(p,e,r,n,l),await it(p,e,r,n,l);const y=i("details","","history-edit");y.append(i("summary","Correct subject or links"));const f=i("form","","history-tools"),h=i("input");h.value=n.label,h.required=!0,h.setAttribute("aria-label","Subject label"),f.append(h);const j={};if(n.kind==="transition")for(const c of["source","target"])f.append(ee(c==="source"?"From":"To",o.map(v=>[v.id,v.label]),n[c]??"",v=>{j[c]=v}));else{const c=i("label","Contained in"),v=i("select");v.multiple=!0;for(const w of o.filter(b=>b.id!==n.id&&b.kind!=="transition"))v.add(new Option(w.label,w.id,!1,n.inside.includes(w.id)));v.onchange=()=>{j.inside=[...v.selectedOptions].map(w=>w.value)},c.append(v),f.append(c)}const L=i("button","Save correction","btn btn-sm"),T=i("output");if(f.append(L,T),f.onsubmit=async c=>{c.preventDefault(),L.disabled=!0;try{await Se("subject?"+new URLSearchParams({project:a,rev:e.get("rev")}),{op:"relink",subject:n.id,label:h.value,...j}),location.reload()}catch(v){T.textContent=String(v),L.disabled=!1}},y.append(f),p.append(y),l&&n.history.some(c=>c.id===l.id)){const c=l,v=i("details","","history-edit"),w=i("form","","history-tools"),b=i("select");b.setAttribute("aria-label","New subject");for(const R of o.filter(d=>d.id!==n.id&&d.coverage!=="retired"))b.add(new Option(R.label,R.id));if(!b.options.length)return;v.append(i("summary","Correct evidence assignment"));const s=i("input");s.setAttribute("aria-label","Correction reason"),s.placeholder="Reason for reassignment",s.required=!0;const u=i("button","Reassign observation","btn btn-sm"),k=i("output");w.append(b,s,u,k),w.onsubmit=async R=>{R.preventDefault(),u.disabled=!0;try{await Se("assignment?"+new URLSearchParams({project:a,rev:e.get("rev")}),{observation:c.id,subject:b.value,reason:s.value}),location.hash=B(e,{subject:b.value,pair:null})}catch(d){k.textContent=String(d),u.disabled=!1}},v.append(w),p.append(v)}}function lt(t){const e=[t.start],n=new Map([[t.start,0]]);for(const d of e)for(const m of t.views[d].actions)n.has(m.target)||(n.set(m.target,n.get(d)+1),e.push(m.target));const o=e.flatMap(d=>t.views[d].actions.map(m=>({source:d,action:m,forward:n.get(m.target)>n.get(d)}))),r=new Map,a=new Map,p=(d,m)=>{const _=(d.get(m)??0)+1;return d.set(m,_),_};let $=0;for(const{source:d,action:m,forward:_}of o)p(r,m.target),_||(p(a,n.get(d)),p(a,n.get(m.target)-1),$++);const S=216,x=Math.max(168,32*(1+Math.max(0,...r.values(),...e.map(d=>t.views[d].actions.length)))),l=232+10*Math.max(0,...a.values()),y=24+10*(a.get(-1)??0),f=new Map,h=new Map(e.map(d=>{const m=n.get(d),_=y+m*(S+l),C=16+$*32+(p(f,m)-1)*(x+32);return[d,{x:_,y:C,column:m}]})),j=24+10*(a.get(f.size-1)??0),L=y+f.size*S+(f.size-1)*l+j,T=16+$*32+Math.max(...f.values())*(x+32),z=i("div","","route-panel");z.setAttribute("role","region"),z.setAttribute("aria-label","Recorded route graph"),z.tabIndex=0;const c=i("div","","route-graph");c.style.width=`${L}px`,c.style.height=`${T}px`;const v=F("svg",{width:L,height:T,"aria-hidden":"true"}),w=F("defs",{}),b=F("marker",{id:"route-arrow",markerWidth:8,markerHeight:8,refX:8,refY:4,orient:"auto",markerUnits:"userSpaceOnUse"});b.append(F("path",{d:"M0 0 L8 4 L0 8 Z",fill:"currentColor"})),w.append(b),v.append(w),z.append(c),c.append(v);for(const d of e){const m=t.views[d],{x:_,y:C}=h.get(d),q=I("",m.link);q.className="route-card",Object.assign(q.style,{left:`${_}px`,top:`${C}px`,width:`${S}px`,height:`${x}px`});const P=i("img");P.alt="",P.src=N.getMediaUrl(m.poster),P.loading="lazy";const O=i("strong",m.label);O.title=m.label,q.append(P,O),d===t.start&&q.append(i("span","Start","route-start")),c.append(q)}const s=new Map,u=new Map,k=new Map;let R=0;for(const{source:d,action:m,forward:_}of o){const C=h.get(d),q=h.get(m.target),P=C.x+S,O=q.x,M=C.y+x/2+32*(p(s,d)-(t.views[d].actions.length+1)/2),H=q.y+x/2+32*(p(u,m.target)-(r.get(m.target)+1)/2);let W=(P+O)/2,K=M,te;if(_)te=`M${P} ${M} H${W} C${O-20} ${M} ${W} ${H} ${O} ${H}`;else{const ae=P+16+p(k,C.column)*10,se=O-16-p(k,q.column-1)*10;W=(ae+se)/2,K=24+R++*32,te=`M${P} ${M} H${ae} V${K} H${se} V${H} H${O}`}v.append(F("path",{d:te,"marker-end":"url(#route-arrow)",class:_?"route-line":"route-line route-return"}));const Y=I(m.label,"#/replay?"+new URLSearchParams({view:d,input:m.input}));Y.className="route-action",Y.title=`${m.label} · ${t.views[d].label} → ${t.views[m.target].label}`,Y.setAttribute("aria-label",Y.title),Object.assign(Y.style,{left:`${W}px`,top:`${K}px`}),c.append(Y)}return z}async function dt(t,e){const n=i("section","","container history-view"),o=i("nav","","map-modes");o.setAttribute("aria-label","Visual map views");const r=I("Recorded routes","#/map?mode=routes"),a=I("Visual history","#/map?mode=history");o.append(r,a),n.append(i("h1","Visual map"),o),t.replaceChildren(n);const p=e.get("mode"),$=()=>(r.removeAttribute("aria-current"),a.setAttribute("aria-current","page"),ot(n,e));if(p!=="routes"&&e.size)return $();r.setAttribute("aria-current","page");const S=i("section","","recorded-routes");n.append(S);const x=async()=>{const l=i("p","Loading recorded routes…");l.setAttribute("role","status"),S.replaceChildren(l);try{const y=await Ue();if(!n.isConnected)return;const f=lt(y);S.replaceChildren(f),y.build&&S.prepend(i("p",`Recorded build ${y.build}`,"recorded-build"))}catch(y){if(!n.isConnected)return;y instanceof Oe&&y.status===404?p==="routes"?l.textContent=y.message:(S.remove(),await $()):(l.className="notice-box danger",l.textContent=`Could not load recorded routes. ${y instanceof Error?y.message:y}`,S.append(ve("Retry",x)))}};await x()}const ct=document.getElementById("app");async function pt(){let t=null;try{t=(await Le()).project}catch(o){console.warn("Could not load session project info:",o)}ct.innerHTML=`
    <header class="app-header">
      <div class="header-left">
        <a href="#/captures" class="brand">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>
          </svg>
          <span>FrameDiff</span>
          <span class="brand-badge">inspector</span>
        </a>
        ${t?`<div class="project-context">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 8 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>
                <span>${t.project_id}</span>
              </div>`:""}
      </div>

      <nav class="nav-links">
        <a href="#/captures" class="nav-link" id="nav-captures">Captures</a>
        <a href="#/map" class="nav-link" id="nav-map">Visual map</a>
        <a href="#/replay" class="nav-link" id="nav-replay">Replay</a>
        <a href="#/compare" class="nav-link" id="nav-compare">Compare</a>
        <a href="#/activity" class="nav-link" id="nav-activity">Activity</a>
      </nav>

      <div class="header-right">
        <button id="copy-link-btn" class="btn btn-sm" title="Copy current local URL">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
          Copy Link
        </button>
      </div>
    </header>

    <main id="main-content"></main>
  `;const e=document.getElementById("copy-link-btn");e.onclick=()=>{navigator.clipboard.writeText(window.location.href),e.textContent="Copied!",setTimeout(()=>{e.innerHTML=`
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
        Copy Link
      `},2e3)};function n(){var S,x,l,y,f;const o=document.getElementById("main-content"),r=window.location.hash||"#/captures",[a,p]=r.slice(1).split("?"),$=new URLSearchParams(p||"");if(document.querySelectorAll(".nav-link").forEach(h=>h.classList.remove("active")),a==="/map"?(S=document.getElementById("nav-map"))==null||S.classList.add("active"):a==="/replay"?(x=document.getElementById("nav-replay"))==null||x.classList.add("active"):a.startsWith("/compare")?(l=document.getElementById("nav-compare"))==null||l.classList.add("active"):a.startsWith("/activity")?(y=document.getElementById("nav-activity"))==null||y.classList.add("active"):(f=document.getElementById("nav-captures"))==null||f.classList.add("active"),a==="/map")dt(o,$);else if(a==="/replay")Ne(o,$);else if(a.startsWith("/captures/")){const h=decodeURIComponent(a.slice(10));Ye(o,h,$)}else a==="/compare"?Ge(o,$):a==="/activity"?Ke(o):Xe(o)}window.addEventListener("hashchange",n),n()}pt();
