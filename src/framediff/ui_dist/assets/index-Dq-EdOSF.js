(function(){const e=document.createElement("link").relList;if(e&&e.supports&&e.supports("modulepreload"))return;for(const r of document.querySelectorAll('link[rel="modulepreload"]'))a(r);new MutationObserver(r=>{for(const s of r)if(s.type==="childList")for(const l of s.addedNodes)l.tagName==="LINK"&&l.rel==="modulepreload"&&a(l)}).observe(document,{childList:!0,subtree:!0});function n(r){const s={};return r.integrity&&(s.integrity=r.integrity),r.referrerPolicy&&(s.referrerPolicy=r.referrerPolicy),r.crossOrigin==="use-credentials"?s.credentials="include":r.crossOrigin==="anonymous"?s.credentials="omit":s.credentials="same-origin",s}function a(r){if(r.ep)return;r.ep=!0;const s=n(r);fetch(r.href,s)}})();const z=t=>String(t).replace(/[&<>"']/g,e=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[e]);function Ne(t,e=8){return t.replace(/[a-f0-9]{64}(?![a-f0-9])/gi,n=>n.slice(0,e))}function ot(t,e,n=!1){return`<button type="button" class="btn btn-sm copy-control ${n?"copy-icon":""}"
    data-copy="${z(t)}" title="${z(e)}" aria-label="${z(e)}">${n?"⧉":z(e)}</button>`}function ae(t,e,n=8){const a=e?"a":"code";return`<span class="identifier" dir="ltr"><${a} title="${z(t)}"${e?` href="${z(e)}"`:""}>${z(Ne(t,n))}</${a}>${ot(t,`Copy ${Ne(t,n)}`,!0)}</span>`}function Ue(t,e){const n=JSON.stringify(e??null,null,2);return`<details class="json-details"><summary dir="auto">${z(t)}</summary>
    ${ot(n,"Copy JSON")}<pre class="code-block" dir="ltr">${z(n)}</pre></details>`}function vt(t){const e=document.createElement("span");e.className="copy-status",e.setAttribute("role","status"),t.append(e),t.addEventListener("click",async n=>{const a=n.target.closest("button[data-copy]");if(!a)return;const r=a.textContent;a.disabled=!0;try{await navigator.clipboard.writeText(a.dataset.copy),e.textContent="Copied to clipboard",a.textContent=a.classList.contains("copy-icon")?"✓":"Copied"}catch{e.textContent="Clipboard unavailable",a.textContent=a.classList.contains("copy-icon")?"!":"Copy failed"}finally{window.setTimeout(()=>{a.textContent=r,a.disabled=!1,e.textContent=""},1400)}})}const rt={unreviewed:"Unreviewed",accepted:"Accepted",needs_work:"Rejected",inconclusive:"Inconclusive"};function Xe(t){return`<span class="badge badge-${t==="accepted"?"success":t==="needs_work"?"danger":"neutral"}">${rt[t]}</span>`}let ze=null,Ie=null;async function Je(){return Ie||(Ie=fetch("/api/v1/session").then(t=>{if(!t.ok)throw new Error(`Failed to bootstrap session: ${t.statusText}`);return t.json()}).then(t=>(ze=t.csrf_token,{token:t.csrf_token,project:t.project})),Ie)}class lt extends Error{constructor(e,n){super(e),this.status=n}}async function le(t,e={}){const n=(e.method||"GET").toUpperCase(),a=new Headers(e.headers||{});["POST","PUT","DELETE","PATCH"].includes(n)&&(ze||await Je(),ze&&a.set("X-CSRF-Token",ze),!a.has("Content-Type")&&e.body&&typeof e.body=="string"&&a.set("Content-Type","application/json"));const r=await fetch(t,{...e,headers:a});if(!r.ok){let s=`${r.status} ${r.statusText}`;try{const l=await r.json();l.detail?s=l.detail.message||l.detail:l.error&&(s=l.error)}catch{}throw new lt(s,r.status)}return r.json()}const Z={getMediaUrl(t){return`/api/v1/media/${encodeURIComponent(t)}`},async listCaptures(t={}){const e=new URLSearchParams;return t.scenario&&e.set("scenario",t.scenario),t.review_status&&e.set("review_status",t.review_status),t.query&&e.set("query",t.query),t.sort_by&&e.set("sort_by",t.sort_by),t.sort_desc!==void 0&&e.set("sort_desc",String(t.sort_desc)),t.limit!==void 0&&e.set("limit",String(t.limit)),t.offset!==void 0&&e.set("offset",String(t.offset)),le(`/api/v1/captures?${e.toString()}`)},async getCapture(t){return(await le(`/api/v1/captures/${encodeURIComponent(t)}`)).data},async deriveFrame(t,e,n=!1){return le("/api/v1/derivations/frame",{method:"POST",body:JSON.stringify({capture_id:t,at_ms:e,run_async:n})})},async deriveCrop(t,e,n=!1){return le("/api/v1/derivations/crop",{method:"POST",body:JSON.stringify({frame_ref:t,rect:e,run_async:n})})},async deriveClip(t,e,n,a=!1){return le("/api/v1/derivations/clip",{method:"POST",body:JSON.stringify({capture_id:t,from_ms:e,to_ms:n,run_async:a})})},async deriveAudio(t,e,n){return le("/api/v1/derivations/audio",{method:"POST",body:JSON.stringify({capture_id:t,from_ms:e,to_ms:n})})},async deriveCompare(t){return le("/api/v1/derivations/compare",{method:"POST",body:JSON.stringify(t)})},async getJob(t){return le(`/api/v1/jobs/${encodeURIComponent(t)}`)},async listOperations(t={}){const e=new URLSearchParams;return t.capture_id&&e.set("capture_id",t.capture_id),t.limit&&e.set("limit",String(t.limit)),t.offset&&e.set("offset",String(t.offset)),le(`/api/v1/operations?${e.toString()}`)},async listReviews(t={}){const e=new URLSearchParams;return t.target_type&&e.set("target_type",t.target_type),t.target_id&&e.set("target_id",t.target_id),le(`/api/v1/reviews?${e.toString()}`)},async saveReview(t){return le("/api/v1/reviews",{method:"POST",body:JSON.stringify(t)})},async inspect(t){const e=new URLSearchParams;return t.capture_id&&e.set("capture_id",t.capture_id),t.object_name&&e.set("object_name",t.object_name),t.scope&&e.set("scope",t.scope),le(`/api/v1/inspect?${e.toString()}`)}};async function Ye(){return(await le("/api/v1/replay")).data}function gt(t){return le("/api/v1/replay/capture",{method:"POST",body:JSON.stringify({view:t})})}function ht(t){let e=[],n=0,a=0;const r=15;let s="",l="",$="created_at",x=!0,h=0;t.innerHTML=`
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
            ${Object.entries(rt).map(([_,d])=>`<option value="${_}">${d}</option>`).join("")}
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
  `;const o=t.querySelector("#refresh-btn"),v=t.querySelector("#search-input"),c=t.querySelector("#scenario-filter"),u=t.querySelector("#review-filter"),y=t.querySelector("#sort-filter"),S=t.querySelector("#captures-content"),b=t.querySelector("#pagination-controls");async function j(){const _=++h;try{const d=await Z.listCaptures({scenario:l||void 0,review_status:u.value||void 0,query:s.trim()||void 0,sort_by:$,sort_desc:x,limit:r,offset:a*r});if(_!==h||!S.isConnected)return;if(e=d.captures,n=d.total,!e.length&&n&&a)return a=Math.ceil(n/r)-1,j();c.replaceChildren(new Option("All Scenarios",""),...d.scenarios.map(f=>{const R=new Option(f,f);return R.dir="auto",R})),c.value=l,p()}catch(d){if(_!==h||!S.isConnected)return;S.innerHTML=`
        <div class="notice-box" style="background: var(--danger-bg); color: var(--danger); border-color: var(--danger);">
          Error loading captures: ${z(d.message)}
        </div>
      `}}function p(){var f,R;if(e.length===0){S.innerHTML=`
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
      `,b.innerHTML="";return}let _=e.map(C=>{const w=C.duration_ms?`${(C.duration_ms/1e3).toFixed(1)}s`:"unknown dur",A=C.resolution?`${C.resolution[0]}×${C.resolution[1]}`:"unknown res",I=C.status==="completed"?'<span class="badge badge-success">Completed</span>':'<span class="badge badge-warning">Incomplete</span>';return`
          <tr>
            <td>${ae(C.capture_id,"#/captures/"+encodeURIComponent(C.capture_id))}</td>
            <td dir="auto"><span class="badge badge-neutral" dir="auto">${z(C.scenario||"unspecified")}</span></td>
            <td class="compact-cell" title="${z(new Date(C.created_at).toLocaleString())}">${bt(C.created_at)}</td>
            <td class="compact-cell">${A} · ${w}</td>
            <td>${C.build?ae(C.build):"unknown"}</td>
            <td>${I}</td>
            <td>${Xe(C.review_status??"unreviewed")}</td>
            <td class="compact-cell">${C.events_count} events · ${C.derived_count} derived</td>
            <td style="text-align: right; white-space: nowrap;">
              <a href="#/captures/${encodeURIComponent(C.capture_id)}" class="btn btn-sm btn-primary">Inspect</a>
              <a href="#/compare?before=${encodeURIComponent(C.capture_id)}" class="btn btn-sm">Compare</a>
            </td>
          </tr>
        `}).join("");S.innerHTML=`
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
            ${_}
          </tbody>
        </table>
      </div>
    `;const d=Math.ceil(n/r)||1;b.innerHTML=`
      <div style="font-size: 12px; color: var(--text-muted);">
        Showing ${a*r+1}–${Math.min((a+1)*r,n)} of ${n} captures
      </div>
      <div style="display: flex; gap: 8px;">
        <button id="prev-page" class="btn btn-sm" ${a===0?"disabled":""}>Previous</button>
        <span style="font-size: 12px; display: flex; align-items: center; color: var(--text-muted);">
          Page ${a+1} of ${d}
        </span>
        <button id="next-page" class="btn btn-sm" ${a+1>=d?"disabled":""}>Next</button>
      </div>
    `,(f=t.querySelector("#prev-page"))==null||f.addEventListener("click",()=>{a>0&&(a--,j())}),(R=t.querySelector("#next-page"))==null||R.addEventListener("click",()=>{(a+1)*r<n&&(a++,j())})}o.addEventListener("click",()=>{j()}),v.addEventListener("input",()=>{s=v.value,a=0,j()}),c.addEventListener("change",()=>{l=c.value,a=0,j()}),u.addEventListener("change",()=>{a=0,j()}),y.addEventListener("change",()=>{const[_,d]=y.value.split(":");$=_,x=d==="desc",a=0,j()}),j();const m=window.setInterval(()=>{S.contains(document.activeElement)||j()},5e3),M=new MutationObserver(()=>{S.isConnected||(clearInterval(m),M.disconnect())});M.observe(document.body,{childList:!0,subtree:!0})}const Be=new Intl.RelativeTimeFormat(void 0,{numeric:"auto",style:"short"});function bt(t){const e=new Date(t),n=(e.getTime()-Date.now())/1e3;return Number.isFinite(n)?Math.abs(n)<60?Be.format(0,"second"):Math.abs(n)<3600?Be.format(Math.trunc(n/60),"minute"):Math.abs(n)<86400?Be.format(Math.trunc(n/3600),"hour"):Math.abs(n)<604800?Be.format(Math.trunc(n/86400),"day"):z(e.toLocaleDateString()):"Unknown"}async function yt(t,e,n){var R,C;t.innerHTML=`
    <div class="container">
      <div style="text-align: center; padding: 60px; color: var(--text-muted);">
        Loading capture evidence bundle ${z(e)}...
      </div>
    </div>
  `;let a,r=[];try{a=await Z.getCapture(e),r=(await Z.listReviews({target_type:"capture",target_id:e})).reviews||[]}catch(w){t.innerHTML=`
      <div class="container">
        <div style="margin-bottom: 16px;"><a href="#/captures" class="btn btn-sm">&larr; Back to Captures</a></div>
        <div class="notice-box" style="background: var(--danger-bg); color: var(--danger); border-color: var(--danger);">
          Failed to load capture '${z(e)}': ${z(w.message)}
        </div>
      </div>
    `;return}const s=a.manifest,l=((R=a.video.probe)==null?void 0:R.duration_ms)??0,$=a.frames_index||[],x=!!((C=a.video.probe)!=null&&C.has_audio);let h="evidence",o=null,v=null,c=0,u=null,y=null,S=1,b=1,j=!1;const p=n.get("t");p&&(c=parseInt(p,10)||0);const m=n.get("event");if(m&&a.events){const w=a.events.find(A=>A.event===m);w&&(v=w,c=w.video_seek_ms??c)}const M=n.get("artifact");if(M&&a.artifacts){const w=a.artifacts.find(A=>A.id===M);w&&(o=w.id===a.video.artifact_id?null:w,w.timestamp_ms!=null&&(c=w.timestamp_ms))}function _(w){if(c=w,$.length>0){let A,I=1/0;for(const E of $){const H=E.encoded_pts_ms;if(H==null)continue;const q=Math.abs(H-w);q<I&&(I=q,A=E)}u=(A==null?void 0:A.sim_tick)??null,y=(A==null?void 0:A.sim_time_ms)??null}}_(c);function d(){const w=new Set(a.artifacts.map(q=>q.id)),A=new Map;for(const q of a.artifacts){const F=q.source_artifact_id;!F||!w.has(F)||(A.has(F)||A.set(F,[]),A.get(F).push(q))}const I=new Set;function E(q,F){if(I.has(q.id))return"";I.add(q.id);const k=(o==null?void 0:o.id)===q.id||!o&&q.id===a.video.artifact_id,P=["image","diff","contact_sheet"].includes(q.kind)?`<img src="${Z.getMediaUrl(q.id)}" loading="lazy" alt="">`:"";return`<div class="evidence-row${k?" evidence-selected":""}" style="--depth: ${Math.min(F,3)}">
        <button class="evidence-select" type="button" data-artifact-id="${z(q.id)}" aria-label="Inspect ${z(q.kind)} ${z(Ne(q.id))}" aria-pressed="${k}">
          ${P}<span><span class="badge badge-${q.kind==="video"?"info":"neutral"}">${z(q.kind.toUpperCase())}</span>
          ${q.timestamp_ms==null?"":`<span class="code-pill">${q.timestamp_ms} ms</span>`}</span>
        </button>
        <div class="evidence-id">${ae(q.id)}
          ${q.legacy?'<span class="badge badge-neutral">Legacy evidence</span>':""}
          ${q.width&&q.height?`<span>${q.width}×${q.height}</span>`:""}
          ${q.source_artifact_id&&!w.has(q.source_artifact_id)?`<span>Parent ${ae(q.source_artifact_id)}</span>`:""}
          ${q.crop_rect?`<span>Crop [${q.crop_rect.join(",")}]</span>`:""}
        </div>
      </div>${(A.get(q.id)??[]).map(T=>E(T,F+1)).join("")}`}return[...a.artifacts.filter(q=>!q.source_artifact_id||!w.has(q.source_artifact_id)),...a.artifacts].map(q=>E(q,0)).join("")}function f(){var Ze,Ke;const w=(Ze=o==null?void 0:o.transform_params)==null?void 0:Ze.frame;t.innerHTML=`
      <div class="container">
        <!-- Top Metadata Header -->
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 16px; flex-wrap: wrap; gap: 12px;">
          <div>
            <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 4px;">
              <a href="#/captures" class="btn btn-sm" style="color: var(--text-muted);">&larr; Captures</a>
              <h1 style="font-size: 18px; font-weight: 700; font-family: var(--font-mono);">${ae(e)}</h1>
              <span class="badge badge-neutral" dir="auto" style="font-weight: 600;">${z(s.scenario||"default")}</span>
              ${Xe(((Ke=r[0])==null?void 0:Ke.decision)??"unreviewed")}
            </div>
            <div style="color: var(--text-muted); font-size: 12px; display: flex; gap: 12px; flex-wrap: wrap;">
              <span><strong>Build:</strong> ${s.build?ae(s.build):"unknown"}</span>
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
                    ${x?`
                      <label style="font-size: 12px; color: var(--text-muted); display: flex; align-items: center; gap: 4px;">
                        <span>Vol</span>
                        <input type="range" id="volume-slider" min="0" max="1" step="0.1" value="1" style="width: 70px;" />
                      </label>
                    `:'<span class="badge badge-neutral" title="Recording contains no audio stream">No Audio</span>'}
                    <button id="fit-zoom-btn" class="btn btn-sm" title="Toggle 100% Zoom / Fit">Fit / Zoom</button>
                    <button id="view-video-btn" class="btn btn-sm" ${o?"":'style="display:none"'}>View Video</button>
                  </div>
                </div>
                <div class="timeline-track-wrap">
                  <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--text-muted);">
                    <span>0 ms</span>
                    <span style="font-weight: 600;">Event Timeline (${a.events.length} events)</span>
                    <span>${l} ms</span>
                  </div>
                  <div class="timeline-track" id="timeline-track">
                    <div class="timeline-playhead" id="timeline-playhead" style="left: ${l?Math.min(100,Math.max(0,c/l*100)):0}%;"></div>
                    ${a.events.map((g,B)=>{var be;if(g.video_seek_ms==null||l<=0)return"";const U=Math.min(100,Math.max(0,g.video_seek_ms/l*100)),W=v===g,ee=(be=g.event.match(/(?:^|[._-])(view|input|audio|music|sound)(?:$|[._-])/i))==null?void 0:be[1].toLowerCase(),pe=ee==="view"||ee==="input"?ee:ee?"audio":"other",ve=`${g.event} · ${g.video_seek_ms}ms`;return`
                          <button type="button" class="timeline-marker marker-${pe} ${W?"active":""}"
                               data-event-index="${B}" style="left: ${U}%;"
                               title="${z(ve)}" aria-label="${z(ve)}" aria-pressed="${W}"></button>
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
                        Extract Frame @ ${c}ms
                      </button>
                      <button id="next-frame-btn" class="btn btn-sm" title="Seek ahead 50 ms">
                        50 ms &rarr;
                      </button>
                    </div>
                    <div style="display: flex; gap: 8px;">
                      <button id="open-crop-modal-btn" class="btn btn-sm" ${!o||o.kind!=="image"?"disabled":""}>
                        Crop Selection...
                      </button>
                      <button id="open-clip-modal-btn" class="btn btn-sm">
                        Clip Interval...
                      </button>
                      <button id="open-audio-modal-btn" class="btn btn-sm" ${x?"":"disabled"}>
                        Audio Interval...
                      </button>
                    </div>
                  </div>

                  <div class="transport-clocks">
                    <span class="code-pill" id="seek-clock" title="Approximate HTML video seek"></span>
                    <span class="code-pill" id="sim-clock"></span>
                    ${w?`<span class="code-pill" id="decoded-frame">Decoded ${Number(w.actual_ms.toFixed(3))} ms · frame ${w.identity.ordinal} · PTS ${w.identity.pts}</span>`:""}
                  </div>
                </div>
              </div>
            </div>

            <!-- Interactive Crop Form (visible when image artifact is active) -->
            <div id="crop-toolbar" class="card" style="padding: 12px; ${o&&o.kind==="image"?"display:block;":"display:none;"}">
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
                <button class="tab-btn ${h==="evidence"?"active":""}" data-tab="evidence">Evidence</button>
                <button class="tab-btn ${h==="events"?"active":""}" data-tab="events">Events</button>
                <button class="tab-btn ${h==="runtime"?"active":""}" data-tab="runtime">Runtime</button>
                <button class="tab-btn ${h==="reviews"?"active":""}" data-tab="reviews">Reviews (${r.length})</button>
              </div>

              <!-- TAB: Evidence / Artifacts -->
              <div id="tab-evidence" style="${h==="evidence"?"display:block;":"display:none;"}">
                <div class="evidence-tree">
                  ${d()}
                </div>
              </div>

              <!-- TAB: Gameplay Events -->
              <div id="tab-events" style="${h==="events"?"display:block;":"display:none;"}">
                <div style="margin-bottom: 12px; font-size: 12px; color: var(--text-muted);">
                  Select a mapped event to seek the video. Use the seek controls for events without a video clock.
                </div>
                <div style="display: flex; flex-direction: column; gap: 6px; max-height: 480px; overflow-y: auto;">
                  ${a.events.map((g,B)=>{var ve;const U=v===g,W=g.occurrence??a.events.filter(be=>be.event===g.event).indexOf(g),ee=`${g.event} · ${g.timestamp_ms} ms`,pe=Array.isArray((ve=g.data)==null?void 0:ve.controls)?g.data.controls.length:null;return`
                        <div class="card event-row${U?" event-selected":""}">
                          <div class="event-heading">
                            <strong dir="auto">${z(ee)}</strong>
                            ${g.video_seek_ms==null?"":`<button type="button" class="btn btn-sm" data-event-list-index="${B}">Seek</button>`}
                          </div>
                          <div class="event-meta">
                            <span>Occurrence ${W} · ${g.video_seek_ms==null?"No video mapping":`Seek ${g.video_seek_ms} ms`}</span>
                            <span>Sim tick ${g.sim_tick??"N/A"}</span>
                          </div>
                          ${g.data&&Object.keys(g.data).length?Ue(pe===null?"Event data":`${pe} controls`,g.data):""}
                        </div>
                      `}).join("")}
                </div>
              </div>

              <!-- TAB: Recorded Runtime Snapshot -->
              <div id="tab-runtime" style="${h==="runtime"?"display:block;":"display:none;"}">
                <!-- Provenance & Scope Alert -->
                <div class="notice-box info" style="margin-bottom: 10px; font-size: 12px;">
                  ${a.runtime_snapshot_timestamped?`<strong>Recorded Runtime Snapshot (${a.runtime.timestamp_ms??0}ms, tick ${a.runtime.sim_tick??0}):</strong> Historical snapshot does not silently interpolate state across frames.`:"<strong>Capture-Level Snapshot:</strong> No specific timestamp recorded; represents overall scenario initial state. Does not update with frame selection."}
                </div>

                <div style="margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center;">
                  <span style="font-weight: 600; font-size: 12px;">Recorded Runtime Objects</span>
                  <span class="badge badge-info">recorded_runtime</span>
                </div>

                <div style="display: flex; flex-direction: column; gap: 8px; max-height: 440px; overflow-y: auto;">
                  ${a.runtime.objects?Object.entries(a.runtime.objects).map(([g,B])=>Ue(`${g} · ${(B==null?void 0:B.provenance)||"recorded"}`,B)).join(""):'<div style="color: var(--text-muted); font-size: 12px;">No recorded objects in runtime.json</div>'}
                </div>
              </div>

              <!-- TAB: Reviews -->
              <div id="tab-reviews" style="${h==="reviews"?"display:block;":"display:none;"}">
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
                  ${r.length===0?'<div style="color: var(--text-muted); font-size: 12px;">No reviews recorded yet for this capture.</div>':r.map(g=>`
                            <div class="card" style="padding: 10px;">
                              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                                ${Xe(g.decision)}
                                <span style="font-size: 11px; color: var(--text-muted);">${new Date(g.updated_at).toLocaleString()}</span>
                              </div>
                              <div style="font-size: 12px; font-weight: 600; margin-bottom: 4px;">By: ${z(g.reviewer)}</div>
                              ${g.observations?`<div style="font-size: 12px; margin-bottom: 4px;"><strong>Obs:</strong> ${z(g.observations)}</div>`:""}
                              ${g.hypotheses?`<div style="font-size: 12px; margin-bottom: 4px;"><strong>Hyp:</strong> ${z(g.hypotheses)}</div>`:""}
                              ${g.limitations?`<div style="font-size: 12px; margin-bottom: 4px; color: var(--text-muted);"><strong>Lim:</strong> ${z(g.limitations)}</div>`:""}

                              ${g.revisions&&g.revisions.length>1?`
                                <details style="margin-top: 6px; font-size: 11px; color: var(--text-muted);">
                                  <summary style="cursor: pointer;">${g.revisions.length} revision(s) in history</summary>
                                  <div style="padding-top: 4px; display: flex; flex-direction: column; gap: 4px;">
                                    ${g.revisions.map((B,U)=>`<div>#${U+1} (${B.decision}) by ${z(B.reviewer)} @ ${new Date(B.timestamp).toLocaleTimeString()}: ${z(B.observations||"no notes")}</div>`).join("")}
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
    `;const A=t.querySelector("#media-viewport-container"),I=t.querySelector("#play-pause-btn"),E=t.querySelector("#time-display"),H=t.querySelector("#playback-rate"),q=t.querySelector("#volume-slider"),F=t.querySelector("#fit-zoom-btn"),k=t.querySelector("#view-video-btn"),P=t.querySelector("#timeline-track"),T=t.querySelector("#timeline-playhead"),Y=t.querySelector("#prev-frame-btn"),K=t.querySelector("#extract-frame-btn"),ce=t.querySelector("#next-frame-btn"),te=t.querySelector("#copy-cli-btn"),X=t.querySelector("#crop-toolbar"),L=t.querySelector("#crop-x"),O=t.querySelector("#crop-y"),N=t.querySelector("#crop-w"),V=t.querySelector("#crop-h"),G=t.querySelector("#apply-crop-btn"),de=t.querySelector("#crop-ancestry");let oe=!o||o.kind==="video";H.value=String(S),q&&(q.value=String(b));const $e=t.querySelector("#seek-clock"),Se=t.querySelector("#sim-clock");function se(){$e.textContent=`Seek ${c} ms`,Se.textContent=u===null?"Sim clock N/A":`Sim tick ${u}${y===null?"":` · ${y} ms`}`,K.disabled||(K.textContent=`Extract Frame @ ${c}ms`)}function ue(g,B=!1){var W;_(g),B&&o&&(o=null,(W=t.querySelector("#decoded-frame"))==null||W.remove(),t.querySelector("#open-crop-modal-btn").disabled=!0,oe=!0,Q(),Te());const U=A.querySelector("video");U&&(U.currentTime=g/1e3),T.style.left=`${l?g/l*100:0}%`,se()}function Q(){if(I.disabled=!oe||!a.video.available,H.disabled=I.disabled,q&&(q.disabled=I.disabled),oe){X.style.display="none",k.style.display=o?"inline-flex":"none",A.innerHTML=`
          <video id="main-video" playsinline preload="auto" style="width: 100%; height: 100%; ${j?"object-fit: none;":"object-fit: contain;"}">
            <source src="${Z.getMediaUrl((o==null?void 0:o.id)??a.video.artifact_id??`${e}_video`)}" type="video/mp4" />
          </video>
        `;const g=A.querySelector("#main-video");o||(g.currentTime=c/1e3),g.playbackRate=S,g.volume=b,I.textContent="Play",g.addEventListener("timeupdate",()=>{const B=Math.round(g.currentTime*1e3),U=g.duration||l/1e3||1;if(!o&&g.isConnected){_(B);const be=Math.min(100,Math.max(0,g.currentTime/U*100));T.style.left=`${be}%`}const W=Math.floor(g.currentTime/60),ee=Math.floor(g.currentTime%60),pe=Math.floor(U/60),ve=Math.floor(U%60);E.textContent=`${W}:${ee.toString().padStart(2,"0")} / ${pe}:${ve.toString().padStart(2,"0")}`,se()}),g.addEventListener("play",()=>{I.textContent="Pause"}),g.addEventListener("pause",()=>{I.textContent="Play"}),I.onclick=()=>{g.paused?g.play():g.pause()},H.onchange=()=>{g.playbackRate=S=Number(H.value)},q&&(q.oninput=()=>{g.volume=b=Number(q.value)})}else if(o&&o.kind==="image")k.style.display="inline-flex",X.style.display="block",o.source_artifact_id?de.innerHTML="Parent "+ae(o.source_artifact_id):de.textContent="Root Frame",A.innerHTML=`
          <div style="position: relative; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;">
            <img id="active-image" src="${Z.getMediaUrl(o.id)}" style="max-width: 100%; max-height: 100%; ${j?"object-fit: none;":"object-fit: contain;"} user-select: none;" />
            <canvas id="crop-canvas" class="crop-overlay-canvas"></canvas>
          </div>
        `,Ae();else if(o){X.style.display="none",k.style.display="inline-flex";const g=Z.getMediaUrl(o.id);A.innerHTML=o.kind==="audio"?`<audio controls src="${g}"></audio>`:`<img src="${g}" alt="Derived evidence" style="max-width: 100%; max-height: 100%;">`}}Q(),se(),F.onclick=()=>{j=!j,Q()},k.onclick=()=>{oe=!0,o=null,f()};function Ae(){const g=A.querySelector("#active-image"),B=A.querySelector("#crop-canvas");if(!g||!B)return;const U=B.getContext("2d");if(!U)return;function W(){B.width=B.clientWidth,B.height=B.clientHeight,je()}window.addEventListener("resize",W),g.onload=W,W();let ee=!1,pe=0,ve=0,be=0,We=0;function Qe(){const fe=B.width,ye=B.height,re=g.naturalWidth||1440,ke=g.naturalHeight||900,me=Math.min(fe/re,ye/ke),Ce=re*me,Le=ke*me,Me=(fe-Ce)/2,Re=(ye-Le)/2;return{nW:re,nH:ke,scale:me,offsetX:Me,offsetY:Re,rW:Ce,rH:Le}}function je(){U.clearRect(0,0,B.width,B.height);const fe=parseInt(L.value,10)||0,ye=parseInt(O.value,10)||0,re=parseInt(N.value,10)||0,ke=parseInt(V.value,10)||0,me=Qe(),Ce=me.offsetX+fe*me.scale,Le=me.offsetY+ye*me.scale,Me=re*me.scale,Re=ke*me.scale;U.fillStyle="rgba(0, 0, 0, 0.4)",U.fillRect(0,0,B.width,B.height),U.clearRect(Ce,Le,Me,Re),U.strokeStyle="#38bdf8",U.lineWidth=2,U.strokeRect(Ce,Le,Me,Re)}B.onmousedown=fe=>{const ye=B.getBoundingClientRect();pe=fe.clientX-ye.left,ve=fe.clientY-ye.top,ee=!0},B.onmousemove=fe=>{if(!ee)return;const ye=B.getBoundingClientRect();be=fe.clientX-ye.left,We=fe.clientY-ye.top;const re=Qe(),ke=Math.min(pe,be),me=Math.min(ve,We),Ce=Math.abs(be-pe),Le=Math.abs(We-ve),Me=Math.max(0,Math.round((ke-re.offsetX)/re.scale)),Re=Math.max(0,Math.round((me-re.offsetY)/re.scale)),et=Math.min(re.nW-Me,Math.round(Ce/re.scale)),tt=Math.min(re.nH-Re,Math.round(Le/re.scale));et>0&&tt>0&&(L.value=String(Me),O.value=String(Re),N.value=String(et),V.value=String(tt),je())},B.onmouseup=()=>{ee=!1,je()},[L,O,N,V].forEach(fe=>{fe.oninput=je}),je()}G.onclick=async()=>{if(!o)return;const g=parseInt(L.value,10),B=parseInt(O.value,10),U=parseInt(N.value,10),W=parseInt(V.value,10);G.disabled=!0,G.textContent="Cropping...";try{const ee=await Z.deriveCrop(o.id,[g,B,U,W]);ee.artifact&&(a.artifacts.push(ee.artifact),o=ee.artifact,f())}catch(ee){alert(`Failed to create crop: ${ee.message}`)}finally{G.disabled=!1,G.textContent="Create Crop"}};function he(g){h=g,t.querySelectorAll("[data-tab]").forEach(B=>{const U=B.dataset.tab===g;B.classList.toggle("active",U),t.querySelector("#tab-"+B.dataset.tab).style.display=U?"block":"none"})}function Te(){t.querySelectorAll("[data-artifact-id]").forEach(g=>{const B=g.dataset.artifactId===((o==null?void 0:o.id)??a.video.artifact_id);g.setAttribute("aria-pressed",String(B)),g.parentElement.classList.toggle("evidence-selected",B)})}function Ee(g){const B=a.events[g];v=B,B.video_seek_ms!=null&&ue(B.video_seek_ms,!0);for(const U of P.querySelectorAll(".timeline-marker")){const W=Number(U.dataset.eventIndex)===g;U.classList.toggle("active",W),U.setAttribute("aria-pressed",String(W))}for(const[U,W]of[...t.querySelectorAll(".event-row")].entries())W.classList.toggle("event-selected",U===g);he("events")}P.onclick=g=>{const B=g.target.closest("[data-event-index]");if(B){Ee(Number(B.dataset.eventIndex));return}const U=P.getBoundingClientRect(),W=Math.max(0,Math.min(1,(g.clientX-U.left)/U.width));ue(Math.round(W*l),!0)},Y.onclick=()=>ue(Math.max(0,c-50),!0),ce.onclick=()=>ue(Math.min(l,c+50),!0),K.onclick=async()=>{K.disabled=!0,K.textContent="Extracting...";try{const g=await Z.deriveFrame(e,c);g.artifact&&(a.artifacts.some(B=>B.id===g.artifact.id)||a.artifacts.push(g.artifact),o=g.artifact,oe=!1,f())}catch(g){alert(`Failed to extract frame: ${g.message}`)}finally{K.disabled=!1,se()}},te.onclick=()=>{const g=`framediff frame ${e} --at-ms ${c}`;navigator.clipboard.writeText(g),te.textContent="Copied!",setTimeout(()=>{te.textContent="Copy CLI Cmd"},2e3)},t.querySelectorAll("[data-tab]").forEach(g=>{g.onclick=()=>he(g.dataset.tab)}),t.querySelectorAll("[data-artifact-id]").forEach(g=>{g.onclick=()=>{var U;const B=a.artifacts.find(W=>W.id===g.dataset.artifactId);B&&(o=B.id===a.video.artifact_id?null:B,B.timestamp_ms!=null&&_(B.timestamp_ms),f(),(U=[...t.querySelectorAll("[data-artifact-id]")].find(W=>W.dataset.artifactId===B.id))==null||U.focus({preventScroll:!0}))}}),t.querySelectorAll("[data-event-list-index]").forEach(g=>{g.onclick=()=>Ee(Number(g.dataset.eventListIndex))});const _e=t.querySelector("#save-review-btn");_e&&(_e.onclick=async()=>{const g=t.querySelector("#review-author").value||"reviewer",B=t.querySelector("#review-decision").value,U=t.querySelector("#review-obs").value,W=t.querySelector("#review-hyp").value,ee=t.querySelector("#review-lim").value;_e.disabled=!0,_e.textContent="Saving...";try{(await Z.saveReview({target_type:"capture",target_id:e,reviewer:g,decision:B,observations:U,hypotheses:W,limitations:ee})).ok&&(r=(await Z.listReviews({target_type:"capture",target_id:e})).reviews||[],h="reviews",f())}catch(pe){alert(`Failed to save review: ${pe.message}`)}finally{_e.disabled=!1,_e.textContent="Save Review Record"}})}f()}function wt(t,e,n,a,r,s){var u;const l=Z.getMediaUrl,$=[{key:"swipe",label:"Swipe",enabled:!!(e&&n)},{key:"still",label:"Side-by-Side",enabled:!!a},{key:"diff",label:"Pixel Diff",enabled:!!r},{key:"video",label:"Synced Video",enabled:!!s}],x=(u=$.find(y=>y.enabled))==null?void 0:u.key;t.innerHTML=`
    <div class="tabs-header compare-tabs" role="tablist" aria-label="Comparison mode">
      ${$.map(({key:y,label:S,enabled:b})=>`<button type="button" class="tab-btn" role="tab"
        id="cmp-tab-${y}" aria-controls="cmp-panel-${y}" aria-selected="false" tabindex="-1"
        data-mode="${y}" ${b?"":"disabled"}>${S}</button>`).join("")}
    </div>
    ${x?"":'<p class="notice-box">No comparison media available.</p>'}
    <section id="cmp-panel-swipe" role="tabpanel" aria-labelledby="cmp-tab-swipe" hidden>
      <div class="compare-stage">
        <div class="swipe-images">
          ${e&&n?`<img src="${l(e)}" alt="Baseline frame">
          <img src="${l(n)}" alt="Target frame" class="swipe-after">
          <div class="swipe-line" aria-hidden="true"></div>
          <input class="swipe-handle" aria-label="Baseline and target split" type="range" min="0" max="100" value="50">`:""}
        </div>
      </div>
      <div class="compare-controls"><span>Before</span><span>After</span></div>
    </section>
    <section id="cmp-panel-still" role="tabpanel" aria-labelledby="cmp-tab-still" hidden>
      <div class="compare-stage">${a?`<img src="${l(a.id)}" alt="Aligned baseline and target frames side by side">`:""}</div>
      ${a?`<div class="compare-controls"><a href="${l(a.id)}" target="_blank" rel="noopener">Full size</a></div>`:""}
    </section>
    <section id="cmp-panel-diff" role="tabpanel" aria-labelledby="cmp-tab-diff" hidden>
      <div class="compare-stage">
        <canvas role="img" aria-label="Pixel differences over the baseline frame"></canvas>
      </div>
      <div class="compare-controls">
        <output aria-live="polite"></output>
        <label>Threshold <input id="cmp-threshold" type="range" min="0" max="255" value="0"> <span>0</span></label>
        <label>Opacity <input id="cmp-opacity" type="range" min="0" max="100" value="100"></label>
        ${r?`<a href="${l(r.id)}" target="_blank" rel="noopener">Raw diff</a>`:""}
      </div>
    </section>
    <section id="cmp-panel-video" role="tabpanel" aria-labelledby="cmp-tab-video" hidden>
      <div class="compare-stage">${s?`<video controls playsinline preload="none" src="${l(s.id)}"></video>`:"No synchronized clip available"}</div>
    </section>
  `;const h=[...t.querySelectorAll("[data-mode]")].filter(y=>!y.disabled);let o=!1;function v(y){var S;for(const b of h){const j=b.dataset.mode===y;b.classList.toggle("active",j),b.setAttribute("aria-selected",String(j)),b.tabIndex=j?0:-1,t.querySelector("#cmp-panel-"+b.dataset.mode).hidden=!j}y!=="video"&&((S=t.querySelector("video"))==null||S.pause()),y==="diff"&&r&&!o&&(o=!0,xt(t,l(r.id),e?l(e):""))}for(const[y,S]of h.entries())S.onclick=()=>v(S.dataset.mode),S.onkeydown=b=>{const j={ArrowLeft:(y+h.length-1)%h.length,ArrowRight:(y+1)%h.length,Home:0,End:h.length-1}[b.key];j!==void 0&&(b.preventDefault(),v(h[j].dataset.mode),h[j].focus())};x&&v(x);const c=t.querySelector(".swipe-handle");c==null||c.addEventListener("input",()=>c.parentElement.style.setProperty("--split",c.value+"%"))}async function xt(t,e,n){const a=t.querySelector("canvas"),r=t.querySelector("output"),s=t.querySelector("#cmp-threshold"),l=t.querySelector("#cmp-opacity"),$=async x=>{const h=new Image;return h.src=x,await h.decode(),h};r.textContent="Loading pixel differences…";try{let x=function(){let p=0;for(let m=0;m<y.length;m++){const M=y[m]>s.valueAsNumber;j.data[m*4]=255,j.data[m*4+1]=64,j.data[m*4+3]=M?255:0,M&&p++}b.putImageData(j,0,0),s.nextElementSibling.textContent=s.value,r.textContent=`${(p/y.length*100).toFixed(2)}% pixels changed · ${p.toLocaleString()} / ${y.length.toLocaleString()}`,h()},h=function(){c.clearRect(0,0,a.width,a.height),v&&c.drawImage(v,0,0),c.globalAlpha=l.valueAsNumber/100,c.drawImage(S,0,0),c.globalAlpha=1};const[o,v]=await Promise.all([$(e),n?$(n):null]);a.width=o.naturalWidth,a.height=o.naturalHeight;const c=a.getContext("2d");c.drawImage(o,0,0);const{data:u}=c.getImageData(0,0,a.width,a.height),y=new Uint8Array(a.width*a.height);for(let p=0;p<y.length;p++)y[p]=Math.max(u[p*4],u[p*4+1],u[p*4+2]);const S=document.createElement("canvas");S.width=a.width,S.height=a.height;const b=S.getContext("2d"),j=b.createImageData(a.width,a.height);s.oninput=x,l.oninput=h,x()}catch{r.textContent="Pixel metrics unavailable. Open the raw diff to inspect the artifact."}}async function $t(t,e){var M,_,d;t.innerHTML=`
    <div class="container">
      <div style="text-align: center; padding: 60px; color: var(--text-muted);">
        Loading comparison tool...
      </div>
    </div>
  `;let n=[];try{n=(await Z.listCaptures({limit:100})).captures}catch(f){t.innerHTML=`<div class="container"><div class="notice-box danger">Failed to list captures: ${z(f.message)}</div></div>`;return}let a=e.get("before")||((M=n[0])==null?void 0:M.capture_id)||"",r=e.get("after")||((_=n[1])==null?void 0:_.capture_id)||((d=n[0])==null?void 0:d.capture_id)||"",s=e.has("event")?"event":"manual",l=e.get("event")||"fountain_observed",$=0,x,h=0,o,v=36,c=!1,u=[],y=null,S=[];async function b(){if(!a||!r)return;const f=`${a}:${r}`;try{S=(await Z.listReviews({target_type:"comparison",target_id:f})).reviews||[]}catch{}}async function j(){if(!(!a||!r)){c=!0,y=null,m();try{const f={before_capture_id:a,after_capture_id:r,generate_clip:!0,generate_diff:!0};s==="event"?(f.event_name=l,f.before_occurrence=$,f.after_occurrence=x??$):s==="sim_tick"?f.sim_tick=v:(f.before_ms=h,f.after_ms=o??h);const R=await Z.deriveCompare(f);u=R.artifacts||[],y=R.metadata||null,await b()}catch(f){alert(`Comparison error: ${f.message}`)}finally{c=!1,m()}}}function p(){return S.length?`<div class="compare-review-history">
      <h3>Previous Comparison Reviews</h3>
      ${S.map(f=>`<div class="card">
        <div class="compare-review-meta">
          <span class="badge badge-${f.decision==="accepted"?"success":f.decision==="needs_work"?"danger":"neutral"}">
            ${z(f.decision.toUpperCase())}
          </span>
          <time>${new Date(f.updated_at).toLocaleString()}</time>
        </div>
        <div dir="auto">${z(f.reviewer)}</div>
        ${f.observations?`<div dir="auto">${z(f.observations)}</div>`:""}
        ${f.hypotheses?`<div dir="auto">${z(f.hypotheses)}</div>`:""}
        ${f.limitations?`<div dir="auto">${z(f.limitations)}</div>`:""}
      </div>`).join("")}
    </div>`:""}function m(){const f=n.find(T=>T.capture_id===a),R=n.find(T=>T.capture_id===r),C=[];f&&R&&(f.scenario!==R.scenario&&C.push({severity:"warning",msg:`Scenario mismatch: '${f.scenario}' vs '${R.scenario}'`}),f.build!==R.build&&C.push({severity:"info",msg:`Different builds: ${f.build?ae(f.build,void 0,7):"unknown"} vs ${R.build?ae(R.build,void 0,7):"unknown"}`,markup:!0}),f.resolution&&R.resolution&&(f.resolution[0]!==R.resolution[0]||f.resolution[1]!==R.resolution[1])&&C.push({severity:"warning",msg:`Resolution mismatch: ${f.resolution.join("x")} vs ${R.resolution.join("x")}`}),f.seed!==R.seed&&C.push({severity:"info",msg:`Different RNG seed: ${f.seed} vs ${R.seed}`}));const w=u.find(T=>T.id.includes("cmp_sbs")),A=u.find(T=>T.id.includes("cmp_diff")||T.kind==="diff"),I=u.find(T=>T.kind==="video"&&T.id.includes("cmp_clip"));t.innerHTML=`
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
              <select id="before-select" ${c?"disabled":""} style="width: 100%;">
                ${n.map(T=>`<option dir="auto" value="${z(T.capture_id)}" ${T.capture_id===a?"selected":""}>
                        ${z(T.scenario||"default")} · ${z(T.capture_id)}
                      </option>`).join("")}
              </select>
            </div>
            <div style="flex: 1 1 240px;">
              <label for="after-select" style="font-size: 12px; font-weight: 600; display: block; margin-bottom: 4px;">After (Target) Capture</label>
              <select id="after-select" ${c?"disabled":""} style="width: 100%;">
                ${n.map(T=>`<option dir="auto" value="${z(T.capture_id)}" ${T.capture_id===r?"selected":""}>
                        ${z(T.scenario||"default")} · ${z(T.capture_id)}
                      </option>`).join("")}
              </select>
            </div>
            <div style="flex: 1 1 200px;">
              <label for="align-mode-select" style="font-size: 12px; font-weight: 600; display: block; margin-bottom: 4px;">Alignment Mode</label>
              <select id="align-mode-select" ${c?"disabled":""} style="width: 100%;">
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
                <input type="text" id="event-name-input" value="${z(l)}" style="width: 180px;" placeholder="e.g. fountain_observed" />
              </label>
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Before occurrence</span>
                <input type="number" id="event-occ-input" value="${$}" min="0" style="width: 70px;" />
              </label>
              <label style="font-size: 12px;">After occurrence
                <input type="number" id="after-occ-input" value="${x??""}" min="0" placeholder="Same as before" />
              </label>
            `:s==="sim_tick"?`
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Simulation Tick:</span>
                <input type="number" id="sim-tick-input" value="${v}" min="0" style="width: 90px;" />
              </label>
            `:`
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Before time (ms)</span>
                <input type="number" id="manual-ms-input" value="${h}" min="0" style="width: 100px;" />
              </label>
              <label style="font-size: 12px;">After time (ms)
                <input type="number" id="after-ms-input" value="${o??""}" min="0" placeholder="Same as before" />
              </label>
            `}
            <button id="run-compare-btn" class="btn btn-primary" ${c?"disabled":""} style="margin-left: auto;">
              ${c?"Generating Comparison...":"Generate Aligned Comparison"}
            </button>
          </div>

          <!-- Compatibility Caveats Banner -->
          ${C.length>0?`
            <div style="display: flex; flex-direction: column; gap: 6px;">
              ${C.map(T=>`
                <div class="notice-box ${T.severity}" style="margin-bottom: 0; padding: 6px 12px; font-size: 12px;">
                  <span>&bull;</span>
                  <span>${T.markup?T.msg:z(T.msg)}</span>
                </div>
              `).join("")}
            </div>
          `:""}
        </div>

        <!-- Comparison Results Area -->
        ${y?`
          <div style="display: flex; flex-direction: column; gap: 20px;">
            <!-- Alignment Metadata Bar -->
            <div class="card" style="padding: 10px 16px; font-size: 12px; display: flex; gap: 20px; flex-wrap: wrap; background: var(--bg-surface-alt);">
              <div><strong>Alignment Basis:</strong> <code>${z(y.alignment_basis)}</code></div>
              <div><strong>Before decoded frame</strong> <code>${z(y.before_timestamp_ms)}ms</code></div>
              <div><strong>After decoded frame</strong> <code>${z(y.after_timestamp_ms)}ms</code></div>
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
            ${c?"Generating aligned media…":'Select captures and click "Generate Aligned Comparison" to begin.'}
          </div>
        `}
      </div>
    `;const E=t.querySelector("#compare-media");E&&y&&wt(E,y.before_frame_artifact_id,y.after_frame_artifact_id,w,A,I);const H=t.querySelector("#before-select"),q=t.querySelector("#after-select"),F=t.querySelector("#align-mode-select"),k=t.querySelector("#run-compare-btn");H.onchange=()=>{a=H.value,y=null,m()},q.onchange=()=>{r=q.value,y=null,m()},F.onchange=()=>{s=F.value,m()},k.onclick=()=>{if(s==="event"){l=t.querySelector("#event-name-input").value,$=parseInt(t.querySelector("#event-occ-input").value,10)||0;const T=t.querySelector("#after-occ-input").value;x=T===""?void 0:Number(T)}else if(s==="sim_tick")v=parseInt(t.querySelector("#sim-tick-input").value,10)||0;else{h=parseInt(t.querySelector("#manual-ms-input").value,10)||0;const T=t.querySelector("#after-ms-input").value;o=T===""?void 0:Number(T)}j()};const P=t.querySelector("#save-cmp-review-btn");P&&(P.onclick=async()=>{const T=t.querySelector("#cmp-reviewer").value||"reviewer",Y=t.querySelector("#cmp-decision").value,K=t.querySelector("#cmp-obs").value,ce=t.querySelector("#cmp-hyp").value,te=t.querySelector("#cmp-lim").value,X=t.querySelector("#cmp-review-status"),L=t.querySelector("#cmp-previous-reviews"),O=`${y.before_capture_id??a}:${y.after_capture_id??r}`;X.textContent="",P.disabled=!0,P.textContent="Saving...";try{const{review:N}=await Z.saveReview({target_type:"comparison",target_id:O,reviewer:T,decision:Y,observations:K,hypotheses:ce,limitations:te});L.isConnected&&(S=[N,...S.filter(V=>V.id!==N.id)],L.innerHTML=p(),X.textContent="Review saved.")}catch(N){X.textContent=`Failed saving review: ${N.message}`}finally{P.textContent="Save Comparison Review",P.disabled=!1}})}m()}const ie=t=>t.replaceAll("_"," ");function J(t,e={}){const n=new URLSearchParams(t);for(const[a,r]of Object.entries(e))r===null||r===""?n.delete(a):n.set(a,r);return"#/map?"+n}function i(t,e="",n=""){const a=document.createElement(t);return e&&(a.textContent=e,a.dir="auto"),n&&(a.className=n),a}function ne(t,e,n=""){const a=document.createElementNS("http://www.w3.org/2000/svg",t);for(const[r,s]of Object.entries(e))a.setAttribute(r,String(s));return n&&(a.textContent=n,a.setAttribute("unicode-bidi","plaintext")),a}function D(t,e){const n=i("a",t);return n.href=e,n}function we(t,e){const n=i("button",t,"btn btn-sm");return n.onclick=e,n}function ge(t,e,n,a){const r=i("label",t),s=i("select");s.setAttribute("aria-label",t);for(const[l,$]of e)s.add(new Option($,l));return s.value=n,s.onchange=()=>a(s.value),r.append(s),r}async function ct(t){const e=await t.json();if(!t.ok){const n=e.detail??e.error??t.statusText;if((n==null?void 0:n.code)==="reference_conflict"){const a=r=>r.length?r.join(", "):"none";throw Error(`Approved evidence changed. Expected ${a(n.expected)}. Current ${a(n.actual)}. Reload before reviewing again.`)}throw(n==null?void 0:n.code)==="branch_head_conflict"?Error(`Branch moved from ${n.expected_revision} to ${n.actual_revision}. Reload before reviewing again.`):(n==null?void 0:n.code)==="assignment_conflict"?Error("The evidence assignment changed. Reload before reviewing again."):Error(typeof n=="string"?n:JSON.stringify(n))}return e}async function xe(t){return ct(await fetch("/api/v1/history/"+t))}async function De(t,e){const n=await Je();return ct(await fetch("/api/v1/history/"+t,{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":n.token},body:JSON.stringify(e)}))}function Ve(t,e,n,a=!1){const r=new URLSearchParams({project:t});return n!==void 0&&r.set("frame",String(n)),a&&r.set("crop","true"),"/api/v1/history/observations/"+encodeURIComponent(e.id)+"/media?"+r}function Pe(t,e,n=(r=>(r=e.frame)==null?void 0:r.identity.ordinal)()??0,a=!1){const s=i("img");return s.alt=e.revision+" · frame "+n,s.src=Ve(t,e,n,a),s.loading="lazy",s}let Oe=!1;async function dt(t,e){const n=window.location.hash,a=i("section","","replay-page");t.replaceChildren(a),a.append(i("h1","Game replay"));const r=i("p","Loading replay…");r.setAttribute("role","status"),a.append(r);try{const s=await Ye();if(!a.isConnected)return;if(r.textContent="",s.build){const k=i("p","","recorded-build");k.innerHTML="Recorded build "+ae(s.build),r.before(k)}const l=e.get("view")||s.start,$=Object.prototype.hasOwnProperty.call(s.views,l)?s.views[l]:void 0,x=i("div","","replay-layout"),h=i("aside","","replay-directory"),o=i("input");o.type="search",o.placeholder="Find a view",o.setAttribute("aria-label","Find a view");const v=i("ul"),c=Object.values(s.views).map(k=>{const P=i("li"),T=D(k.label,k.link);return k.key===l&&T.setAttribute("aria-current","page"),P.append(T),{row:P,text:`${k.label} ${k.key} ${k.screen} ${k.phase||""}`.toLowerCase()}});v.append(...c.map(({row:k})=>k)),o.oninput=()=>{const k=o.value.trim().toLowerCase();for(const{row:P,text:T}of c)P.hidden=!T.includes(k)},h.onkeydown=k=>{if(k.key!=="ArrowUp"&&k.key!=="ArrowDown")return;const P=k.target;if(P!==o&&!v.contains(P))return;const T=[...v.querySelectorAll("li:not([hidden]) a")];if(!T.length)return;k.preventDefault();const Y=T.indexOf(P),K=k.key==="ArrowDown"?0:T.length-1,ce=Y===-1?K:Math.max(0,Math.min(T.length-1,Y+(k.key==="ArrowDown"?1:-1)));T[ce].focus()};const u=i("details");u.append(i("summary","Full recordings"));for(const k of s.journeys)u.append(D(k.key.replaceAll("-"," "),k.link));h.append(o,v,u);const y=i("div","","replay-player");if(x.append(h,y),a.append(x),!$){r.textContent="Choose a recorded view from the list.";return}const S=i("nav","","replay-breadcrumb");S.setAttribute("aria-label","Replay path");const b=[s.start],j=new Map([[s.start,null]]);for(const k of b){if(k===l)break;for(const P of s.views[k].actions)j.has(P.target)||(j.set(P.target,k),b.push(P.target))}const p=[l];for(let k=j.get(l);k;k=j.get(k))p.unshift(k);for(const k of p)if(k===l){const P=i("span",$.label);P.setAttribute("aria-current","page"),S.append(P)}else{const P=i("span","›");P.setAttribute("aria-hidden","true"),S.append(D(s.views[k].label,s.views[k].link),P)}const m=i("div","","replay-stage");m.classList.toggle("show-hotspots",Oe);const[M,_]=$.size;m.style.aspectRatio=`${M} / ${_}`;const d=i("img");d.src=Z.getMediaUrl($.poster),d.alt=$.label,m.append(d);const f=i("div","","replay-controls"),R=i("div","","replay-controls"),C=i("span");C.setAttribute("role","status");const w=we("Recapture this view",async()=>{w.disabled=!0,C.textContent="Recording view…";try{const{job_id:k}=await gt($.key);for(;a.isConnected;){const{job:P}=await Z.getJob(k);if(P.status==="failed")throw new Error(P.error);if(P.status==="succeeded"){C.replaceChildren(D("Open fresh capture",P.result.capture_link));break}await new Promise(T=>setTimeout(T,1e3))}}catch(k){C.textContent=String(k instanceof Error?k.message:k)}finally{w.disabled=!1}});R.append(D("Open source capture",$.capture_link),w,C);const A=i("div","","replay-stage-header"),I=i("label","","hotspot-toggle"),E=i("input");E.type="checkbox",E.checked=Oe,E.onchange=()=>{Oe=E.checked,m.classList.toggle("show-hotspots",Oe)},I.append(E,"Show Hotspots"),A.append(S),$.actions.some(k=>k.rect)&&A.append(I),y.append(A,m,f,R);let H;const q=k=>{if(H)return;const P=s.views[k.target];r.textContent=`Loading ${k.label}…`;const T=i("video");H=T,T.src=Z.getMediaUrl(k.clip),T.playsInline=!0,T.controls=!0;const Y=()=>{!a.isConnected||window.location.hash!==n||(n===P.link?dt(t,new URLSearchParams({view:P.key})):window.location.hash=P.link)};T.onended=Y,T.onplaying=()=>{r.textContent=`Playing ${k.label}…`};const K=D(`Continue to ${P.label}`,P.link);K.className="btn btn-sm",K.onclick=te=>{n!==P.link||te.metaKey||te.ctrlKey||te.shiftKey||te.altKey||(te.preventDefault(),Y())};const ce=()=>{r.textContent="Playback failed. You can still open the recorded destination."};T.onerror=ce,I.hidden=!0,m.replaceChildren(T),f.replaceChildren(K),T.focus({preventScroll:!0}),T.play().catch(te=>{te.name==="NotAllowedError"&&!T.error?r.textContent=`Press Play to watch ${k.label}.`:ce()})};for(const k of $.actions){const P=s.views[k.target],T=()=>q(k),Y=we(k.label,T);if(Y.title=`Open ${P.label}`,f.append(Y),!k.rect)continue;const[K,ce,te,X]=k.rect,L=we("",T);L.className="replay-hotspot",L.dir="auto",L.setAttribute("aria-label",k.label),L.title=k.label,Object.assign(L.style,{left:`${K/M*100}%`,top:`${ce/_*100}%`,width:`${te/M*100}%`,height:`${X/_*100}%`}),m.append(L)}const F=e.get("input");if(F!==null){const k=$.actions.find(P=>P.input===F);k?q(k):r.textContent="This action is no longer recorded for this view."}}catch(s){r.textContent=String(s instanceof Error?s.message:s)}}function _t(t){let e=[],n=null,a="",r="";t.innerHTML=`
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
  `;const s=t.querySelector("#refresh-ops-btn"),l=t.querySelector("#caller-filter"),$=t.querySelector("#status-filter"),x=t.querySelector("#ops-content");async function h(){try{e=(await Z.listOperations({limit:100})).operations||[],o()}catch(v){x.innerHTML=`<div class="notice-box danger">Failed loading operations: ${z(v.message)}</div>`}}function o(){const v=e.filter(u=>!(a&&u.caller!==a||r&&u.status!==r));if(v.length===0){x.innerHTML=`
        <div class="card" style="text-align: center; padding: 40px 20px; color: var(--text-muted);">
          No operations recorded matching filters.
        </div>
      `;return}const c=v.map(u=>{const y=n===u.id;let S=`<span class="badge badge-neutral">${u.status}</span>`;u.status==="succeeded"?S='<span class="badge badge-success">SUCCEEDED</span>':u.status==="failed"?S='<span class="badge badge-danger">FAILED</span>':u.status==="running"?S='<span class="badge badge-warning">RUNNING</span>':u.status==="interrupted"&&(S='<span class="badge badge-danger">INTERRUPTED</span>');const b=u.caller==="cli"?'<span class="badge badge-neutral" style="font-weight: 600;">CLI</span>':'<span class="badge badge-info" style="font-weight: 600;">UI</span>',j=u.duration_ms!==null&&u.duration_ms!==void 0?`${u.duration_ms}ms`:"-";return`
          <tr data-op-row-id="${z(u.id)}">
            <td>${ae(u.id)}</td>
            <td dir="auto">
              <button type="button" class="btn btn-sm" data-expand-op aria-expanded="${y}">${z(u.name)}</button>
              <span class="activity-summary" dir="auto" title="${z(nt(u))}">${z(nt(u))}</span>
            </td>
            <td>${b}</td>
            <td>
              ${u.capture_id?ae(u.capture_id,"#/captures/"+encodeURIComponent(u.capture_id)):'<span style="color: var(--text-muted);">-</span>'}
            </td>
            <td>${S}</td>
            <td style="font-size: 11px; color: var(--text-muted);">${z(u.stage||"-")}</td>
            <td style="font-family: var(--font-mono); font-size: 11px;">${j}</td>
            <td style="font-size: 11px; color: var(--text-muted); white-space: nowrap;">
              ${new Date(u.started_at).toLocaleTimeString()}
            </td>
          </tr>
          ${y?`
            <tr style="background-color: var(--bg-surface-alt);">
              <td colspan="8" style="padding: 14px;">
                <div style="display: flex; flex-direction: column; gap: 8px;">
                  <div class="activity-payloads">
                    ${Ue("Input parameters",u.inputs)}
                    ${Ue("Output results",u.outputs)}
                  </div>
                  ${u.error?`
                    <div class="notice-box danger" style="margin-bottom: 0;">
                      <strong>Error:</strong> ${z(u.error)}
                    </div>
                  `:""}
                  ${u.artifact_ids&&u.artifact_ids.length>0?`
                    <div style="font-size: 12px;">
                      <strong>Generated Artifacts:</strong>
                      <div class="activity-artifacts">${u.artifact_ids.map(p=>ae(p,Z.getMediaUrl(p))).join("")}</div>
                    </div>
                  `:""}
                </div>
              </td>
            </tr>
          `:""}
        `}).join("");x.innerHTML=`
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
            ${c}
          </tbody>
        </table>
      </div>
    `,x.querySelectorAll("[data-op-row-id]").forEach(u=>{u.addEventListener("click",y=>{var j,p;const S=y.target.closest("button, a");if(S&&!S.hasAttribute("data-expand-op"))return;const b=u.dataset.opRowId;n=n===b?null:b,o(),S&&((p=(j=[...x.querySelectorAll("[data-op-row-id]")].find(m=>m.dataset.opRowId===b))==null?void 0:j.querySelector("[data-expand-op]"))==null||p.focus())})})}s.onclick=()=>h(),l.onchange=()=>{a=l.value,o()},$.onchange=()=>{r=$.value,o()},h()}function nt(t){const e=t.inputs;if(t.name==="compare_captures"){const n=e.before_ms??e.at_ms??0,a=e.after_ms??e.at_ms??n,r=e.event_occurrence??0,s=e.event_name?`${e.event_name} · occurrence ${e.before_occurrence??r} vs ${e.after_occurrence??r}`:e.sim_tick!=null?`Tick ${e.sim_tick}`:`${n}ms vs ${a}ms`,l=[e.generate_clip&&"clip",e.generate_diff&&"diff"].filter(Boolean).join(" + ");return[s,l].filter(Boolean).join(" · ")}return e.at_ms!=null?`${e.at_ms}ms`:e.from_ms!=null&&e.to_ms!=null?`${e.from_ms}–${e.to_ms}ms`:Object.entries(e).filter(([n,a])=>n!=="capture_id"&&(typeof a=="string"||typeof a=="number")).slice(0,2).map(([n,a])=>`${n.replaceAll("_"," ")} ${typeof a=="string"?Ne(a):a}`).join(" · ")}const pt=t=>t.refs.filter(e=>e.kind==="branch");function Ge(t,e){return J(t,{decision:e.id,compare:null,reviewQueue:null})}function St(t,e){return J(t,{rev:e.revision,subject:e.subject,variant:e.variant_key,obs:e.observation,frame:null,pair:null,crop:null,compare:null,decision:null,reviewQueue:null})}function ut(t,e){const n=i("li");return n.append(D(`${ie(e.action)} · ${e.reviewer} · ${e.branch} · ${e.revision}`,Ge(t,e)),i("p",e.reason),D("Open reviewed evidence",St(t,e))),n}async function kt(t,e,n){var o;const a=pt(n);if(!a.length&&!e.has("decision"))return;const r=i("details","","history-review");r.open=e.has("reviewQueue")||e.has("decision"),r.append(i("summary","Review queue")),t.append(r);const s=e.get("reviewBranch")||((o=a.find(v=>v.rev===e.get("rev")))==null?void 0:o.name)||"",l=i("div","","history-tools");l.append(ge("Review branch",[["","Select branch"],...a.map(v=>[v.name,v.name])],s,v=>{const c=a.find(u=>u.name===v);location.hash=J(e,{reviewBranch:v,rev:(c==null?void 0:c.rev)??e.get("rev"),reviewQueue:"1",decision:null,obs:null,frame:null,pair:null,crop:null})})),r.append(l);const $=e.get("decision");if($)try{const v=await xe("decisions/"+encodeURIComponent($)+"?"+new URLSearchParams({project:n.id})),c=i("ul");c.append(ut(e,v));const u=i("p");u.innerHTML="Artifact SHA-256 "+ae(v.artifact),r.append(i("h3","Saved decision"),c,u,i("p",new Date(v.created_at).toLocaleString()),D("Decision JSON",v.address))}catch(v){r.append(i("p",String(v),"notice-box danger"))}if(!s)return;const x=i("div");r.append(x);const h=async()=>{if(!(!r.open||x.childElementCount)){x.append(i("p",`Loading ${s}…`));try{const v=new URLSearchParams({project:n.id,branch:s}),c=await xe("review-queue?"+v),u=i("ul","","subject-list");for(const y of c.items){const S=i("li");S.append(D(y.key,J(e,{rev:c.revision,subject:y.subject,obs:y.observation.id,variant:y.observation.variant_key,frame:null,pair:null,crop:null,reviewBranch:s,reviewQueue:null,decision:null,compare:null})),i("span",`${ie(y.status)} · ${y.observation.variant_key}`)),y.decision&&S.append(D("View decision",Ge(e,y.decision))),u.append(S)}x.replaceChildren(i("p",`${s} · ${c.revision}`),c.items.length?u:i("p","No observations to review at this branch head."))}catch(v){x.replaceChildren(i("p",String(v),"notice-box danger"))}}};r.ontoggle=()=>{h()},h()}async function Ct(t,e,n,a,r){var C;const s=pt(n);if(!s.length)return;const l=e.get("rev"),$=e.get("reviewBranch")||((C=s.find(w=>w.rev===l))==null?void 0:C.name)||"",x=s.find(w=>w.name===$),h=e.get("variant")??(r==null?void 0:r.variant_key),o=i("section","","history-review");if(o.append(i("h3","Approved evidence")),t.append(o),!x||!h){o.append(i("p","Choose a review branch and a variant to see its approved evidence."));return}const v=new URLSearchParams({project:n.id,branch:$,subject:a.id,variant:h});let c;const u=x.rev===l;try{c=await xe("approved?"+v)}catch(w){o.append(i("p",String(w),"notice-box danger"));return}o.append(i("p",`${$} · ${ie(c.status)}`),D("Current reference JSON",c.address));const y=c.reference?[c.reference]:c.alternatives;if(y.length){const w=i("ul");w.append(...y.map(A=>ut(e,A))),o.append(w)}if(!u){o.append(D("Review at branch head",J(e,{rev:x.rev,obs:null,frame:null,pair:null,crop:null,compare:null,decision:null})));return}const S=(r==null?void 0:r.variant_key)===h&&a.history.some(w=>w.id===r.id)?r:null,b=new Map;S&&b.set(S.id,`Selected evidence from ${S.revision} · ${S.id}`);for(const w of y)b.has(w.observation)||b.set(w.observation,`${w.branch} · ${w.observation}`);if(!b.size)return;const j=i("form","","history-tools"),p=[];if(S&&p.push(["request_changes","Request changes"]),S&&(c.status==="unapproved"||c.status==="withdrawn")&&p.push(["approve","Approve"]),(c.status==="approved"||c.status==="conflict")&&p.push(["supersede",c.status==="conflict"?"Resolve approval conflict":"Supersede approval"],["withdraw","Withdraw approval"]),!p.length)return;let m=p[0][0],M=b.keys().next().value;const _=i("input");_.required=!0,_.placeholder="Reviewer",_.setAttribute("aria-label","Reviewer");const d=i("textarea");d.required=!0,d.placeholder="Reason for decision",d.setAttribute("aria-label","Decision reason");const f=i("button","Save decision","btn btn-sm"),R=i("output");j.append(ge("Review action",p,m,w=>{m=w}),ge("Evidence for decision",[...b],M,w=>{M=w}),_,d,f,R),j.onsubmit=async w=>{w.preventDefault(),f.disabled=!0;try{const A=new URLSearchParams({project:n.id,rev:l,branch:$}),I=await De("review?"+A,{action:m,observation:M,subject:a.id,reviewer:_.value.trim(),reason:d.value.trim(),expected:c.expected}),E=Ge(e,I);location.hash===E?location.reload():location.hash=E}catch(A){R.textContent=String(A),f.disabled=!1}},o.append(j)}function ft(t,e){return J(t,{rev:e.revision,obs:e.id,variant:e.variant_key,compare:null,frame:null,pair:null,crop:null,decision:null})}function at(t,e,n,a,r){const s=i("figure");if(n.end_ms!==void 0){const $=i("video");$.controls=!0,$.preload="metadata",$.src=Ve(t.id,n)+`#t=${(n.at_ms??0)/1e3},${n.end_ms/1e3}`,s.append($)}else s.append(Pe(t.id,n,void 0,r));const l=i("figcaption",`${a} · ${n.revision} · `);return l.append(D("Open original",ft(e,n))),s.append(l),s}function qe(t,e="",n,a){const r=i("input");r.type="number",r.step="any",r.min=n,a!==void 0&&(r.max=a),r.value=e,r.setAttribute("aria-label",t);const s=i("label",t);return s.append(r),{field:r,label:s}}function He(t,e=""){const n=i("input");n.value=e,n.setAttribute("aria-label",t);const a=i("label",t);return a.append(n),{field:n,label:a}}function Lt(t,e,n,a){const r=i("form","","history-tools"),s=i("select");s.setAttribute("aria-label","Motion alignment"),s.add(new Option("Common input or event","event")),s.add(new Option("Manual anchors","manual"));const l=He("Input or event",n.event===a.event?n.event:""),$=qe("Event occurrence (zero-based)","0","0");$.field.step="1";const x=qe("Baseline anchor (ms)","","0"),h=qe("Candidate anchor (ms)","","0"),o=He("Manual anchor label"),v=qe("Maximum sample gap (ms)","","0"),c=()=>{const S=s.value==="manual";for(const b of[x,h,o])b.label.hidden=!S,b.field.required=S;for(const b of[l,$])b.label.hidden=S,b.field.required=!S};c(),s.onchange=c;const u=i("button","Align motion","btn btn-sm");r.append(s,l.label,$.label,x.label,h.label,o.label,v.label,u);const y=i("div");r.onsubmit=async S=>{var j,p;S.preventDefault();const b=new URLSearchParams({project:e.id,before:n.id,after:a.id});s.value==="manual"?(b.set("before_anchor_ms",x.field.value),b.set("after_anchor_ms",h.field.value),b.set("manual_label",o.field.value.trim())):(b.set("event",l.field.value.trim()),b.set("occurrence",$.field.value)),v.field.value&&b.set("max_gap_ms",v.field.value),u.disabled=!0,y.replaceChildren(i("p","Aligning original timelines…"));try{const m=await xe("motion?"+b),M=E=>E==null?"Unknown":`${Number(E.toFixed(3))} ms`,_=m.alignment_method?` · ${ie(m.alignment_method)}`:"";y.replaceChildren(i("p",`${ie(m.status)}${_}${m.manual_label?" · "+m.manual_label:""}`)),m.reason&&y.append(i("p",m.reason)),m.onset_delta_ms!=null&&y.append(i("p",`Candidate onset shift ${M(m.onset_delta_ms)}`));const d=i("table","","history-motion-table"),f=i("tr");for(const E of["Measure","Baseline","Candidate"])f.append(i("th",E));const R=i("thead");R.append(f);const C=i("tbody"),w=[m.before,m.after],A=E=>E?E.map(M).join(" to "):"Unknown",I=[["Original timeline",E=>ie(E.timing_domain??"unknown")],["Anchor",E=>M(E.anchor_ms)],["Onset after anchor",E=>M(E.onset_ms)],["Onset sampling bounds",E=>A(E.onset_range_ms)],["Active duration",E=>M(E.duration_ms)],["Recovery after anchor",E=>M(E.recovery_ms)],["Recovery sampling bounds",E=>A(E.recovery_range_ms)],["Sampling gaps (original timeline)",E=>E.sampling_gaps.map(H=>A([H.from_ms,H.to_ms])).join(", ")||"None"]];for(const[E,H]of I){const q=i("tr"),F=i("th",E);F.scope="row",q.append(F,...w.map(k=>i("td",k?H(k):"Unknown"))),C.append(q)}d.append(R,C),y.append(d);for(const[E,H]of w.entries()){if(!H)continue;const q=i("details"),F=E===0?"Baseline":"Candidate",k=E===0?n:a,P=i("ul");for(const T of H.frames){const Y=i("li",`${M(T.video_ms)} original · ${M(T.aligned_ms)} aligned · `);Y.append(D(`Frame ${T.ordinal}`,Ve(e.id,k,T.ordinal))),T.ordinal<(((j=k.frame)==null?void 0:j.identity.ordinal)??0)&&((p=Y.lastChild)==null||p.remove()),P.append(Y)}q.append(i("summary",`${F} original and aligned frame times`),P),y.append(q)}}catch(m){y.replaceChildren(i("p",String(m),"notice-box danger"))}finally{u.disabled=!1}},t.append(i("h4","Motion alignment"),r,y)}function Mt(t,e,n,a,r,s){const l=i("details","","history-edit");l.append(i("summary","Set pixel masks and tolerances"));const $=i("form","","history-tools"),x=He("Native masks [x, y, width, height]",JSON.stringify((s==null?void 0:s.masks)??[])),h=qe("Channel tolerance (0–255)",String((s==null?void 0:s.channel_tolerance)??0),"0","255");h.field.step="1";const o=qe("Allowed changed pixels (%)",String(((s==null?void 0:s.allowed_changed_ratio)??0)*100),"0","100"),v=He("Policy reason");v.field.required=!0;const c=i("output"),u=i("button","Save pixel policy","btn btn-sm");$.append(x.label,h.label,o.label,v.label,u,c),$.onsubmit=async y=>{y.preventDefault(),u.disabled=!0;try{await De("policy?"+new URLSearchParams({project:e.id,rev:r}),{subject:a,variant:n.variant,masks:JSON.parse(x.field.value),channel_tolerance:Number(h.field.value),allowed_changed_ratio:Number(o.field.value)/100,reason:v.field.value.trim()}),location.reload()}catch(S){c.textContent=String(S),u.disabled=!1}},l.append($),t.append(l)}async function Rt(t,e,n,a,r){var j,p,m,M;const s=e.get("rev"),l=i("details","","history-comparison");l.open=e.has("compare"),l.append(i("summary","Compare revisions")),t.append(l);const $=i("form","","history-tools"),x=i("select");x.setAttribute("aria-label","Comparison mode");for(const[_,d]of[["pair","Revision pair"],["merge_base","Against merge base"],["approved","Against approved evidence"]])x.add(new Option(d,_));x.value=e.get("compare")||"pair";const h=i("select");h.setAttribute("aria-label","Comparison target");const o=()=>{const d=(x.value==="approved"?n.refs.filter(f=>f.kind==="branch"):n.refs).map(f=>[f.name,`${f.kind} · ${f.name}`]);x.value!=="approved"&&d.push(...n.revisions.filter(f=>f!==s).map(f=>[f,f])),h.replaceChildren(...d.map(([f,R])=>new Option(R,f))),d.some(([f])=>f===e.get("against"))&&(h.value=e.get("against"))};o(),x.onchange=o;const v=i("button","Compare","btn btn-sm");if($.append(x,h,v),$.onsubmit=_=>{_.preventDefault(),h.value&&(location.hash=J(e,{compare:x.value,against:h.value,pixelView:null,pair:null}))},l.append($),!e.has("compare")||!e.has("against"))return;const c=e.get("against"),u=e.get("pixelView")||"pair",y=u==="crop",S=e.get("compare"),b=new URLSearchParams({project:n.id,head:s,subject:a.id,mode:S,[S==="approved"?"branch":"base"]:c,crop:String(y)});e.has("variant")&&b.set("variant",e.get("variant")),(r==null?void 0:r.revision)===s&&a.history.some(_=>_.id===r.id)&&(!e.has("variant")||e.get("variant")===r.variant_key)&&b.set("head_observation",r.id);try{const _=await xe("compare?"+b);l.append(i("p",`Comparison · ${ie(_.status)}`)),_.reason&&l.append(i("p",_.reason));for(const A of _.first_observed_changes){const I=(j=A.unobserved_revisions)!=null&&j.length?` · Unsampled revisions ${A.unobserved_revisions.join(", ")}`:"",E=A.previous_revisions.join(", "),H=i("p","First observed change at ");H.append(D(A.revision,A.address),` · Previous samples ${E}${I}`),l.append(H)}if(_.status==="conflict"&&((p=_.approved_reference)!=null&&p.alternatives.length)){const A=i("ul");for(const I of _.approved_reference.alternatives){const E=i("li");E.append(D(`${I.branch} · ${ie(I.action)} · ${I.observation}`,J(e,{decision:I.id,compare:null}))),A.append(E)}l.append(A)}for(const[A,I]of[["Baseline",_.base],["Candidate",_.head]]){if(I!=null&&I.exact)continue;const E=i("p",`${A} · No exact evidence${I!=null&&I.revision?` at ${I.revision}`:""}. `,"history-gap");for(const[H,q]of((I==null?void 0:I.nearest_ancestors)??[]).entries())H&&E.append(" · "),E.append(D("View ancestor at "+q.revision,ft(e,q)));l.append(E)}const d=(m=_.base)==null?void 0:m.exact,f=_.head.exact;if(!d||!f)return;const R=i("div","","history-native-pair"),C=_.pixels,w=d.end_ms!==void 0&&f.end_ms!==void 0;if(C&&l.append(ge("Pixel view",[["pair","Side by side"],["overlay","Overlay"],["diff","Diff"],["crop","Marked region"]],u,A=>{location.hash=J(e,{pixelView:A})})),C!=null&&C.visuals&&(u==="overlay"||u==="diff")){const A=i("img");A.alt=u==="overlay"?"Baseline and candidate blended equally":"Pixel differences above tolerance",A.src=C.visuals[u],R.append(A)}else R.append(at(n,e,d,"Baseline",y&&(C==null?void 0:C.status)==="compared"),at(n,e,f,"Candidate",y&&(C==null?void 0:C.status)==="compared"));if(l.append(R),w&&Lt(l,n,d,f),C){if(C.status==="compared"){l.append(i("p",`${(M=C.dimensions)==null?void 0:M.join(" × ")} native pixels · ${C.changed_pixels} of ${C.compared_pixels} changed · ${C.masked_pixels} masked`),i("p",C.nominate_for_review?"Pixel changes exceed the review tolerance.":"Pixel changes within tolerance."));for(const[A,I]of Object.entries(C.variation??{})){if(!I.repeats)continue;const E=H=>`${(H*100).toPrecision(3)}%`;l.append(i("p",`${A} repeat variation · ${I.repeats} independent runs · ${E(I.min_changed_ratio)}–${E(I.max_changed_ratio)}`))}}else l.append(i("p",`Pixels · ${ie(C.status)}${C.reason?" · "+C.reason:""}`,"history-gap"));C.policy&&l.append(i("p",`Policy from ${C.policy.revision} · ${C.policy.reason}`)),Mt(l,n,f,a.id,s,C.policy)}}catch(_){l.append(i("p",String(_),"notice-box danger"))}}const At=["observed","added","changed","unchanged","missing","never_observed","retired"];function Fe(t,e){var n;return J(t,{subject:e.id,obs:((n=e.observation)==null?void 0:n.id)??null,frame:null,pair:null,crop:null})}function mt(t,e,n){const a=new Map(e.map(p=>[p.id,p])),r=new Set(t.map(p=>p.id));function s(p){if(!p)return;const m=a.get(p);m&&(r.add(p),m.inside.forEach(s))}for(const p of t)p.inside.forEach(s),s(p.source),s(p.target);const l=e.filter(p=>r.has(p.id)&&p.kind!=="transition"),$=new Set(l.map(p=>p.id)),x=new Map;for(const p of l)for(const m of p.inside)x.has(m)||x.set(m,[]),x.get(m).push(p);const h=t.filter(p=>p.kind==="transition"),o=new Map;let v=16;const c=ne("svg",{xmlns:"http://www.w3.org/2000/svg",role:"group","aria-label":"Screen map"}),u=ne("g",{});function y(p){return ne("a",{href:Fe(n,p),tabindex:0,"aria-label":p.label+", "+ie(p.coverage)})}const S=Math.max(284,...l.map(p=>p.label.length*9+72));function b(p,m){const M=12+Math.min(m,3)*16,_=y(p);if(o.has(p.id)){_.append(ne("text",{x:M+9,y:v+15,fill:"#2455a1","font-size":13},"↳ "+p.label+" (shared)")),u.append(_),v+=27;return}o.set(p.id,v+22),_.append(ne("rect",{x:M,y:v,width:S-M,height:54,rx:6,fill:p.coverage==="observed"?"#f1f5f9":"#fdf8ed",stroke:"#94a3b8","stroke-dasharray":p.status==="proposed"?"4 3":""}),ne("text",{x:M+10,y:v+22,fill:"#172338","font-size":15},p.label),ne("text",{x:M+10,y:v+41,fill:"#475569","font-size":11},[p.kind,p.status,ie(p.coverage)].join(" · "))),u.append(_),v+=66;for(const d of x.get(p.id)??[])b(d,m+1)}for(const p of l.filter(m=>!m.inside.some(M=>$.has(M))))b(p,0);const j=S+40+h.length*22+Math.max(160,...h.map(p=>p.label.length*9));return h.forEach((p,m)=>{const M=o.get(p.source??""),_=o.get(p.target??"");if(M===void 0||_===void 0)return;const d=S+22+m*22,f=y(p),R=_+12,C=`M${S} ${M} H${d} V${R} H${S+2} m7 -4 -7 4 7 4`,w=p.label+" · "+ie(p.coverage);f.append(ne("path",{d:C,fill:"none",stroke:"#4d75ad","stroke-width":2}),ne("path",{d:C,fill:"none",stroke:"transparent","stroke-width":12}),ne("text",{x:d+5,y:(M+R)/2,fill:"#2455a1","font-size":12,stroke:"#fff","stroke-width":3,"paint-order":"stroke"},w)),c.append(f)}),c.setAttribute("viewBox",`0 0 ${j} ${v}`),c.setAttribute("width",String(j)),c.setAttribute("height",String(v)),c.append(u),c}function qt(t,e,n,a){const r=ne("svg",{xmlns:"http://www.w3.org/2000/svg","font-family":"sans-serif"}),s=["Visual map · "+a+" · "+n.get("rev"),["variant","q","status","flow"].filter(o=>n.has(o)).map(o=>o+"="+n.get(o)).join(" · "),"Coverage: observed here · missing here · never observed · retired"];let l=24,$=720;for(const o of s.filter(Boolean))r.append(ne("text",{x:12,y:l},o)),$=Math.max($,o.length*9),l+=25;for(const[o,v]of t){r.append(ne("text",{x:12,y:l},o));const c=mt(v,e,n);c.querySelectorAll("a").forEach(u=>u.removeAttribute("href")),c.setAttribute("y",String(l+=8)),r.append(c),l+=Number(c.getAttribute("height"))+20,$=Math.max($,Number(c.getAttribute("width")))}r.setAttribute("width",String($)),r.setAttribute("height",String(l));const x=new Blob([new XMLSerializer().serializeToString(r)],{type:"image/svg+xml"}),h=D("Download diagram",URL.createObjectURL(x));h.download="visual-map.svg",h.click(),setTimeout(()=>URL.revokeObjectURL(h.href),1e3)}function it(t){const e=i("details","","history-group"),n=i("summary","Unassigned recordings");e.append(n);const a=new URLSearchParams;t.has("project")&&a.set("project",t.get("project"));const r=xe("inbox?"+a);return r.then(s=>{n.append(" ",i("span",String(s.length),"badge badge-neutral"))},s=>{e.children.length===1&&e.append(i("p",String(s),"notice-box danger"))}),e.ontoggle=async()=>{if(!e.open||e.children.length>1)return;e.ontoggle=null;const s=i("p","Loading recordings…");e.append(s);try{const l=await r;if(!l.length){s.textContent="All indexed recordings have an assignment.";return}const $=new Map;for(const v of l){const c=v.scenario||"Unspecified";$.has(c)||$.set(c,[]),$.get(c).push(v)}const x=new Map,h=[];for(const[v,c]of[...$].sort(([u],[y])=>u.localeCompare(y))){const u=i("details","","recording-group"),y=i("summary",v);y.append(" ",i("span",String(c.length),"badge badge-neutral"));const S=i("ul","","subject-list");for(const{capture_id:b}of c){const j=i("li");j.innerHTML=ae(b,"#/captures/"+encodeURIComponent(b)),h.push({row:j,id:b}),S.append(j)}u.append(y,S),e.append(u)}s.remove();const o=await Ye().catch(()=>null);for(const v of Object.values((o==null?void 0:o.views)??{})){const c=v.capture_id??v.capture_link.split("?")[0].split("/").pop();c&&!x.has(c)&&x.set(c,v.link)}for(const{row:v,id:c}of h){const u=x.get(c);u&&v.append(D("Replay",u))}}catch(l){s.textContent=String(l),s.className="notice-box danger"}},e}async function jt(t,e){var n;try{const a=await xe("projects");if(!a.length){const d=i("p");d.innerHTML="No mapped subjects yet. Import a map with "+ae("framediff history apply")+".",t.append(d,it(e));return}const r=e.get("project"),s=r?a.find(d=>d.id===r||d.name===r):a[0];if(!s)throw Error("Unknown project");const l=s.name,$=e.get("rev")||s.revisions[0],x=new URLSearchParams({project:s.id,rev:$});e.has("variant")&&x.set("variant",e.get("variant"));const h=await xe("map?"+x),o=new URLSearchParams(e);o.set("project",s.id),o.set("rev",h.revision);const v=s.refs.find(d=>d.name===$&&d.kind==="branch");v&&o.set("reviewBranch",v.name);const c={obs:null,frame:null,pair:null,crop:null},u=d=>{location.hash=J(o,d)},y=i("div","","history-tools");y.append(ge("Project",a.map(d=>[d.id,d.name]),s.id,d=>{location.hash=J(new URLSearchParams,{project:d})}),ge("Revision",[...s.revisions.map(d=>[d,d]),...s.refs.map(d=>[d.name,d.kind+" · "+d.name])],$,d=>{var f;return u({...c,rev:d,reviewBranch:((f=s.refs.find(R=>R.name===d&&R.kind==="branch"))==null?void 0:f.name)??null})}),ge("Variant",[["","All observed variants"],...s.variants.map(d=>[d,d])],e.get("variant")??"",d=>u({...c,variant:d}))),t.append(y),await kt(t,o,s);let S;if(e.has("subject"))if(S=h.subjects.find(d=>d.id===e.get("subject")),S){x.set("subject",S.id);const d=o.get("reviewBranch")||((n=s.refs.find(R=>R.kind==="branch"&&R.rev===h.revision))==null?void 0:n.name);d&&s.refs.some(R=>R.kind==="branch"&&R.name===d&&R.rev===h.revision)&&x.set("branch",d);const f=await xe("map?"+x);await Tt(t,o,f,h.subjects,s)}else t.append(i("p","This subject is absent from the selected revision."));const b=i("form","","history-tools"),j=i("input");j.type="search",j.placeholder="Search labels, keys and aliases",j.setAttribute("aria-label","Search subjects"),j.value=e.get("q")??"",b.onsubmit=d=>{d.preventDefault(),u({q:j.value.trim()})};const p=e.get("flow")??"",m=[...new Set(h.subjects.map(d=>d.flow||"Ungrouped"))].sort(),M=e.get("status")??"";b.append(j,ge("Flow",[["","All flows"],...m.map(d=>[d,d])],p,d=>u({flow:d})),ge("Coverage",[["","All coverage"],...At.map(d=>[d,ie(d)])],M,d=>u({status:d})),ge("View",[["graph","Graph"],["list","List"]],e.get("view")||"graph",d=>u({view:d}))),t.append(b);const _=new Map;for(const d of h.subjects){const f=d.flow||"Ungrouped";p&&p!==f||M&&M!==d.coverage&&M!==d.change||[d.label,d.key,...d.aliases].join(" ").toLowerCase().includes(j.value.toLowerCase())&&(_.has(f)||_.set(f,[]),_.get(f).push(d))}_.size?t.append(we("Export diagram",()=>qt(_,h.subjects,o,l))):t.append(i("p","No mapped subjects match these filters."));for(const[d,f]of _){const R=i("details","","history-group"),C=JSON.stringify(["gobs-flow",l,d]);R.open=sessionStorage.getItem(C)!=="closed",R.append(i("summary",d+" · "+f.length));const w=i("div");R.append(w);let A=100;const I=()=>{w.replaceChildren();const E=f.slice(0,A);if(e.get("view")==="list"){const H=i("ul","","subject-list");for(const q of E){const F=i("li");F.append(D(q.label,Fe(o,q)),i("span",[q.kind,q.status,ie(q.coverage),q.change].filter(Boolean).join(" · "))),H.append(F)}w.append(H)}else w.append(mt(E,h.subjects,o));f.length>A&&w.append(we(`Show more subjects (${A} of ${f.length})`,()=>{A+=100,I()}))};R.ontoggle=()=>{sessionStorage.setItem(C,R.open?"open":"closed"),R.open&&!w.hasChildNodes()&&I()},R.open&&I(),t.append(R)}t.append(it(o))}catch(a){t.append(i("p",String(a),"notice-box danger"))}}async function Tt(t,e,n,a,r){var j;const s=e.get("project"),l=i("article","","history-drawer"),$={subject:null,obs:null,frame:null,pair:null,crop:null},x=i("nav","","history-crumbs");x.setAttribute("aria-label","Breadcrumb"),x.append(D("Map",J(e,$)),document.createTextNode(" / "),D(n.flow||"Ungrouped",J(e,{...$,flow:n.flow||"Ungrouped"})));for(const p of n.inside){const m=a.find(M=>M.id===p);m&&x.append(document.createTextNode(" / "),D(m.label,Fe(e,m)))}x.append(document.createTextNode(" / "+n.label)),l.append(x,i("h2",n.label),i("p",[n.key,n.kind,n.status,ie(n.coverage),n.change].filter(Boolean).join(" · "))),t.append(l);for(const[p,m]of[["From",n.source?[n.source]:[]],["To",n.target?[n.target]:[]],["Contained in",n.inside],["Predecessors",n.predecessors]]){if(!m.length)continue;const M=i("p",p+" ");m.forEach(_=>{const d=a.find(f=>f.id===_);d&&M.append(D(d.label,Fe(e,d)),document.createTextNode(" "))}),l.append(M)}const h=e.get("obs");let o=h?n.history.find(p=>p.id===h):n.observation;if(h&&!o)try{o=await xe("observations/"+encodeURIComponent(h)+"?"+new URLSearchParams({project:s})),l.append(i("p","Bookmarked evidence with a different current assignment.","history-gap"))}catch{}if(h&&!o&&l.append(i("p","This observation is unavailable in the selected subject history.")),o){e.set("obs",o.id),t.isConnected&&history.replaceState(null,"",J(e));const p=((j=o.frame)==null?void 0:j.identity.ordinal)??0,m=o.last_frame??0,M=Number(e.get("frame")??p);if(!Number.isInteger(M)||M<p||M>m)throw Error("Frame outside marked interval");const _=e.get("crop")==="1",d=o.revision!==e.get("rev")?"Inherited from "+o.revision:"Observed at "+o.revision,f=e.has("variant")&&o.variant_key!==e.get("variant");l.append(i("p",d+(f?" · Alternate variant "+o.variant_key:""),o.revision!==e.get("rev")||f?"history-gap":"")),o.assignment&&l.append(i("p","Assignment correction · "+o.assignment.reason));const R=i("div","","history-actions"),C=n.history.find(w=>w.id===e.get("pair"));if(e.has("pair")&&!C)throw Error("Unknown comparison observation");if(C){const w=i("div","","history-pair");for(const A of[C,o]){const I=i("figure");I.append(Pe(s,A,A===o?M:void 0,_),i("figcaption",A.revision+" · "+A.variant_key)),w.append(I)}l.append(w),R.append(D("Back to observation",J(e,{pair:null})))}else if(o.end_ms!==void 0&&!e.has("frame")&&!_){const w=i("video");w.controls=!0,w.preload="metadata";const A=Math.max(0,(o.at_ms??0)-250)/1e3,I=Math.min(o.media.duration_ms??o.end_ms,o.end_ms+250)/1e3;w.src=Ve(s,o)+`#t=${A},${I}`,w.ontimeupdate=()=>{w.currentTime>=I&&w.pause()},w.onplay=()=>{(w.currentTime<A||w.currentTime>=I-.01)&&(w.currentTime=A)},l.append(w,i("p",`Marked interval ${o.at_ms}–${o.end_ms} ms · playback ${A*1e3}–${Math.round(I*1e3)} ms`))}else l.append(Pe(s,o,M,_));o.frame&&(M>p&&R.append(D("Previous frame",J(e,{frame:String(M-1)}))),R.append(D("Frame "+M,J(e,{frame:String(M)}))),M<m&&R.append(D("Next frame",J(e,{frame:String(M+1)}))),o.end_ms!==void 0&&R.append(D("Play interval",J(e,{frame:null,crop:null,pair:null})))),o.region&&R.append(D(_?"Full frame":"Crop to region",J(e,{crop:_?null:"1"}))),l.append(R)}if(n.history.length){l.append(i("h3","Observation history"));const p=i("ul","","history-items");for(const m of n.history){const M=i("li"),_=D("",J(e,{obs:m.id,frame:null,crop:null,pair:null}));_.append(Pe(s,m),i("span",m.revision+" · "+m.variant_key));const d=m.captured_at||m.created_at,f=m.branch_review?`${ie(m.branch_review.status)} on ${m.branch_review.branch}`:void 0,R=m.review?`Earlier review · ${ie(m.review.decision)}`:void 0;M.append(_,i("small",[m.method,f??R??"No review in this view",(m.captured_at?"captured ":"indexed ")+new Date(d).toLocaleString()].join(" · "))),o&&m.id!==o.id&&M.append(D("Compare frames",J(e,{pair:m.id}))),p.append(M)}l.append(p)}await Ct(l,e,r,n,o),await Rt(l,e,r,n,o);const v=i("details","","history-edit");v.append(i("summary","Correct subject or links"));const c=i("form","","history-tools"),u=i("input");u.value=n.label,u.required=!0,u.setAttribute("aria-label","Subject label"),c.append(u);const y={};if(n.kind==="transition")for(const p of["source","target"])c.append(ge(p==="source"?"From":"To",a.map(m=>[m.id,m.label]),n[p]??"",m=>{y[p]=m}));else{const p=i("label","Contained in"),m=i("select");m.multiple=!0;for(const M of a.filter(_=>_.id!==n.id&&_.kind!=="transition"))m.add(new Option(M.label,M.id,!1,n.inside.includes(M.id)));m.onchange=()=>{y.inside=[...m.selectedOptions].map(M=>M.value)},p.append(m),c.append(p)}const S=i("button","Save correction","btn btn-sm"),b=i("output");if(c.append(S,b),c.onsubmit=async p=>{p.preventDefault(),S.disabled=!0;try{await De("subject?"+new URLSearchParams({project:s,rev:e.get("rev")}),{op:"relink",subject:n.id,label:u.value,...y}),location.reload()}catch(m){b.textContent=String(m),S.disabled=!1}},v.append(c),l.append(v),o&&n.history.some(p=>p.id===o.id)){const p=o,m=i("details","","history-edit"),M=i("form","","history-tools"),_=i("select");_.setAttribute("aria-label","New subject");for(const C of a.filter(w=>w.id!==n.id&&w.coverage!=="retired"))_.add(new Option(C.label,C.id));if(!_.options.length)return;m.append(i("summary","Correct evidence assignment"));const d=i("input");d.setAttribute("aria-label","Correction reason"),d.placeholder="Reason for reassignment",d.required=!0;const f=i("button","Reassign observation","btn btn-sm"),R=i("output");M.append(_,d,f,R),M.onsubmit=async C=>{C.preventDefault(),f.disabled=!0;try{await De("assignment?"+new URLSearchParams({project:s,rev:e.get("rev")}),{observation:p.id,subject:_.value,reason:d.value}),location.hash=J(e,{subject:_.value,pair:null})}catch(w){R.textContent=String(w),f.disabled=!1}},m.append(M),l.append(m)}}function Et(t){const e=[t.start],n=new Map([[t.start,0]]);for(const L of e)for(const O of t.views[L].actions)n.has(O.target)||(n.set(O.target,n.get(L)+1),e.push(O.target));const a=e.flatMap(L=>t.views[L].actions.map(O=>({source:L,action:O,forward:n.get(O.target)>n.get(L)}))),r=a.filter(L=>L.forward),s=a.filter(L=>!L.forward),l=(L,O)=>r.filter(({source:N,action:V})=>(O==="source"?N:V.target)===L).length,$=216,x=172,h=200,o=new Map,v=new Map(e.map(L=>{const O=n.get(L),N=o.get(O)??0;return o.set(O,N+1),[L,{x:24+O*($+h),y:24+N*(x+32)}]})),c=48+o.size*$+(o.size-1)*h,u=48+Math.max(...o.values())*(x+32)-32,y=i("div","","route-view"),S=i("div","","route-toolbar"),b=i("div","","route-panel");b.setAttribute("role","region"),b.setAttribute("aria-label","Recorded route graph. Use arrow keys to pan."),b.tabIndex=0;const j=i("div","","route-graph");j.style.width=`${c}px`,j.style.height=`${u}px`;const p=ne("svg",{width:c,height:u,"aria-hidden":"true"}),m=ne("defs",{}),M=ne("marker",{id:"route-arrow",markerWidth:8,markerHeight:8,refX:8,refY:4,orient:"auto",markerUnits:"userSpaceOnUse"});M.append(ne("path",{d:"M0 0 L8 4 L0 8 Z",fill:"currentColor"})),m.append(M),p.append(m),y.append(S,b),b.append(j),j.append(p);const _=[],d=new Map;let f,R,C;function w(){const L=f??R??C;for(const{source:O,target:N,nodes:V}of _){const G=L===O||L===N;for(const de of V)de.classList.toggle("route-dimmed",!!L&&!G),de.classList.toggle("route-connected",G)}}const A=({source:L,action:O},N)=>{const V=D(N,"#/replay?"+new URLSearchParams({view:L,input:O.input}));return V.dir="auto",V.title=`${O.label} · ${t.views[L].label} → ${t.views[O.target].label}`,V};for(const L of e){const O=t.views[L],{x:N,y:V}=v.get(L),G=i("div","","route-node");Object.assign(G.style,{left:`${N}px`,top:`${V}px`,width:`${$}px`,height:`${x}px`});const de=D("",O.link);de.className="route-card";const oe=i("img");oe.alt="",oe.src=Z.getMediaUrl(O.poster),oe.draggable=!1;const $e=i("strong",O.label);$e.dir="auto",$e.title=O.label,de.append(oe,$e),L===t.start&&de.append(i("span","Start","route-start")),G.append(de);const Se=i("div","","route-node-controls"),se=we("◎",()=>{C=C===L?void 0:L;for(const[Q,Ae]of d)Ae.setAttribute("aria-pressed",String(Q===C));w()});se.title="Isolate edges for "+O.label,se.setAttribute("aria-label",se.title),se.setAttribute("aria-pressed","false"),d.set(L,se),Se.append(se);const ue=s.filter(Q=>Q.source===L||Q.action.target===L);if(ue.length){const Q=i("details","","route-returns");Q.append(i("summary",`↩ ${ue.length} ${ue.length===1?"return":"returns"}`));const Ae=i("div");for(const he of ue){const Te=he.source===L,Ee=t.views[Te?he.action.target:he.source],_e=A(he,`${he.action.label} · ${Te?"→":"←"} ${Ee.label}`);Ae.append(_e),_.push({source:he.source,target:he.action.target,nodes:[_e]})}Q.append(Ae),Q.ontoggle=()=>G.classList.toggle("route-menu-open",Q.open),Se.append(Q)}G.append(Se),G.onpointerenter=()=>{f=L,w()},G.onpointerleave=()=>{f=void 0,w()},G.addEventListener("focusin",()=>{R=L,w()}),G.addEventListener("focusout",Q=>{G.contains(Q.relatedTarget)||(R=void 0,w())}),j.append(G)}const I=new Map,E=new Map,H=(L,O,N)=>{const V=(L.get(O)??0)+1;return L.set(O,V),(V-(N+1)/2)*Math.min(28,(x-28)/N)};for(const L of r){const{source:O,action:N}=L,V=v.get(O),G=v.get(N.target),de=V.x+$,oe=G.x,$e=V.y+x/2+H(I,O,l(O,"source")),Se=G.y+x/2+H(E,N.target,l(N.target,"target")),se=(de+oe)/2,ue=ne("path",{d:`M${de} ${$e} H${se} C${oe-20} ${$e} ${se} ${Se} ${oe} ${Se}`,"marker-end":"url(#route-arrow)",class:"route-line"});p.append(ue);const Q=A(L,N.label);Q.className="route-action",Object.assign(Q.style,{left:`${se}px`,top:`${$e}px`}),j.append(Q),_.push({source:O,target:N.target,nodes:[ue,Q]})}let q=1,F=0,k=0;const P=i("output","100%");P.setAttribute("aria-label","Graph zoom");const T=()=>Math.min(1,b.clientWidth/c,b.clientHeight/u),Y=()=>{const L=(O,N)=>N>=0?N/2:Math.max(N,Math.min(0,O));F=L(F,b.clientWidth-c*q),k=L(k,b.clientHeight-u*q),j.style.transform=`translate(${F}px, ${k}px) scale(${q})`,P.textContent=`${Math.round(q*100)}%`},K=(L,O=b.clientWidth/2,N=b.clientHeight/2)=>{const V=Math.max(Math.min(.25,T()||.25),Math.min(2,L));F=O-(O-F)*V/q,k=N-(N-k)*V/q,q=V,Y()},ce=we("−",()=>K(q/1.25));ce.setAttribute("aria-label","Zoom out");const te=we("+",()=>K(q*1.25));te.setAttribute("aria-label","Zoom in"),S.append(we("Fit to Screen",()=>K(T())),ce,P,te),b.addEventListener("wheel",L=>{L.preventDefault();const O=b.getBoundingClientRect();K(q*(L.deltaY<0?1.12:1/1.12),L.clientX-O.left,L.clientY-O.top)},{passive:!1}),b.onkeydown=L=>{if(L.target!==b)return;const O={ArrowLeft:[50,0],ArrowRight:[-50,0],ArrowUp:[0,50],ArrowDown:[0,-50]}[L.key];O&&(L.preventDefault(),F+=O[0],k+=O[1],Y())};let X;return b.onpointerdown=L=>{!L.isPrimary||L.button!==0||L.target.closest("button, summary, .route-returns")||(X={id:L.pointerId,startX:L.clientX,startY:L.clientY,x:F,y:k,moved:!1})},b.onpointermove=L=>{if(!X||L.pointerId!==X.id)return;const O=L.clientX-X.startX,N=L.clientY-X.startY;!X.moved&&Math.hypot(O,N)<5||(X.moved||b.setPointerCapture(X.id),X.moved=!0,F=X.x+O,k=X.y+N,Y())},b.onpointerup=b.onpointercancel=()=>{X=void 0},b.onpointerleave=()=>{X!=null&&X.moved||(X=void 0)},b.ondragstart=L=>L.preventDefault(),b.addEventListener("focusin",L=>{b.scrollLeft=b.scrollTop=0;const O=L.target.closest(".route-node, .route-action");if(!O)return;const N=O.getBoundingClientRect(),V=b.getBoundingClientRect();F+=N.left<V.left?V.left-N.left:Math.min(0,V.right-N.right),k+=N.top<V.top?V.top-N.top:Math.min(0,V.bottom-N.bottom),Y()}),requestAnimationFrame(Y),y}async function It(t,e){const n=i("section","","container history-view"),a=i("nav","","map-modes");a.setAttribute("aria-label","Visual map views");const r=D("Recorded routes","#/map?mode=routes"),s=D("Visual history","#/map?mode=history");a.append(r,s),n.append(i("h1","Visual map"),a),t.replaceChildren(n);const l=e.get("mode"),$=()=>(r.removeAttribute("aria-current"),s.setAttribute("aria-current","page"),jt(n,e));if(l!=="routes"&&e.size)return $();r.setAttribute("aria-current","page");const x=i("section","","recorded-routes");n.append(x);const h=async()=>{const o=i("p","Loading recorded routes…");o.setAttribute("role","status"),x.replaceChildren(o);try{const v=await Ye();if(!n.isConnected)return;const c=Et(v);if(x.replaceChildren(c),v.build){const u=i("p","","recorded-build");u.innerHTML="Recorded build "+ae(v.build),x.prepend(u)}}catch(v){if(!n.isConnected)return;v instanceof lt&&v.status===404?l==="routes"?o.textContent=v.message:(x.remove(),await $()):(o.className="notice-box danger",o.textContent=`Could not load recorded routes. ${v instanceof Error?v.message:v}`,x.append(we("Retry",h)))}};await h()}const st=document.getElementById("app");async function Bt(){let t=null;try{t=(await Je()).project}catch(a){console.warn("Could not load session project info:",a)}st.innerHTML=`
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
                <span>${z(t.project_id)}</span>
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
      `},2e3)};function n(){var x,h,o,v,c;const a=document.createElement("div");document.getElementById("main-content").replaceChildren(a);const r=window.location.hash||"#/captures",[s,l]=r.slice(1).split("?"),$=new URLSearchParams(l||"");if(document.querySelectorAll(".nav-link").forEach(u=>u.classList.remove("active")),s==="/map"?(x=document.getElementById("nav-map"))==null||x.classList.add("active"):s==="/replay"?(h=document.getElementById("nav-replay"))==null||h.classList.add("active"):s.startsWith("/compare")?(o=document.getElementById("nav-compare"))==null||o.classList.add("active"):s.startsWith("/activity")?(v=document.getElementById("nav-activity"))==null||v.classList.add("active"):(c=document.getElementById("nav-captures"))==null||c.classList.add("active"),s==="/map")It(a,$);else if(s==="/replay")dt(a,$);else if(s.startsWith("/captures/")){const u=decodeURIComponent(s.slice(10));yt(a,u,$)}else s==="/compare"?$t(a,$):s==="/activity"?_t(a):ht(a)}window.addEventListener("hashchange",n),n()}Bt();
