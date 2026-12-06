(function(){const e=document.createElement("link").relList;if(e&&e.supports&&e.supports("modulepreload"))return;for(const o of document.querySelectorAll('link[rel="modulepreload"]'))a(o);new MutationObserver(o=>{for(const s of o)if(s.type==="childList")for(const c of s.addedNodes)c.tagName==="LINK"&&c.rel==="modulepreload"&&a(c)}).observe(document,{childList:!0,subtree:!0});function n(o){const s={};return o.integrity&&(s.integrity=o.integrity),o.referrerPolicy&&(s.referrerPolicy=o.referrerPolicy),o.crossOrigin==="use-credentials"?s.credentials="include":o.crossOrigin==="anonymous"?s.credentials="omit":s.credentials="same-origin",s}function a(o){if(o.ep)return;o.ep=!0;const s=n(o);fetch(o.href,s)}})();const P=t=>String(t).replace(/[&<>"']/g,e=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[e]);function Ne(t,e=8){return t.replace(/[a-f0-9]{64}(?![a-f0-9])/gi,n=>n.slice(0,e))}function ot(t,e,n=!1){return`<button type="button" class="btn btn-sm copy-control ${n?"copy-icon":""}"
    data-copy="${P(t)}" title="${P(e)}" aria-label="${P(e)}">${n?"⧉":P(e)}</button>`}function ie(t,e,n=8){const a=e?"a":"code";return`<span class="identifier" dir="ltr"><${a} title="${P(t)}"${e?` href="${P(e)}"`:""}>${P(Ne(t,n))}</${a}>${ot(t,`Copy ${Ne(t,n)}`,!0)}</span>`}function Ue(t,e){const n=JSON.stringify(e??null,null,2);return`<details class="json-details"><summary dir="auto">${P(t)}</summary>
    ${ot(n,"Copy JSON")}<pre class="code-block" dir="ltr">${P(n)}</pre></details>`}function vt(t){const e=document.createElement("span");e.className="copy-status",e.setAttribute("role","status"),t.append(e),t.addEventListener("click",async n=>{const a=n.target.closest("button[data-copy]");if(!a)return;const o=a.textContent;a.disabled=!0;try{await navigator.clipboard.writeText(a.dataset.copy),e.textContent="Copied to clipboard",a.textContent=a.classList.contains("copy-icon")?"✓":"Copied"}catch{e.textContent="Clipboard unavailable",a.textContent=a.classList.contains("copy-icon")?"!":"Copy failed"}finally{window.setTimeout(()=>{a.textContent=o,a.disabled=!1,e.textContent=""},1400)}})}const rt={unreviewed:"Unreviewed",accepted:"Accepted",needs_work:"Rejected",inconclusive:"Inconclusive"};function Xe(t){return`<span class="badge badge-${t==="accepted"?"success":t==="needs_work"?"danger":"neutral"}">${rt[t]}</span>`}let Pe=null,Ie=null;async function Je(){return Ie||(Ie=fetch("/api/v1/session").then(t=>{if(!t.ok)throw new Error(`Failed to bootstrap session: ${t.statusText}`);return t.json()}).then(t=>(Pe=t.csrf_token,{token:t.csrf_token,project:t.project})),Ie)}class lt extends Error{constructor(e,n){super(e),this.status=n}}async function le(t,e={}){const n=(e.method||"GET").toUpperCase(),a=new Headers(e.headers||{});["POST","PUT","DELETE","PATCH"].includes(n)&&(Pe||await Je(),Pe&&a.set("X-CSRF-Token",Pe),!a.has("Content-Type")&&e.body&&typeof e.body=="string"&&a.set("Content-Type","application/json"));const o=await fetch(t,{...e,headers:a});if(!o.ok){let s=`${o.status} ${o.statusText}`;try{const c=await o.json();c.detail?s=c.detail.message||c.detail:c.error&&(s=c.error)}catch{}throw new lt(s,o.status)}return o.json()}const Z={getMediaUrl(t){return`/api/v1/media/${encodeURIComponent(t)}`},async listCaptures(t={}){const e=new URLSearchParams;return t.scenario&&e.set("scenario",t.scenario),t.review_status&&e.set("review_status",t.review_status),t.query&&e.set("query",t.query),t.sort_by&&e.set("sort_by",t.sort_by),t.sort_desc!==void 0&&e.set("sort_desc",String(t.sort_desc)),t.limit!==void 0&&e.set("limit",String(t.limit)),t.offset!==void 0&&e.set("offset",String(t.offset)),le(`/api/v1/captures?${e.toString()}`)},async getCapture(t){return(await le(`/api/v1/captures/${encodeURIComponent(t)}`)).data},async deriveFrame(t,e,n=!1){return le("/api/v1/derivations/frame",{method:"POST",body:JSON.stringify({capture_id:t,at_ms:e,run_async:n})})},async deriveCrop(t,e,n=!1){return le("/api/v1/derivations/crop",{method:"POST",body:JSON.stringify({frame_ref:t,rect:e,run_async:n})})},async deriveClip(t,e,n,a=!1){return le("/api/v1/derivations/clip",{method:"POST",body:JSON.stringify({capture_id:t,from_ms:e,to_ms:n,run_async:a})})},async deriveAudio(t,e,n){return le("/api/v1/derivations/audio",{method:"POST",body:JSON.stringify({capture_id:t,from_ms:e,to_ms:n})})},async deriveCompare(t){return le("/api/v1/derivations/compare",{method:"POST",body:JSON.stringify(t)})},async getJob(t){return le(`/api/v1/jobs/${encodeURIComponent(t)}`)},async listOperations(t={}){const e=new URLSearchParams;return t.capture_id&&e.set("capture_id",t.capture_id),t.limit&&e.set("limit",String(t.limit)),t.offset&&e.set("offset",String(t.offset)),le(`/api/v1/operations?${e.toString()}`)},async listReviews(t={}){const e=new URLSearchParams;return t.target_type&&e.set("target_type",t.target_type),t.target_id&&e.set("target_id",t.target_id),le(`/api/v1/reviews?${e.toString()}`)},async saveReview(t){return le("/api/v1/reviews",{method:"POST",body:JSON.stringify(t)})},async inspect(t){const e=new URLSearchParams;return t.capture_id&&e.set("capture_id",t.capture_id),t.object_name&&e.set("object_name",t.object_name),t.scope&&e.set("scope",t.scope),le(`/api/v1/inspect?${e.toString()}`)}};async function Ye(){return(await le("/api/v1/replay")).data}function gt(t){return le("/api/v1/replay/capture",{method:"POST",body:JSON.stringify({view:t})})}function ht(t){let e=[],n=0,a=0;const o=15;let s="",c="",w="created_at",y=!0,b=0;t.innerHTML=`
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
          <select id="scenario-filter" aria-label="Scenario" style="flex: 0 1 180px;">
            <option value="">All Scenarios</option>
          </select>
          <select id="review-filter" aria-label="Review status">
            <option value="">All Review Statuses</option>
            ${Object.entries(rt).map(([k,d])=>`<option value="${k}">${d}</option>`).join("")}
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
  `;const r=t.querySelector("#refresh-btn"),m=t.querySelector("#search-input"),l=t.querySelector("#scenario-filter"),u=t.querySelector("#review-filter"),v=t.querySelector("#sort-filter"),$=t.querySelector("#captures-content"),x=t.querySelector("#pagination-controls");async function q(){const k=++b;try{const d=await Z.listCaptures({scenario:c||void 0,review_status:u.value||void 0,query:s.trim()||void 0,sort_by:w,sort_desc:y,limit:o,offset:a*o});if(k!==b||!$.isConnected)return;if(e=d.captures,n=d.total,!e.length&&n&&a)return a=Math.ceil(n/o)-1,q();l.replaceChildren(new Option("All Scenarios",""),...d.scenarios.map(f=>{const M=new Option(f,f);return M.dir="auto",M})),l.value=c,p()}catch(d){if(k!==b||!$.isConnected)return;$.innerHTML=`
        <div class="notice-box" style="background: var(--danger-bg); color: var(--danger); border-color: var(--danger);">
          Error loading captures: ${P(d.message)}
        </div>
      `}}function p(){var f,M;if(e.length===0){$.innerHTML=`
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
      `,x.innerHTML="";return}let k=e.map(C=>{const _=C.duration_ms?`${(C.duration_ms/1e3).toFixed(1)}s`:"unknown dur",A=C.resolution?`${C.resolution[0]}×${C.resolution[1]}`:"unknown res",I=C.status==="completed"?'<span class="badge badge-success">Completed</span>':'<span class="badge badge-warning">Incomplete</span>';return`
          <tr>
            <td>${ie(C.capture_id,"#/captures/"+encodeURIComponent(C.capture_id))}</td>
            <td dir="auto"><span class="badge badge-neutral" dir="auto">${P(C.scenario||"unspecified")}</span></td>
            <td class="compact-cell" title="${P(new Date(C.created_at).toLocaleString())}">${bt(C.created_at)}</td>
            <td class="compact-cell">${A} · ${_}</td>
            <td>${C.build?ie(C.build):"unknown"}</td>
            <td>${I}</td>
            <td>${Xe(C.review_status??"unreviewed")}</td>
            <td class="compact-cell">${C.events_count} events · ${C.derived_count} derived</td>
            <td style="text-align: right; white-space: nowrap;">
              <a href="#/captures/${encodeURIComponent(C.capture_id)}" class="btn btn-sm btn-primary">Inspect</a>
              <a href="#/compare?before=${encodeURIComponent(C.capture_id)}" class="btn btn-sm">Compare</a>
            </td>
          </tr>
        `}).join("");$.innerHTML=`
      <div class="data-table-wrap">
        <table class="data-table captures-table">
          <thead>
            <tr>
              <th>Capture ID</th>
              <th>Scenario</th>
              <th>Date</th>
              <th>Format</th>
              <th>Build</th>
              <th>Status</th>
              <th>Review</th>
              <th>Evidence</th>
              <th style="text-align: right;">Action</th>
            </tr>
          </thead>
          <tbody>
            ${k}
          </tbody>
        </table>
      </div>
    `;const d=Math.ceil(n/o)||1;x.innerHTML=`
      <div style="font-size: 12px; color: var(--text-muted);">
        Showing ${a*o+1}–${Math.min((a+1)*o,n)} of ${n} captures
      </div>
      <div style="display: flex; gap: 8px;">
        <button id="prev-page" class="btn btn-sm" ${a===0?"disabled":""}>Previous</button>
        <span style="font-size: 12px; display: flex; align-items: center; color: var(--text-muted);">
          Page ${a+1} of ${d}
        </span>
        <button id="next-page" class="btn btn-sm" ${a+1>=d?"disabled":""}>Next</button>
      </div>
    `,(f=t.querySelector("#prev-page"))==null||f.addEventListener("click",()=>{a>0&&(a--,q())}),(M=t.querySelector("#next-page"))==null||M.addEventListener("click",()=>{(a+1)*o<n&&(a++,q())})}r.addEventListener("click",()=>{q()}),m.addEventListener("input",()=>{s=m.value,a=0,q()}),l.addEventListener("change",()=>{c=l.value,a=0,q()}),u.addEventListener("change",()=>{a=0,q()}),v.addEventListener("change",()=>{const[k,d]=v.value.split(":");w=k,y=d==="desc",a=0,q()}),q();const g=window.setInterval(()=>{$.contains(document.activeElement)||q()},5e3),R=new MutationObserver(()=>{$.isConnected||(clearInterval(g),R.disconnect())});R.observe(document.body,{childList:!0,subtree:!0})}const Be=new Intl.RelativeTimeFormat(void 0,{numeric:"auto",style:"short"});function bt(t){const e=new Date(t),n=(e.getTime()-Date.now())/1e3;return Number.isFinite(n)?Math.abs(n)<60?Be.format(0,"second"):Math.abs(n)<3600?Be.format(Math.trunc(n/60),"minute"):Math.abs(n)<86400?Be.format(Math.trunc(n/3600),"hour"):Math.abs(n)<604800?Be.format(Math.trunc(n/86400),"day"):P(e.toLocaleDateString()):"Unknown"}async function yt(t,e,n){var M,C;t.innerHTML=`
    <div class="container">
      <div style="text-align: center; padding: 60px; color: var(--text-muted);">
        Loading capture evidence bundle ${P(e)}...
      </div>
    </div>
  `;let a,o=[];try{a=await Z.getCapture(e),o=(await Z.listReviews({target_type:"capture",target_id:e})).reviews||[]}catch(_){t.innerHTML=`
      <div class="container">
        <div style="margin-bottom: 16px;"><a href="#/captures" class="btn btn-sm">&larr; Back to Captures</a></div>
        <div class="notice-box" style="background: var(--danger-bg); color: var(--danger); border-color: var(--danger);">
          Failed to load capture '${P(e)}': ${P(_.message)}
        </div>
      </div>
    `;return}const s=a.manifest,c=((M=a.video.probe)==null?void 0:M.duration_ms)??0,w=a.frames_index||[],y=!!((C=a.video.probe)!=null&&C.has_audio);let b="evidence",r=null,m=null,l=0,u=null,v=null,$=1,x=1,q=!1;const p=n.get("t");p&&(l=parseInt(p,10)||0);const g=n.get("event");if(g&&a.events){const _=a.events.find(A=>A.event===g);_&&(m=_,l=_.video_seek_ms??l)}const R=n.get("artifact");if(R&&a.artifacts){const _=a.artifacts.find(A=>A.id===R);_&&(r=_.id===a.video.artifact_id?null:_,_.timestamp_ms!=null&&(l=_.timestamp_ms))}function k(_){if(l=_,w.length>0){let A,I=1/0;for(const E of w){const H=E.encoded_pts_ms;if(H==null)continue;const j=Math.abs(H-_);j<I&&(I=j,A=E)}u=(A==null?void 0:A.sim_tick)??null,v=(A==null?void 0:A.sim_time_ms)??null}}k(l);function d(){const _=new Set(a.artifacts.map(j=>j.id)),A=new Map;for(const j of a.artifacts){const F=j.source_artifact_id;!F||!_.has(F)||(A.has(F)||A.set(F,[]),A.get(F).push(j))}const I=new Set;function E(j,F){if(I.has(j.id))return"";I.add(j.id);const S=(r==null?void 0:r.id)===j.id||!r&&j.id===a.video.artifact_id,z=["image","diff","contact_sheet"].includes(j.kind)?`<img src="${Z.getMediaUrl(j.id)}" loading="lazy" alt="">`:"";return`<div class="evidence-row${S?" evidence-selected":""}" style="--depth: ${Math.min(F,3)}">
        <button class="evidence-select" type="button" data-artifact-id="${P(j.id)}" aria-label="Inspect ${P(j.kind)} ${P(Ne(j.id))}" aria-pressed="${S}">
          ${z}<span><span class="badge badge-${j.kind==="video"?"info":"neutral"}">${P(j.kind.toUpperCase())}</span>
          ${j.timestamp_ms==null?"":`<span class="code-pill">${j.timestamp_ms} ms</span>`}</span>
        </button>
        <div class="evidence-id">${ie(j.id)}
          ${j.legacy?'<span class="badge badge-neutral">Legacy evidence</span>':""}
          ${j.width&&j.height?`<span>${j.width}×${j.height}</span>`:""}
          ${j.source_artifact_id&&!_.has(j.source_artifact_id)?`<span>Parent ${ie(j.source_artifact_id)}</span>`:""}
          ${j.crop_rect?`<span>Crop [${j.crop_rect.join(",")}]</span>`:""}
        </div>
      </div>${(A.get(j.id)??[]).map(T=>E(T,F+1)).join("")}`}return[...a.artifacts.filter(j=>!j.source_artifact_id||!_.has(j.source_artifact_id)),...a.artifacts].map(j=>E(j,0)).join("")}function f(){var Ze,Ke;const _=(Ze=r==null?void 0:r.transform_params)==null?void 0:Ze.frame;t.innerHTML=`
      <div class="container">
        <!-- Top Metadata Header -->
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 16px; flex-wrap: wrap; gap: 12px;">
          <div>
            <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 4px;">
              <a href="#/captures" class="btn btn-sm" style="color: var(--text-muted);">&larr; Captures</a>
              <h1 style="font-size: 18px; font-weight: 700; font-family: var(--font-mono);">${ie(e)}</h1>
              <span class="badge badge-neutral" dir="auto" style="font-weight: 600;">${P(s.scenario||"default")}</span>
              ${Xe(((Ke=o[0])==null?void 0:Ke.decision)??"unreviewed")}
            </div>
            <div style="color: var(--text-muted); font-size: 12px; display: flex; gap: 12px; flex-wrap: wrap;">
              <span><strong>Build:</strong> ${s.build?ie(s.build):"unknown"}</span>
              <span><strong>Seed:</strong> ${s.seed??"none"}</span>
              <span><strong>Resolution:</strong> ${s.resolution?`${s.resolution[0]}x${s.resolution[1]}`:"unknown"}</span>
              <span><strong>Created:</strong> ${new Date(s.created_at).toLocaleString()}</span>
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
                    ${y?`
                      <label style="font-size: 12px; color: var(--text-muted); display: flex; align-items: center; gap: 4px;">
                        <span>Vol</span>
                        <input type="range" id="volume-slider" min="0" max="1" step="0.1" value="1" style="width: 70px;" />
                      </label>
                    `:'<span class="badge badge-neutral" title="Recording contains no audio stream">No Audio</span>'}
                    <button id="fit-zoom-btn" class="btn btn-sm" title="Toggle 100% Zoom / Fit">Fit / Zoom</button>
                    <button id="view-video-btn" class="btn btn-sm" ${r?"":'style="display:none"'}>View Video</button>
                  </div>
                </div>
                <div class="timeline-track-wrap">
                  <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--text-muted);">
                    <span>0 ms</span>
                    <span style="font-weight: 600;">Event Timeline (${a.events.length} events)</span>
                    <span>${c} ms</span>
                  </div>
                  <div class="timeline-track" id="timeline-track">
                    <div class="timeline-playhead" id="timeline-playhead" style="left: ${c?Math.min(100,Math.max(0,l/c*100)):0}%;"></div>
                    ${a.events.map((h,B)=>{var we;if(h.video_seek_ms==null||c<=0)return"";const U=Math.min(100,Math.max(0,h.video_seek_ms/c*100)),W=m===h,ee=(we=h.event.match(/(?:^|[._-])(view|input|audio|music|sound)(?:$|[._-])/i))==null?void 0:we[1].toLowerCase(),pe=ee==="view"||ee==="input"?ee:ee?"audio":"other",ve=`${h.event} · ${h.video_seek_ms}ms`;return`
                          <button type="button" class="timeline-marker marker-${pe} ${W?"active":""}"
                               data-event-index="${B}" style="left: ${U}%;"
                               title="${P(ve)}" aria-label="${P(ve)}" aria-pressed="${W}"></button>
                        `}).join("")}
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
                        Extract Frame @ ${l}ms
                      </button>
                      <button id="next-frame-btn" class="btn btn-sm" title="Seek ahead 50 ms">
                        50 ms &rarr;
                      </button>
                    </div>
                    <div style="display: flex; gap: 8px;">
                      <button id="open-crop-modal-btn" class="btn btn-sm" ${!r||r.kind!=="image"?"disabled":""}>
                        Crop Selection...
                      </button>
                      <button id="open-clip-modal-btn" class="btn btn-sm">
                        Clip Interval...
                      </button>
                      <button id="open-audio-modal-btn" class="btn btn-sm" ${y?"":"disabled"}>
                        Audio Interval...
                      </button>
                    </div>
                  </div>

                  <div class="transport-clocks">
                    <span class="code-pill" id="seek-clock" title="Approximate HTML video seek"></span>
                    <span class="code-pill" id="sim-clock"></span>
                    ${_?`<span class="code-pill" id="decoded-frame">Decoded ${Number(_.actual_ms.toFixed(3))} ms · frame ${_.identity.ordinal} · PTS ${_.identity.pts}</span>`:""}
                  </div>
                </div>
              </div>
            </div>

            <!-- Interactive Crop Form (visible when image artifact is active) -->
            <div id="crop-toolbar" class="card" style="padding: 12px; ${r&&r.kind==="image"?"display:block;":"display:none;"}">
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
                <button class="tab-btn ${b==="evidence"?"active":""}" data-tab="evidence">Evidence</button>
                <button class="tab-btn ${b==="events"?"active":""}" data-tab="events">Events</button>
                <button class="tab-btn ${b==="runtime"?"active":""}" data-tab="runtime">Runtime</button>
                <button class="tab-btn ${b==="reviews"?"active":""}" data-tab="reviews">Reviews (${o.length})</button>
              </div>

              <!-- TAB: Evidence / Artifacts -->
              <div id="tab-evidence" style="${b==="evidence"?"display:block;":"display:none;"}">
                <div class="evidence-tree">
                  ${d()}
                </div>
              </div>

              <!-- TAB: Gameplay Events -->
              <div id="tab-events" style="${b==="events"?"display:block;":"display:none;"}">
                <div style="margin-bottom: 12px; font-size: 12px; color: var(--text-muted);">
                  Select a mapped event to seek the video. Use the seek controls for events without a video clock.
                </div>
                <div style="display: flex; flex-direction: column; gap: 6px; max-height: 480px; overflow-y: auto;">
                  ${a.events.map((h,B)=>{var ve;const U=m===h,W=h.occurrence??a.events.filter(we=>we.event===h.event).indexOf(h),ee=`${h.event} · ${h.timestamp_ms} ms`,pe=Array.isArray((ve=h.data)==null?void 0:ve.controls)?h.data.controls.length:null;return`
                        <div class="card event-row${U?" event-selected":""}">
                          <div class="event-heading">
                            <strong dir="auto">${P(ee)}</strong>
                            ${h.video_seek_ms==null?"":`<button type="button" class="btn btn-sm" data-event-list-index="${B}">Seek</button>`}
                          </div>
                          <div class="event-meta">
                            <span>Occurrence ${W} · ${h.video_seek_ms==null?"No video mapping":`Seek ${h.video_seek_ms} ms`}</span>
                            <span>Sim tick ${h.sim_tick??"N/A"}</span>
                          </div>
                          ${h.data&&Object.keys(h.data).length?Ue(pe===null?"Event data":`${pe} controls`,h.data):""}
                        </div>
                      `}).join("")}
                </div>
              </div>

              <!-- TAB: Recorded Runtime Snapshot -->
              <div id="tab-runtime" style="${b==="runtime"?"display:block;":"display:none;"}">
                <!-- Provenance & Scope Alert -->
                <div class="notice-box info" style="margin-bottom: 10px; font-size: 12px;">
                  ${a.runtime_snapshot_timestamped?`<strong>Recorded Runtime Snapshot (${a.runtime.timestamp_ms??0}ms, tick ${a.runtime.sim_tick??0}):</strong> Historical snapshot does not silently interpolate state across frames.`:"<strong>Capture-Level Snapshot:</strong> No specific timestamp recorded; represents overall scenario initial state. Does not update with frame selection."}
                </div>

                <div style="margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center;">
                  <span style="font-weight: 600; font-size: 12px;">Recorded Runtime Objects</span>
                  <span class="badge badge-info">recorded_runtime</span>
                </div>

                <div style="display: flex; flex-direction: column; gap: 8px; max-height: 440px; overflow-y: auto;">
                  ${a.runtime.objects?Object.entries(a.runtime.objects).map(([h,B])=>Ue(`${h} · ${(B==null?void 0:B.provenance)||"recorded"}`,B)).join(""):'<div style="color: var(--text-muted); font-size: 12px;">No recorded objects in runtime.json</div>'}
                </div>
              </div>

              <!-- TAB: Reviews -->
              <div id="tab-reviews" style="${b==="reviews"?"display:block;":"display:none;"}">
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
                  ${o.length===0?'<div style="color: var(--text-muted); font-size: 12px;">No reviews recorded yet for this capture.</div>':o.map(h=>`
                            <div class="card" style="padding: 10px;">
                              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                                ${Xe(h.decision)}
                                <span style="font-size: 11px; color: var(--text-muted);">${new Date(h.updated_at).toLocaleString()}</span>
                              </div>
                              <div style="font-size: 12px; font-weight: 600; margin-bottom: 4px;">By: ${P(h.reviewer)}</div>
                              ${h.observations?`<div style="font-size: 12px; margin-bottom: 4px;"><strong>Obs:</strong> ${P(h.observations)}</div>`:""}
                              ${h.hypotheses?`<div style="font-size: 12px; margin-bottom: 4px;"><strong>Hyp:</strong> ${P(h.hypotheses)}</div>`:""}
                              ${h.limitations?`<div style="font-size: 12px; margin-bottom: 4px; color: var(--text-muted);"><strong>Lim:</strong> ${P(h.limitations)}</div>`:""}

                              ${h.revisions&&h.revisions.length>1?`
                                <details style="margin-top: 6px; font-size: 11px; color: var(--text-muted);">
                                  <summary style="cursor: pointer;">${h.revisions.length} revision(s) in history</summary>
                                  <div style="padding-top: 4px; display: flex; flex-direction: column; gap: 4px;">
                                    ${h.revisions.map((B,U)=>`<div>#${U+1} (${B.decision}) by ${P(B.reviewer)} @ ${new Date(B.timestamp).toLocaleTimeString()}: ${P(B.observations||"no notes")}</div>`).join("")}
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
    `;const A=t.querySelector("#media-viewport-container"),I=t.querySelector("#play-pause-btn"),E=t.querySelector("#time-display"),H=t.querySelector("#playback-rate"),j=t.querySelector("#volume-slider"),F=t.querySelector("#fit-zoom-btn"),S=t.querySelector("#view-video-btn"),z=t.querySelector("#timeline-track"),T=t.querySelector("#timeline-playhead"),Y=t.querySelector("#prev-frame-btn"),K=t.querySelector("#extract-frame-btn"),ce=t.querySelector("#next-frame-btn"),te=t.querySelector("#copy-cli-btn"),X=t.querySelector("#crop-toolbar"),L=t.querySelector("#crop-x"),O=t.querySelector("#crop-y"),N=t.querySelector("#crop-w"),V=t.querySelector("#crop-h"),G=t.querySelector("#apply-crop-btn"),de=t.querySelector("#crop-ancestry");let oe=!r||r.kind==="video";H.value=String($),j&&(j.value=String(x));const $e=t.querySelector("#seek-clock"),ke=t.querySelector("#sim-clock");function se(){$e.textContent=`Seek ${l} ms`,ke.textContent=u===null?"Sim clock N/A":`Sim tick ${u}${v===null?"":` · ${v} ms`}`,K.disabled||(K.textContent=`Extract Frame @ ${l}ms`)}function ue(h,B=!1){var W;k(h),B&&r&&(r=null,(W=t.querySelector("#decoded-frame"))==null||W.remove(),t.querySelector("#open-crop-modal-btn").disabled=!0,oe=!0,Q(),Te());const U=A.querySelector("video");U&&(U.currentTime=h/1e3),T.style.left=`${c?h/c*100:0}%`,se()}function Q(){if(I.disabled=!oe||!a.video.available,H.disabled=I.disabled,j&&(j.disabled=I.disabled),oe){X.style.display="none",S.style.display=r?"inline-flex":"none",A.innerHTML=`
          <video id="main-video" playsinline preload="auto" style="width: 100%; height: 100%; ${q?"object-fit: none;":"object-fit: contain;"}">
            <source src="${Z.getMediaUrl((r==null?void 0:r.id)??a.video.artifact_id??`${e}_video`)}" type="video/mp4" />
          </video>
        `;const h=A.querySelector("#main-video");r||(h.currentTime=l/1e3),h.playbackRate=$,h.volume=x,I.textContent="Play",h.addEventListener("timeupdate",()=>{const B=Math.round(h.currentTime*1e3),U=h.duration||c/1e3||1;if(!r&&h.isConnected){k(B);const we=Math.min(100,Math.max(0,h.currentTime/U*100));T.style.left=`${we}%`}const W=Math.floor(h.currentTime/60),ee=Math.floor(h.currentTime%60),pe=Math.floor(U/60),ve=Math.floor(U%60);E.textContent=`${W}:${ee.toString().padStart(2,"0")} / ${pe}:${ve.toString().padStart(2,"0")}`,se()}),h.addEventListener("play",()=>{I.textContent="Pause"}),h.addEventListener("pause",()=>{I.textContent="Play"}),I.onclick=()=>{h.paused?h.play():h.pause()},H.onchange=()=>{h.playbackRate=$=Number(H.value)},j&&(j.oninput=()=>{h.volume=x=Number(j.value)})}else if(r&&r.kind==="image")S.style.display="inline-flex",X.style.display="block",r.source_artifact_id?de.innerHTML="Parent "+ie(r.source_artifact_id):de.textContent="Root Frame",A.innerHTML=`
          <div style="position: relative; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;">
            <img id="active-image" src="${Z.getMediaUrl(r.id)}" style="max-width: 100%; max-height: 100%; ${q?"object-fit: none;":"object-fit: contain;"} user-select: none;" />
            <canvas id="crop-canvas" class="crop-overlay-canvas"></canvas>
          </div>
        `,Ae();else if(r){X.style.display="none",S.style.display="inline-flex";const h=Z.getMediaUrl(r.id);A.innerHTML=r.kind==="audio"?`<audio controls src="${h}"></audio>`:`<img src="${h}" alt="Derived evidence" style="max-width: 100%; max-height: 100%;">`}}Q(),se(),F.onclick=()=>{q=!q,Q()},S.onclick=()=>{oe=!0,r=null,f()};function Ae(){const h=A.querySelector("#active-image"),B=A.querySelector("#crop-canvas");if(!h||!B)return;const U=B.getContext("2d");if(!U)return;function W(){B.width=B.clientWidth,B.height=B.clientHeight,qe()}window.addEventListener("resize",W),h.onload=W,W();let ee=!1,pe=0,ve=0,we=0,We=0;function Qe(){const fe=B.width,xe=B.height,re=h.naturalWidth||1440,Se=h.naturalHeight||900,me=Math.min(fe/re,xe/Se),Ce=re*me,Le=Se*me,Re=(fe-Ce)/2,Me=(xe-Le)/2;return{nW:re,nH:Se,scale:me,offsetX:Re,offsetY:Me,rW:Ce,rH:Le}}function qe(){U.clearRect(0,0,B.width,B.height);const fe=parseInt(L.value,10)||0,xe=parseInt(O.value,10)||0,re=parseInt(N.value,10)||0,Se=parseInt(V.value,10)||0,me=Qe(),Ce=me.offsetX+fe*me.scale,Le=me.offsetY+xe*me.scale,Re=re*me.scale,Me=Se*me.scale;U.fillStyle="rgba(0, 0, 0, 0.4)",U.fillRect(0,0,B.width,B.height),U.clearRect(Ce,Le,Re,Me),U.strokeStyle="#38bdf8",U.lineWidth=2,U.strokeRect(Ce,Le,Re,Me)}B.onmousedown=fe=>{const xe=B.getBoundingClientRect();pe=fe.clientX-xe.left,ve=fe.clientY-xe.top,ee=!0},B.onmousemove=fe=>{if(!ee)return;const xe=B.getBoundingClientRect();we=fe.clientX-xe.left,We=fe.clientY-xe.top;const re=Qe(),Se=Math.min(pe,we),me=Math.min(ve,We),Ce=Math.abs(we-pe),Le=Math.abs(We-ve),Re=Math.max(0,Math.round((Se-re.offsetX)/re.scale)),Me=Math.max(0,Math.round((me-re.offsetY)/re.scale)),et=Math.min(re.nW-Re,Math.round(Ce/re.scale)),tt=Math.min(re.nH-Me,Math.round(Le/re.scale));et>0&&tt>0&&(L.value=String(Re),O.value=String(Me),N.value=String(et),V.value=String(tt),qe())},B.onmouseup=()=>{ee=!1,qe()},[L,O,N,V].forEach(fe=>{fe.oninput=qe}),qe()}G.onclick=async()=>{if(!r)return;const h=parseInt(L.value,10),B=parseInt(O.value,10),U=parseInt(N.value,10),W=parseInt(V.value,10);G.disabled=!0,G.textContent="Cropping...";try{const ee=await Z.deriveCrop(r.id,[h,B,U,W]);ee.artifact&&(a.artifacts.push(ee.artifact),r=ee.artifact,f())}catch(ee){alert(`Failed to create crop: ${ee.message}`)}finally{G.disabled=!1,G.textContent="Create Crop"}};function ye(h){b=h,t.querySelectorAll("[data-tab]").forEach(B=>{const U=B.dataset.tab===h;B.classList.toggle("active",U),t.querySelector("#tab-"+B.dataset.tab).style.display=U?"block":"none"})}function Te(){t.querySelectorAll("[data-artifact-id]").forEach(h=>{const B=h.dataset.artifactId===((r==null?void 0:r.id)??a.video.artifact_id);h.setAttribute("aria-pressed",String(B)),h.parentElement.classList.toggle("evidence-selected",B)})}function Ee(h){const B=a.events[h];m=B,B.video_seek_ms!=null&&ue(B.video_seek_ms,!0);for(const U of z.querySelectorAll(".timeline-marker")){const W=Number(U.dataset.eventIndex)===h;U.classList.toggle("active",W),U.setAttribute("aria-pressed",String(W))}for(const[U,W]of[...t.querySelectorAll(".event-row")].entries())W.classList.toggle("event-selected",U===h);ye("events")}z.onclick=h=>{const B=h.target.closest("[data-event-index]");if(B){Ee(Number(B.dataset.eventIndex));return}const U=z.getBoundingClientRect(),W=Math.max(0,Math.min(1,(h.clientX-U.left)/U.width));ue(Math.round(W*c),!0)},Y.onclick=()=>ue(Math.max(0,l-50),!0),ce.onclick=()=>ue(Math.min(c,l+50),!0),K.onclick=async()=>{K.disabled=!0,K.textContent="Extracting...";try{const h=await Z.deriveFrame(e,l);h.artifact&&(a.artifacts.some(B=>B.id===h.artifact.id)||a.artifacts.push(h.artifact),r=h.artifact,oe=!1,f())}catch(h){alert(`Failed to extract frame: ${h.message}`)}finally{K.disabled=!1,se()}},te.onclick=()=>{const h=`framediff frame ${e} --at-ms ${l}`;navigator.clipboard.writeText(h),te.textContent="Copied!",setTimeout(()=>{te.textContent="Copy CLI Cmd"},2e3)},t.querySelectorAll("[data-tab]").forEach(h=>{h.onclick=()=>ye(h.dataset.tab)}),t.querySelectorAll("[data-artifact-id]").forEach(h=>{h.onclick=()=>{var U;const B=a.artifacts.find(W=>W.id===h.dataset.artifactId);B&&(r=B.id===a.video.artifact_id?null:B,B.timestamp_ms!=null&&k(B.timestamp_ms),f(),(U=[...t.querySelectorAll("[data-artifact-id]")].find(W=>W.dataset.artifactId===B.id))==null||U.focus({preventScroll:!0}))}}),t.querySelectorAll("[data-event-list-index]").forEach(h=>{h.onclick=()=>Ee(Number(h.dataset.eventListIndex))});const _e=t.querySelector("#save-review-btn");_e&&(_e.onclick=async()=>{const h=t.querySelector("#review-author").value||"reviewer",B=t.querySelector("#review-decision").value,U=t.querySelector("#review-obs").value,W=t.querySelector("#review-hyp").value,ee=t.querySelector("#review-lim").value;_e.disabled=!0,_e.textContent="Saving...";try{(await Z.saveReview({target_type:"capture",target_id:e,reviewer:h,decision:B,observations:U,hypotheses:W,limitations:ee})).ok&&(o=(await Z.listReviews({target_type:"capture",target_id:e})).reviews||[],b="reviews",f())}catch(pe){alert(`Failed to save review: ${pe.message}`)}finally{_e.disabled=!1,_e.textContent="Save Review Record"}})}f()}function wt(t,e,n,a,o,s){var u;const c=Z.getMediaUrl,w=[{key:"swipe",label:"Swipe",enabled:!!(e&&n)},{key:"still",label:"Side-by-Side",enabled:!!a},{key:"diff",label:"Pixel Diff",enabled:!!o},{key:"video",label:"Synced Video",enabled:!!s}],y=(u=w.find(v=>v.enabled))==null?void 0:u.key;t.innerHTML=`
    <div class="tabs-header compare-tabs" role="tablist" aria-label="Comparison mode">
      ${w.map(({key:v,label:$,enabled:x})=>`<button type="button" class="tab-btn" role="tab"
        id="cmp-tab-${v}" aria-controls="cmp-panel-${v}" aria-selected="false" tabindex="-1"
        data-mode="${v}" ${x?"":"disabled"}>${$}</button>`).join("")}
    </div>
    ${y?"":'<p class="notice-box">No comparison media available.</p>'}
    <section id="cmp-panel-swipe" role="tabpanel" aria-labelledby="cmp-tab-swipe" hidden>
      <div class="compare-stage">
        <div class="swipe-images">
          ${e&&n?`<img src="${c(e)}" alt="Baseline frame">
          <img src="${c(n)}" alt="Target frame" class="swipe-after">
          <div class="swipe-line" aria-hidden="true"></div>
          <input class="swipe-handle" aria-label="Baseline and target split" type="range" min="0" max="100" value="50">`:""}
        </div>
      </div>
      <div class="compare-controls"><span>Before</span><span>After</span></div>
    </section>
    <section id="cmp-panel-still" role="tabpanel" aria-labelledby="cmp-tab-still" hidden>
      <div class="compare-stage">${a?`<img src="${c(a.id)}" alt="Aligned baseline and target frames side by side">`:""}</div>
      ${a?`<div class="compare-controls"><a href="${c(a.id)}" target="_blank" rel="noopener">Full size</a></div>`:""}
    </section>
    <section id="cmp-panel-diff" role="tabpanel" aria-labelledby="cmp-tab-diff" hidden>
      <div class="compare-stage">
        <canvas role="img" aria-label="Pixel differences over the baseline frame"></canvas>
      </div>
      <div class="compare-controls">
        <output aria-live="polite"></output>
        <label>Threshold <input id="cmp-threshold" type="range" min="0" max="255" value="0"> <span>0</span></label>
        <label>Opacity <input id="cmp-opacity" type="range" min="0" max="100" value="100"></label>
        ${o?`<a href="${c(o.id)}" target="_blank" rel="noopener">Raw diff</a>`:""}
      </div>
    </section>
    <section id="cmp-panel-video" role="tabpanel" aria-labelledby="cmp-tab-video" hidden>
      <div class="compare-stage">${s?`<video controls playsinline preload="none" src="${c(s.id)}"></video>`:"No synchronized clip available"}</div>
    </section>
  `;const b=[...t.querySelectorAll("[data-mode]")].filter(v=>!v.disabled);let r=!1;function m(v){var $;for(const x of b){const q=x.dataset.mode===v;x.classList.toggle("active",q),x.setAttribute("aria-selected",String(q)),x.tabIndex=q?0:-1,t.querySelector("#cmp-panel-"+x.dataset.mode).hidden=!q}v!=="video"&&(($=t.querySelector("video"))==null||$.pause()),v==="diff"&&o&&!r&&(r=!0,xt(t,c(o.id),e?c(e):""))}for(const[v,$]of b.entries())$.onclick=()=>m($.dataset.mode),$.onkeydown=x=>{const q={ArrowLeft:(v+b.length-1)%b.length,ArrowRight:(v+1)%b.length,Home:0,End:b.length-1}[x.key];q!==void 0&&(x.preventDefault(),m(b[q].dataset.mode),b[q].focus())};y&&m(y);const l=t.querySelector(".swipe-handle");l==null||l.addEventListener("input",()=>l.parentElement.style.setProperty("--split",l.value+"%"))}async function xt(t,e,n){const a=t.querySelector("canvas"),o=t.querySelector("output"),s=t.querySelector("#cmp-threshold"),c=t.querySelector("#cmp-opacity"),w=async y=>{const b=new Image;return b.src=y,await b.decode(),b};o.textContent="Loading pixel differences…";try{let y=function(){let p=0;for(let g=0;g<v.length;g++){const R=v[g]>s.valueAsNumber;q.data[g*4]=255,q.data[g*4+1]=64,q.data[g*4+3]=R?255:0,R&&p++}x.putImageData(q,0,0),s.nextElementSibling.textContent=s.value,o.textContent=`${(p/v.length*100).toFixed(2)}% pixels changed · ${p.toLocaleString()} / ${v.length.toLocaleString()}`,b()},b=function(){l.clearRect(0,0,a.width,a.height),m&&l.drawImage(m,0,0),l.globalAlpha=c.valueAsNumber/100,l.drawImage($,0,0),l.globalAlpha=1};const[r,m]=await Promise.all([w(e),n?w(n):null]);a.width=r.naturalWidth,a.height=r.naturalHeight;const l=a.getContext("2d");l.drawImage(r,0,0);const{data:u}=l.getImageData(0,0,a.width,a.height),v=new Uint8Array(a.width*a.height);for(let p=0;p<v.length;p++)v[p]=Math.max(u[p*4],u[p*4+1],u[p*4+2]);const $=document.createElement("canvas");$.width=a.width,$.height=a.height;const x=$.getContext("2d"),q=x.createImageData(a.width,a.height);s.oninput=y,c.oninput=b,y()}catch{o.textContent="Pixel metrics unavailable. Open the raw diff to inspect the artifact."}}async function $t(t,e){var R,k,d;t.innerHTML=`
    <div class="container">
      <div style="text-align: center; padding: 60px; color: var(--text-muted);">
        Loading comparison tool...
      </div>
    </div>
  `;let n=[];try{n=(await Z.listCaptures({limit:100})).captures}catch(f){t.innerHTML=`<div class="container"><div class="notice-box danger">Failed to list captures: ${P(f.message)}</div></div>`;return}let a=e.get("before")||((R=n[0])==null?void 0:R.capture_id)||"",o=e.get("after")||((k=n[1])==null?void 0:k.capture_id)||((d=n[0])==null?void 0:d.capture_id)||"",s=e.has("event")?"event":"manual",c=e.get("event")||"fountain_observed",w=0,y,b=0,r,m=36,l=!1,u=[],v=null,$=[];async function x(){if(!a||!o)return;const f=`${a}:${o}`;try{$=(await Z.listReviews({target_type:"comparison",target_id:f})).reviews||[]}catch{}}async function q(){if(!(!a||!o)){l=!0,v=null,g();try{const f={before_capture_id:a,after_capture_id:o,generate_clip:!0,generate_diff:!0};s==="event"?(f.event_name=c,f.before_occurrence=w,f.after_occurrence=y??w):s==="sim_tick"?f.sim_tick=m:(f.before_ms=b,f.after_ms=r??b);const M=await Z.deriveCompare(f);u=M.artifacts||[],v=M.metadata||null,await x()}catch(f){alert(`Comparison error: ${f.message}`)}finally{l=!1,g()}}}function p(){return $.length?`<div class="compare-review-history">
      <h3>Previous Comparison Reviews</h3>
      ${$.map(f=>`<div class="card">
        <div class="compare-review-meta">
          <span class="badge badge-${f.decision==="accepted"?"success":f.decision==="needs_work"?"danger":"neutral"}">
            ${P(f.decision.toUpperCase())}
          </span>
          <time>${new Date(f.updated_at).toLocaleString()}</time>
        </div>
        <div dir="auto">${P(f.reviewer)}</div>
        ${f.observations?`<div dir="auto">${P(f.observations)}</div>`:""}
        ${f.hypotheses?`<div dir="auto">${P(f.hypotheses)}</div>`:""}
        ${f.limitations?`<div dir="auto">${P(f.limitations)}</div>`:""}
      </div>`).join("")}
    </div>`:""}function g(){const f=n.find(T=>T.capture_id===a),M=n.find(T=>T.capture_id===o),C=[];f&&M&&(f.scenario!==M.scenario&&C.push({severity:"warning",msg:`Scenario mismatch: '${f.scenario}' vs '${M.scenario}'`}),f.build!==M.build&&C.push({severity:"info",msg:`Different builds: ${f.build?ie(f.build,void 0,7):"unknown"} vs ${M.build?ie(M.build,void 0,7):"unknown"}`,markup:!0}),f.resolution&&M.resolution&&(f.resolution[0]!==M.resolution[0]||f.resolution[1]!==M.resolution[1])&&C.push({severity:"warning",msg:`Resolution mismatch: ${f.resolution.join("x")} vs ${M.resolution.join("x")}`}),f.seed!==M.seed&&C.push({severity:"info",msg:`Different RNG seed: ${f.seed} vs ${M.seed}`}));const _=u.find(T=>T.id.includes("cmp_sbs")),A=u.find(T=>T.id.includes("cmp_diff")||T.kind==="diff"),I=u.find(T=>T.kind==="video"&&T.id.includes("cmp_clip"));t.innerHTML=`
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
              <label for="before-select" style="font-size: 12px; font-weight: 600; display: block; margin-bottom: 4px;">Before (Baseline) Capture</label>
              <select id="before-select" ${l?"disabled":""} style="width: 100%;">
                ${n.map(T=>`<option dir="auto" value="${P(T.capture_id)}" ${T.capture_id===a?"selected":""}>
                        ${P(T.scenario||"default")} · ${P(T.capture_id)}
                      </option>`).join("")}
              </select>
            </div>
            <div style="flex: 1 1 240px;">
              <label for="after-select" style="font-size: 12px; font-weight: 600; display: block; margin-bottom: 4px;">After (Target) Capture</label>
              <select id="after-select" ${l?"disabled":""} style="width: 100%;">
                ${n.map(T=>`<option dir="auto" value="${P(T.capture_id)}" ${T.capture_id===o?"selected":""}>
                        ${P(T.scenario||"default")} · ${P(T.capture_id)}
                      </option>`).join("")}
              </select>
            </div>
            <div style="flex: 1 1 200px;">
              <label for="align-mode-select" style="font-size: 12px; font-weight: 600; display: block; margin-bottom: 4px;">Alignment Mode</label>
              <select id="align-mode-select" ${l?"disabled":""} style="width: 100%;">
                <option value="event" ${s==="event"?"selected":""}>By Gameplay Event</option>
                <option value="sim_tick" ${s==="sim_tick"?"selected":""}>By Simulation Tick</option>
                <option value="manual" ${s==="manual"?"selected":""}>By Manual Timestamp</option>
              </select>
            </div>
          </div>

          <!-- Alignment Parameters -->
          <div style="display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin-bottom: 16px; background: var(--bg-surface-alt); padding: 10px 14px; border-radius: var(--radius-md); border: 1px solid var(--border-color);">
            ${s==="event"?`
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Event Name:</span>
                <input type="text" id="event-name-input" value="${P(c)}" style="width: 180px;" placeholder="e.g. fountain_observed" />
              </label>
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Before occurrence</span>
                <input type="number" id="event-occ-input" value="${w}" min="0" style="width: 70px;" />
              </label>
              <label style="font-size: 12px;">After occurrence
                <input type="number" id="after-occ-input" value="${y??""}" min="0" placeholder="Same as before" />
              </label>
            `:s==="sim_tick"?`
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Simulation Tick:</span>
                <input type="number" id="sim-tick-input" value="${m}" min="0" style="width: 90px;" />
              </label>
            `:`
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Before time (ms)</span>
                <input type="number" id="manual-ms-input" value="${b}" min="0" style="width: 100px;" />
              </label>
              <label style="font-size: 12px;">After time (ms)
                <input type="number" id="after-ms-input" value="${r??""}" min="0" placeholder="Same as before" />
              </label>
            `}
            <button id="run-compare-btn" class="btn btn-primary" ${l?"disabled":""} style="margin-left: auto;">
              ${l?"Generating Comparison...":"Generate Aligned Comparison"}
            </button>
          </div>

          <!-- Compatibility Caveats Banner -->
          ${C.length>0?`
            <div style="display: flex; flex-direction: column; gap: 6px;">
              ${C.map(T=>`
                <div class="notice-box ${T.severity}" style="margin-bottom: 0; padding: 6px 12px; font-size: 12px;">
                  <span>&bull;</span>
                  <span>${T.markup?T.msg:P(T.msg)}</span>
                </div>
              `).join("")}
            </div>
          `:""}
        </div>

        <!-- Comparison Results Area -->
        ${v?`
          <div style="display: flex; flex-direction: column; gap: 20px;">
            <!-- Alignment Metadata Bar -->
            <div class="card" style="padding: 10px 16px; font-size: 12px; display: flex; gap: 20px; flex-wrap: wrap; background: var(--bg-surface-alt);">
              <div><strong>Alignment Basis:</strong> <code>${P(v.alignment_basis)}</code></div>
              <div><strong>Before decoded frame</strong> <code>${P(v.before_timestamp_ms)}ms</code></div>
              <div><strong>After decoded frame</strong> <code>${P(v.after_timestamp_ms)}ms</code></div>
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
                <div id="cmp-previous-reviews">${p()}</div>
              </details>
            </div>
          </div>
        `:`
          <div class="card" style="text-align: center; padding: 48px 20px; color: var(--text-muted);">
            ${l?"Generating aligned media…":'Select captures and click "Generate Aligned Comparison" to begin.'}
          </div>
        `}
      </div>
    `;const E=t.querySelector("#compare-media");E&&v&&wt(E,v.before_frame_artifact_id,v.after_frame_artifact_id,_,A,I);const H=t.querySelector("#before-select"),j=t.querySelector("#after-select"),F=t.querySelector("#align-mode-select"),S=t.querySelector("#run-compare-btn");H.onchange=()=>{a=H.value,v=null,g()},j.onchange=()=>{o=j.value,v=null,g()},F.onchange=()=>{s=F.value,g()},S.onclick=()=>{if(s==="event"){c=t.querySelector("#event-name-input").value,w=parseInt(t.querySelector("#event-occ-input").value,10)||0;const T=t.querySelector("#after-occ-input").value;y=T===""?void 0:Number(T)}else if(s==="sim_tick")m=parseInt(t.querySelector("#sim-tick-input").value,10)||0;else{b=parseInt(t.querySelector("#manual-ms-input").value,10)||0;const T=t.querySelector("#after-ms-input").value;r=T===""?void 0:Number(T)}q()};const z=t.querySelector("#save-cmp-review-btn");z&&(z.onclick=async()=>{const T=t.querySelector("#cmp-reviewer").value||"reviewer",Y=t.querySelector("#cmp-decision").value,K=t.querySelector("#cmp-obs").value,ce=t.querySelector("#cmp-hyp").value,te=t.querySelector("#cmp-lim").value,X=t.querySelector("#cmp-review-status"),L=t.querySelector("#cmp-previous-reviews"),O=`${v.before_capture_id??a}:${v.after_capture_id??o}`;X.textContent="",z.disabled=!0,z.textContent="Saving...";try{const{review:N}=await Z.saveReview({target_type:"comparison",target_id:O,reviewer:T,decision:Y,observations:K,hypotheses:ce,limitations:te});L.isConnected&&($=[N,...$.filter(V=>V.id!==N.id)],L.innerHTML=p(),X.textContent="Review saved.")}catch(N){X.textContent=`Failed saving review: ${N.message}`}finally{z.textContent="Save Comparison Review",z.disabled=!1}})}g()}const ae=t=>t.replaceAll("_"," ");function J(t,e={}){const n=new URLSearchParams(t);for(const[a,o]of Object.entries(e))o===null||o===""?n.delete(a):n.set(a,o);return"#/map?"+n}function i(t,e="",n=""){const a=document.createElement(t);return e&&(a.textContent=e,a.dir="auto"),n&&(a.className=n),a}function ne(t,e,n=""){const a=document.createElementNS("http://www.w3.org/2000/svg",t);for(const[o,s]of Object.entries(e))a.setAttribute(o,String(s));return n&&(a.textContent=n,a.setAttribute("unicode-bidi","plaintext")),a}function D(t,e){const n=i("a",t);return n.href=e,n}function he(t,e){const n=i("button",t,"btn btn-sm");return n.onclick=e,n}function ge(t,e,n,a){const o=i("label",t),s=i("select");s.setAttribute("aria-label",t);for(const[c,w]of e)s.add(new Option(w,c));return s.value=n,s.onchange=()=>a(s.value),o.append(s),o}async function ct(t){const e=await t.json();if(!t.ok){const n=e.detail??e.error??t.statusText;if((n==null?void 0:n.code)==="reference_conflict"){const a=o=>o.length?o.join(", "):"none";throw Error(`Approved evidence changed. Expected ${a(n.expected)}. Current ${a(n.actual)}. Reload before reviewing again.`)}throw(n==null?void 0:n.code)==="branch_head_conflict"?Error(`Branch moved from ${n.expected_revision} to ${n.actual_revision}. Reload before reviewing again.`):(n==null?void 0:n.code)==="assignment_conflict"?Error("The evidence assignment changed. Reload before reviewing again."):Error(typeof n=="string"?n:JSON.stringify(n))}return e}async function be(t){return ct(await fetch("/api/v1/history/"+t))}async function De(t,e){const n=await Je();return ct(await fetch("/api/v1/history/"+t,{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":n.token},body:JSON.stringify(e)}))}function Ve(t,e,n,a=!1){const o=new URLSearchParams({project:t});return n!==void 0&&o.set("frame",String(n)),a&&o.set("crop","true"),"/api/v1/history/observations/"+encodeURIComponent(e.id)+"/media?"+o}function ze(t,e,n=(o=>(o=e.frame)==null?void 0:o.identity.ordinal)()??0,a=!1){const s=i("img");return s.alt=e.revision+" · frame "+n,s.src=Ve(t,e,n,a),s.loading="lazy",s}let Oe=!1;async function dt(t,e){const n=window.location.hash,a=i("section","","replay-page");t.replaceChildren(a),a.append(i("h1","Game replay"));const o=i("p","Loading replay…");o.setAttribute("role","status"),a.append(o);try{const s=await Ye();if(!a.isConnected)return;if(o.textContent="",s.build){const S=i("p","","recorded-build");S.innerHTML="Recorded build "+ie(s.build),o.before(S)}const c=e.get("view")||s.start,w=Object.prototype.hasOwnProperty.call(s.views,c)?s.views[c]:void 0,y=i("div","","replay-layout"),b=i("aside","","replay-directory"),r=i("input");r.type="search",r.placeholder="Find a view",r.setAttribute("aria-label","Find a view");const m=i("ul"),l=Object.values(s.views).map(S=>{const z=i("li"),T=D(S.label,S.link);return S.key===c&&T.setAttribute("aria-current","page"),z.append(T),{row:z,text:`${S.label} ${S.key} ${S.screen} ${S.phase||""}`.toLowerCase()}});m.append(...l.map(({row:S})=>S)),r.oninput=()=>{const S=r.value.trim().toLowerCase();for(const{row:z,text:T}of l)z.hidden=!T.includes(S)},b.onkeydown=S=>{if(S.key!=="ArrowUp"&&S.key!=="ArrowDown")return;const z=S.target;if(z!==r&&!m.contains(z))return;const T=[...m.querySelectorAll("li:not([hidden]) a")];if(!T.length)return;S.preventDefault();const Y=T.indexOf(z),K=S.key==="ArrowDown"?0:T.length-1,ce=Y===-1?K:Math.max(0,Math.min(T.length-1,Y+(S.key==="ArrowDown"?1:-1)));T[ce].focus()};const u=i("details");u.append(i("summary","Full recordings"));for(const S of s.journeys)u.append(D(S.key.replaceAll("-"," "),S.link));b.append(r,m,u);const v=i("div","","replay-player");if(y.append(b,v),a.append(y),!w){o.textContent="Choose a recorded view from the list.";return}const $=i("nav","","replay-breadcrumb");$.setAttribute("aria-label","Replay path");const x=[s.start],q=new Map([[s.start,null]]);for(const S of x){if(S===c)break;for(const z of s.views[S].actions)q.has(z.target)||(q.set(z.target,S),x.push(z.target))}const p=[c];for(let S=q.get(c);S;S=q.get(S))p.unshift(S);for(const S of p)if(S===c){const z=i("span",w.label);z.setAttribute("aria-current","page"),$.append(z)}else{const z=i("span","›");z.setAttribute("aria-hidden","true"),$.append(D(s.views[S].label,s.views[S].link),z)}const g=i("div","","replay-stage");g.classList.toggle("show-hotspots",Oe);const[R,k]=w.size;g.style.aspectRatio=`${R} / ${k}`;const d=i("img");d.src=Z.getMediaUrl(w.poster),d.alt=w.label,g.append(d);const f=i("div","","replay-controls"),M=i("div","","replay-controls"),C=i("span");C.setAttribute("role","status");const _=he("Recapture this view",async()=>{_.disabled=!0,C.textContent="Recording view…";try{const{job_id:S}=await gt(w.key);for(;a.isConnected;){const{job:z}=await Z.getJob(S);if(z.status==="failed")throw new Error(z.error);if(z.status==="succeeded"){C.replaceChildren(D("Open fresh capture",z.result.capture_link));break}await new Promise(T=>setTimeout(T,1e3))}}catch(S){C.textContent=String(S instanceof Error?S.message:S)}finally{_.disabled=!1}});M.append(D("Open source capture",w.capture_link),_,C);const A=i("div","","replay-stage-header"),I=i("label","","hotspot-toggle"),E=i("input");E.type="checkbox",E.checked=Oe,E.onchange=()=>{Oe=E.checked,g.classList.toggle("show-hotspots",Oe)},I.append(E,"Show Hotspots"),A.append($),w.actions.some(S=>S.rect)&&A.append(I),v.append(A,g,f,M);let H;const j=S=>{if(H)return;const z=s.views[S.target];o.textContent=`Loading ${S.label}…`;const T=i("video");H=T,T.src=Z.getMediaUrl(S.clip),T.playsInline=!0,T.controls=!0;const Y=()=>{!a.isConnected||window.location.hash!==n||(n===z.link?dt(t,new URLSearchParams({view:z.key})):window.location.hash=z.link)};T.onended=Y,T.onplaying=()=>{o.textContent=`Playing ${S.label}…`};const K=D(`Continue to ${z.label}`,z.link);K.className="btn btn-sm",K.onclick=te=>{n!==z.link||te.metaKey||te.ctrlKey||te.shiftKey||te.altKey||(te.preventDefault(),Y())};const ce=()=>{o.textContent="Playback failed. You can still open the recorded destination."};T.onerror=ce,I.hidden=!0,g.replaceChildren(T),f.replaceChildren(K),T.focus({preventScroll:!0}),T.play().catch(te=>{te.name==="NotAllowedError"&&!T.error?o.textContent=`Press Play to watch ${S.label}.`:ce()})};for(const S of w.actions){const z=s.views[S.target],T=()=>j(S),Y=he(S.label,T);if(Y.title=`Open ${z.label}`,f.append(Y),!S.rect)continue;const[K,ce,te,X]=S.rect,L=he("",T);L.className="replay-hotspot",L.dir="auto",L.setAttribute("aria-label",S.label),L.title=S.label,Object.assign(L.style,{left:`${K/R*100}%`,top:`${ce/k*100}%`,width:`${te/R*100}%`,height:`${X/k*100}%`}),g.append(L)}const F=e.get("input");if(F!==null){const S=w.actions.find(z=>z.input===F);S?j(S):o.textContent="This action is no longer recorded for this view."}}catch(s){o.textContent=String(s instanceof Error?s.message:s)}}function _t(t){let e=[],n=null,a="",o="";t.innerHTML=`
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
  `;const s=t.querySelector("#refresh-ops-btn"),c=t.querySelector("#caller-filter"),w=t.querySelector("#status-filter"),y=t.querySelector("#ops-content");async function b(){try{e=(await Z.listOperations({limit:100})).operations||[],r()}catch(m){y.innerHTML=`<div class="notice-box danger">Failed loading operations: ${P(m.message)}</div>`}}function r(){const m=e.filter(u=>!(a&&u.caller!==a||o&&u.status!==o));if(m.length===0){y.innerHTML=`
        <div class="card" style="text-align: center; padding: 40px 20px; color: var(--text-muted);">
          No operations recorded matching filters.
        </div>
      `;return}const l=m.map(u=>{const v=n===u.id;let $=`<span class="badge badge-neutral">${u.status}</span>`;u.status==="succeeded"?$='<span class="badge badge-success">SUCCEEDED</span>':u.status==="failed"?$='<span class="badge badge-danger">FAILED</span>':u.status==="running"?$='<span class="badge badge-warning">RUNNING</span>':u.status==="interrupted"&&($='<span class="badge badge-danger">INTERRUPTED</span>');const x=u.caller==="cli"?'<span class="badge badge-neutral" style="font-weight: 600;">CLI</span>':'<span class="badge badge-info" style="font-weight: 600;">UI</span>',q=u.duration_ms!==null&&u.duration_ms!==void 0?`${u.duration_ms}ms`:"-";return`
          <tr data-op-row-id="${P(u.id)}">
            <td>${ie(u.id)}</td>
            <td dir="auto">
              <button type="button" class="btn btn-sm" data-expand-op aria-expanded="${v}">${P(u.name)}</button>
              <span class="activity-summary" dir="auto" title="${P(nt(u))}">${P(nt(u))}</span>
            </td>
            <td>${x}</td>
            <td>
              ${u.capture_id?ie(u.capture_id,"#/captures/"+encodeURIComponent(u.capture_id)):'<span style="color: var(--text-muted);">-</span>'}
            </td>
            <td>${$}</td>
            <td style="font-size: 11px; color: var(--text-muted);">${P(u.stage||"-")}</td>
            <td style="font-family: var(--font-mono); font-size: 11px;">${q}</td>
            <td style="font-size: 11px; color: var(--text-muted); white-space: nowrap;">
              ${new Date(u.started_at).toLocaleTimeString()}
            </td>
          </tr>
          ${v?`
            <tr style="background-color: var(--bg-surface-alt);">
              <td colspan="8" style="padding: 14px;">
                <div style="display: flex; flex-direction: column; gap: 8px;">
                  <div class="activity-payloads">
                    ${Ue("Input parameters",u.inputs)}
                    ${Ue("Output results",u.outputs)}
                  </div>
                  ${u.error?`
                    <div class="notice-box danger" style="margin-bottom: 0;">
                      <strong>Error:</strong> ${P(u.error)}
                    </div>
                  `:""}
                  ${u.artifact_ids&&u.artifact_ids.length>0?`
                    <div style="font-size: 12px;">
                      <strong>Generated Artifacts:</strong>
                      <div class="activity-artifacts">${u.artifact_ids.map(p=>ie(p,Z.getMediaUrl(p))).join("")}</div>
                    </div>
                  `:""}
                </div>
              </td>
            </tr>
          `:""}
        `}).join("");y.innerHTML=`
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
            ${l}
          </tbody>
        </table>
      </div>
    `,y.querySelectorAll("[data-op-row-id]").forEach(u=>{u.addEventListener("click",v=>{var q,p;const $=v.target.closest("button, a");if($&&!$.hasAttribute("data-expand-op"))return;const x=u.dataset.opRowId;n=n===x?null:x,r(),$&&((p=(q=[...y.querySelectorAll("[data-op-row-id]")].find(g=>g.dataset.opRowId===x))==null?void 0:q.querySelector("[data-expand-op]"))==null||p.focus())})})}s.onclick=()=>b(),c.onchange=()=>{a=c.value,r()},w.onchange=()=>{o=w.value,r()},b()}function nt(t){const e=t.inputs;if(t.name==="compare_captures"){const n=e.before_ms??e.at_ms??0,a=e.after_ms??e.at_ms??n,o=e.event_occurrence??0,s=e.event_name?`${e.event_name} · occurrence ${e.before_occurrence??o} vs ${e.after_occurrence??o}`:e.sim_tick!=null?`Tick ${e.sim_tick}`:`${n}ms vs ${a}ms`,c=[e.generate_clip&&"clip",e.generate_diff&&"diff"].filter(Boolean).join(" + ");return[s,c].filter(Boolean).join(" · ")}return e.at_ms!=null?`${e.at_ms}ms`:e.from_ms!=null&&e.to_ms!=null?`${e.from_ms}–${e.to_ms}ms`:Object.entries(e).filter(([n,a])=>n!=="capture_id"&&(typeof a=="string"||typeof a=="number")).slice(0,2).map(([n,a])=>`${n.replaceAll("_"," ")} ${typeof a=="string"?Ne(a):a}`).join(" · ")}const pt=t=>t.refs.filter(e=>e.kind==="branch");function Ge(t,e){return J(t,{decision:e.id,compare:null,reviewQueue:null})}function kt(t,e){return J(t,{rev:e.revision,subject:e.subject,variant:e.variant_key,obs:e.observation,frame:null,pair:null,crop:null,compare:null,decision:null,reviewQueue:null})}function ut(t,e){const n=i("li");return n.append(D(`${ae(e.action)} · ${e.reviewer} · ${e.branch} · ${e.revision}`,Ge(t,e)),i("p",e.reason),D("Open reviewed evidence",kt(t,e))),n}async function St(t,e,n){var r;const a=pt(n);if(!a.length&&!e.has("decision"))return;const o=i("details","","history-review");o.open=e.has("reviewQueue")||e.has("decision"),o.append(i("summary","Review queue")),t.append(o);const s=e.get("reviewBranch")||((r=a.find(m=>m.rev===e.get("rev")))==null?void 0:r.name)||"",c=i("div","","history-tools");c.append(ge("Review branch",[["","Select branch"],...a.map(m=>[m.name,m.name])],s,m=>{const l=a.find(u=>u.name===m);location.hash=J(e,{reviewBranch:m,rev:(l==null?void 0:l.rev)??e.get("rev"),reviewQueue:"1",decision:null,obs:null,frame:null,pair:null,crop:null})})),o.append(c);const w=e.get("decision");if(w)try{const m=await be("decisions/"+encodeURIComponent(w)+"?"+new URLSearchParams({project:n.id})),l=i("ul");l.append(ut(e,m));const u=i("p");u.innerHTML="Artifact SHA-256 "+ie(m.artifact),o.append(i("h3","Saved decision"),l,u,i("p",new Date(m.created_at).toLocaleString()),D("Decision JSON",m.address))}catch(m){o.append(i("p",String(m),"notice-box danger"))}if(!s)return;const y=i("div");o.append(y);const b=async()=>{if(!(!o.open||y.childElementCount)){y.append(i("p",`Loading ${s}…`));try{const m=new URLSearchParams({project:n.id,branch:s}),l=await be("review-queue?"+m),u=i("ul","","subject-list");for(const v of l.items){const $=i("li");$.append(D(v.key,J(e,{rev:l.revision,subject:v.subject,obs:v.observation.id,variant:v.observation.variant_key,frame:null,pair:null,crop:null,reviewBranch:s,reviewQueue:null,decision:null,compare:null})),i("span",`${ae(v.status)} · ${v.observation.variant_key}`)),v.decision&&$.append(D("View decision",Ge(e,v.decision))),u.append($)}y.replaceChildren(i("p",`${s} · ${l.revision}`),l.items.length?u:i("p","No observations to review at this branch head."))}catch(m){y.replaceChildren(i("p",String(m),"notice-box danger"))}}};o.ontoggle=()=>{b()},b()}async function Ct(t,e,n,a,o){var C;const s=pt(n);if(!s.length)return;const c=e.get("rev"),w=e.get("reviewBranch")||((C=s.find(_=>_.rev===c))==null?void 0:C.name)||"",y=s.find(_=>_.name===w),b=e.get("variant")??(o==null?void 0:o.variant_key),r=i("section","","history-review");if(r.append(i("h3","Approved evidence")),t.append(r),!y||!b){r.append(i("p","Choose a review branch and a variant to see its approved evidence."));return}const m=new URLSearchParams({project:n.id,branch:w,subject:a.id,variant:b});let l;const u=y.rev===c;try{l=await be("approved?"+m)}catch(_){r.append(i("p",String(_),"notice-box danger"));return}r.append(i("p",`${w} · ${ae(l.status)}`),D("Current reference JSON",l.address));const v=l.reference?[l.reference]:l.alternatives;if(v.length){const _=i("ul");_.append(...v.map(A=>ut(e,A))),r.append(_)}if(!u){r.append(D("Review at branch head",J(e,{rev:y.rev,obs:null,frame:null,pair:null,crop:null,compare:null,decision:null})));return}const $=(o==null?void 0:o.variant_key)===b&&a.history.some(_=>_.id===o.id)?o:null,x=new Map;$&&x.set($.id,`Selected evidence from ${$.revision} · ${$.id}`);for(const _ of v)x.has(_.observation)||x.set(_.observation,`${_.branch} · ${_.observation}`);if(!x.size)return;const q=i("form","","history-tools"),p=[];if($&&p.push(["request_changes","Request changes"]),$&&(l.status==="unapproved"||l.status==="withdrawn")&&p.push(["approve","Approve"]),(l.status==="approved"||l.status==="conflict")&&p.push(["supersede",l.status==="conflict"?"Resolve approval conflict":"Supersede approval"],["withdraw","Withdraw approval"]),!p.length)return;let g=p[0][0],R=x.keys().next().value;const k=i("input");k.required=!0,k.placeholder="Reviewer",k.setAttribute("aria-label","Reviewer");const d=i("textarea");d.required=!0,d.placeholder="Reason for decision",d.setAttribute("aria-label","Decision reason");const f=i("button","Save decision","btn btn-sm"),M=i("output");q.append(ge("Review action",p,g,_=>{g=_}),ge("Evidence for decision",[...x],R,_=>{R=_}),k,d,f,M),q.onsubmit=async _=>{_.preventDefault(),f.disabled=!0;try{const A=new URLSearchParams({project:n.id,rev:c,branch:w}),I=await De("review?"+A,{action:g,observation:R,subject:a.id,reviewer:k.value.trim(),reason:d.value.trim(),expected:l.expected}),E=Ge(e,I);location.hash===E?location.reload():location.hash=E}catch(A){M.textContent=String(A),f.disabled=!1}},r.append(q)}function ft(t,e){return J(t,{rev:e.revision,obs:e.id,variant:e.variant_key,compare:null,frame:null,pair:null,crop:null,decision:null})}function at(t,e,n,a,o){const s=i("figure");if(n.end_ms!==void 0){const w=i("video");w.controls=!0,w.preload="metadata",w.src=Ve(t.id,n)+`#t=${(n.at_ms??0)/1e3},${n.end_ms/1e3}`,s.append(w)}else s.append(ze(t.id,n,void 0,o));const c=i("figcaption",`${a} · ${n.revision} · `);return c.append(D("Open original",ft(e,n))),s.append(c),s}function je(t,e="",n,a){const o=i("input");o.type="number",o.step="any",o.min=n,a!==void 0&&(o.max=a),o.value=e,o.setAttribute("aria-label",t);const s=i("label",t);return s.append(o),{field:o,label:s}}function He(t,e=""){const n=i("input");n.value=e,n.setAttribute("aria-label",t);const a=i("label",t);return a.append(n),{field:n,label:a}}function Lt(t,e,n,a){const o=i("form","","history-tools"),s=i("select");s.setAttribute("aria-label","Motion alignment"),s.add(new Option("Common input or event","event")),s.add(new Option("Manual anchors","manual"));const c=He("Input or event",n.event===a.event?n.event:""),w=je("Event occurrence (zero-based)","0","0");w.field.step="1";const y=je("Baseline anchor (ms)","","0"),b=je("Candidate anchor (ms)","","0"),r=He("Manual anchor label"),m=je("Maximum sample gap (ms)","","0"),l=()=>{const $=s.value==="manual";for(const x of[y,b,r])x.label.hidden=!$,x.field.required=$;for(const x of[c,w])x.label.hidden=$,x.field.required=!$};l(),s.onchange=l;const u=i("button","Align motion","btn btn-sm");o.append(s,c.label,w.label,y.label,b.label,r.label,m.label,u);const v=i("div");o.onsubmit=async $=>{var q,p;$.preventDefault();const x=new URLSearchParams({project:e.id,before:n.id,after:a.id});s.value==="manual"?(x.set("before_anchor_ms",y.field.value),x.set("after_anchor_ms",b.field.value),x.set("manual_label",r.field.value.trim())):(x.set("event",c.field.value.trim()),x.set("occurrence",w.field.value)),m.field.value&&x.set("max_gap_ms",m.field.value),u.disabled=!0,v.replaceChildren(i("p","Aligning original timelines…"));try{const g=await be("motion?"+x),R=E=>E==null?"Unknown":`${Number(E.toFixed(3))} ms`,k=g.alignment_method?` · ${ae(g.alignment_method)}`:"";v.replaceChildren(i("p",`${ae(g.status)}${k}${g.manual_label?" · "+g.manual_label:""}`)),g.reason&&v.append(i("p",g.reason)),g.onset_delta_ms!=null&&v.append(i("p",`Candidate onset shift ${R(g.onset_delta_ms)}`));const d=i("table","","history-motion-table"),f=i("tr");for(const E of["Measure","Baseline","Candidate"])f.append(i("th",E));const M=i("thead");M.append(f);const C=i("tbody"),_=[g.before,g.after],A=E=>E?E.map(R).join(" to "):"Unknown",I=[["Original timeline",E=>ae(E.timing_domain??"unknown")],["Anchor",E=>R(E.anchor_ms)],["Onset after anchor",E=>R(E.onset_ms)],["Onset sampling bounds",E=>A(E.onset_range_ms)],["Active duration",E=>R(E.duration_ms)],["Recovery after anchor",E=>R(E.recovery_ms)],["Recovery sampling bounds",E=>A(E.recovery_range_ms)],["Sampling gaps (original timeline)",E=>E.sampling_gaps.map(H=>A([H.from_ms,H.to_ms])).join(", ")||"None"]];for(const[E,H]of I){const j=i("tr"),F=i("th",E);F.scope="row",j.append(F,..._.map(S=>i("td",S?H(S):"Unknown"))),C.append(j)}d.append(M,C),v.append(d);for(const[E,H]of _.entries()){if(!H)continue;const j=i("details"),F=E===0?"Baseline":"Candidate",S=E===0?n:a,z=i("ul");for(const T of H.frames){const Y=i("li",`${R(T.video_ms)} original · ${R(T.aligned_ms)} aligned · `);Y.append(D(`Frame ${T.ordinal}`,Ve(e.id,S,T.ordinal))),T.ordinal<(((q=S.frame)==null?void 0:q.identity.ordinal)??0)&&((p=Y.lastChild)==null||p.remove()),z.append(Y)}j.append(i("summary",`${F} original and aligned frame times`),z),v.append(j)}}catch(g){v.replaceChildren(i("p",String(g),"notice-box danger"))}finally{u.disabled=!1}},t.append(i("h4","Motion alignment"),o,v)}function Rt(t,e,n,a,o,s){const c=i("details","","history-edit");c.append(i("summary","Set pixel masks and tolerances"));const w=i("form","","history-tools"),y=He("Native masks [x, y, width, height]",JSON.stringify((s==null?void 0:s.masks)??[])),b=je("Channel tolerance (0–255)",String((s==null?void 0:s.channel_tolerance)??0),"0","255");b.field.step="1";const r=je("Allowed changed pixels (%)",String(((s==null?void 0:s.allowed_changed_ratio)??0)*100),"0","100"),m=He("Policy reason");m.field.required=!0;const l=i("output"),u=i("button","Save pixel policy","btn btn-sm");w.append(y.label,b.label,r.label,m.label,u,l),w.onsubmit=async v=>{v.preventDefault(),u.disabled=!0;try{await De("policy?"+new URLSearchParams({project:e.id,rev:o}),{subject:a,variant:n.variant,masks:JSON.parse(y.field.value),channel_tolerance:Number(b.field.value),allowed_changed_ratio:Number(r.field.value)/100,reason:m.field.value.trim()}),location.reload()}catch($){l.textContent=String($),u.disabled=!1}},c.append(w),t.append(c)}async function Mt(t,e,n,a,o){var q,p,g,R;const s=e.get("rev"),c=i("details","","history-comparison");c.open=e.has("compare"),c.append(i("summary","Compare revisions")),t.append(c);const w=i("form","","history-tools"),y=i("select");y.setAttribute("aria-label","Comparison mode");for(const[k,d]of[["previous","Previous recorded version"],["pair","Revision pair"],["merge_base","Against merge base"],["approved","Against approved evidence"]])y.add(new Option(d,k));y.value=e.get("compare")||"previous";const b=i("select");b.setAttribute("aria-label","Comparison target");const r=()=>{b.hidden=y.value==="previous";const d=(y.value==="approved"?n.refs.filter(f=>f.kind==="branch"):n.refs).map(f=>[f.name,`${f.kind} · ${f.name}`]);y.value!=="approved"&&d.push(...n.revisions.filter(f=>f!==s).map(f=>[f,f])),b.replaceChildren(...d.map(([f,M])=>new Option(M,f))),d.some(([f])=>f===e.get("against"))&&(b.value=e.get("against"))};r(),y.onchange=r;const m=i("button","Compare","btn btn-sm");w.append(y,b,m),w.onsubmit=k=>{k.preventDefault(),(b.hidden||b.value)&&(location.hash=J(e,{compare:y.value,against:b.hidden?null:b.value,pixelView:null,pair:null}))},c.append(w);const l=e.get("compare"),u=e.get("against");if(!l||l!=="previous"&&!u)return;const v=e.get("pixelView")||"pair",$=v==="crop",x=new URLSearchParams({project:n.id,head:s,subject:a.id,mode:l,crop:String($)});u&&x.set(l==="approved"?"branch":"base",u),e.has("variant")&&x.set("variant",e.get("variant")),(o==null?void 0:o.revision)===s&&a.history.some(k=>k.id===o.id)&&(!e.has("variant")||e.get("variant")===o.variant_key)&&x.set("head_observation",o.id);try{const k=await be("compare?"+x);c.append(i("p",`Comparison · ${ae(k.status)}`)),k.reason&&c.append(i("p",k.reason));for(const A of k.first_observed_changes){const I=(q=A.unobserved_revisions)!=null&&q.length?` · Unsampled revisions ${A.unobserved_revisions.join(", ")}`:"",E=A.previous_revisions.join(", "),H=i("p","First observed change at ");H.append(D(A.revision,A.address),` · Previous samples ${E}${I}`),c.append(H)}if(k.status==="conflict"&&((p=k.approved_reference)!=null&&p.alternatives.length)){const A=i("ul");for(const I of k.approved_reference.alternatives){const E=i("li");E.append(D(`${I.branch} · ${ae(I.action)} · ${I.observation}`,J(e,{decision:I.id,compare:null}))),A.append(E)}c.append(A)}for(const[A,I]of[["Baseline",k.base],["Candidate",k.head]]){if(I!=null&&I.exact)continue;const E=i("p",`${A} · No exact evidence${I!=null&&I.revision?` at ${I.revision}`:""}. `,"history-gap");for(const[H,j]of((I==null?void 0:I.nearest_ancestors)??[]).entries())H&&E.append(" · "),E.append(D("View ancestor at "+j.revision,ft(e,j)));c.append(E)}const d=(g=k.base)==null?void 0:g.exact,f=k.head.exact;if(!d||!f)return;const M=i("div","","history-native-pair"),C=k.pixels,_=d.end_ms!==void 0&&f.end_ms!==void 0;if(C&&c.append(ge("Pixel view",[["pair","Side by side"],["overlay","Overlay"],["diff","Diff"],["crop","Marked region"]],v,A=>{location.hash=J(e,{pixelView:A})})),C!=null&&C.visuals&&(v==="overlay"||v==="diff")){const A=i("img");A.alt=v==="overlay"?"Baseline and candidate blended equally":"Pixel differences above tolerance",A.src=C.visuals[v],M.append(A)}else M.append(at(n,e,d,"Baseline",$&&(C==null?void 0:C.status)==="compared"),at(n,e,f,"Candidate",$&&(C==null?void 0:C.status)==="compared"));if(c.append(M),_&&Lt(c,n,d,f),C){if(C.status==="compared"){c.append(i("p",`${(R=C.dimensions)==null?void 0:R.join(" × ")} native pixels · ${C.changed_pixels} of ${C.compared_pixels} changed · ${C.masked_pixels} masked`),i("p",C.nominate_for_review?"Pixel changes exceed the review tolerance.":"Pixel changes within tolerance."));for(const[A,I]of Object.entries(C.variation??{})){if(!I.repeats)continue;const E=H=>`${(H*100).toPrecision(3)}%`;c.append(i("p",`${A} repeat variation · ${I.repeats} independent runs · ${E(I.min_changed_ratio)}–${E(I.max_changed_ratio)}`))}}else c.append(i("p",`Pixels · ${ae(C.status)}${C.reason?" · "+C.reason:""}`,"history-gap"));C.policy&&c.append(i("p",`Policy from ${C.policy.revision} · ${C.policy.reason}`)),Rt(c,n,f,a.id,s,C.policy)}}catch(k){c.append(i("p",String(k),"notice-box danger"))}}const At=["observed","added","changed","unchanged","missing","never_observed","retired"];function Fe(t,e){var n;return J(t,{subject:e.id,obs:((n=e.observation)==null?void 0:n.id)??null,frame:null,pair:null,crop:null})}function mt(t,e,n){const a=new Map(e.map(p=>[p.id,p])),o=new Set(t.map(p=>p.id));function s(p){if(!p)return;const g=a.get(p);g&&(o.add(p),g.inside.forEach(s))}for(const p of t)p.inside.forEach(s),s(p.source),s(p.target);const c=e.filter(p=>o.has(p.id)&&p.kind!=="transition"),w=new Set(c.map(p=>p.id)),y=new Map;for(const p of c)for(const g of p.inside)y.has(g)||y.set(g,[]),y.get(g).push(p);const b=t.filter(p=>p.kind==="transition"),r=new Map;let m=16;const l=ne("svg",{xmlns:"http://www.w3.org/2000/svg",role:"group","aria-label":"Screen map"}),u=ne("g",{});function v(p){return ne("a",{href:Fe(n,p),tabindex:0,"aria-label":p.label+", "+ae(p.coverage)})}const $=Math.max(284,...c.map(p=>p.label.length*9+72));function x(p,g){const R=12+Math.min(g,3)*16,k=v(p);if(r.has(p.id)){k.append(ne("text",{x:R+9,y:m+15,fill:"#2455a1","font-size":13},"↳ "+p.label+" (shared)")),u.append(k),m+=27;return}r.set(p.id,m+22),k.append(ne("rect",{x:R,y:m,width:$-R,height:54,rx:6,fill:p.coverage==="observed"?"#f1f5f9":"#fdf8ed",stroke:"#94a3b8","stroke-dasharray":p.status==="proposed"?"4 3":""}),ne("text",{x:R+10,y:m+22,fill:"#172338","font-size":15},p.label),ne("text",{x:R+10,y:m+41,fill:"#475569","font-size":11},[p.kind,p.status,ae(p.coverage)].join(" · "))),u.append(k),m+=66;for(const d of y.get(p.id)??[])x(d,g+1)}for(const p of c.filter(g=>!g.inside.some(R=>w.has(R))))x(p,0);const q=$+40+b.length*22+Math.max(160,...b.map(p=>p.label.length*9));return b.forEach((p,g)=>{const R=r.get(p.source??""),k=r.get(p.target??"");if(R===void 0||k===void 0)return;const d=$+22+g*22,f=v(p),M=k+12,C=`M${$} ${R} H${d} V${M} H${$+2} m7 -4 -7 4 7 4`,_=p.label+" · "+ae(p.coverage);f.append(ne("path",{d:C,fill:"none",stroke:"#4d75ad","stroke-width":2}),ne("path",{d:C,fill:"none",stroke:"transparent","stroke-width":12}),ne("text",{x:d+5,y:(R+M)/2,fill:"#2455a1","font-size":12,stroke:"#fff","stroke-width":3,"paint-order":"stroke"},_)),l.append(f)}),l.setAttribute("viewBox",`0 0 ${q} ${m}`),l.setAttribute("width",String(q)),l.setAttribute("height",String(m)),l.append(u),l}function jt(t,e,n,a){const o=ne("svg",{xmlns:"http://www.w3.org/2000/svg","font-family":"sans-serif"}),s=["Visual map · "+a+" · "+n.get("rev"),["variant","q","status","flow"].filter(r=>n.has(r)).map(r=>r+"="+n.get(r)).join(" · "),"Coverage: observed here · missing here · never observed · retired"];let c=24,w=720;for(const r of s.filter(Boolean))o.append(ne("text",{x:12,y:c},r)),w=Math.max(w,r.length*9),c+=25;for(const[r,m]of t){o.append(ne("text",{x:12,y:c},r));const l=mt(m,e,n);l.querySelectorAll("a").forEach(u=>u.removeAttribute("href")),l.setAttribute("y",String(c+=8)),o.append(l),c+=Number(l.getAttribute("height"))+20,w=Math.max(w,Number(l.getAttribute("width")))}o.setAttribute("width",String(w)),o.setAttribute("height",String(c));const y=new Blob([new XMLSerializer().serializeToString(o)],{type:"image/svg+xml"}),b=D("Download diagram",URL.createObjectURL(y));b.download="visual-map.svg",b.click(),setTimeout(()=>URL.revokeObjectURL(b.href),1e3)}function it(t){const e=i("details","","history-group"),n=i("summary","Unassigned recordings");e.append(n);const a=new URLSearchParams;t.has("project")&&a.set("project",t.get("project"));const o=be("inbox?"+a);return o.then(s=>{n.append(" ",i("span",String(s.length),"badge badge-neutral"))},s=>{e.children.length===1&&e.append(i("p",String(s),"notice-box danger"))}),e.ontoggle=async()=>{if(!e.open||e.children.length>1)return;e.ontoggle=null;const s=i("p","Loading recordings…");e.append(s);try{const c=await o;if(!c.length){s.textContent="All indexed recordings have an assignment.";return}const w=new Map;for(const m of c){const l=m.scenario||"Unspecified";w.has(l)||w.set(l,[]),w.get(l).push(m)}const y=new Map,b=[];for(const[m,l]of[...w].sort(([u],[v])=>u.localeCompare(v))){const u=i("details","","recording-group"),v=i("summary",m);v.append(" ",i("span",String(l.length),"badge badge-neutral"));const $=i("ul","","subject-list");for(const{capture_id:x}of l){const q=i("li");q.innerHTML=ie(x,"#/captures/"+encodeURIComponent(x)),b.push({row:q,id:x}),$.append(q)}u.append(v,$),e.append(u)}s.remove();const r=await Ye().catch(()=>null);for(const m of Object.values((r==null?void 0:r.views)??{})){const l=m.capture_id??m.capture_link.split("?")[0].split("/").pop();l&&!y.has(l)&&y.set(l,m.link)}for(const{row:m,id:l}of b){const u=y.get(l);u&&m.append(D("Replay",u))}}catch(c){s.textContent=String(c),s.className="notice-box danger"}},e}async function qt(t,e){const n=new URLSearchParams({project:e.get("project"),head:e.get("rev")});e.has("variant")&&n.set("variant",e.get("variant"));const a=i("p");a.setAttribute("role","status");const o=i("ul","","history-items");let s=0,c=0;const w=he("Load more comparisons",()=>{y()});t.append(a,o,w);async function y(){var b;w.disabled=!0,a.textContent="Checking stored observations…";try{const r=await be("query/diff?"+n);for(const m of r.items){const l=i("li"),u=D("",m.address);for(const v of[m.baseline,m.candidate]){if(!v)continue;const $=i("img");$.src=v.original.url+"&frame="+(((b=v.frame)==null?void 0:b.ordinal)??0),$.alt=v.revision,$.loading="lazy",u.append($)}u.append(i("span",m.label)),l.append(u,i("small",[ae(m.status),m.candidate.variant_key,m.reason].filter(Boolean).join(" · "))),o.append(l),m.status==="changed"&&(c+=1)}s+=r.checked,a.textContent=s?`${c} changed · ${s} checked`:"No recorded observations for this selection.",w.hidden=!r.next_cursor,r.next_cursor&&n.set("cursor",r.next_cursor)}catch(r){a.textContent=String(r),w.textContent="Retry"}finally{w.disabled=!1}}await y()}async function Tt(t,e){var n;try{const a=await be("projects");if(!a.length){const d=i("p");d.innerHTML="No mapped subjects yet. Import a map with "+ie("framediff history apply")+".",t.append(d,it(e));return}const o=e.get("project"),s=o?a.find(d=>d.id===o||d.name===o):a[0];if(!s)throw Error("Unknown project");const c=s.name,w=e.get("rev")||s.revisions[0],y=new URLSearchParams(e);y.set("project",s.id),y.set("rev",w);const b=s.refs.find(d=>d.name===w&&d.kind==="branch");b&&y.set("reviewBranch",b.name);const r={obs:null,frame:null,pair:null,crop:null},m=d=>{location.hash=J(y,d)},l=i("div","","history-tools");if(l.append(ge("Project",a.map(d=>[d.id,d.name]),s.id,d=>{location.hash=J(new URLSearchParams,{project:d,mode:e.get("mode")})}),ge("Revision",[...s.revisions.map(d=>[d,d]),...s.refs.map(d=>[d.name,d.kind+" · "+d.name])],w,d=>{var f;return m({...r,rev:d,reviewBranch:((f=s.refs.find(M=>M.name===d&&M.kind==="branch"))==null?void 0:f.name)??null})}),ge("Variant",[["","All observed variants"],...s.variants.map(d=>[d,d])],e.get("variant")??"",d=>m({...r,variant:d}))),t.append(l),e.get("mode")==="diff"){await qt(t,y);return}const u=new URLSearchParams({project:s.id,rev:w});e.has("variant")&&u.set("variant",e.get("variant"));const v=await be("map?"+u);y.set("rev",v.revision),await St(t,y,s);let $;if(e.has("subject"))if($=v.subjects.find(d=>d.id===e.get("subject")),$){u.set("subject",$.id);const d=y.get("reviewBranch")||((n=s.refs.find(M=>M.kind==="branch"&&M.rev===v.revision))==null?void 0:n.name);d&&s.refs.some(M=>M.kind==="branch"&&M.name===d&&M.rev===v.revision)&&u.set("branch",d);const f=await be("map?"+u);await Et(t,y,f,v.subjects,s)}else t.append(i("p","This subject is absent from the selected revision."));const x=i("form","","history-tools"),q=i("input");q.type="search",q.placeholder="Search labels, keys and aliases",q.setAttribute("aria-label","Search subjects"),q.value=e.get("q")??"",x.onsubmit=d=>{d.preventDefault(),m({q:q.value.trim()})};const p=e.get("flow")??"",g=[...new Set(v.subjects.map(d=>d.flow||"Ungrouped"))].sort(),R=e.get("status")??"";x.append(q,ge("Flow",[["","All flows"],...g.map(d=>[d,d])],p,d=>m({flow:d})),ge("Coverage",[["","All coverage"],...At.map(d=>[d,ae(d)])],R,d=>m({status:d})),ge("View",[["graph","Graph"],["list","List"]],e.get("view")||"graph",d=>m({view:d}))),t.append(x);const k=new Map;for(const d of v.subjects){const f=d.flow||"Ungrouped";p&&p!==f||R&&R!==d.coverage&&R!==d.change||[d.label,d.key,...d.aliases].join(" ").toLowerCase().includes(q.value.toLowerCase())&&(k.has(f)||k.set(f,[]),k.get(f).push(d))}k.size?t.append(he("Export diagram",()=>jt(k,v.subjects,y,c))):t.append(i("p","No mapped subjects match these filters."));for(const[d,f]of k){const M=i("details","","history-group"),C=JSON.stringify(["gobs-flow",c,d]);M.open=sessionStorage.getItem(C)!=="closed",M.append(i("summary",d+" · "+f.length));const _=i("div");M.append(_);let A=100;const I=()=>{_.replaceChildren();const E=f.slice(0,A);if(e.get("view")==="list"){const H=i("ul","","subject-list");for(const j of E){const F=i("li");F.append(D(j.label,Fe(y,j)),i("span",[j.kind,j.status,ae(j.coverage),j.change].filter(Boolean).join(" · "))),H.append(F)}_.append(H)}else _.append(mt(E,v.subjects,y));f.length>A&&_.append(he(`Show more subjects (${A} of ${f.length})`,()=>{A+=100,I()}))};M.ontoggle=()=>{sessionStorage.setItem(C,M.open?"open":"closed"),M.open&&!_.hasChildNodes()&&I()},M.open&&I(),t.append(M)}t.append(it(y))}catch(a){t.append(i("p",String(a),"notice-box danger"))}}async function Et(t,e,n,a,o){var q;const s=e.get("project"),c=i("article","","history-drawer"),w={subject:null,obs:null,frame:null,pair:null,crop:null},y=i("nav","","history-crumbs");y.setAttribute("aria-label","Breadcrumb"),y.append(D("Map",J(e,w)),document.createTextNode(" / "),D(n.flow||"Ungrouped",J(e,{...w,flow:n.flow||"Ungrouped"})));for(const p of n.inside){const g=a.find(R=>R.id===p);g&&y.append(document.createTextNode(" / "),D(g.label,Fe(e,g)))}y.append(document.createTextNode(" / "+n.label)),c.append(y,i("h2",n.label),i("p",[n.key,n.kind,n.status,ae(n.coverage),n.change].filter(Boolean).join(" · "))),t.append(c);for(const[p,g]of[["From",n.source?[n.source]:[]],["To",n.target?[n.target]:[]],["Contained in",n.inside],["Predecessors",n.predecessors]]){if(!g.length)continue;const R=i("p",p+" ");g.forEach(k=>{const d=a.find(f=>f.id===k);d&&R.append(D(d.label,Fe(e,d)),document.createTextNode(" "))}),c.append(R)}const b=e.get("obs");let r=b?n.history.find(p=>p.id===b):n.observation;if(b&&!r)try{r=await be("observations/"+encodeURIComponent(b)+"?"+new URLSearchParams({project:s})),c.append(i("p","Bookmarked evidence with a different current assignment.","history-gap"))}catch{}if(b&&!r&&c.append(i("p","This observation is unavailable in the selected subject history.")),r){e.set("obs",r.id),t.isConnected&&history.replaceState(null,"",J(e));const p=((q=r.frame)==null?void 0:q.identity.ordinal)??0,g=r.last_frame??0,R=Number(e.get("frame")??p);if(!Number.isInteger(R)||R<p||R>g)throw Error("Frame outside marked interval");const k=e.get("crop")==="1",d=r.revision!==e.get("rev")?"Inherited from "+r.revision:"Observed at "+r.revision,f=e.has("variant")&&r.variant_key!==e.get("variant");c.append(i("p",d+(f?" · Alternate variant "+r.variant_key:""),r.revision!==e.get("rev")||f?"history-gap":"")),r.assignment&&c.append(i("p","Assignment correction · "+r.assignment.reason));const M=i("div","","history-actions"),C=n.history.find(_=>_.id===e.get("pair"));if(e.has("pair")&&!C)throw Error("Unknown comparison observation");if(C){const _=i("div","","history-pair");for(const A of[C,r]){const I=i("figure");I.append(ze(s,A,A===r?R:void 0,k),i("figcaption",A.revision+" · "+A.variant_key)),_.append(I)}c.append(_),M.append(D("Back to observation",J(e,{pair:null})))}else if(r.end_ms!==void 0&&!e.has("frame")&&!k){const _=i("video");_.controls=!0,_.preload="metadata";const A=Math.max(0,(r.at_ms??0)-250)/1e3,I=Math.min(r.media.duration_ms??r.end_ms,r.end_ms+250)/1e3;_.src=Ve(s,r)+`#t=${A},${I}`,_.ontimeupdate=()=>{_.currentTime>=I&&_.pause()},_.onplay=()=>{(_.currentTime<A||_.currentTime>=I-.01)&&(_.currentTime=A)},c.append(_,i("p",`Marked interval ${r.at_ms}–${r.end_ms} ms · playback ${A*1e3}–${Math.round(I*1e3)} ms`))}else c.append(ze(s,r,R,k));r.frame&&(R>p&&M.append(D("Previous frame",J(e,{frame:String(R-1)}))),M.append(D("Frame "+R,J(e,{frame:String(R)}))),R<g&&M.append(D("Next frame",J(e,{frame:String(R+1)}))),r.end_ms!==void 0&&M.append(D("Play interval",J(e,{frame:null,crop:null,pair:null})))),r.region&&M.append(D(k?"Full frame":"Crop to region",J(e,{crop:k?null:"1"}))),c.append(M)}if(n.history.length){c.append(i("h3","Observation history"));const p=i("ul","","history-items");for(const g of n.history){const R=i("li"),k=D("",J(e,{obs:g.id,frame:null,crop:null,pair:null}));k.append(ze(s,g),i("span",g.revision+" · "+g.variant_key));const d=g.captured_at||g.created_at,f=g.branch_review?`${ae(g.branch_review.status)} on ${g.branch_review.branch}`:void 0,M=g.review?`Earlier review · ${ae(g.review.decision)}`:void 0;R.append(k,i("small",[g.method,f??M??"No review in this view",(g.captured_at?"captured ":"indexed ")+new Date(d).toLocaleString()].join(" · "))),r&&g.id!==r.id&&R.append(D("Compare frames",J(e,{pair:g.id}))),p.append(R)}c.append(p)}await Ct(c,e,o,n,r),await Mt(c,e,o,n,r);const m=i("details","","history-edit");m.append(i("summary","Correct subject or links"));const l=i("form","","history-tools"),u=i("input");u.value=n.label,u.required=!0,u.setAttribute("aria-label","Subject label"),l.append(u);const v={};if(n.kind==="transition")for(const p of["source","target"])l.append(ge(p==="source"?"From":"To",a.map(g=>[g.id,g.label]),n[p]??"",g=>{v[p]=g}));else{const p=i("label","Contained in"),g=i("select");g.multiple=!0;for(const R of a.filter(k=>k.id!==n.id&&k.kind!=="transition"))g.add(new Option(R.label,R.id,!1,n.inside.includes(R.id)));g.onchange=()=>{v.inside=[...g.selectedOptions].map(R=>R.value)},p.append(g),l.append(p)}const $=i("button","Save correction","btn btn-sm"),x=i("output");if(l.append($,x),l.onsubmit=async p=>{p.preventDefault(),$.disabled=!0;try{await De("subject?"+new URLSearchParams({project:s,rev:e.get("rev")}),{op:"relink",subject:n.id,label:u.value,...v}),location.reload()}catch(g){x.textContent=String(g),$.disabled=!1}},m.append(l),c.append(m),r&&n.history.some(p=>p.id===r.id)){const p=r,g=i("details","","history-edit"),R=i("form","","history-tools"),k=i("select");k.setAttribute("aria-label","New subject");for(const C of a.filter(_=>_.id!==n.id&&_.coverage!=="retired"))k.add(new Option(C.label,C.id));if(!k.options.length)return;g.append(i("summary","Correct evidence assignment"));const d=i("input");d.setAttribute("aria-label","Correction reason"),d.placeholder="Reason for reassignment",d.required=!0;const f=i("button","Reassign observation","btn btn-sm"),M=i("output");R.append(k,d,f,M),R.onsubmit=async C=>{C.preventDefault(),f.disabled=!0;try{await De("assignment?"+new URLSearchParams({project:s,rev:e.get("rev")}),{observation:p.id,subject:k.value,reason:d.value}),location.hash=J(e,{subject:k.value,pair:null})}catch(_){M.textContent=String(_),f.disabled=!1}},g.append(R),c.append(g)}}function It(t){const e=[t.start],n=new Map([[t.start,0]]);for(const L of e)for(const O of t.views[L].actions)n.has(O.target)||(n.set(O.target,n.get(L)+1),e.push(O.target));const a=e.flatMap(L=>t.views[L].actions.map(O=>({source:L,action:O,forward:n.get(O.target)>n.get(L)}))),o=a.filter(L=>L.forward),s=a.filter(L=>!L.forward),c=(L,O)=>o.filter(({source:N,action:V})=>(O==="source"?N:V.target)===L).length,w=216,y=172,b=200,r=new Map,m=new Map(e.map(L=>{const O=n.get(L),N=r.get(O)??0;return r.set(O,N+1),[L,{x:24+O*(w+b),y:24+N*(y+32)}]})),l=48+r.size*w+(r.size-1)*b,u=48+Math.max(...r.values())*(y+32)-32,v=i("div","","route-view"),$=i("div","","route-toolbar"),x=i("div","","route-panel");x.setAttribute("role","region"),x.setAttribute("aria-label","Recorded route graph. Use arrow keys to pan."),x.tabIndex=0;const q=i("div","","route-graph");q.style.width=`${l}px`,q.style.height=`${u}px`;const p=ne("svg",{width:l,height:u,"aria-hidden":"true"}),g=ne("defs",{}),R=ne("marker",{id:"route-arrow",markerWidth:8,markerHeight:8,refX:8,refY:4,orient:"auto",markerUnits:"userSpaceOnUse"});R.append(ne("path",{d:"M0 0 L8 4 L0 8 Z",fill:"currentColor"})),g.append(R),p.append(g),v.append($,x),x.append(q),q.append(p);const k=[],d=new Map;let f,M,C;function _(){const L=f??M??C;for(const{source:O,target:N,nodes:V}of k){const G=L===O||L===N;for(const de of V)de.classList.toggle("route-dimmed",!!L&&!G),de.classList.toggle("route-connected",G)}}const A=({source:L,action:O},N)=>{const V=D(N,"#/replay?"+new URLSearchParams({view:L,input:O.input}));return V.dir="auto",V.title=`${O.label} · ${t.views[L].label} → ${t.views[O.target].label}`,V};for(const L of e){const O=t.views[L],{x:N,y:V}=m.get(L),G=i("div","","route-node");Object.assign(G.style,{left:`${N}px`,top:`${V}px`,width:`${w}px`,height:`${y}px`});const de=D("",O.link);de.className="route-card";const oe=i("img");oe.alt="",oe.src=Z.getMediaUrl(O.poster),oe.draggable=!1;const $e=i("strong",O.label);$e.dir="auto",$e.title=O.label,de.append(oe,$e),L===t.start&&de.append(i("span","Start","route-start")),G.append(de);const ke=i("div","","route-node-controls"),se=he("◎",()=>{C=C===L?void 0:L;for(const[Q,Ae]of d)Ae.setAttribute("aria-pressed",String(Q===C));_()});se.title="Isolate edges for "+O.label,se.setAttribute("aria-label",se.title),se.setAttribute("aria-pressed","false"),d.set(L,se),ke.append(se);const ue=s.filter(Q=>Q.source===L||Q.action.target===L);if(ue.length){const Q=i("details","","route-returns");Q.append(i("summary",`↩ ${ue.length} ${ue.length===1?"return":"returns"}`));const Ae=i("div");for(const ye of ue){const Te=ye.source===L,Ee=t.views[Te?ye.action.target:ye.source],_e=A(ye,`${ye.action.label} · ${Te?"→":"←"} ${Ee.label}`);Ae.append(_e),k.push({source:ye.source,target:ye.action.target,nodes:[_e]})}Q.append(Ae),Q.ontoggle=()=>G.classList.toggle("route-menu-open",Q.open),ke.append(Q)}G.append(ke),G.onpointerenter=()=>{f=L,_()},G.onpointerleave=()=>{f=void 0,_()},G.addEventListener("focusin",()=>{M=L,_()}),G.addEventListener("focusout",Q=>{G.contains(Q.relatedTarget)||(M=void 0,_())}),q.append(G)}const I=new Map,E=new Map,H=(L,O,N)=>{const V=(L.get(O)??0)+1;return L.set(O,V),(V-(N+1)/2)*Math.min(28,(y-28)/N)};for(const L of o){const{source:O,action:N}=L,V=m.get(O),G=m.get(N.target),de=V.x+w,oe=G.x,$e=V.y+y/2+H(I,O,c(O,"source")),ke=G.y+y/2+H(E,N.target,c(N.target,"target")),se=(de+oe)/2,ue=ne("path",{d:`M${de} ${$e} H${se} C${oe-20} ${$e} ${se} ${ke} ${oe} ${ke}`,"marker-end":"url(#route-arrow)",class:"route-line"});p.append(ue);const Q=A(L,N.label);Q.className="route-action",Object.assign(Q.style,{left:`${se}px`,top:`${$e}px`}),q.append(Q),k.push({source:O,target:N.target,nodes:[ue,Q]})}let j=1,F=0,S=0;const z=i("output","100%");z.setAttribute("aria-label","Graph zoom");const T=()=>Math.min(1,x.clientWidth/l,x.clientHeight/u),Y=()=>{const L=(O,N)=>N>=0?N/2:Math.max(N,Math.min(0,O));F=L(F,x.clientWidth-l*j),S=L(S,x.clientHeight-u*j),q.style.transform=`translate(${F}px, ${S}px) scale(${j})`,z.textContent=`${Math.round(j*100)}%`},K=(L,O=x.clientWidth/2,N=x.clientHeight/2)=>{const V=Math.max(Math.min(.25,T()||.25),Math.min(2,L));F=O-(O-F)*V/j,S=N-(N-S)*V/j,j=V,Y()},ce=he("−",()=>K(j/1.25));ce.setAttribute("aria-label","Zoom out");const te=he("+",()=>K(j*1.25));te.setAttribute("aria-label","Zoom in"),$.append(he("Fit to Screen",()=>K(T())),ce,z,te),x.addEventListener("wheel",L=>{L.preventDefault();const O=x.getBoundingClientRect();K(j*(L.deltaY<0?1.12:1/1.12),L.clientX-O.left,L.clientY-O.top)},{passive:!1}),x.onkeydown=L=>{if(L.target!==x)return;const O={ArrowLeft:[50,0],ArrowRight:[-50,0],ArrowUp:[0,50],ArrowDown:[0,-50]}[L.key];O&&(L.preventDefault(),F+=O[0],S+=O[1],Y())};let X;return x.onpointerdown=L=>{!L.isPrimary||L.button!==0||L.target.closest("button, summary, .route-returns")||(X={id:L.pointerId,startX:L.clientX,startY:L.clientY,x:F,y:S,moved:!1})},x.onpointermove=L=>{if(!X||L.pointerId!==X.id)return;const O=L.clientX-X.startX,N=L.clientY-X.startY;!X.moved&&Math.hypot(O,N)<5||(X.moved||x.setPointerCapture(X.id),X.moved=!0,F=X.x+O,S=X.y+N,Y())},x.onpointerup=x.onpointercancel=()=>{X=void 0},x.onpointerleave=()=>{X!=null&&X.moved||(X=void 0)},x.ondragstart=L=>L.preventDefault(),x.addEventListener("focusin",L=>{x.scrollLeft=x.scrollTop=0;const O=L.target.closest(".route-node, .route-action");if(!O)return;const N=O.getBoundingClientRect(),V=x.getBoundingClientRect();F+=N.left<V.left?V.left-N.left:Math.min(0,V.right-N.right),S+=N.top<V.top?V.top-N.top:Math.min(0,V.bottom-N.bottom),Y()}),requestAnimationFrame(Y),v}async function Bt(t,e){const n=i("section","","container history-view"),a=i("nav","","map-modes");a.setAttribute("aria-label","Visual map views");const o=D("Recorded routes","#/map?mode=routes"),s=D("Visual history","#/map?mode=history"),c=D("Visual diff",J(new URLSearchParams,{mode:"diff",project:e.get("project"),rev:e.get("rev"),variant:e.get("variant")}));a.append(o,s,c),n.append(i("h1","Visual map"),a),t.replaceChildren(n);const w=e.get("mode"),y=()=>(o.removeAttribute("aria-current"),(w==="diff"?c:s).setAttribute("aria-current","page"),Tt(n,e));if(w!=="routes"&&e.size)return y();o.setAttribute("aria-current","page");const b=i("section","","recorded-routes");n.append(b);const r=async()=>{const m=i("p","Loading recorded routes…");m.setAttribute("role","status"),b.replaceChildren(m);try{const l=await Ye();if(!n.isConnected)return;const u=It(l);if(b.replaceChildren(u),l.build){const v=i("p","","recorded-build");v.innerHTML="Recorded build "+ie(l.build),b.prepend(v)}}catch(l){if(!n.isConnected)return;l instanceof lt&&l.status===404?w==="routes"?m.textContent=l.message:(b.remove(),await y()):(m.className="notice-box danger",m.textContent=`Could not load recorded routes. ${l instanceof Error?l.message:l}`,b.append(he("Retry",r)))}};await r()}const st=document.getElementById("app");async function Ot(){let t=null;try{t=(await Je()).project}catch(a){console.warn("Could not load session project info:",a)}st.innerHTML=`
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
                <span>${P(t.project_id)}</span>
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
  `,vt(st);const e=document.getElementById("copy-link-btn");e.onclick=()=>{navigator.clipboard.writeText(window.location.href),e.textContent="Copied!",setTimeout(()=>{e.innerHTML=`
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
        Copy Link
      `},2e3)};function n(){var y,b,r,m,l;const a=document.createElement("div");document.getElementById("main-content").replaceChildren(a);const o=window.location.hash||"#/captures",[s,c]=o.slice(1).split("?"),w=new URLSearchParams(c||"");if(document.querySelectorAll(".nav-link").forEach(u=>u.classList.remove("active")),s==="/map"?(y=document.getElementById("nav-map"))==null||y.classList.add("active"):s==="/replay"?(b=document.getElementById("nav-replay"))==null||b.classList.add("active"):s.startsWith("/compare")?(r=document.getElementById("nav-compare"))==null||r.classList.add("active"):s.startsWith("/activity")?(m=document.getElementById("nav-activity"))==null||m.classList.add("active"):(l=document.getElementById("nav-captures"))==null||l.classList.add("active"),s==="/map")Bt(a,w);else if(s==="/replay")dt(a,w);else if(s.startsWith("/captures/")){const u=decodeURIComponent(s.slice(10));yt(a,u,w)}else s==="/compare"?$t(a,w):s==="/activity"?_t(a):ht(a)}window.addEventListener("hashchange",n),n()}Ot();
