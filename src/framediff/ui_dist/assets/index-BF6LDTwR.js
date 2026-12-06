(function(){const e=document.createElement("link").relList;if(e&&e.supports&&e.supports("modulepreload"))return;for(const o of document.querySelectorAll('link[rel="modulepreload"]'))a(o);new MutationObserver(o=>{for(const r of o)if(r.type==="childList")for(const c of r.addedNodes)c.tagName==="LINK"&&c.rel==="modulepreload"&&a(c)}).observe(document,{childList:!0,subtree:!0});function i(o){const r={};return o.integrity&&(r.integrity=o.integrity),o.referrerPolicy&&(r.referrerPolicy=o.referrerPolicy),o.crossOrigin==="use-credentials"?r.credentials="include":o.crossOrigin==="anonymous"?r.credentials="omit":r.credentials="same-origin",r}function a(o){if(o.ep)return;o.ep=!0;const r=i(o);fetch(o.href,r)}})();const H=t=>String(t).replace(/[&<>"']/g,e=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[e]);function We(t,e=8){return t.replace(/[a-f0-9]{64}(?![a-f0-9])/gi,i=>i.slice(0,e))}function dt(t,e,i=!1){return`<button type="button" class="btn btn-sm copy-control ${i?"copy-icon":""}"
    data-copy="${H(t)}" title="${H(e)}" aria-label="${H(e)}">${i?"⧉":H(e)}</button>`}function me(t,e,i=8){const a=e?"a":"code";return`<span class="identifier" dir="ltr"><${a} title="${H(t)}"${e?` href="${H(e)}"`:""}>${H(We(t,i))}</${a}>${dt(t,`Copy ${We(t,i)}`,!0)}</span>`}function Xe(t,e){const i=JSON.stringify(e??null,null,2);return`<details class="json-details"><summary dir="auto">${H(t)}</summary>
    ${dt(i,"Copy JSON")}<pre class="code-block" dir="ltr">${H(i)}</pre></details>`}function xt(t){const e=document.createElement("span");e.className="copy-status",e.setAttribute("role","status"),t.append(e),t.addEventListener("click",async i=>{const a=i.target.closest("button[data-copy]");if(!a)return;const o=a.textContent;a.disabled=!0;try{await navigator.clipboard.writeText(a.dataset.copy),e.textContent="Copied to clipboard",a.textContent=a.classList.contains("copy-icon")?"✓":"Copied"}catch{e.textContent="Clipboard unavailable",a.textContent=a.classList.contains("copy-icon")?"!":"Copy failed"}finally{window.setTimeout(()=>{a.textContent=o,a.disabled=!1,e.textContent=""},1400)}})}const pt={unreviewed:"Unreviewed",accepted:"Accepted",needs_work:"Rejected",inconclusive:"Inconclusive"};function Qe(t){return`<span class="badge badge-${t==="accepted"?"success":t==="needs_work"?"danger":"neutral"}">${pt[t]}</span>`}let Ve=null,ze=null;async function Ze(){return ze||(ze=fetch("/api/v1/session").then(t=>{if(!t.ok)throw new Error(`Failed to bootstrap session: ${t.statusText}`);return t.json()}).then(t=>(Ve=t.csrf_token,{token:t.csrf_token,project:t.project})),ze)}class ut extends Error{constructor(e,i){super(e),this.status=i}}async function Se(t,e={}){const i=(e.method||"GET").toUpperCase(),a=new Headers(e.headers||{});["POST","PUT","DELETE","PATCH"].includes(i)&&(Ve||await Ze(),Ve&&a.set("X-CSRF-Token",Ve),!a.has("Content-Type")&&e.body&&typeof e.body=="string"&&a.set("Content-Type","application/json"));const o=await fetch(t,{...e,headers:a});if(!o.ok){let r=`${o.status} ${o.statusText}`;try{const c=await o.json();c.detail?r=c.detail.message||c.detail:c.error&&(r=c.error)}catch{}throw new ut(r,o.status)}return o.json()}const ie={getMediaUrl(t){return`/api/v1/media/${encodeURIComponent(t)}`},async listCaptures(t={}){const e=new URLSearchParams;return t.scenario&&e.set("scenario",t.scenario),t.review_status&&e.set("review_status",t.review_status),t.query&&e.set("query",t.query),t.sort_by&&e.set("sort_by",t.sort_by),t.sort_desc!==void 0&&e.set("sort_desc",String(t.sort_desc)),t.limit!==void 0&&e.set("limit",String(t.limit)),t.offset!==void 0&&e.set("offset",String(t.offset)),Se(`/api/v1/captures?${e.toString()}`)},async getCapture(t){return(await Se(`/api/v1/captures/${encodeURIComponent(t)}`)).data},async deriveFrame(t,e,i=!1){return Se("/api/v1/derivations/frame",{method:"POST",body:JSON.stringify({capture_id:t,at_ms:e,run_async:i})})},async deriveCrop(t,e,i=!1){return Se("/api/v1/derivations/crop",{method:"POST",body:JSON.stringify({frame_ref:t,rect:e,run_async:i})})},async deriveClip(t,e,i,a=!1){return Se("/api/v1/derivations/clip",{method:"POST",body:JSON.stringify({capture_id:t,from_ms:e,to_ms:i,run_async:a})})},async deriveAudio(t,e,i){return Se("/api/v1/derivations/audio",{method:"POST",body:JSON.stringify({capture_id:t,from_ms:e,to_ms:i})})},async deriveCompare(t){return Se("/api/v1/derivations/compare",{method:"POST",body:JSON.stringify(t)})},async getJob(t){return Se(`/api/v1/jobs/${encodeURIComponent(t)}`)},async listOperations(t={}){const e=new URLSearchParams;return t.capture_id&&e.set("capture_id",t.capture_id),t.limit&&e.set("limit",String(t.limit)),t.offset&&e.set("offset",String(t.offset)),Se(`/api/v1/operations?${e.toString()}`)},async listReviews(t={}){const e=new URLSearchParams;return t.target_type&&e.set("target_type",t.target_type),t.target_id&&e.set("target_id",t.target_id),Se(`/api/v1/reviews?${e.toString()}`)},async saveReview(t){return Se("/api/v1/reviews",{method:"POST",body:JSON.stringify(t)})},async inspect(t){const e=new URLSearchParams;return t.capture_id&&e.set("capture_id",t.capture_id),t.object_name&&e.set("object_name",t.object_name),t.scope&&e.set("scope",t.scope),Se(`/api/v1/inspect?${e.toString()}`)}};async function et(){return(await Se("/api/v1/replay")).data}function $t(t){return Se("/api/v1/replay/capture",{method:"POST",body:JSON.stringify({view:t})})}function St(t){let e=[],i=0,a=0;const o=15;let r="",c="",y="created_at",f=!0,v=0;t.innerHTML=`
    <div class="container">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 12px;">
        <div>
          <h1>Captures</h1>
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
            ${Object.entries(pt).map(([$,u])=>`<option value="${$}">${u}</option>`).join("")}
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
  `;const s=t.querySelector("#refresh-btn"),d=t.querySelector("#search-input"),l=t.querySelector("#scenario-filter"),p=t.querySelector("#review-filter"),S=t.querySelector("#sort-filter"),g=t.querySelector("#captures-content"),b=t.querySelector("#pagination-controls");async function L(){const $=++v;try{const u=await ie.listCaptures({scenario:c||void 0,review_status:p.value||void 0,query:r.trim()||void 0,sort_by:y,sort_desc:f,limit:o,offset:a*o});if($!==v||!g.isConnected)return;if(e=u.captures,i=u.total,!e.length&&i&&a)return a=Math.ceil(i/o)-1,L();l.replaceChildren(new Option("All Scenarios",""),...u.scenarios.map(m=>{const R=new Option(m,m);return R.dir="auto",R})),l.value=c,h()}catch(u){if($!==v||!g.isConnected)return;g.innerHTML=`
        <div class="notice-box" style="background: var(--danger-bg); color: var(--danger); border-color: var(--danger);">
          Error loading captures: ${H(u.message)}
        </div>
      `}}function h(){var m,R;if(e.length===0){g.innerHTML=`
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
      `,b.innerHTML="";return}let $=e.map(k=>{const E=k.duration_ms?`${(k.duration_ms/1e3).toFixed(1)}s`:"unknown dur",A=k.resolution?`${k.resolution[0]}×${k.resolution[1]}`:"unknown res",T=k.status==="completed"?'<span class="badge badge-success">Completed</span>':'<span class="badge badge-warning">Incomplete</span>';return`
          <tr>
            <td><div class="capture-row-identity">
              ${k.thumbnail_artifact_id?`<img class="capture-thumb" src="${ie.getMediaUrl(k.thumbnail_artifact_id)}" alt="" loading="lazy">`:""}
              <a href="#/captures/${encodeURIComponent(k.capture_id)}" dir="auto">${H(k.scenario||"Unspecified scenario")}</a>
            </div></td>
            <td>${me(k.capture_id,"#/captures/"+encodeURIComponent(k.capture_id))}</td>
            <td class="compact-cell" title="${H(new Date(k.created_at).toLocaleString())}">${_t(k.created_at)}</td>
            <td class="compact-cell">${A} · ${E}</td>
            <td>${k.build?me(k.build):"unknown"}</td>
            <td>${T}</td>
            <td>${Qe(k.review_status??"unreviewed")}</td>
            <td class="compact-cell">${k.events_count} events · ${k.derived_count} derived</td>
            <td style="text-align: right; white-space: nowrap;">
              <a href="#/captures/${encodeURIComponent(k.capture_id)}" class="btn btn-sm btn-primary">Inspect</a>
              <a href="#/compare?before=${encodeURIComponent(k.capture_id)}" class="btn btn-sm">Compare</a>
            </td>
          </tr>
        `}).join("");g.innerHTML=`
      <div class="data-table-wrap">
        <table class="data-table captures-table">
          <thead>
            <tr>
              <th>Scenario</th>
              <th>Capture ID</th>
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
            ${$}
          </tbody>
        </table>
      </div>
    `;const u=Math.ceil(i/o)||1;b.innerHTML=`
      <div style="font-size: 12px; color: var(--text-muted);">
        Showing ${a*o+1}–${Math.min((a+1)*o,i)} of ${i} captures
      </div>
      <div style="display: flex; gap: 8px;">
        <button id="prev-page" class="btn btn-sm" ${a===0?"disabled":""}>Previous</button>
        <span style="font-size: 12px; display: flex; align-items: center; color: var(--text-muted);">
          Page ${a+1} of ${u}
        </span>
        <button id="next-page" class="btn btn-sm" ${a+1>=u?"disabled":""}>Next</button>
      </div>
    `,(m=t.querySelector("#prev-page"))==null||m.addEventListener("click",()=>{a>0&&(a--,L())}),(R=t.querySelector("#next-page"))==null||R.addEventListener("click",()=>{(a+1)*o<i&&(a++,L())})}s.addEventListener("click",()=>{L()}),d.addEventListener("input",()=>{r=d.value,a=0,L()}),l.addEventListener("change",()=>{c=l.value,a=0,L()}),p.addEventListener("change",()=>{a=0,L()}),S.addEventListener("change",()=>{const[$,u]=S.value.split(":");y=$,f=u==="desc",a=0,L()}),L();const w=window.setInterval(()=>{g.contains(document.activeElement)||L()},5e3),_=new MutationObserver(()=>{g.isConnected||(clearInterval(w),_.disconnect())});_.observe(document.body,{childList:!0,subtree:!0})}const He=new Intl.RelativeTimeFormat(void 0,{numeric:"auto",style:"short"});function _t(t){const e=new Date(t),i=(e.getTime()-Date.now())/1e3;return Number.isFinite(i)?Math.abs(i)<60?He.format(0,"second"):Math.abs(i)<3600?He.format(Math.trunc(i/60),"minute"):Math.abs(i)<86400?He.format(Math.trunc(i/3600),"hour"):Math.abs(i)<604800?He.format(Math.trunc(i/86400),"day"):H(e.toLocaleDateString()):"Unknown"}async function kt(t,e,i){var R,k;t.innerHTML=`
    <div class="container">
      <div style="text-align: center; padding: 60px; color: var(--text-muted);">
        Loading capture evidence bundle ${H(e)}...
      </div>
    </div>
  `;let a,o=[];try{a=await ie.getCapture(e),o=(await ie.listReviews({target_type:"capture",target_id:e})).reviews||[]}catch(E){t.innerHTML=`
      <div class="container">
        <div style="margin-bottom: 16px;"><a href="#/captures" class="btn btn-sm">&larr; Back to Captures</a></div>
        <div class="notice-box" style="background: var(--danger-bg); color: var(--danger); border-color: var(--danger);">
          Failed to load capture '${H(e)}': ${H(E.message)}
        </div>
      </div>
    `;return}const r=a.manifest,c=((R=a.video.probe)==null?void 0:R.duration_ms)??0,y=a.frames_index||[],f=!!((k=a.video.probe)!=null&&k.has_audio);let v="evidence",s=null,d=null,l=0,p=null,S=null,g=1,b=1,L=!1;const h=i.get("t");h&&(l=parseInt(h,10)||0);const w=i.get("event");if(w&&a.events){const E=a.events.find(A=>A.event===w);E&&(d=E,l=E.video_seek_ms??l)}const _=i.get("artifact");if(_&&a.artifacts){const E=a.artifacts.find(A=>A.id===_);E&&(s=E.id===a.video.artifact_id?null:E,E.timestamp_ms!=null&&(l=E.timestamp_ms))}function $(E){if(l=E,y.length>0){let A,T=1/0;for(const q of y){const W=q.encoded_pts_ms;if(W==null)continue;const M=Math.abs(W-E);M<T&&(T=M,A=q)}p=(A==null?void 0:A.sim_tick)??null,S=(A==null?void 0:A.sim_time_ms)??null}}$(l);function u(){const E=new Set(a.artifacts.map(M=>M.id)),A=new Map;for(const M of a.artifacts){const I=M.source_artifact_id;!I||!E.has(I)||(A.has(I)||A.set(I,[]),A.get(I).push(M))}const T=new Set;function q(M,I){if(T.has(M.id))return"";T.add(M.id);const C=(s==null?void 0:s.id)===M.id||!s&&M.id===a.video.artifact_id,U=["image","diff","contact_sheet"].includes(M.kind)?`<img src="${ie.getMediaUrl(M.id)}" loading="lazy" alt="">`:"";return`<div class="evidence-row${C?" evidence-selected":""}" style="--depth: ${Math.min(I,3)}">
        <button class="evidence-select" type="button" data-artifact-id="${H(M.id)}" aria-label="Inspect ${H(M.kind)} ${H(We(M.id))}" aria-pressed="${C}">
          ${U}<span><span class="badge badge-${M.kind==="video"?"info":"neutral"}">${H(M.kind.toUpperCase())}</span>
          ${M.timestamp_ms==null?"":`<span class="code-pill">${M.timestamp_ms} ms</span>`}</span>
        </button>
        <div class="evidence-id">${me(M.id)}
          ${M.legacy?'<span class="badge badge-neutral">Legacy evidence</span>':""}
          ${M.width&&M.height?`<span>${M.width}×${M.height}</span>`:""}
          ${M.source_artifact_id&&!E.has(M.source_artifact_id)?`<span>Parent ${me(M.source_artifact_id)}</span>`:""}
          ${M.crop_rect?`<span>Crop [${M.crop_rect.join(",")}]</span>`:""}
        </div>
      </div>${(A.get(M.id)??[]).map(F=>q(F,I+1)).join("")}`}return[...a.artifacts.filter(M=>!M.source_artifact_id||!E.has(M.source_artifact_id)),...a.artifacts].map(M=>q(M,0)).join("")}function m(){var Me,we;const E=(Me=s==null?void 0:s.transform_params)==null?void 0:Me.frame;t.innerHTML=`
      <div class="container">
        <!-- Top Metadata Header -->
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 16px; flex-wrap: wrap; gap: 12px;">
          <div>
            <div class="capture-location">
              <a href="#/captures" class="btn btn-sm" style="color: var(--text-muted);">&larr; Captures</a>
              <h1 dir="auto">${H(r.scenario||"Capture")}</h1>
              ${Qe(((we=o[0])==null?void 0:we.decision)??"unreviewed")}
            </div>
            <div style="color: var(--text-muted); font-size: 12px; display: flex; gap: 12px; flex-wrap: wrap;">
              ${me(e)}
              <span><strong>Build:</strong> ${r.build?me(r.build):"unknown"}</span>
              <span><strong>Seed:</strong> ${r.seed??"none"}</span>
              <span><strong>Resolution:</strong> ${r.resolution?`${r.resolution[0]}x${r.resolution[1]}`:"unknown"}</span>
              <span><strong>Created:</strong> ${new Date(r.created_at).toLocaleString()}</span>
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
                    ${f?`
                      <label style="font-size: 12px; color: var(--text-muted); display: flex; align-items: center; gap: 4px;">
                        <span>Vol</span>
                        <input type="range" id="volume-slider" min="0" max="1" step="0.1" value="1" style="width: 70px;" />
                      </label>
                    `:'<span class="badge badge-neutral" title="Recording contains no audio stream">No Audio</span>'}
                    <button id="fit-zoom-btn" class="btn btn-sm" title="Toggle 100% Zoom / Fit">Fit / Zoom</button>
                    <button id="view-video-btn" class="btn btn-sm" ${s?"":'style="display:none"'}>View Video</button>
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
                    ${a.events.map((x,N)=>{var Ce;if(x.video_seek_ms==null||c<=0)return"";const V=Math.min(100,Math.max(0,x.video_seek_ms/c*100)),G=d===x,Q=(Ce=x.event.match(/(?:^|[._-])(view|input|audio|music|sound)(?:$|[._-])/i))==null?void 0:Ce[1].toLowerCase(),le=Q==="view"||Q==="input"?Q:Q?"audio":"other",de=`${x.event} · ${x.video_seek_ms}ms`;return`
                          <button type="button" class="timeline-marker marker-${le} ${G?"active":""}"
                               data-event-index="${N}" style="left: ${V}%;"
                               title="${H(de)}" aria-label="${H(de)}" aria-pressed="${G}"></button>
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
                      <button id="open-crop-modal-btn" class="btn btn-sm" ${!s||s.kind!=="image"?"disabled":""}>
                        Crop Selection...
                      </button>
                      <button id="open-clip-modal-btn" class="btn btn-sm">
                        Clip Interval...
                      </button>
                      <button id="open-audio-modal-btn" class="btn btn-sm" ${f?"":"disabled"}>
                        Audio Interval...
                      </button>
                    </div>
                  </div>

                  <div class="transport-clocks">
                    <span class="code-pill" id="seek-clock" title="Approximate HTML video seek"></span>
                    <span class="code-pill" id="sim-clock"></span>
                    ${E?`<span class="code-pill" id="decoded-frame">Decoded ${Number(E.actual_ms.toFixed(3))} ms · frame ${E.identity.ordinal} · PTS ${E.identity.pts}</span>`:""}
                  </div>
                </div>
              </div>
            </div>

            <!-- Interactive Crop Form (visible when image artifact is active) -->
            <div id="crop-toolbar" class="card" style="padding: 12px; ${s&&s.kind==="image"?"display:block;":"display:none;"}">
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
                <button class="tab-btn ${v==="evidence"?"active":""}" data-tab="evidence">Evidence</button>
                <button class="tab-btn ${v==="events"?"active":""}" data-tab="events">Events</button>
                <button class="tab-btn ${v==="runtime"?"active":""}" data-tab="runtime">Runtime</button>
                <button class="tab-btn ${v==="reviews"?"active":""}" data-tab="reviews">Reviews (${o.length})</button>
              </div>

              <!-- TAB: Evidence / Artifacts -->
              <div id="tab-evidence" style="${v==="evidence"?"display:block;":"display:none;"}">
                <div class="evidence-tree">
                  ${u()}
                </div>
              </div>

              <!-- TAB: Gameplay Events -->
              <div id="tab-events" style="${v==="events"?"display:block;":"display:none;"}">
                <div style="margin-bottom: 12px; font-size: 12px; color: var(--text-muted);">
                  Select a mapped event to seek the video. Use the seek controls for events without a video clock.
                </div>
                <div style="display: flex; flex-direction: column; gap: 6px; max-height: 480px; overflow-y: auto;">
                  ${a.events.map((x,N)=>{var de;const V=d===x,G=x.occurrence??a.events.filter(Ce=>Ce.event===x.event).indexOf(x),Q=`${x.event} · ${x.timestamp_ms} ms`,le=Array.isArray((de=x.data)==null?void 0:de.controls)?x.data.controls.length:null;return`
                        <div class="card event-row${V?" event-selected":""}">
                          <div class="event-heading">
                            <strong dir="auto">${H(Q)}</strong>
                            ${x.video_seek_ms==null?"":`<button type="button" class="btn btn-sm" data-event-list-index="${N}">Seek</button>`}
                          </div>
                          <div class="event-meta">
                            <span>Occurrence ${G} · ${x.video_seek_ms==null?"No video mapping":`Seek ${x.video_seek_ms} ms`}</span>
                            <span>Sim tick ${x.sim_tick??"N/A"}</span>
                          </div>
                          ${x.data&&Object.keys(x.data).length?Xe(le===null?"Event data":`${le} controls`,x.data):""}
                        </div>
                      `}).join("")}
                </div>
              </div>

              <!-- TAB: Recorded Runtime Snapshot -->
              <div id="tab-runtime" style="${v==="runtime"?"display:block;":"display:none;"}">
                <!-- Provenance & Scope Alert -->
                <div class="notice-box info" style="margin-bottom: 10px; font-size: 12px;">
                  ${a.runtime_snapshot_timestamped?`<strong>Recorded Runtime Snapshot (${a.runtime.timestamp_ms??0}ms, tick ${a.runtime.sim_tick??0}):</strong> Historical snapshot does not silently interpolate state across frames.`:"<strong>Capture-Level Snapshot:</strong> No specific timestamp recorded; represents overall scenario initial state. Does not update with frame selection."}
                </div>

                <div style="margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center;">
                  <span style="font-weight: 600; font-size: 12px;">Recorded Runtime Objects</span>
                  <span class="badge badge-info">recorded_runtime</span>
                </div>

                <div style="display: flex; flex-direction: column; gap: 8px; max-height: 440px; overflow-y: auto;">
                  ${a.runtime.objects?Object.entries(a.runtime.objects).map(([x,N])=>Xe(`${x} · ${(N==null?void 0:N.provenance)||"recorded"}`,N)).join(""):'<div style="color: var(--text-muted); font-size: 12px;">No recorded objects in runtime.json</div>'}
                </div>
              </div>

              <!-- TAB: Reviews -->
              <div id="tab-reviews" style="${v==="reviews"?"display:block;":"display:none;"}">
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
                  ${o.length===0?'<div style="color: var(--text-muted); font-size: 12px;">No reviews recorded yet for this capture.</div>':o.map(x=>`
                            <div class="card" style="padding: 10px;">
                              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                                ${Qe(x.decision)}
                                <span style="font-size: 11px; color: var(--text-muted);">${new Date(x.updated_at).toLocaleString()}</span>
                              </div>
                              <div style="font-size: 12px; font-weight: 600; margin-bottom: 4px;">By: ${H(x.reviewer)}</div>
                              ${x.observations?`<div style="font-size: 12px; margin-bottom: 4px;"><strong>Obs:</strong> ${H(x.observations)}</div>`:""}
                              ${x.hypotheses?`<div style="font-size: 12px; margin-bottom: 4px;"><strong>Hyp:</strong> ${H(x.hypotheses)}</div>`:""}
                              ${x.limitations?`<div style="font-size: 12px; margin-bottom: 4px; color: var(--text-muted);"><strong>Lim:</strong> ${H(x.limitations)}</div>`:""}

                              ${x.revisions&&x.revisions.length>1?`
                                <details style="margin-top: 6px; font-size: 11px; color: var(--text-muted);">
                                  <summary style="cursor: pointer;">${x.revisions.length} revision(s) in history</summary>
                                  <div style="padding-top: 4px; display: flex; flex-direction: column; gap: 4px;">
                                    ${x.revisions.map((N,V)=>`<div>#${V+1} (${N.decision}) by ${H(N.reviewer)} @ ${new Date(N.timestamp).toLocaleTimeString()}: ${H(N.observations||"no notes")}</div>`).join("")}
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
    `;const A=t.querySelector("#media-viewport-container"),T=t.querySelector("#play-pause-btn"),q=t.querySelector("#time-display"),W=t.querySelector("#playback-rate"),M=t.querySelector("#volume-slider"),I=t.querySelector("#fit-zoom-btn"),C=t.querySelector("#view-video-btn"),U=t.querySelector("#timeline-track"),F=t.querySelector("#timeline-playhead"),O=t.querySelector("#prev-frame-btn"),D=t.querySelector("#extract-frame-btn"),fe=t.querySelector("#next-frame-btn"),re=t.querySelector("#copy-cli-btn"),ee=t.querySelector("#crop-toolbar"),j=t.querySelector("#crop-x"),B=t.querySelector("#crop-y"),X=t.querySelector("#crop-w"),J=t.querySelector("#crop-h"),Y=t.querySelector("#apply-crop-btn"),oe=t.querySelector("#crop-ancestry");let te=!s||s.kind==="video";W.value=String(g),M&&(M.value=String(b));const he=t.querySelector("#seek-clock"),be=t.querySelector("#sim-clock");function ce(){he.textContent=`Seek ${l} ms`,be.textContent=p===null?"Sim clock N/A":`Sim tick ${p}${S===null?"":` · ${S} ms`}`,D.disabled||(D.textContent=`Extract Frame @ ${l}ms`)}function ve(x,N=!1){var G;$(x),N&&s&&(s=null,(G=t.querySelector("#decoded-frame"))==null||G.remove(),t.querySelector("#open-crop-modal-btn").disabled=!0,te=!0,ne(),P());const V=A.querySelector("video");V&&(V.currentTime=x/1e3),F.style.left=`${c?x/c*100:0}%`,ce()}function ne(){if(T.disabled=!te||!a.video.available,W.disabled=T.disabled,M&&(M.disabled=T.disabled),te){ee.style.display="none",C.style.display=s?"inline-flex":"none",A.innerHTML=`
          <video id="main-video" playsinline preload="auto" style="width: 100%; height: 100%; ${L?"object-fit: none;":"object-fit: contain;"}">
            <source src="${ie.getMediaUrl((s==null?void 0:s.id)??a.video.artifact_id??`${e}_video`)}" type="video/mp4" />
          </video>
        `;const x=A.querySelector("#main-video");s||(x.currentTime=l/1e3),x.playbackRate=g,x.volume=b,T.textContent="Play",x.addEventListener("timeupdate",()=>{const N=Math.round(x.currentTime*1e3),V=x.duration||c/1e3||1;if(!s&&x.isConnected){$(N);const Ce=Math.min(100,Math.max(0,x.currentTime/V*100));F.style.left=`${Ce}%`}const G=Math.floor(x.currentTime/60),Q=Math.floor(x.currentTime%60),le=Math.floor(V/60),de=Math.floor(V%60);q.textContent=`${G}:${Q.toString().padStart(2,"0")} / ${le}:${de.toString().padStart(2,"0")}`,ce()}),x.addEventListener("play",()=>{T.textContent="Pause"}),x.addEventListener("pause",()=>{T.textContent="Play"}),T.onclick=()=>{x.paused?x.play():x.pause()},W.onchange=()=>{x.playbackRate=g=Number(W.value)},M&&(M.oninput=()=>{x.volume=b=Number(M.value)})}else if(s&&s.kind==="image")C.style.display="inline-flex",ee.style.display="block",s.source_artifact_id?oe.innerHTML="Parent "+me(s.source_artifact_id):oe.textContent="Root Frame",A.innerHTML=`
          <div style="position: relative; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;">
            <img id="active-image" src="${ie.getMediaUrl(s.id)}" style="max-width: 100%; max-height: 100%; ${L?"object-fit: none;":"object-fit: contain;"} user-select: none;" />
            <canvas id="crop-canvas" class="crop-overlay-canvas"></canvas>
          </div>
        `,ke();else if(s){ee.style.display="none",C.style.display="inline-flex";const x=ie.getMediaUrl(s.id);A.innerHTML=s.kind==="audio"?`<audio controls src="${x}"></audio>`:`<img src="${x}" alt="Derived evidence" style="max-width: 100%; max-height: 100%;">`}}ne(),ce(),I.onclick=()=>{L=!L,ne()},C.onclick=()=>{te=!0,s=null,m()};function ke(){const x=A.querySelector("#active-image"),N=A.querySelector("#crop-canvas");if(!x||!N)return;const V=N.getContext("2d");if(!V)return;function G(){N.width=N.clientWidth,N.height=N.clientHeight,je()}window.addEventListener("resize",G),x.onload=G,G();let Q=!1,le=0,de=0,Ce=0,Ue=0;function De(){const Re=N.width,Ae=N.height,xe=x.naturalWidth||1440,qe=x.naturalHeight||900,Le=Math.min(Re/xe,Ae/qe),Te=xe*Le,Ie=qe*Le,Oe=(Re-Te)/2,Ee=(Ae-Ie)/2;return{nW:xe,nH:qe,scale:Le,offsetX:Oe,offsetY:Ee,rW:Te,rH:Ie}}function je(){V.clearRect(0,0,N.width,N.height);const Re=parseInt(j.value,10)||0,Ae=parseInt(B.value,10)||0,xe=parseInt(X.value,10)||0,qe=parseInt(J.value,10)||0,Le=De(),Te=Le.offsetX+Re*Le.scale,Ie=Le.offsetY+Ae*Le.scale,Oe=xe*Le.scale,Ee=qe*Le.scale;V.fillStyle="rgba(0, 0, 0, 0.4)",V.fillRect(0,0,N.width,N.height),V.clearRect(Te,Ie,Oe,Ee),V.strokeStyle="#38bdf8",V.lineWidth=2,V.strokeRect(Te,Ie,Oe,Ee)}N.onmousedown=Re=>{const Ae=N.getBoundingClientRect();le=Re.clientX-Ae.left,de=Re.clientY-Ae.top,Q=!0},N.onmousemove=Re=>{if(!Q)return;const Ae=N.getBoundingClientRect();Ce=Re.clientX-Ae.left,Ue=Re.clientY-Ae.top;const xe=De(),qe=Math.min(le,Ce),Le=Math.min(de,Ue),Te=Math.abs(Ce-le),Ie=Math.abs(Ue-de),Oe=Math.max(0,Math.round((qe-xe.offsetX)/xe.scale)),Ee=Math.max(0,Math.round((Le-xe.offsetY)/xe.scale)),it=Math.min(xe.nW-Oe,Math.round(Te/xe.scale)),at=Math.min(xe.nH-Ee,Math.round(Ie/xe.scale));it>0&&at>0&&(j.value=String(Oe),B.value=String(Ee),X.value=String(it),J.value=String(at),je())},N.onmouseup=()=>{Q=!1,je()},[j,B,X,J].forEach(Re=>{Re.oninput=je}),je()}Y.onclick=async()=>{if(!s)return;const x=parseInt(j.value,10),N=parseInt(B.value,10),V=parseInt(X.value,10),G=parseInt(J.value,10);Y.disabled=!0,Y.textContent="Cropping...";try{const Q=await ie.deriveCrop(s.id,[x,N,V,G]);Q.artifact&&(a.artifacts.push(Q.artifact),s=Q.artifact,m())}catch(Q){alert(`Failed to create crop: ${Q.message}`)}finally{Y.disabled=!1,Y.textContent="Create Crop"}};function ye(x){v=x,t.querySelectorAll("[data-tab]").forEach(N=>{const V=N.dataset.tab===x;N.classList.toggle("active",V),t.querySelector("#tab-"+N.dataset.tab).style.display=V?"block":"none"})}function P(){t.querySelectorAll("[data-artifact-id]").forEach(x=>{const N=x.dataset.artifactId===((s==null?void 0:s.id)??a.video.artifact_id);x.setAttribute("aria-pressed",String(N)),x.parentElement.classList.toggle("evidence-selected",N)})}function se(x){const N=a.events[x];d=N,N.video_seek_ms!=null&&ve(N.video_seek_ms,!0);for(const V of U.querySelectorAll(".timeline-marker")){const G=Number(V.dataset.eventIndex)===x;V.classList.toggle("active",G),V.setAttribute("aria-pressed",String(G))}for(const[V,G]of[...t.querySelectorAll(".event-row")].entries())G.classList.toggle("event-selected",V===x);ye("events")}U.onclick=x=>{const N=x.target.closest("[data-event-index]");if(N){se(Number(N.dataset.eventIndex));return}const V=U.getBoundingClientRect(),G=Math.max(0,Math.min(1,(x.clientX-V.left)/V.width));ve(Math.round(G*c),!0)},O.onclick=()=>ve(Math.max(0,l-50),!0),fe.onclick=()=>ve(Math.min(c,l+50),!0),D.onclick=async()=>{D.disabled=!0,D.textContent="Extracting...";try{const x=await ie.deriveFrame(e,l);x.artifact&&(a.artifacts.some(N=>N.id===x.artifact.id)||a.artifacts.push(x.artifact),s=x.artifact,te=!1,m())}catch(x){alert(`Failed to extract frame: ${x.message}`)}finally{D.disabled=!1,ce()}},re.onclick=()=>{const x=`framediff frame ${e} --at-ms ${l}`;navigator.clipboard.writeText(x),re.textContent="Copied!",setTimeout(()=>{re.textContent="Copy CLI Cmd"},2e3)},t.querySelectorAll("[data-tab]").forEach(x=>{x.onclick=()=>ye(x.dataset.tab)}),t.querySelectorAll("[data-artifact-id]").forEach(x=>{x.onclick=()=>{var V;const N=a.artifacts.find(G=>G.id===x.dataset.artifactId);N&&(s=N.id===a.video.artifact_id?null:N,N.timestamp_ms!=null&&$(N.timestamp_ms),m(),(V=[...t.querySelectorAll("[data-artifact-id]")].find(G=>G.dataset.artifactId===N.id))==null||V.focus({preventScroll:!0}))}}),t.querySelectorAll("[data-event-list-index]").forEach(x=>{x.onclick=()=>se(Number(x.dataset.eventListIndex))});const K=t.querySelector("#save-review-btn");K&&(K.onclick=async()=>{const x=t.querySelector("#review-author").value||"reviewer",N=t.querySelector("#review-decision").value,V=t.querySelector("#review-obs").value,G=t.querySelector("#review-hyp").value,Q=t.querySelector("#review-lim").value;K.disabled=!0,K.textContent="Saving...";try{(await ie.saveReview({target_type:"capture",target_id:e,reviewer:x,decision:N,observations:V,hypotheses:G,limitations:Q})).ok&&(o=(await ie.listReviews({target_type:"capture",target_id:e})).reviews||[],v="reviews",m())}catch(le){alert(`Failed to save review: ${le.message}`)}finally{K.disabled=!1,K.textContent="Save Review Record"}})}m()}const ae=t=>t.replaceAll("_"," ");function Z(t,e={}){const i=new URLSearchParams(t);for(const[a,o]of Object.entries(e))o===null||o===""?i.delete(a):i.set(a,o);return"#/map?"+i}function n(t,e="",i=""){const a=document.createElement(t);return e&&(a.textContent=e,a.dir="auto"),i&&(a.className=i),a}function pe(t,e,i=""){const a=document.createElementNS("http://www.w3.org/2000/svg",t);for(const[o,r]of Object.entries(e))a.setAttribute(o,String(r));return i&&(a.textContent=i,a.setAttribute("unicode-bidi","plaintext")),a}function z(t,e){const i=n("a",t);return i.href=e,i}function _e(t,e){const i=n("button",t,"btn btn-sm");return i.onclick=e,i}function ge(t,e,i,a){const o=n("label",t),r=n("select");r.setAttribute("aria-label",t);for(const[c,y]of e)r.add(new Option(y,c));return r.value=i,r.onchange=()=>a(r.value),o.append(r),o}async function ft(t){const e=await t.json();if(!t.ok){const i=e.detail??e.error??t.statusText;if((i==null?void 0:i.code)==="reference_conflict"){const a=o=>o.length?o.join(", "):"none";throw Error(`Approved evidence changed. Expected ${a(i.expected)}. Current ${a(i.actual)}. Reload before reviewing again.`)}throw(i==null?void 0:i.code)==="branch_head_conflict"?Error(`Branch moved from ${i.expected_revision} to ${i.actual_revision}. Reload before reviewing again.`):(i==null?void 0:i.code)==="assignment_conflict"?Error("The evidence assignment changed. Reload before reviewing again."):Error(typeof i=="string"?i:JSON.stringify(i))}return e}async function ue(t){return ft(await fetch("/api/v1/history/"+t))}async function Ne(t,e){const i=await Ze();return ft(await fetch("/api/v1/history/"+t,{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":i.token},body:JSON.stringify(e)}))}function Be(t,e,i,a=!1){const o=new URLSearchParams({project:t});return i!==void 0&&o.set("frame",String(i)),a&&o.set("crop","true"),"/api/v1/history/observations/"+encodeURIComponent(e.id)+"/media?"+o}function Je(t,e,i=(o=>(o=e.frame)==null?void 0:o.identity.ordinal)()??0,a=!1){const r=n("img");return r.alt=e.revision+" · frame "+i,r.src=Be(t,e,i,a),r.loading="lazy",r}function tt(t,e){if(!e.length)return;const i=n("div","","media-viewport-tools"),a=e.map(y=>{const f=n("div","","media-viewport-scroll");return y.before(f),f.append(y),f.tabIndex=0,f.setAttribute("aria-label",y.alt||"Comparison image"),f}),o=y=>{t.classList.toggle("media-native",y),r.setAttribute("aria-pressed",String(!y)),c.setAttribute("aria-pressed",String(y));for(const f of a)f.scrollTo(0,0)},r=_e("Fit",()=>o(!1)),c=_e("1:1",()=>o(!0));c.title="Show one source pixel per CSS pixel",i.append(r,c),t.before(i),o(!1);for(const y of a)y.onscroll=()=>{for(const f of a){if(f===y)continue;const v=Math.min(y.scrollLeft,f.scrollWidth-f.clientWidth),s=Math.min(y.scrollTop,f.scrollHeight-f.clientHeight);(f.scrollLeft!==v||f.scrollTop!==s)&&f.scrollTo(v,s)}}}function Ct(t,e,i,a,o,r){var S;const c=ie.getMediaUrl,y=[{key:"swipe",label:"Swipe",enabled:!!(e&&i)},{key:"still",label:"Side-by-Side",enabled:!!a},{key:"diff",label:"Pixel Diff",enabled:!!o},{key:"video",label:"Synced Video",enabled:!!r}],f=(S=y.find(g=>g.enabled))==null?void 0:S.key;t.innerHTML=`
    <div class="tabs-header compare-tabs" role="tablist" aria-label="Comparison mode">
      ${y.map(({key:g,label:b,enabled:L})=>`<button type="button" class="tab-btn" role="tab"
        id="cmp-tab-${g}" aria-controls="cmp-panel-${g}" aria-selected="false" tabindex="-1"
        data-mode="${g}" ${L?"":"disabled"}>${b}</button>`).join("")}
    </div>
    ${f?"":'<p class="notice-box">No comparison media available.</p>'}
    <section id="cmp-panel-swipe" role="tabpanel" aria-labelledby="cmp-tab-swipe" hidden>
      <div class="compare-stage">
        <div class="swipe-images">
          ${e&&i?`<img src="${c(e)}" alt="Baseline frame">
          <img src="${c(i)}" alt="Target frame" class="swipe-after">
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
      <div class="compare-stage">${r?`<video controls playsinline preload="none" src="${c(r.id)}"></video>`:"No synchronized clip available"}</div>
    </section>
  `;const v=t.querySelector("#cmp-panel-still .compare-stage");v&&tt(v,[...v.querySelectorAll("img")]);const s=[...t.querySelectorAll("[data-mode]")].filter(g=>!g.disabled);let d=!1;function l(g){var b;for(const L of s){const h=L.dataset.mode===g;L.classList.toggle("active",h),L.setAttribute("aria-selected",String(h)),L.tabIndex=h?0:-1,t.querySelector("#cmp-panel-"+L.dataset.mode).hidden=!h}g!=="video"&&((b=t.querySelector("video"))==null||b.pause()),g==="diff"&&o&&!d&&(d=!0,Rt(t,c(o.id),e?c(e):""))}for(const[g,b]of s.entries())b.onclick=()=>l(b.dataset.mode),b.onkeydown=L=>{const h={ArrowLeft:(g+s.length-1)%s.length,ArrowRight:(g+1)%s.length,Home:0,End:s.length-1}[L.key];h!==void 0&&(L.preventDefault(),l(s[h].dataset.mode),s[h].focus())};f&&l(f);const p=t.querySelector(".swipe-handle");p==null||p.addEventListener("input",()=>p.parentElement.style.setProperty("--split",p.value+"%"))}async function Rt(t,e,i){const a=t.querySelector("canvas"),o=t.querySelector("output"),r=t.querySelector("#cmp-threshold"),c=t.querySelector("#cmp-opacity"),y=async f=>{const v=new Image;return v.src=f,await v.decode(),v};o.textContent="Loading pixel differences…";try{let f=function(){let h=0;for(let w=0;w<S.length;w++){const _=S[w]>r.valueAsNumber;L.data[w*4]=255,L.data[w*4+1]=64,L.data[w*4+3]=_?255:0,_&&h++}b.putImageData(L,0,0),r.nextElementSibling.textContent=r.value,o.textContent=`${(h/S.length*100).toFixed(2)}% pixels changed · ${h.toLocaleString()} / ${S.length.toLocaleString()}`,v()},v=function(){l.clearRect(0,0,a.width,a.height),d&&l.drawImage(d,0,0),l.globalAlpha=c.valueAsNumber/100,l.drawImage(g,0,0),l.globalAlpha=1};const[s,d]=await Promise.all([y(e),i?y(i):null]);a.width=s.naturalWidth,a.height=s.naturalHeight;const l=a.getContext("2d");l.drawImage(s,0,0);const{data:p}=l.getImageData(0,0,a.width,a.height),S=new Uint8Array(a.width*a.height);for(let h=0;h<S.length;h++)S[h]=Math.max(p[h*4],p[h*4+1],p[h*4+2]);const g=document.createElement("canvas");g.width=a.width,g.height=a.height;const b=g.getContext("2d"),L=b.createImageData(a.width,a.height);r.oninput=f,c.oninput=v,f()}catch{o.textContent="Pixel metrics unavailable. Open the raw diff to inspect the artifact."}}async function Lt(t,e){var _,$,u;t.innerHTML=`
    <div class="container">
      <div style="text-align: center; padding: 60px; color: var(--text-muted);">
        Loading comparison tool...
      </div>
    </div>
  `;let i=[];try{i=(await ie.listCaptures({limit:100})).captures}catch(m){t.innerHTML=`<div class="container"><div class="notice-box danger">Failed to list captures: ${H(m.message)}</div></div>`;return}let a=e.get("before")||((_=i[0])==null?void 0:_.capture_id)||"",o=e.get("after")||(($=i[1])==null?void 0:$.capture_id)||((u=i[0])==null?void 0:u.capture_id)||"",r=e.has("event")?"event":"manual",c=e.get("event")||"fountain_observed",y=0,f,v=0,s,d=36,l=!1,p=[],S=null,g=[];async function b(){if(!a||!o)return;const m=`${a}:${o}`;try{g=(await ie.listReviews({target_type:"comparison",target_id:m})).reviews||[]}catch{}}async function L(){if(!(!a||!o)){l=!0,S=null,w();try{const m={before_capture_id:a,after_capture_id:o,generate_clip:!0,generate_diff:!0};r==="event"?(m.event_name=c,m.before_occurrence=y,m.after_occurrence=f??y):r==="sim_tick"?m.sim_tick=d:(m.before_ms=v,m.after_ms=s??v);const R=await ie.deriveCompare(m);p=R.artifacts||[],S=R.metadata||null,await b()}catch(m){alert(`Comparison error: ${m.message}`)}finally{l=!1,w()}}}function h(){return g.length?`<div class="compare-review-history">
      <h3>Previous Comparison Reviews</h3>
      ${g.map(m=>`<div class="card">
        <div class="compare-review-meta">
          <span class="badge badge-${m.decision==="accepted"?"success":m.decision==="needs_work"?"danger":"neutral"}">
            ${H(m.decision.toUpperCase())}
          </span>
          <time>${new Date(m.updated_at).toLocaleString()}</time>
        </div>
        <div dir="auto">${H(m.reviewer)}</div>
        ${m.observations?`<div dir="auto">${H(m.observations)}</div>`:""}
        ${m.hypotheses?`<div dir="auto">${H(m.hypotheses)}</div>`:""}
        ${m.limitations?`<div dir="auto">${H(m.limitations)}</div>`:""}
      </div>`).join("")}
    </div>`:""}function w(){var F,O;const m=i.find(D=>D.capture_id===a),R=i.find(D=>D.capture_id===o),k=[];m&&R&&(m.scenario!==R.scenario&&k.push({severity:"warning",msg:`Scenario mismatch: '${m.scenario}' vs '${R.scenario}'`}),m.build!==R.build&&k.push({severity:"info",msg:`Different builds: ${m.build?me(m.build,void 0,7):"unknown"} vs ${R.build?me(R.build,void 0,7):"unknown"}`,markup:!0}),m.resolution&&R.resolution&&(m.resolution[0]!==R.resolution[0]||m.resolution[1]!==R.resolution[1])&&k.push({severity:"warning",msg:`Resolution mismatch: ${m.resolution.join("x")} vs ${R.resolution.join("x")}`}),m.seed!==R.seed&&k.push({severity:"info",msg:`Different RNG seed: ${m.seed} vs ${R.seed}`}));const E=p.find(D=>D.id.includes("cmp_sbs")),A=p.find(D=>D.id.includes("cmp_diff")||D.kind==="diff"),T=p.find(D=>D.kind==="video"&&D.id.includes("cmp_clip"));t.innerHTML=`
      <div class="container">
        <!-- Header -->
        <header class="workspace-heading"><h1>Capture Comparison</h1></header>

        <!-- Capture Selectors and Alignment Toolbar -->
        <details class="compare-setup" ${S?"":"open"}>
          <summary>${S?"Edit alignment and captures":"Captures and alignment"}</summary>
          <div class="compare-setup-fields">
          <div style="display: flex; gap: 16px; flex-wrap: wrap; margin-bottom: 16px;">
            <div style="flex: 1 1 240px;">
              <label for="before-select" style="font-size: 12px; font-weight: 600; display: block; margin-bottom: 4px;">Before (Baseline) Capture</label>
              <select id="before-select" ${l?"disabled":""} style="width: 100%;">
                ${i.map(D=>`<option dir="auto" value="${H(D.capture_id)}" ${D.capture_id===a?"selected":""}>
                        ${H(D.scenario||"default")} · ${H(D.capture_id)}
                      </option>`).join("")}
              </select>
            </div>
            <div style="flex: 1 1 240px;">
              <label for="after-select" style="font-size: 12px; font-weight: 600; display: block; margin-bottom: 4px;">After (Target) Capture</label>
              <select id="after-select" ${l?"disabled":""} style="width: 100%;">
                ${i.map(D=>`<option dir="auto" value="${H(D.capture_id)}" ${D.capture_id===o?"selected":""}>
                        ${H(D.scenario||"default")} · ${H(D.capture_id)}
                      </option>`).join("")}
              </select>
            </div>
            <div style="flex: 1 1 200px;">
              <label for="align-mode-select" style="font-size: 12px; font-weight: 600; display: block; margin-bottom: 4px;">Alignment Mode</label>
              <select id="align-mode-select" ${l?"disabled":""} style="width: 100%;">
                <option value="event" ${r==="event"?"selected":""}>By Gameplay Event</option>
                <option value="sim_tick" ${r==="sim_tick"?"selected":""}>By Simulation Tick</option>
                <option value="manual" ${r==="manual"?"selected":""}>By Manual Timestamp</option>
              </select>
            </div>
          </div>

          <!-- Alignment Parameters -->
          <div style="display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin-bottom: 16px; background: var(--bg-surface-alt); padding: 10px 14px; border-radius: var(--radius-md); border: 1px solid var(--border-color);">
            ${r==="event"?`
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Event Name:</span>
                <input type="text" id="event-name-input" value="${H(c)}" style="width: 180px;" placeholder="e.g. fountain_observed" />
              </label>
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Before occurrence</span>
                <input type="number" id="event-occ-input" value="${y}" min="0" style="width: 70px;" />
              </label>
              <label style="font-size: 12px;">After occurrence
                <input type="number" id="after-occ-input" value="${f??""}" min="0" placeholder="Same as before" />
              </label>
            `:r==="sim_tick"?`
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Simulation Tick:</span>
                <input type="number" id="sim-tick-input" value="${d}" min="0" style="width: 90px;" />
              </label>
            `:`
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Before time (ms)</span>
                <input type="number" id="manual-ms-input" value="${v}" min="0" style="width: 100px;" />
              </label>
              <label style="font-size: 12px;">After time (ms)
                <input type="number" id="after-ms-input" value="${s??""}" min="0" placeholder="Same as before" />
              </label>
            `}
            <button id="run-compare-btn" class="btn btn-primary" ${l?"disabled":""} style="margin-left: auto;">
              ${l?"Generating Comparison...":"Generate Aligned Comparison"}
            </button>
          </div>

          <!-- Compatibility Caveats Banner -->
          ${k.length>0?`
            <div style="display: flex; flex-direction: column; gap: 6px;">
              ${k.map(D=>`
                <div class="notice-box ${D.severity}" style="margin-bottom: 0; padding: 6px 12px; font-size: 12px;">
                  <span>&bull;</span>
                  <span>${D.markup?D.msg:H(D.msg)}</span>
                </div>
              `).join("")}
            </div>
          `:""}
          </div>
        </details>

        <!-- Comparison Results Area -->
        ${S?`
          <div style="display: flex; flex-direction: column; gap: 20px;">
            <!-- Alignment Metadata Bar -->
            <div class="compare-context">
              <a href="#/captures/${encodeURIComponent(a)}">Baseline · ${H(((F=m==null?void 0:m.build)==null?void 0:F.slice(0,8))??(m==null?void 0:m.scenario)??a)}</a>
              <a href="#/captures/${encodeURIComponent(o)}">Candidate · ${H(((O=R==null?void 0:R.build)==null?void 0:O.slice(0,8))??(R==null?void 0:R.scenario)??o)}</a>
              <div><strong>Alignment Basis:</strong> <code>${H(S.alignment_basis)}</code></div>
              <div><strong>Before decoded frame</strong> <code>${H(S.before_timestamp_ms)}ms</code></div>
              <div><strong>After decoded frame</strong> <code>${H(S.after_timestamp_ms)}ms</code></div>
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
                <div id="cmp-previous-reviews">${h()}</div>
              </details>
            </div>
          </div>
        `:`
          <div class="card" style="text-align: center; padding: 48px 20px; color: var(--text-muted);">
            ${l?"Generating aligned media…":'Select captures and click "Generate Aligned Comparison" to begin.'}
          </div>
        `}
      </div>
    `;const q=t.querySelector("#compare-media");q&&S&&Ct(q,S.before_frame_artifact_id,S.after_frame_artifact_id,E,A,T);const W=t.querySelector("#before-select"),M=t.querySelector("#after-select"),I=t.querySelector("#align-mode-select"),C=t.querySelector("#run-compare-btn");W.onchange=()=>{a=W.value,S=null,w()},M.onchange=()=>{o=M.value,S=null,w()},I.onchange=()=>{r=I.value,w()},C.onclick=()=>{if(r==="event"){c=t.querySelector("#event-name-input").value,y=parseInt(t.querySelector("#event-occ-input").value,10)||0;const D=t.querySelector("#after-occ-input").value;f=D===""?void 0:Number(D)}else if(r==="sim_tick")d=parseInt(t.querySelector("#sim-tick-input").value,10)||0;else{v=parseInt(t.querySelector("#manual-ms-input").value,10)||0;const D=t.querySelector("#after-ms-input").value;s=D===""?void 0:Number(D)}L()};const U=t.querySelector("#save-cmp-review-btn");U&&(U.onclick=async()=>{const D=t.querySelector("#cmp-reviewer").value||"reviewer",fe=t.querySelector("#cmp-decision").value,re=t.querySelector("#cmp-obs").value,ee=t.querySelector("#cmp-hyp").value,j=t.querySelector("#cmp-lim").value,B=t.querySelector("#cmp-review-status"),X=t.querySelector("#cmp-previous-reviews"),J=`${S.before_capture_id??a}:${S.after_capture_id??o}`;B.textContent="",U.disabled=!0,U.textContent="Saving...";try{const{review:Y}=await ie.saveReview({target_type:"comparison",target_id:J,reviewer:D,decision:fe,observations:re,hypotheses:ee,limitations:j});X.isConnected&&(g=[Y,...g.filter(oe=>oe.id!==Y.id)],X.innerHTML=h(),B.textContent="Review saved.")}catch(Y){B.textContent=`Failed saving review: ${Y.message}`}finally{U.textContent="Save Comparison Review",U.disabled=!1}})}w()}let Fe=!1;async function mt(t,e){const i=window.location.hash,a=n("section","","replay-page");t.replaceChildren(a),a.append(n("h1","Game replay"));const o=n("p","Loading replay…");o.setAttribute("role","status"),a.append(o);try{const r=await et();if(!a.isConnected)return;if(o.textContent="",r.build){const C=n("p","","recorded-build");C.innerHTML="Recorded build "+me(r.build),o.before(C)}const c=e.get("view")||r.start,y=Object.prototype.hasOwnProperty.call(r.views,c)?r.views[c]:void 0,f=n("div","","replay-layout"),v=n("aside","","replay-directory"),s=n("input");s.type="search",s.placeholder="Find a view",s.setAttribute("aria-label","Find a view");const d=n("ul"),l=Object.values(r.views).map(C=>{const U=n("li"),F=z(C.label,C.link);return C.key===c&&F.setAttribute("aria-current","page"),U.append(F),{row:U,text:`${C.label} ${C.key} ${C.screen} ${C.phase||""}`.toLowerCase()}});d.append(...l.map(({row:C})=>C)),s.oninput=()=>{const C=s.value.trim().toLowerCase();for(const{row:U,text:F}of l)U.hidden=!F.includes(C)},v.onkeydown=C=>{if(C.key!=="ArrowUp"&&C.key!=="ArrowDown")return;const U=C.target;if(U!==s&&!d.contains(U))return;const F=[...d.querySelectorAll("li:not([hidden]) a")];if(!F.length)return;C.preventDefault();const O=F.indexOf(U),D=C.key==="ArrowDown"?0:F.length-1,fe=O===-1?D:Math.max(0,Math.min(F.length-1,O+(C.key==="ArrowDown"?1:-1)));F[fe].focus()};const p=n("details");p.append(n("summary","Full recordings"));for(const C of r.journeys)p.append(z(C.key.replaceAll("-"," "),C.link));v.append(s,d,p);const S=n("div","","replay-player");if(f.append(v,S),a.append(f),!y){o.textContent="Choose a recorded view from the list.";return}const g=n("nav","","replay-breadcrumb");g.setAttribute("aria-label","Replay path");const b=[r.start],L=new Map([[r.start,null]]);for(const C of b){if(C===c)break;for(const U of r.views[C].actions)L.has(U.target)||(L.set(U.target,C),b.push(U.target))}const h=[c];for(let C=L.get(c);C;C=L.get(C))h.unshift(C);for(const C of h)if(C===c){const U=n("span",y.label);U.setAttribute("aria-current","page"),g.append(U)}else{const U=n("span","›");U.setAttribute("aria-hidden","true"),g.append(z(r.views[C].label,r.views[C].link),U)}const w=n("div","","replay-stage");w.classList.toggle("show-hotspots",Fe);const[_,$]=y.size;w.style.aspectRatio=`${_} / ${$}`;const u=n("img");u.src=ie.getMediaUrl(y.poster),u.alt=y.label,w.append(u);const m=n("div","","replay-controls"),R=n("div","","replay-controls"),k=n("span");k.setAttribute("role","status");const E=_e("Recapture this view",async()=>{E.disabled=!0,k.textContent="Recording view…";try{const{job_id:C}=await $t(y.key);for(;a.isConnected;){const{job:U}=await ie.getJob(C);if(U.status==="failed")throw new Error(U.error);if(U.status==="succeeded"){k.replaceChildren(z("Open fresh capture",U.result.capture_link));break}await new Promise(F=>setTimeout(F,1e3))}}catch(C){k.textContent=String(C instanceof Error?C.message:C)}finally{E.disabled=!1}});R.append(z("Open source capture",y.capture_link),E,k);const A=n("div","","replay-stage-header"),T=n("label","","hotspot-toggle"),q=n("input");q.type="checkbox",q.checked=Fe,q.onchange=()=>{Fe=q.checked,w.classList.toggle("show-hotspots",Fe)},T.append(q,"Show Hotspots"),A.append(g),y.actions.some(C=>C.rect)&&A.append(T),S.append(A,w,m,R);let W;const M=C=>{if(W)return;const U=r.views[C.target];o.textContent=`Loading ${C.label}…`;const F=n("video");W=F,F.src=ie.getMediaUrl(C.clip),F.playsInline=!0,F.controls=!0;const O=()=>{!a.isConnected||window.location.hash!==i||(i===U.link?mt(t,new URLSearchParams({view:U.key})):window.location.hash=U.link)};F.onended=O,F.onplaying=()=>{o.textContent=`Playing ${C.label}…`};const D=z(`Continue to ${U.label}`,U.link);D.className="btn btn-sm",D.onclick=re=>{i!==U.link||re.metaKey||re.ctrlKey||re.shiftKey||re.altKey||(re.preventDefault(),O())};const fe=()=>{o.textContent="Playback failed. You can still open the recorded destination."};F.onerror=fe,T.hidden=!0,w.replaceChildren(F),m.replaceChildren(D),F.focus({preventScroll:!0}),F.play().catch(re=>{re.name==="NotAllowedError"&&!F.error?o.textContent=`Press Play to watch ${C.label}.`:fe()})};for(const C of y.actions){const U=r.views[C.target],F=()=>M(C),O=_e(C.label,F);if(O.title=`Open ${U.label}`,m.append(O),!C.rect)continue;const[D,fe,re,ee]=C.rect,j=_e("",F);j.className="replay-hotspot",j.dir="auto",j.setAttribute("aria-label",C.label),j.title=C.label,Object.assign(j.style,{left:`${D/_*100}%`,top:`${fe/$*100}%`,width:`${re/_*100}%`,height:`${ee/$*100}%`}),w.append(j)}const I=e.get("input");if(I!==null){const C=y.actions.find(U=>U.input===I);C?M(C):o.textContent="This action is no longer recorded for this view."}}catch(r){o.textContent=String(r instanceof Error?r.message:r)}}function Mt(t){let e=[],i=null,a="",o="";t.innerHTML=`
    <div class="container">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 12px;">
        <div>
          <h1>Activity</h1>
        </div>
        <button id="refresh-ops-btn" class="btn">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
          Refresh Log
        </button>
      </div>

      <!-- Historical Provenance Notice -->
      <details class="activity-provenance">
        <summary>Operation history coverage</summary>
        <p>Older bundles and manually added files have manifest metadata. Operations recorded by the Inspector or CLI appear here. Interrupted operations are reconciled on restart.</p>
      </details>

      <!-- Filters Toolbar -->
      <div class="card" style="margin-bottom: 16px; padding: 12px;">
        <div style="display: flex; gap: 12px; align-items: center; flex-wrap: wrap;">
          <select id="caller-filter" aria-label="Caller" style="width: 140px;">
            <option value="">All Callers</option>
            <option value="cli">CLI Commands</option>
            <option value="ui">UI Actions</option>
          </select>
          <select id="status-filter" aria-label="Operation status" style="width: 160px;">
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
  `;const r=t.querySelector("#refresh-ops-btn"),c=t.querySelector("#caller-filter"),y=t.querySelector("#status-filter"),f=t.querySelector("#ops-content");async function v(){try{e=(await ie.listOperations({limit:100})).operations||[],s()}catch(d){f.innerHTML=`<div class="notice-box danger">Failed loading operations: ${H(d.message)}</div>`}}function s(){const d=e.filter(p=>!(a&&p.caller!==a||o&&p.status!==o));if(d.length===0){f.innerHTML=`
        <div class="card" style="text-align: center; padding: 40px 20px; color: var(--text-muted);">
          No operations recorded matching filters.
        </div>
      `;return}const l=d.map(p=>{const S=i===p.id;let g=`<span class="badge badge-neutral">${p.status}</span>`;p.status==="succeeded"?g='<span class="badge badge-success">SUCCEEDED</span>':p.status==="failed"?g='<span class="badge badge-danger">FAILED</span>':p.status==="running"?g='<span class="badge badge-warning">RUNNING</span>':p.status==="interrupted"&&(g='<span class="badge badge-danger">INTERRUPTED</span>');const b=p.caller==="cli"?'<span class="badge badge-neutral" style="font-weight: 600;">CLI</span>':'<span class="badge badge-info" style="font-weight: 600;">UI</span>',L=p.duration_ms!==null&&p.duration_ms!==void 0?`${p.duration_ms}ms`:"-";return`
          <tr data-op-row-id="${H(p.id)}">
            <td>${me(p.id)}</td>
            <td dir="auto">
              <button type="button" class="btn btn-sm" data-expand-op aria-expanded="${S}">${H(p.name)}</button>
              <span class="activity-summary" dir="auto" title="${H(st(p))}">${H(st(p))}</span>
            </td>
            <td>${b}</td>
            <td>
              ${p.capture_id?me(p.capture_id,"#/captures/"+encodeURIComponent(p.capture_id)):'<span style="color: var(--text-muted);">-</span>'}
            </td>
            <td>${g}</td>
            <td style="font-size: 11px; color: var(--text-muted);">${H(p.stage||"-")}</td>
            <td style="font-family: var(--font-mono); font-size: 11px;">${L}</td>
            <td style="font-size: 11px; color: var(--text-muted); white-space: nowrap;">
              ${new Date(p.started_at).toLocaleTimeString()}
            </td>
          </tr>
          ${S?`
            <tr style="background-color: var(--bg-surface-alt);">
              <td colspan="8" style="padding: 14px;">
                <div style="display: flex; flex-direction: column; gap: 8px;">
                  <div class="activity-payloads">
                    ${Xe("Input parameters",p.inputs)}
                    ${Xe("Output results",p.outputs)}
                  </div>
                  ${p.error?`
                    <div class="notice-box danger" style="margin-bottom: 0;">
                      <strong>Error:</strong> ${H(p.error)}
                    </div>
                  `:""}
                  ${p.artifact_ids&&p.artifact_ids.length>0?`
                    <div style="font-size: 12px;">
                      <strong>Generated Artifacts:</strong>
                      <div class="activity-artifacts">${p.artifact_ids.map(h=>me(h,ie.getMediaUrl(h))).join("")}</div>
                    </div>
                  `:""}
                </div>
              </td>
            </tr>
          `:""}
        `}).join("");f.innerHTML=`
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
    `,f.querySelectorAll("[data-op-row-id]").forEach(p=>{p.addEventListener("click",S=>{var L,h;const g=S.target.closest("button, a");if(g&&!g.hasAttribute("data-expand-op"))return;const b=p.dataset.opRowId;i=i===b?null:b,s(),g&&((h=(L=[...f.querySelectorAll("[data-op-row-id]")].find(w=>w.dataset.opRowId===b))==null?void 0:L.querySelector("[data-expand-op]"))==null||h.focus())})})}r.onclick=()=>v(),c.onchange=()=>{a=c.value,s()},y.onchange=()=>{o=y.value,s()},v()}function st(t){const e=t.inputs;if(t.name==="compare_captures"){const i=e.before_ms??e.at_ms??0,a=e.after_ms??e.at_ms??i,o=e.event_occurrence??0,r=e.event_name?`${e.event_name} · occurrence ${e.before_occurrence??o} vs ${e.after_occurrence??o}`:e.sim_tick!=null?`Tick ${e.sim_tick}`:`${i}ms vs ${a}ms`,c=[e.generate_clip&&"clip",e.generate_diff&&"diff"].filter(Boolean).join(" + ");return[r,c].filter(Boolean).join(" · ")}return e.at_ms!=null?`${e.at_ms}ms`:e.from_ms!=null&&e.to_ms!=null?`${e.from_ms}–${e.to_ms}ms`:Object.entries(e).filter(([i,a])=>i!=="capture_id"&&(typeof a=="string"||typeof a=="number")).slice(0,2).map(([i,a])=>`${i.replaceAll("_"," ")} ${typeof a=="string"?We(a):a}`).join(" · ")}function vt(t,e){return Z(t,{rev:e.revision,obs:e.id,variant:e.variant_key,compare:null,frame:null,pair:null,crop:null,decision:null})}function Ye(t,e,i,a,o){var v;const r=n("figure"),c=((v=i.frame)==null?void 0:v.actual_ms)??i.at_ms;if(i.end_ms!==void 0){const s=n("video");s.controls=!0,s.preload="metadata";const d=(c??0)/1e3,l=i.end_ms/1e3;s.src=Be(t.id,i)+`#t=${d},${l}`,s.ontimeupdate=()=>{s.currentTime>=l&&s.pause()},s.onplay=()=>{(s.currentTime<d||s.currentTime>=l-.01)&&(s.currentTime=d)},r.append(s)}else r.append(Je(t.id,i,void 0,o));const y=c===void 0?"":` · ${c.toFixed(1)}${i.end_ms===void 0?"":"–"+i.end_ms} ms`,f=n("figcaption",`${a} · ${i.revision}${y} · `);return f.append(z("Open original",vt(e,i))),r.append(f),r}function Pe(t,e="",i,a){const o=n("input");o.type="number",o.step="any",o.min=i,a!==void 0&&(o.max=a),o.value=e,o.setAttribute("aria-label",t);const r=n("label",t);return r.append(o),{field:o,label:r}}function Ge(t,e=""){const i=n("input");i.value=e,i.setAttribute("aria-label",t);const a=n("label",t);return a.append(i),{field:i,label:a}}function ht(t,e,i,a){const o=n("form","","history-tools"),r=n("select");r.setAttribute("aria-label","Motion alignment"),r.add(new Option("Common input or event","event")),r.add(new Option("Manual anchors","manual"));const c=Ge("Input or event",i.event===a.event?i.event:""),y=Pe("Event occurrence (zero-based)","0","0");y.field.step="1";const f=Pe("Baseline anchor (ms)","","0"),v=Pe("Candidate anchor (ms)","","0"),s=Ge("Manual anchor label"),d=Pe("Maximum sample gap (ms)","","0"),l=()=>{const g=r.value==="manual";for(const b of[f,v,s])b.label.hidden=!g,b.field.required=g;for(const b of[c,y])b.label.hidden=g,b.field.required=!g};l(),r.onchange=l;const p=n("button","Align motion","btn btn-sm");o.append(r,c.label,y.label,f.label,v.label,s.label,d.label,p);const S=n("div");o.onsubmit=async g=>{var L,h;g.preventDefault();const b=new URLSearchParams({project:e.id,before:i.id,after:a.id});r.value==="manual"?(b.set("before_anchor_ms",f.field.value),b.set("after_anchor_ms",v.field.value),b.set("manual_label",s.field.value.trim())):(b.set("event",c.field.value.trim()),b.set("occurrence",y.field.value)),d.field.value&&b.set("max_gap_ms",d.field.value),p.disabled=!0,S.replaceChildren(n("p","Aligning original timelines…"));try{const w=await ue("motion?"+b),_=q=>q==null?"Unknown":`${Number(q.toFixed(3))} ms`,$=w.alignment_method?` · ${ae(w.alignment_method)}`:"";S.replaceChildren(n("p",`${ae(w.status)}${$}${w.manual_label?" · "+w.manual_label:""}`)),w.reason&&S.append(n("p",w.reason)),w.onset_delta_ms!=null&&S.append(n("p",`Candidate onset shift ${_(w.onset_delta_ms)}`));const u=n("table","","history-motion-table"),m=n("tr");for(const q of["Measure","Baseline","Candidate"])m.append(n("th",q));const R=n("thead");R.append(m);const k=n("tbody"),E=[w.before,w.after],A=q=>q?q.map(_).join(" to "):"Unknown",T=[["Original timeline",q=>ae(q.timing_domain??"unknown")],["Anchor",q=>_(q.anchor_ms)],["Onset after anchor",q=>_(q.onset_ms)],["Onset sampling bounds",q=>A(q.onset_range_ms)],["Active duration",q=>_(q.duration_ms)],["Recovery after anchor",q=>_(q.recovery_ms)],["Recovery sampling bounds",q=>A(q.recovery_range_ms)],["Sampling gaps (original timeline)",q=>q.sampling_gaps.map(W=>A([W.from_ms,W.to_ms])).join(", ")||"None"]];for(const[q,W]of T){const M=n("tr"),I=n("th",q);I.scope="row",M.append(I,...E.map(C=>n("td",C?W(C):"Unknown"))),k.append(M)}u.append(R,k),S.append(u);for(const[q,W]of E.entries()){if(!W)continue;const M=n("details"),I=q===0?"Baseline":"Candidate",C=q===0?i:a,U=n("ul");for(const F of W.frames){const O=n("li",`${_(F.video_ms)} original · ${_(F.aligned_ms)} aligned · `);O.append(z(`Frame ${F.ordinal}`,Be(e.id,C,F.ordinal))),F.ordinal<(((L=C.frame)==null?void 0:L.identity.ordinal)??0)&&((h=O.lastChild)==null||h.remove()),U.append(O)}M.append(n("summary",`${I} original and aligned frame times`),U),S.append(M)}}catch(w){S.replaceChildren(n("p",String(w),"notice-box danger"))}finally{p.disabled=!1}},t.append(n("h4","Motion alignment"),o,S)}function At(t,e,i,a,o,r){const c=n("details","","history-edit");c.append(n("summary","Set pixel masks and tolerances"));const y=n("form","","history-tools"),f=Ge("Native masks [x, y, width, height]",JSON.stringify((r==null?void 0:r.masks)??[])),v=Pe("Channel tolerance (0–255)",String((r==null?void 0:r.channel_tolerance)??0),"0","255");v.field.step="1";const s=Pe("Allowed changed pixels (%)",String(((r==null?void 0:r.allowed_changed_ratio)??0)*100),"0","100"),d=Ge("Policy reason");d.field.required=!0;const l=n("output"),p=n("button","Save pixel policy","btn btn-sm");y.append(f.label,v.label,s.label,d.label,p,l),y.onsubmit=async S=>{S.preventDefault(),p.disabled=!0;try{await Ne("policy?"+new URLSearchParams({project:e.id,rev:o}),{subject:a,variant:i.variant,masks:JSON.parse(f.field.value),channel_tolerance:Number(v.field.value),allowed_changed_ratio:Number(s.field.value)/100,reason:d.field.value.trim()}),location.reload()}catch(g){l.textContent=String(g),p.disabled=!1}},c.append(y),t.append(c)}async function jt(t,e,i,a,o){var L,h,w,_;const r=e.get("rev"),c=n("details","","history-comparison");c.open=e.has("compare"),c.append(n("summary","Compare revisions")),t.append(c);const y=n("form","","history-tools"),f=n("select");f.setAttribute("aria-label","Comparison mode");for(const[$,u]of[["previous","Previous recorded version"],["pair","Revision pair"],["merge_base","Against merge base"],["approved","Against approved evidence"]])f.add(new Option(u,$));f.value=e.get("compare")||"previous";const v=n("select");v.setAttribute("aria-label","Comparison target");const s=()=>{v.hidden=f.value==="previous";const u=(f.value==="approved"?i.refs.filter(m=>m.kind==="branch"):i.refs).map(m=>[m.name,`${m.kind} · ${m.name}`]);f.value!=="approved"&&u.push(...i.revisions.filter(m=>m!==r).map(m=>[m,m])),v.replaceChildren(...u.map(([m,R])=>new Option(R,m))),u.some(([m])=>m===e.get("against"))&&(v.value=e.get("against"))};s(),f.onchange=s;const d=n("button","Compare","btn btn-sm");y.append(f,v,d),y.onsubmit=$=>{$.preventDefault(),(v.hidden||v.value)&&(location.hash=Z(e,{compare:f.value,against:v.hidden?null:v.value,pixelView:null,pair:null}))},c.append(y);const l=e.get("compare"),p=e.get("against");if(!l||l!=="previous"&&!p)return;const S=e.get("pixelView")||"pair",g=S==="crop",b=new URLSearchParams({project:i.id,head:r,subject:a.id,mode:l,crop:String(g)});p&&b.set(l==="approved"?"branch":"base",p),e.has("variant")&&b.set("variant",e.get("variant")),(o==null?void 0:o.revision)===r&&a.history.some($=>$.id===o.id)&&(!e.has("variant")||e.get("variant")===o.variant_key)&&b.set("head_observation",o.id);try{const $=await ue("compare?"+b);c.append(n("p",`Comparison · ${ae($.status)}`)),$.reason&&c.append(n("p",$.reason));for(const A of $.first_observed_changes){const T=(L=A.unobserved_revisions)!=null&&L.length?` · Unsampled revisions ${A.unobserved_revisions.join(", ")}`:"",q=A.previous_revisions.join(", "),W=n("p","First observed change at ");W.append(z(A.revision,A.address),` · Previous samples ${q}${T}`),c.append(W)}if($.status==="conflict"&&((h=$.approved_reference)!=null&&h.alternatives.length)){const A=n("ul");for(const T of $.approved_reference.alternatives){const q=n("li");q.append(z(`${T.branch} · ${ae(T.action)} · ${T.observation}`,Z(e,{decision:T.id,compare:null}))),A.append(q)}c.append(A)}for(const[A,T]of[["Baseline",$.base],["Candidate",$.head]]){if(T!=null&&T.exact)continue;const q=n("p",`${A} · No exact evidence${T!=null&&T.revision?` at ${T.revision}`:""}. `,"history-gap");for(const[W,M]of((T==null?void 0:T.nearest_ancestors)??[]).entries())W&&q.append(" · "),q.append(z("View ancestor at "+M.revision,vt(e,M)));c.append(q)}const u=(w=$.base)==null?void 0:w.exact,m=$.head.exact;if(!u||!m)return;const R=n("div","","history-native-pair"),k=$.pixels,E=u.end_ms!==void 0&&m.end_ms!==void 0;if(k&&c.append(ge("Pixel view",[["pair","Side by side"],["overlay","Overlay"],["diff","Diff"],["crop","Marked region"]],S,A=>{location.hash=Z(e,{pixelView:A})})),k!=null&&k.visuals&&(S==="overlay"||S==="diff")){const A=n("img");A.alt=S==="overlay"?"Baseline and candidate blended equally":"Pixel differences above tolerance",A.src=k.visuals[S],R.append(A)}else R.append(Ye(i,e,u,"Baseline",g&&(k==null?void 0:k.status)==="compared"),Ye(i,e,m,"Candidate",g&&(k==null?void 0:k.status)==="compared"));if(c.append(R),tt(R,[...R.querySelectorAll("img")]),E&&ht(c,i,u,m),k){if(k.status==="compared"){c.append(n("p",`${(_=k.dimensions)==null?void 0:_.join(" × ")} native pixels · ${k.changed_pixels} of ${k.compared_pixels} changed · ${k.masked_pixels} masked`),n("p",k.nominate_for_review?"Pixel changes exceed the review tolerance.":"Pixel changes within tolerance."));for(const[A,T]of Object.entries(k.variation??{})){if(!T.repeats)continue;const q=W=>`${(W*100).toPrecision(3)}%`;c.append(n("p",`${A} repeat variation · ${T.repeats} independent runs · ${q(T.min_changed_ratio)}–${q(T.max_changed_ratio)}`))}}else c.append(n("p",`Pixels · ${ae(k.status)}${k.reason?" · "+k.reason:""}`,"history-gap"));k.policy&&c.append(n("p",`Policy from ${k.policy.revision} · ${k.policy.reason}`)),At(c,i,m,a.id,r,k.policy)}}catch($){c.append(n("p",String($),"notice-box danger"))}}const gt=t=>t.refs.filter(e=>e.kind==="branch");function nt(t,e){return Z(t,{decision:e.id,compare:null,reviewQueue:null})}function qt(t,e){return Z(t,{rev:e.revision,subject:e.subject,variant:e.variant_key,obs:e.observation,frame:null,pair:null,crop:null,compare:null,decision:null,reviewQueue:null})}function bt(t,e){const i=n("li");return i.append(z(`${ae(e.action)} · ${e.reviewer} · ${e.branch} · ${e.revision}`,nt(t,e)),n("p",e.reason),z("Open reviewed evidence",qt(t,e))),i}async function Tt(t,e,i){var s;const a=gt(i);if(!a.length&&!e.has("decision"))return;const o=n("details","","history-review");o.open=e.has("reviewQueue")||e.has("decision"),o.append(n("summary","Review queue")),t.append(o);const r=e.get("reviewBranch")||((s=a.find(d=>d.rev===e.get("rev")))==null?void 0:s.name)||"",c=n("div","","history-tools");c.append(ge("Review branch",[["","Select branch"],...a.map(d=>[d.name,d.name])],r,d=>{const l=a.find(p=>p.name===d);location.hash=Z(e,{reviewBranch:d,rev:(l==null?void 0:l.rev)??e.get("rev"),reviewQueue:"1",decision:null,obs:null,frame:null,pair:null,crop:null})})),o.append(c);const y=e.get("decision");if(y)try{const d=await ue("decisions/"+encodeURIComponent(y)+"?"+new URLSearchParams({project:i.id})),l=n("ul");l.append(bt(e,d));const p=n("p");p.innerHTML="Artifact SHA-256 "+me(d.artifact),o.append(n("h3","Saved decision"),l,p,n("p",new Date(d.created_at).toLocaleString()),z("Decision JSON",d.address))}catch(d){o.append(n("p",String(d),"notice-box danger"))}if(!r)return;const f=n("div");o.append(f);const v=async()=>{if(!(!o.open||f.childElementCount)){f.append(n("p",`Loading ${r}…`));try{const d=new URLSearchParams({project:i.id,branch:r}),l=await ue("review-queue?"+d),p=n("ul","","subject-list");for(const S of l.items){const g=n("li");g.append(z(S.key,Z(e,{rev:l.revision,subject:S.subject,obs:S.observation.id,variant:S.observation.variant_key,frame:null,pair:null,crop:null,reviewBranch:r,reviewQueue:null,decision:null,compare:null})),n("span",`${ae(S.status)} · ${S.observation.variant_key}`)),S.decision&&g.append(z("View decision",nt(e,S.decision))),p.append(g)}f.replaceChildren(n("p",`${r} · ${l.revision}`),l.items.length?p:n("p","No observations to review at this branch head."))}catch(d){f.replaceChildren(n("p",String(d),"notice-box danger"))}}};o.ontoggle=()=>{v()},v()}async function yt(t,e,i,a,o,r,c,y){var W,M;const f=gt(i);if(!f.length)return;const v=e.get("rev"),s=e.get("reviewBranch")||((W=f.find(I=>I.rev===v))==null?void 0:W.name)||"",d=f.find(I=>I.name===s),l=e.get("variant")??(o==null?void 0:o.variant_key),p=n("section","","history-review");if(p.append(n("h3","Approved evidence")),t.append(p),!d||!l){p.append(n("p","Choose a review branch and a variant to see its approved evidence."));return}const S=new URLSearchParams({project:i.id,branch:s,subject:a.id,variant:l});let g;const b=d.rev===v;try{g=await ue("approved?"+S)}catch(I){p.append(n("p",String(I),"notice-box danger"));return}p.append(n("p",`${s} · ${ae(g.status)}`),z("Current reference JSON",g.address));const L=g.reference?[g.reference]:g.alternatives;if(L.length){const I=n("ul");I.append(...L.map(C=>bt(e,C))),p.append(I)}if(!b){p.append(z("Review at branch head",Z(e,{rev:d.rev,obs:null,frame:null,pair:null,crop:null,compare:null,decision:null})));return}if(y!==void 0&&y!==(((M=g.reference)==null?void 0:M.id)??null)){if(p.append(n("p","The reference changed while opening this review.")),c){const I=n("button","Refresh reference","btn btn-sm");I.onclick=c,p.append(I)}return}const h=(o==null?void 0:o.variant_key)===l&&a.history.some(I=>I.id===o.id)?o:null,w=new Map;h&&w.set(h.id,`Selected evidence from ${h.revision} · ${h.id}`);for(const I of L)w.has(I.observation)||w.set(I.observation,`${I.branch} · ${I.observation}`);if(!w.size)return;const _=n("form","","history-tools"),$=[];if(h&&$.push(["request_changes","Request changes"]),h&&(g.status==="unapproved"||g.status==="withdrawn")&&$.push(["approve","Approve"]),(g.status==="approved"||g.status==="conflict")&&$.push(["supersede",g.status==="conflict"?"Resolve approval conflict":"Supersede approval"],["withdraw","Withdraw approval"]),!$.length)return;let u=$[0][0],m=w.keys().next().value;const R=n("input");R.required=!0,R.placeholder="Reviewer",R.setAttribute("aria-label","Reviewer");const k=n("textarea");k.required=!0,k.placeholder="Reason for decision",k.setAttribute("aria-label","Decision reason");const E=`review-draft:${i.id}:${s}:${(h==null?void 0:h.id)??v}`,A=JSON.parse(sessionStorage.getItem(E)??"{}");R.value=A.reviewer??"",k.value=A.reason??"",_.oninput=()=>sessionStorage.setItem(E,JSON.stringify({reviewer:R.value,reason:k.value}));const T=n("button","Save decision","btn btn-sm"),q=n("output");_.append(ge("Review action",$,u,I=>{u=I}),ge("Evidence for decision",[...w],m,I=>{m=I}),R,k,T,q),_.onsubmit=async I=>{I.preventDefault(),T.disabled=!0;try{const C=new URLSearchParams({project:i.id,rev:v,branch:s}),U=await Ne("review?"+C,{action:u,observation:m,subject:a.id,reviewer:R.value.trim(),reason:k.value.trim(),expected:g.expected});if(sessionStorage.removeItem(E),r){r(U);return}const F=nt(e,U);location.hash===F?location.reload():location.hash=F}catch(C){if(q.textContent=String(C),T.disabled=!1,q.textContent.startsWith("Error: Approved evidence changed.")){const U=n("button","Refresh reference","btn btn-sm");U.type="button",U.onclick=()=>{sessionStorage.setItem(E,JSON.stringify({reviewer:R.value,reason:k.value})),c?c():location.reload()},_.append(U)}}},p.append(_)}function It(t,e){const i=n("details");i.append(n("summary","Subject history")),t.append(i);const a=new URLSearchParams({project:e.get("project"),subject:e.get("subject"),rev:e.get("rev")}),o=n("p");o.setAttribute("role","status");const r=n("ul"),c=_e("Next samples",()=>void y());i.ontoggle=()=>{!i.open||i.contains(o)||(i.append(o,r,c),y())};async function y(){c.disabled=!0;try{const f=await ue("query/timeline?"+a),v=new Map,s=new Set,d=new Set,l=new Set,p=[];for(const b of f.items){(b.match==="exact"?l:d).add(b.variant_key),b.run!==null&&s.add(JSON.stringify([b.revision,b.run]));const L=JSON.stringify([b.revision,b.variant_key,b.event,b.occurrence,b.region,b.end_ms!==null]),h=v.get(L)??new Set;h.add(b.visual_digest),v.set(L,h);const w=n("li");w.append(z(b.revision,b.address)," · ",n("code",b.variant_key)),p.push(w)}const S=[...v.values()].filter(b=>b.size>1).length;o.textContent=`${f.items.length} samples · ${s.size} recorded runs · ${S} of ${v.size} comparable groups varied on this page`;const g=[...d].filter(b=>!l.has(b));r.replaceChildren(...p),g.length&&r.append(n("li","Historical variants without exact evidence on this page · "+g.join(" · "))),c.hidden=!f.next_cursor,f.next_cursor&&a.set("cursor",f.next_cursor)}catch(f){o.textContent=String(f)}finally{c.disabled=!1}}}function rt(t){const e=new Map;return new Map(t.events.map(i=>{const a=i.occurrence??e.get(i.event)??0;return e.set(i.event,a+1),[JSON.stringify([i.event,a]),i]}))}function Ot(t,e,i){if(!e.capture||!i.capture)return;const a=n("details");a.append(n("summary","Gameplay events and runtime")),t.append(a),a.ontoggle=async()=>{if(!a.open||a.childElementCount>1)return;const o=n("p","Loading recording context…");a.append(o);try{const r=await ie.getCapture(e.capture),c=e.capture===i.capture?r:await ie.getCapture(i.capture),y=rt(r),f=rt(c),v=[];for(const d of new Set([...y.keys(),...f.keys()])){const l=y.get(d),p=f.get(d);if(JSON.stringify(l)!==JSON.stringify(p)){const[S,g]=JSON.parse(d);v.push({event:S,occurrence:g,baseline:l??null,candidate:p??null})}}const s=Object.fromEntries([...new Set([...Object.keys(r.runtime),...Object.keys(c.runtime)])].filter(d=>JSON.stringify(r.runtime[d])!==JSON.stringify(c.runtime[d])).map(d=>[d,{baseline:r.runtime[d]??null,candidate:c.runtime[d]??null}]));a.append(n("p",`${v.length} event differences across the full source recordings.`),n("pre",JSON.stringify({events:v.slice(0,50),runtime:s},null,2),"review-context-data")),v.length>50&&a.append(n("p","Showing the first 50 event differences.")),a.append(z("Open candidate recording","#/captures/"+encodeURIComponent(i.capture)))}catch(r){a.append(n("p",String(r),"notice-box danger"))}finally{o.remove()}}}function ot(t,e,i,a){const o=n("details","","review-notes");o.append(n("summary",a+" notes")),t.append(o);const r=n("div");o.append(r);const c=new URLSearchParams({project:e,observation:i.id});async function y(){try{const v=await ue("annotations?"+c);if(!o.isConnected)return;r.replaceChildren();for(const s of v.filter(d=>d.action==="note")){const d=n("section","","review-thread");d.append(n("strong",s.author),n("p",s.text)),s.region&&d.append(n("code","Native region "+s.region.join(", "))),s.frame!==null&&d.append(z(`Frame ${s.frame}`,Be(e,i,s.frame)));const l=v.filter(p=>p.thread===s.id);for(const p of l)d.append(n("p",p.action==="resolve"?"Resolved by "+p.author:`${p.author} · ${p.text}`));l.some(p=>p.action==="resolve")||d.append(f(s.id)),r.append(d)}r.append(f(null))}catch(v){r.replaceChildren(n("p",String(v),"notice-box danger"))}}function f(v){const s=n("form","","review-note-form"),d=n("input");d.required=!0,d.placeholder="Author",d.maxLength=120,d.setAttribute("aria-label","Note author");const l=n("textarea");l.placeholder=v?"Reply":"Note",l.maxLength=8e3,l.setAttribute("aria-label",l.placeholder);const p=n("details");p.append(n("summary","Anchor to a frame or region"));const S=["Frame ordinal","X","Y","Width","Height"].map(w=>{const _=n("input");_.type="number",_.min=["Width","Height"].includes(w)?"1":"0";const $=n("label",w);return $.append(_),p.append($),_}),g=n("button",v?"Reply":"Save note","btn btn-sm");g.value=v?"reply":"note";const b=n("output");if(s.append(d,l),v||s.append(p),s.append(g),v){const w=n("button","Resolve thread","btn btn-sm");w.value="resolve",s.append(w)}s.append(b);let L=crypto.randomUUID(),h="";return s.onsubmit=async w=>{var E;w.preventDefault();const _=((E=w.submitter)==null?void 0:E.value)||g.value,[$,...u]=S.map(A=>A.value);if(u.some(Boolean)&&!u.every(Boolean)){b.textContent="Enter all four native region values.";return}const m={observation:i.id,action:_,thread:v,author:d.value.trim(),text:l.value.trim(),frame:$===""?null:Number($),region:u.every(Boolean)?u.map(Number):null},R=JSON.stringify(m);R!==h&&(L=crypto.randomUUID()),h=R;const k=[...s.querySelectorAll("button")];k.forEach(A=>{A.disabled=!0});try{await Ne("annotations?"+new URLSearchParams({project:e,request_id:L}),m),await y()}catch(A){b.textContent=String(A)}finally{k.forEach(A=>{A.disabled=!1})}},s}o.ontoggle=()=>{o.open&&!r.childElementCount&&y()}}const $e=(t,e)=>Z(t,e).replace("#/map?","#/review?");async function Et(t,e){var c,y,f,v;const i=n("section","","container review-workspace"),a=n("header","","workspace-heading"),o=n("div","","history-tools"),r=n("p","Loading review…");r.setAttribute("role","status"),a.append(n("h1","Review"),o),i.append(a,r),t.append(i);try{const s=await ue("projects");if(!i.isConnected)return;const d=e.get("project"),l=d?s.find(P=>P.id===d):s.find(P=>P.refs.some(se=>se.kind==="branch"))??s[0];if(!l){r.replaceChildren(d?"This project is unavailable. Import the history pack to reopen this link. ":"Publish visual history on a branch to review exact evidence. ",z("Open Captures","#/captures"));return}s.length>1&&o.append(ge("Project",s.map(P=>[P.id,P.name]),l.id,P=>{location.hash=$e(new URLSearchParams,{project:P})}));const p=(l==null?void 0:l.refs.filter(P=>P.kind==="branch"))??[],S=e.get("branch"),g=S?p.find(P=>P.name===S):p[0];if(!g){r.replaceChildren(S?"This branch is unavailable in local history. ":"Publish visual history on a branch to review exact evidence. ",z("Open Captures","#/captures"));return}const b=e.get("rev")??g.rev,L=new URLSearchParams({project:l.id,branch:g.name,rev:b}),h=new URLSearchParams(L),w=e.get("submission");w&&(L.set("submission",w),h.set("submission",w),o.append(n("code",w,"review-revision"),z("Show whole revision",$e(L,{submission:null}))));const _=e.get("text")??"",$=e.get("variant")??"";$&&h.set("variant",$),_&&h.set("text",_),e.has("cursor")&&h.set("cursor",e.get("cursor")),o.append(ge("Branch",p.map(P=>[P.name,P.name]),g.name,P=>{location.hash=$e(new URLSearchParams,{project:l.id,branch:P})}),n("code",b,"review-revision")),b!==g.rev&&o.append(z("Go to branch head",$e(L,{rev:g.rev,submission:null})));const u=n("form","","history-tools"),m=n("input");m.type="search",m.placeholder="Find a subject",m.setAttribute("aria-label","Find a subject"),m.value=_;const R=[["","All variants"],...l.variants.map(P=>[P,P])],k=ge("Variant",R,$,P=>{location.hash=$e(L,{text:m.value.trim(),variant:P})});u.append(m,k,n("button","Search","btn btn-sm")),u.onsubmit=P=>{P.preventDefault(),location.hash=$e(L,{text:m.value.trim(),variant:$})},o.append(u);const E=new URLSearchParams(h);E.delete("submission"),w&&E.set("record",w);const A=await ue("query/review-items?"+E);if(!i.isConnected)return;r.remove();const T=n("div","","review-grid"),q=n("details","","review-queue-pane");q.open=!window.matchMedia("(max-width: 950px)").matches,q.append(n("summary","Evidence queue"));const W=n("ul","","review-list"),M=n("section","","review-evidence"),I=n("details","","review-info");I.open=!window.matchMedia("(max-width: 950px)").matches,I.append(n("summary","Reference and decision")),T.append(q,M,I),q.append(W),i.append(T);const C=A.items.filter(P=>P.mute).length,U=e.has("showMuted"),F=A.items.filter(P=>U||!P.mute||P.observation.id===e.get("obs"));C&&q.append(z(U?"Hide muted":`Show muted (${C} on this page)`,$e(h,{showMuted:U?null:"1",obs:e.get("obs"),baseObs:e.get("baseObs")})));let O=F.find(P=>P.observation.id===e.get("obs"))??(e.has("obs")?void 0:F.find(P=>P.comparison!=="unchanged"&&P.status!=="approved")??F[0]);const D=P=>{var se;return $e(h,{obs:P.observation.id,baseObs:((se=P.baseline)==null?void 0:se.id)??"none",decision:null,showMuted:U?"1":null})};for(const P of F){const se=n("li"),K=z(P.label,D(P));K.className="review-item",P===O&&K.setAttribute("aria-current","true"),K.append(n("small",`${ae(P.comparison)} · ${ae(P.status)}${P.mute?" · muted":""}`),n("code",P.observation.variant_key)),se.append(K),W.append(se)}A.next_cursor&&q.append(z("Next page",$e(h,{cursor:A.next_cursor}))),h.has("cursor")&&q.append(z("First page",$e(h,{cursor:null})));const fe=e.get("obs");if(!O&&fe){const P=new URLSearchParams({project:l.id,branch:g.name,rev:b,observation:fe});if(w&&P.set("record",w),O=(await ue("query/review-items?"+P)).items[0],!O)throw Error("The requested evidence is outside this review scope.")}const re=O==null?void 0:O.observation.id;if(!re){M.append(n("p","No exact observations match this revision and filter."));return}const ee=P=>ue("observations/"+encodeURIComponent(P)+"?"+new URLSearchParams({project:l.id})),j=e.get("baseObs"),B=j==="none"?void 0:j??((c=O==null?void 0:O.baseline)==null?void 0:c.id),X=B===((y=O==null?void 0:O.baseline)==null?void 0:y.id);!fe&&O&&i.isConnected&&history.replaceState(null,"",D(O));const[J,Y]=await Promise.all([ee(re),B?ee(B):null]);if(!i.isConnected)return;if(J.revision!==b)throw Error("The observation belongs to another revision.");const oe=(O==null?void 0:O.subject)??J.subject,te=new URLSearchParams(L);te.set("subject",oe),te.set("variant",J.variant_key),te.set("reviewBranch",g.name),M.append(n("h2",(O==null?void 0:O.label)??oe));const he=O?F.indexOf(O):-1,be=n("nav","","review-navigation");be.setAttribute("aria-label","Browse evidence");const ce=F[he-1],ve=F[he+1];he>0&&ce&&be.append(z("Previous",D(ce))),he>=0&&ve&&be.append(z("Next",D(ve)));const ne=F.slice(he+1).find(P=>P.comparison!=="unchanged"&&P.status!=="approved");ne&&ne!==ve&&be.append(z("Next to review",D(ne))),M.append(be);const ke=n("div","","history-native-pair review-media");Y&&ke.append(Ye(l,te,Y,"Baseline",!1)),ke.append(Ye(l,te,J,"Candidate",!1)),O!=null&&O.observation.event&&M.append(n("p",`Event ${O.observation.event} · occurrence ${O.observation.occurrence??0}`,"review-revision")),M.append(ke),tt(ke,[...ke.querySelectorAll("img")]),(Y==null?void 0:Y.end_ms)!==void 0&&J.end_ms!==void 0&&ht(M,l,Y,J);const ye=n("p");if(O&&(X&&(ye.textContent=`Comparison · ${ae(O.comparison)}`),I.append(ye),I.append(n("p",`Decision · ${ae(O.status)}`),n("p",`CI when approval is required · ${ae(O.approval_gate)}`))),X||I.append(n("p","This link opens the original comparison."),z("Review against current reference",$e(L,{obs:re}))),Y&&(O!=null&&O.baseline_decision)&&Y.id===((f=O.baseline)==null?void 0:f.id)?I.append(z("Why this baseline",Z(te,{decision:O.baseline_decision}))):Y||I.append(n("p","No single approved baseline is available. Inspect the candidate and reference history.")),e.has("decision")&&I.append(z("Open saved decision",Z(te,{decision:e.get("decision")}))),Y){const P=new URLSearchParams({project:l.id,subject:oe,head:b,base:Y.revision,mode:"pair",variant:J.variant_key,head_observation:J.id,base_observation:Y.id,regions:"true"});J.region&&P.set("crop","true"),ue("compare?"+P).then(se=>{var Me;if(!i.isConnected||(X||(ye.textContent=`Pinned comparison · ${ae(se.status)}`),!se.pixels))return;const K=se.pixels;I.append(n("p",K.status==="compared"?`Pixel policy · ${K.within_tolerance?"within tolerance":"exceeds tolerance"} · ${K.changed_pixels} / ${K.compared_pixels} pixels changed`:`Pixel policy · ${ae(K.status)}`));for(const[we,x]of Object.entries(K.variation??{})){if(!((Me=x.observations)!=null&&Me.length))continue;const N=n("details"),V=G=>G===null?"—":(G*100).toPrecision(3)+"%";N.append(n("summary",`${we} repeats · ${V(x.min_changed_ratio)}–${V(x.max_changed_ratio)}`));for(const[G,Q]of x.observations.entries()){const le=we==="baseline"?Y:J;N.append(z(`Open repeat ${G+1}`,Z(te,{rev:le.revision,obs:Q})),n("br"))}I.append(N)}if(K.visuals){const we=n("details","","review-diff");we.append(n("summary","Pixel diff"));const x=n("img");x.src=K.visuals.diff,x.loading="lazy",x.alt="Changed pixels after applying the saved policy";const N=n("div","","review-diff-image"),V=n("span","","region-highlight");V.hidden=!0,N.append(x,V),we.append(N);const G=K.regions,Q=K.region;G!=null&&G.items.length&&Q&&we.append(ge("Changed region",[["","All changes"],...G.items.map((le,de)=>[String(de),`${de+1} · ${le.changed_pixels} pixels`])],"",le=>{const de=le===""?void 0:G.items[Number(le)];if(V.hidden=!de,!de)return;const[Ce,Ue,De,je]=de.bounds;V.style.left=(Ce-Q[0])/Q[2]*100+"%",V.style.top=(Ue-Q[1])/Q[3]*100+"%",V.style.width=De/Q[2]*100+"%",V.style.height=je/Q[3]*100+"%"}),n("p",G.truncated?`Showing 100 of ${G.total} regions`:`${G.total} regions`)),M.append(we)}}).catch(se=>I.append(n("p",String(se),"notice-box danger")))}if(Y&&(Ot(I,Y,J),ot(I,l.id,Y,"Baseline")),ot(I,l.id,J,"Candidate"),It(I,te),O!=null&&O.fingerprint&&Y&&((v=O.baseline)==null?void 0:v.id)===Y.id){const P=n("details");P.append(n("summary",O.mute?"Muted recurrence":"Mute exact recurrence")),O.mute&&P.append(n("p",`${O.mute.author} · ${O.mute.text}`));const se=n("form","","review-note-form"),K=n("input");K.placeholder="Author",K.setAttribute("aria-label","Mute author"),K.required=!0,K.maxLength=120;const Me=n("input");Me.placeholder="Reason",Me.setAttribute("aria-label","Mute reason"),Me.required=!0;const we=n("button",O.mute?"Unmute":"Mute","btn btn-sm"),x=n("output");se.append(K,Me,we,x),P.append(se),I.append(P),se.onsubmit=async N=>{N.preventDefault(),we.disabled=!0;try{await Ne("annotations?"+new URLSearchParams({project:l.id,request_id:crypto.randomUUID()}),{action:O.mute?"unmute":"mute",observation:J.id,baseline:Y.id,fingerprint:O.fingerprint,author:K.value.trim(),text:Me.value.trim()});const V=D(O);location.hash===V?location.reload():location.hash=V}catch(V){x.textContent=String(V),we.disabled=!1}}}if(!X)return;await yt(I,te,l,{id:oe,history:[J]},J,P=>{location.hash=$e(L,{text:_,variant:$,obs:J.id,baseObs:B??"none",decision:P.id})},()=>{const P=$e(h,{obs:J.id,baseObs:null,decision:null});P===location.hash?location.reload():location.hash=P},O==null?void 0:O.baseline_decision)}catch(s){i.isConnected&&i.append(n("p",String(s),"notice-box danger"),z("Refresh review",$e(e,{cursor:null}))),r.remove()}}const Pt=["observed","added","changed","unchanged","missing","never_observed","retired"];function Ke(t,e){var i;return Z(t,{subject:e.id,obs:((i=e.observation)==null?void 0:i.id)??null,frame:null,pair:null,crop:null})}function wt(t,e,i){const a=new Map(e.map(h=>[h.id,h])),o=new Set(t.map(h=>h.id));function r(h){if(!h)return;const w=a.get(h);w&&(o.add(h),w.inside.forEach(r))}for(const h of t)h.inside.forEach(r),r(h.source),r(h.target);const c=e.filter(h=>o.has(h.id)&&h.kind!=="transition"),y=new Set(c.map(h=>h.id)),f=new Map;for(const h of c)for(const w of h.inside)f.has(w)||f.set(w,[]),f.get(w).push(h);const v=t.filter(h=>h.kind==="transition"),s=new Map;let d=16;const l=pe("svg",{xmlns:"http://www.w3.org/2000/svg",role:"group","aria-label":"Screen map"}),p=pe("g",{});function S(h){return pe("a",{href:Ke(i,h),tabindex:0,"aria-label":h.label+", "+ae(h.coverage)})}const g=Math.max(284,...c.map(h=>h.label.length*9+72));function b(h,w){const _=12+Math.min(w,3)*16,$=S(h);if(s.has(h.id)){$.append(pe("text",{x:_+9,y:d+15,fill:"#2455a1","font-size":13},"↳ "+h.label+" (shared)")),p.append($),d+=27;return}s.set(h.id,d+22),$.append(pe("rect",{x:_,y:d,width:g-_,height:54,rx:6,fill:h.coverage==="observed"?"#f1f5f9":"#fdf8ed",stroke:"#94a3b8","stroke-dasharray":h.status==="proposed"?"4 3":""}),pe("text",{x:_+10,y:d+22,fill:"#172338","font-size":15},h.label),pe("text",{x:_+10,y:d+41,fill:"#475569","font-size":11},[h.kind,h.status,ae(h.coverage)].join(" · "))),p.append($),d+=66;for(const u of f.get(h.id)??[])b(u,w+1)}for(const h of c.filter(w=>!w.inside.some(_=>y.has(_))))b(h,0);const L=g+40+v.length*22+Math.max(160,...v.map(h=>h.label.length*9));return v.forEach((h,w)=>{const _=s.get(h.source??""),$=s.get(h.target??"");if(_===void 0||$===void 0)return;const u=g+22+w*22,m=S(h),R=$+12,k=`M${g} ${_} H${u} V${R} H${g+2} m7 -4 -7 4 7 4`,E=h.label+" · "+ae(h.coverage);m.append(pe("path",{d:k,fill:"none",stroke:"#4d75ad","stroke-width":2}),pe("path",{d:k,fill:"none",stroke:"transparent","stroke-width":12}),pe("text",{x:u+5,y:(_+R)/2,fill:"#2455a1","font-size":12,stroke:"#fff","stroke-width":3,"paint-order":"stroke"},E)),l.append(m)}),l.setAttribute("viewBox",`0 0 ${L} ${d}`),l.setAttribute("width",String(L)),l.setAttribute("height",String(d)),l.append(p),l}function Nt(t,e,i,a){const o=pe("svg",{xmlns:"http://www.w3.org/2000/svg","font-family":"sans-serif"}),r=["Visual map · "+a+" · "+i.get("rev"),["variant","q","status","flow"].filter(s=>i.has(s)).map(s=>s+"="+i.get(s)).join(" · "),"Coverage: observed here · missing here · never observed · retired"];let c=24,y=720;for(const s of r.filter(Boolean))o.append(pe("text",{x:12,y:c},s)),y=Math.max(y,s.length*9),c+=25;for(const[s,d]of t){o.append(pe("text",{x:12,y:c},s));const l=wt(d,e,i);l.querySelectorAll("a").forEach(p=>p.removeAttribute("href")),l.setAttribute("y",String(c+=8)),o.append(l),c+=Number(l.getAttribute("height"))+20,y=Math.max(y,Number(l.getAttribute("width")))}o.setAttribute("width",String(y)),o.setAttribute("height",String(c));const f=new Blob([new XMLSerializer().serializeToString(o)],{type:"image/svg+xml"}),v=z("Download diagram",URL.createObjectURL(f));v.download="visual-map.svg",v.click(),setTimeout(()=>URL.revokeObjectURL(v.href),1e3)}function lt(t){const e=n("details","","history-group"),i=n("summary","Unassigned recordings");e.append(i);const a=new URLSearchParams;t.has("project")&&a.set("project",t.get("project"));const o=ue("inbox?"+a);return o.then(r=>{i.append(" ",n("span",String(r.length),"badge badge-neutral"))},r=>{e.children.length===1&&e.append(n("p",String(r),"notice-box danger"))}),e.ontoggle=async()=>{if(!e.open||e.children.length>1)return;e.ontoggle=null;const r=n("p","Loading recordings…");e.append(r);try{const c=await o;if(!c.length){r.textContent="All indexed recordings have an assignment.";return}const y=new Map;for(const d of c){const l=d.scenario||"Unspecified";y.has(l)||y.set(l,[]),y.get(l).push(d)}const f=new Map,v=[];for(const[d,l]of[...y].sort(([p],[S])=>p.localeCompare(S))){const p=n("details","","recording-group"),S=n("summary",d);S.append(" ",n("span",String(l.length),"badge badge-neutral"));const g=n("ul","","subject-list");for(const{capture_id:b}of l){const L=n("li");L.innerHTML=me(b,"#/captures/"+encodeURIComponent(b)),v.push({row:L,id:b}),g.append(L)}p.append(S,g),e.append(p)}r.remove();const s=await et().catch(()=>null);for(const d of Object.values((s==null?void 0:s.views)??{})){const l=d.capture_id??d.capture_link.split("?")[0].split("/").pop();l&&!f.has(l)&&f.set(l,d.link)}for(const{row:d,id:l}of v){const p=f.get(l);p&&d.append(z("Replay",p))}}catch(c){r.textContent=String(c),r.className="notice-box danger"}},e}async function Ut(t,e){const i=new URLSearchParams({project:e.get("project"),head:e.get("rev")});e.has("variant")&&i.set("variant",e.get("variant"));const a=n("p");a.setAttribute("role","status");const o=n("ul","","history-items");let r=0,c=0;const y=_e("Load more comparisons",()=>{f()});t.append(a,o,y);async function f(){var v;y.disabled=!0,a.textContent="Checking stored observations…";try{const s=await ue("query/diff?"+i);for(const d of s.items){const l=n("li"),p=z("",d.address);for(const S of[d.baseline,d.candidate]){if(!S)continue;const g=n("img");g.src=S.original.url+"&frame="+(((v=S.frame)==null?void 0:v.ordinal)??0),g.alt=S.revision,g.loading="lazy",p.append(g)}p.append(n("span",d.label)),l.append(p,n("small",[ae(d.status),d.candidate.variant_key,d.reason].filter(Boolean).join(" · "))),o.append(l),d.status==="changed"&&(c+=1)}r+=s.checked,a.textContent=r?`${c} changed · ${r} checked`:"No recorded observations for this selection.",y.hidden=!s.next_cursor,s.next_cursor&&i.set("cursor",s.next_cursor)}catch(s){a.textContent=String(s),y.textContent="Retry"}finally{y.disabled=!1}}await f()}async function Bt(t,e){var i;try{const a=await ue("projects");if(!a.length){const u=n("p");u.innerHTML="No mapped subjects yet. Import a map with "+me("framediff history apply")+".",t.append(u,lt(e));return}const o=e.get("project"),r=o?a.find(u=>u.id===o||u.name===o):a[0];if(!r)throw Error("Unknown project");const c=r.name,y=e.get("rev")||r.revisions[0],f=new URLSearchParams(e);f.set("project",r.id),f.set("rev",y);const v=r.refs.find(u=>u.name===y&&u.kind==="branch");v&&f.set("reviewBranch",v.name);const s={obs:null,frame:null,pair:null,crop:null},d=u=>{location.hash=Z(f,u)},l=n("div","","history-tools");if(l.append(ge("Project",a.map(u=>[u.id,u.name]),r.id,u=>{location.hash=Z(new URLSearchParams,{project:u,mode:e.get("mode")})}),ge("Revision",[...r.revisions.map(u=>[u,u]),...r.refs.map(u=>[u.name,u.kind+" · "+u.name])],y,u=>{var m;return d({...s,rev:u,reviewBranch:((m=r.refs.find(R=>R.name===u&&R.kind==="branch"))==null?void 0:m.name)??null})}),ge("Variant",[["","All observed variants"],...r.variants.map(u=>[u,u])],e.get("variant")??"",u=>d({...s,variant:u}))),t.append(l),e.get("mode")==="diff"){await Ut(t,f);return}const p=new URLSearchParams({project:r.id,rev:y});e.has("variant")&&p.set("variant",e.get("variant"));const S=await ue("map?"+p);f.set("rev",S.revision),await Tt(t,f,r);let g;if(e.has("subject"))if(g=S.subjects.find(u=>u.id===e.get("subject")),g){p.set("subject",g.id);const u=f.get("reviewBranch")||((i=r.refs.find(R=>R.kind==="branch"&&R.rev===S.revision))==null?void 0:i.name);u&&r.refs.some(R=>R.kind==="branch"&&R.name===u&&R.rev===S.revision)&&p.set("branch",u);const m=await ue("map?"+p);await Dt(t,f,m,S.subjects,r)}else t.append(n("p","This subject is absent from the selected revision."));const b=n("form","","history-tools"),L=n("input");L.type="search",L.placeholder="Search labels, keys and aliases",L.setAttribute("aria-label","Search subjects"),L.value=e.get("q")??"",b.onsubmit=u=>{u.preventDefault(),d({q:L.value.trim()})};const h=e.get("flow")??"",w=[...new Set(S.subjects.map(u=>u.flow||"Ungrouped"))].sort(),_=e.get("status")??"";b.append(L,ge("Flow",[["","All flows"],...w.map(u=>[u,u])],h,u=>d({flow:u})),ge("Coverage",[["","All coverage"],...Pt.map(u=>[u,ae(u)])],_,u=>d({status:u})),ge("View",[["graph","Graph"],["list","List"]],e.get("view")||"graph",u=>d({view:u}))),t.append(b);const $=new Map;for(const u of S.subjects){const m=u.flow||"Ungrouped";h&&h!==m||_&&_!==u.coverage&&_!==u.change||[u.label,u.key,...u.aliases].join(" ").toLowerCase().includes(L.value.toLowerCase())&&($.has(m)||$.set(m,[]),$.get(m).push(u))}$.size?t.append(_e("Export diagram",()=>Nt($,S.subjects,f,c))):t.append(n("p","No mapped subjects match these filters."));for(const[u,m]of $){const R=n("details","","history-group"),k=JSON.stringify(["gobs-flow",c,u]);R.open=sessionStorage.getItem(k)!=="closed",R.append(n("summary",u+" · "+m.length));const E=n("div");R.append(E);let A=100;const T=()=>{E.replaceChildren();const q=m.slice(0,A);if(e.get("view")==="list"){const W=n("ul","","subject-list");for(const M of q){const I=n("li");I.append(z(M.label,Ke(f,M)),n("span",[M.kind,M.status,ae(M.coverage),M.change].filter(Boolean).join(" · "))),W.append(I)}E.append(W)}else E.append(wt(q,S.subjects,f));m.length>A&&E.append(_e(`Show more subjects (${A} of ${m.length})`,()=>{A+=100,T()}))};R.ontoggle=()=>{sessionStorage.setItem(k,R.open?"open":"closed"),R.open&&!E.hasChildNodes()&&T()},R.open&&T(),t.append(R)}t.append(lt(f))}catch(a){t.append(n("p",String(a),"notice-box danger"))}}async function Dt(t,e,i,a,o){var L,h;const r=e.get("project"),c=n("article","","history-drawer"),y={subject:null,obs:null,frame:null,pair:null,crop:null},f=n("nav","","history-crumbs");f.setAttribute("aria-label","Breadcrumb"),f.append(z("Map",Z(e,y)),document.createTextNode(" / "),z(i.flow||"Ungrouped",Z(e,{...y,flow:i.flow||"Ungrouped"})));for(const w of i.inside){const _=a.find($=>$.id===w);_&&f.append(document.createTextNode(" / "),z(_.label,Ke(e,_)))}f.append(document.createTextNode(" / "+i.label)),c.append(f,n("h2",i.label),n("p",[i.key,i.kind,i.status,ae(i.coverage),i.change].filter(Boolean).join(" · "))),t.append(c);for(const[w,_]of[["From",i.source?[i.source]:[]],["To",i.target?[i.target]:[]],["Contained in",i.inside],["Predecessors",i.predecessors]]){if(!_.length)continue;const $=n("p",w+" ");_.forEach(u=>{const m=a.find(R=>R.id===u);m&&$.append(z(m.label,Ke(e,m)),document.createTextNode(" "))}),c.append($)}const v=e.get("obs");let s=v?i.history.find(w=>w.id===v):i.observation;if(v&&!s)try{s=await ue("observations/"+encodeURIComponent(v)+"?"+new URLSearchParams({project:r})),c.append(n("p","Bookmarked evidence with a different current assignment.","history-gap"))}catch{}if(v&&!s&&c.append(n("p","This observation is unavailable in the selected subject history.")),s){e.set("obs",s.id),t.isConnected&&history.replaceState(null,"",Z(e));const w=((L=s.frame)==null?void 0:L.identity.ordinal)??0,_=s.last_frame??0,$=Number(e.get("frame")??w);if(!Number.isInteger($)||$<w||$>_)throw Error("Frame outside marked interval");const u=e.get("crop")==="1",m=s.revision!==e.get("rev")?"Inherited from "+s.revision:"Observed at "+s.revision,R=e.has("variant")&&s.variant_key!==e.get("variant");c.append(n("p",m+(R?" · Alternate variant "+s.variant_key:""),s.revision!==e.get("rev")||R?"history-gap":"")),s.assignment&&c.append(n("p","Assignment correction · "+s.assignment.reason));const k=n("div","","history-actions"),E=i.history.find(T=>T.id===e.get("pair"));if(e.has("pair")&&!E)throw Error("Unknown comparison observation");if(E){const T=n("div","","history-pair");for(const q of[E,s]){const W=n("figure");W.append(Je(r,q,q===s?$:void 0,u),n("figcaption",q.revision+" · "+q.variant_key)),T.append(W)}c.append(T),k.append(z("Back to observation",Z(e,{pair:null})))}else if(s.end_ms!==void 0&&!e.has("frame")&&!u){const T=n("video");T.controls=!0,T.preload="metadata";const q=Math.max(0,(s.at_ms??0)-250)/1e3,W=Math.min(s.media.duration_ms??s.end_ms,s.end_ms+250)/1e3;T.src=Be(r,s)+`#t=${q},${W}`,T.ontimeupdate=()=>{T.currentTime>=W&&T.pause()},T.onplay=()=>{(T.currentTime<q||T.currentTime>=W-.01)&&(T.currentTime=q)},c.append(T,n("p",`Marked interval ${s.at_ms}–${s.end_ms} ms · playback ${q*1e3}–${Math.round(W*1e3)} ms`))}else c.append(Je(r,s,$,u));s.frame&&($>w&&k.append(z("Previous frame",Z(e,{frame:String($-1)}))),k.append(z("Frame "+$,Z(e,{frame:String($)}))),$<_&&k.append(z("Next frame",Z(e,{frame:String($+1)}))),s.end_ms!==void 0&&k.append(z("Play interval",Z(e,{frame:null,crop:null,pair:null})))),s.region&&k.append(z(u?"Full frame":"Crop to region",Z(e,{crop:u?null:"1"})));const A=e.get("reviewBranch")||((h=o.refs.find(T=>T.kind==="branch"&&T.rev===s.revision))==null?void 0:h.name);if(A){const T=new URLSearchParams({project:r,branch:A,rev:s.revision,obs:s.id});k.append(z("Open in Review","#/review?"+T))}c.append(k)}if(i.history.length){c.append(n("h3","Observation history"));const w=n("ul","","history-items");for(const _ of i.history){const $=n("li"),u=z("",Z(e,{obs:_.id,frame:null,crop:null,pair:null}));u.append(Je(r,_),n("span",_.revision+" · "+_.variant_key));const m=_.captured_at||_.created_at,R=_.branch_review?`${ae(_.branch_review.status)} on ${_.branch_review.branch}`:void 0,k=_.review?`Earlier review · ${ae(_.review.decision)}`:void 0;$.append(u,n("small",[_.method,R??k??"No review in this view",(_.captured_at?"captured ":"indexed ")+new Date(m).toLocaleString()].join(" · "))),s&&_.id!==s.id&&$.append(z("Compare frames",Z(e,{pair:_.id}))),w.append($)}c.append(w)}await yt(c,e,o,i,s),await jt(c,e,o,i,s);const d=n("details","","history-edit");d.append(n("summary","Correct subject or links"));const l=n("form","","history-tools"),p=n("input");p.value=i.label,p.required=!0,p.setAttribute("aria-label","Subject label"),l.append(p);const S={};if(i.kind==="transition")for(const w of["source","target"])l.append(ge(w==="source"?"From":"To",a.map(_=>[_.id,_.label]),i[w]??"",_=>{S[w]=_}));else{const w=n("label","Contained in"),_=n("select");_.multiple=!0;for(const $ of a.filter(u=>u.id!==i.id&&u.kind!=="transition"))_.add(new Option($.label,$.id,!1,i.inside.includes($.id)));_.onchange=()=>{S.inside=[..._.selectedOptions].map($=>$.value)},w.append(_),l.append(w)}const g=n("button","Save correction","btn btn-sm"),b=n("output");if(l.append(g,b),l.onsubmit=async w=>{w.preventDefault(),g.disabled=!0;try{await Ne("subject?"+new URLSearchParams({project:r,rev:e.get("rev")}),{op:"relink",subject:i.id,label:p.value,...S}),location.reload()}catch(_){b.textContent=String(_),g.disabled=!1}},d.append(l),c.append(d),s&&i.history.some(w=>w.id===s.id)){const w=s,_=n("details","","history-edit"),$=n("form","","history-tools"),u=n("select");u.setAttribute("aria-label","New subject");for(const E of a.filter(A=>A.id!==i.id&&A.coverage!=="retired"))u.add(new Option(E.label,E.id));if(!u.options.length)return;_.append(n("summary","Correct evidence assignment"));const m=n("input");m.setAttribute("aria-label","Correction reason"),m.placeholder="Reason for reassignment",m.required=!0;const R=n("button","Reassign observation","btn btn-sm"),k=n("output");$.append(u,m,R,k),$.onsubmit=async E=>{E.preventDefault(),R.disabled=!0;try{await Ne("assignment?"+new URLSearchParams({project:r,rev:e.get("rev")}),{observation:w.id,subject:u.value,reason:m.value}),location.hash=Z(e,{subject:u.value,pair:null})}catch(A){k.textContent=String(A),R.disabled=!1}},_.append($),c.append(_)}}function zt(t){const e=[t.start],i=new Map([[t.start,0]]);for(const j of e)for(const B of t.views[j].actions)i.has(B.target)||(i.set(B.target,i.get(j)+1),e.push(B.target));const a=e.flatMap(j=>t.views[j].actions.map(B=>({source:j,action:B,forward:i.get(B.target)>i.get(j)}))),o=a.filter(j=>j.forward),r=a.filter(j=>!j.forward),c=(j,B)=>o.filter(({source:X,action:J})=>(B==="source"?X:J.target)===j).length,y=216,f=172,v=200,s=new Map,d=new Map(e.map(j=>{const B=i.get(j),X=s.get(B)??0;return s.set(B,X+1),[j,{x:24+B*(y+v),y:24+X*(f+32)}]})),l=48+s.size*y+(s.size-1)*v,p=48+Math.max(...s.values())*(f+32)-32,S=n("div","","route-view"),g=n("div","","route-toolbar"),b=n("div","","route-panel");b.setAttribute("role","region"),b.setAttribute("aria-label","Recorded route graph. Use arrow keys to pan."),b.tabIndex=0;const L=n("div","","route-graph");L.style.width=`${l}px`,L.style.height=`${p}px`;const h=pe("svg",{width:l,height:p,"aria-hidden":"true"}),w=pe("defs",{}),_=pe("marker",{id:"route-arrow",markerWidth:8,markerHeight:8,refX:8,refY:4,orient:"auto",markerUnits:"userSpaceOnUse"});_.append(pe("path",{d:"M0 0 L8 4 L0 8 Z",fill:"currentColor"})),w.append(_),h.append(w),S.append(g,b),b.append(L),L.append(h);const $=[],u=new Map;let m,R,k;function E(){const j=m??R??k;for(const{source:B,target:X,nodes:J}of $){const Y=j===B||j===X;for(const oe of J)oe.classList.toggle("route-dimmed",!!j&&!Y),oe.classList.toggle("route-connected",Y)}}const A=({source:j,action:B},X)=>{const J=z(X,"#/replay?"+new URLSearchParams({view:j,input:B.input}));return J.dir="auto",J.title=`${B.label} · ${t.views[j].label} → ${t.views[B.target].label}`,J};for(const j of e){const B=t.views[j],{x:X,y:J}=d.get(j),Y=n("div","","route-node");Object.assign(Y.style,{left:`${X}px`,top:`${J}px`,width:`${y}px`,height:`${f}px`});const oe=z("",B.link);oe.className="route-card";const te=n("img");te.alt="",te.src=ie.getMediaUrl(B.poster),te.draggable=!1;const he=n("strong",B.label);he.dir="auto",he.title=B.label,oe.append(te,he),j===t.start&&oe.append(n("span","Start","route-start")),Y.append(oe);const be=n("div","","route-node-controls"),ce=_e("◎",()=>{k=k===j?void 0:j;for(const[ne,ke]of u)ke.setAttribute("aria-pressed",String(ne===k));E()});ce.title="Isolate edges for "+B.label,ce.setAttribute("aria-label",ce.title),ce.setAttribute("aria-pressed","false"),u.set(j,ce),be.append(ce);const ve=r.filter(ne=>ne.source===j||ne.action.target===j);if(ve.length){const ne=n("details","","route-returns");ne.append(n("summary",`↩ ${ve.length} ${ve.length===1?"return":"returns"}`));const ke=n("div");for(const ye of ve){const P=ye.source===j,se=t.views[P?ye.action.target:ye.source],K=A(ye,`${ye.action.label} · ${P?"→":"←"} ${se.label}`);ke.append(K),$.push({source:ye.source,target:ye.action.target,nodes:[K]})}ne.append(ke),ne.ontoggle=()=>Y.classList.toggle("route-menu-open",ne.open),be.append(ne)}Y.append(be),Y.onpointerenter=()=>{m=j,E()},Y.onpointerleave=()=>{m=void 0,E()},Y.addEventListener("focusin",()=>{R=j,E()}),Y.addEventListener("focusout",ne=>{Y.contains(ne.relatedTarget)||(R=void 0,E())}),L.append(Y)}const T=new Map,q=new Map,W=(j,B,X)=>{const J=(j.get(B)??0)+1;return j.set(B,J),(J-(X+1)/2)*Math.min(28,(f-28)/X)};for(const j of o){const{source:B,action:X}=j,J=d.get(B),Y=d.get(X.target),oe=J.x+y,te=Y.x,he=J.y+f/2+W(T,B,c(B,"source")),be=Y.y+f/2+W(q,X.target,c(X.target,"target")),ce=(oe+te)/2,ve=pe("path",{d:`M${oe} ${he} H${ce} C${te-20} ${he} ${ce} ${be} ${te} ${be}`,"marker-end":"url(#route-arrow)",class:"route-line"});h.append(ve);const ne=A(j,X.label);ne.className="route-action",Object.assign(ne.style,{left:`${ce}px`,top:`${he}px`}),L.append(ne),$.push({source:B,target:X.target,nodes:[ve,ne]})}let M=1,I=0,C=0;const U=n("output","100%");U.setAttribute("aria-label","Graph zoom");const F=()=>Math.min(1,b.clientWidth/l,b.clientHeight/p),O=()=>{const j=(B,X)=>X>=0?X/2:Math.max(X,Math.min(0,B));I=j(I,b.clientWidth-l*M),C=j(C,b.clientHeight-p*M),L.style.transform=`translate(${I}px, ${C}px) scale(${M})`,U.textContent=`${Math.round(M*100)}%`},D=(j,B=b.clientWidth/2,X=b.clientHeight/2)=>{const J=Math.max(Math.min(.25,F()||.25),Math.min(2,j));I=B-(B-I)*J/M,C=X-(X-C)*J/M,M=J,O()},fe=_e("−",()=>D(M/1.25));fe.setAttribute("aria-label","Zoom out");const re=_e("+",()=>D(M*1.25));re.setAttribute("aria-label","Zoom in"),g.append(_e("Fit to Screen",()=>D(F())),fe,U,re),b.addEventListener("wheel",j=>{j.preventDefault();const B=b.getBoundingClientRect();D(M*(j.deltaY<0?1.12:1/1.12),j.clientX-B.left,j.clientY-B.top)},{passive:!1}),b.onkeydown=j=>{if(j.target!==b)return;const B={ArrowLeft:[50,0],ArrowRight:[-50,0],ArrowUp:[0,50],ArrowDown:[0,-50]}[j.key];B&&(j.preventDefault(),I+=B[0],C+=B[1],O())};let ee;return b.onpointerdown=j=>{!j.isPrimary||j.button!==0||j.target.closest("button, summary, .route-returns")||(ee={id:j.pointerId,startX:j.clientX,startY:j.clientY,x:I,y:C,moved:!1})},b.onpointermove=j=>{if(!ee||j.pointerId!==ee.id)return;const B=j.clientX-ee.startX,X=j.clientY-ee.startY;!ee.moved&&Math.hypot(B,X)<5||(ee.moved||b.setPointerCapture(ee.id),ee.moved=!0,I=ee.x+B,C=ee.y+X,O())},b.onpointerup=b.onpointercancel=()=>{ee=void 0},b.onpointerleave=()=>{ee!=null&&ee.moved||(ee=void 0)},b.ondragstart=j=>j.preventDefault(),b.addEventListener("focusin",j=>{b.scrollLeft=b.scrollTop=0;const B=j.target.closest(".route-node, .route-action");if(!B)return;const X=B.getBoundingClientRect(),J=b.getBoundingClientRect();I+=X.left<J.left?J.left-X.left:Math.min(0,J.right-X.right),C+=X.top<J.top?J.top-X.top:Math.min(0,J.bottom-X.bottom),O()}),requestAnimationFrame(O),S}async function Ht(t,e){const i=n("section","","container history-view"),a=n("nav","","map-modes");a.setAttribute("aria-label","Visual map views");const o=z("Recorded routes","#/map?mode=routes"),r=z("Visual history","#/map?mode=history"),c=z("Visual diff",Z(new URLSearchParams,{mode:"diff",project:e.get("project"),rev:e.get("rev"),variant:e.get("variant")}));a.append(o,r,c),i.append(n("h1","Visual map"),a),t.replaceChildren(i);const y=e.get("mode"),f=()=>(o.removeAttribute("aria-current"),(y==="diff"?c:r).setAttribute("aria-current","page"),Bt(i,e));if(y!=="routes"&&e.size)return f();o.setAttribute("aria-current","page");const v=n("section","","recorded-routes");i.append(v);const s=async()=>{const d=n("p","Loading recorded routes…");d.setAttribute("role","status"),v.replaceChildren(d);try{const l=await et();if(!i.isConnected)return;const p=zt(l);if(v.replaceChildren(p),l.build){const S=n("p","","recorded-build");S.innerHTML="Recorded build "+me(l.build),v.prepend(S)}}catch(l){if(!i.isConnected)return;l instanceof ut&&l.status===404?y==="routes"?d.textContent=l.message:(v.remove(),await f()):(d.className="notice-box danger",d.textContent=`Could not load recorded routes. ${l instanceof Error?l.message:l}`,v.append(_e("Retry",s)))}};await s()}const ct=document.getElementById("app");async function Ft(){let t=null;try{t=(await Ze()).project}catch(a){console.warn("Could not load session project info:",a)}ct.innerHTML=`
    <header class="app-header">
      <div class="header-left">
        <a href="#/captures" class="brand">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>
          </svg>
          <span>FrameDiff</span>
        </a>
        ${t?`<div class="project-context">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 8 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>
                <span>${H(t.project_id)}</span>
              </div>`:""}
      </div>

      <nav class="nav-links" aria-label="Inspector">
        <a href="#/review" class="nav-link" id="nav-review">Review</a>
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
  `,xt(ct);const e=document.getElementById("copy-link-btn");e.onclick=()=>{navigator.clipboard.writeText(window.location.href),e.textContent="Copied!",setTimeout(()=>{e.innerHTML=`
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
        Copy Link
      `},2e3)};function i(){const a=document.createElement("div");document.getElementById("main-content").replaceChildren(a);const o=window.location.hash||"#/captures",[r,c]=o.slice(1).split("?"),y=new URLSearchParams(c||""),f=r.split("/")[1]||"captures";if(document.querySelectorAll(".nav-link").forEach(v=>{const s=v.id==="nav-"+f;v.classList.toggle("active",s),s?v.setAttribute("aria-current","page"):v.removeAttribute("aria-current")}),r==="/review")Et(a,y);else if(r==="/map")Ht(a,y);else if(r==="/replay")mt(a,y);else if(r.startsWith("/captures/")){const v=decodeURIComponent(r.slice(10));kt(a,v,y)}else r==="/compare"?Lt(a,y):r==="/activity"?Mt(a):St(a)}window.addEventListener("hashchange",i),i()}Ft();
