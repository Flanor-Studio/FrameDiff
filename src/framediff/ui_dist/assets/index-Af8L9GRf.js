(function(){const e=document.createElement("link").relList;if(e&&e.supports&&e.supports("modulepreload"))return;for(const l of document.querySelectorAll('link[rel="modulepreload"]'))a(l);new MutationObserver(l=>{for(const s of l)if(s.type==="childList")for(const p of s.addedNodes)p.tagName==="LINK"&&p.rel==="modulepreload"&&a(p)}).observe(document,{childList:!0,subtree:!0});function i(l){const s={};return l.integrity&&(s.integrity=l.integrity),l.referrerPolicy&&(s.referrerPolicy=l.referrerPolicy),l.crossOrigin==="use-credentials"?s.credentials="include":l.crossOrigin==="anonymous"?s.credentials="omit":s.credentials="same-origin",s}function a(l){if(l.ep)return;l.ep=!0;const s=i(l);fetch(l.href,s)}})();const J=t=>String(t).replace(/[&<>"']/g,e=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[e]);function Xe(t,e=8){return t.replace(/[a-f0-9]{64}(?![a-f0-9])/gi,i=>i.slice(0,e))}function pt(t,e,i=!1){return`<button type="button" class="btn btn-sm copy-control ${i?"copy-icon":""}"
    data-copy="${J(t)}" title="${J(e)}" aria-label="${J(e)}">${i?"⧉":J(e)}</button>`}function me(t,e,i=8){const a=e?"a":"code";return`<span class="identifier" dir="ltr"><${a} title="${J(t)}"${e?` href="${J(e)}"`:""}>${J(Xe(t,i))}</${a}>${pt(t,`Copy ${Xe(t,i)}`,!0)}</span>`}function Ye(t,e){const i=JSON.stringify(e??null,null,2);return`<details class="json-details"><summary dir="auto">${J(t)}</summary>
    ${pt(i,"Copy JSON")}<pre class="code-block" dir="ltr">${J(i)}</pre></details>`}function St(t){const e=document.createElement("span");e.className="copy-status",e.setAttribute("role","status"),t.append(e),t.addEventListener("click",async i=>{const a=i.target.closest("button[data-copy]");if(!a)return;const l=a.textContent;a.disabled=!0;try{await navigator.clipboard.writeText(a.dataset.copy),e.textContent="Copied to clipboard",a.textContent=a.classList.contains("copy-icon")?"✓":"Copied"}catch{e.textContent="Clipboard unavailable",a.textContent=a.classList.contains("copy-icon")?"!":"Copy failed"}finally{window.setTimeout(()=>{a.textContent=l,a.disabled=!1,e.textContent=""},1400)}})}const ut={unreviewed:"Unreviewed",accepted:"Accepted",needs_work:"Rejected",inconclusive:"Inconclusive"};function Ze(t){return`<span class="badge badge-${t==="accepted"?"success":t==="needs_work"?"danger":"neutral"}">${ut[t]}</span>`}let We=null,Fe=null;async function et(){return Fe||(Fe=fetch("/api/v1/session").then(t=>{if(!t.ok)throw new Error(`Failed to bootstrap session: ${t.statusText}`);return t.json()}).then(t=>(We=t.csrf_token,{token:t.csrf_token,project:t.project})),Fe)}class ft extends Error{constructor(e,i){super(e),this.status=i}}async function Se(t,e={}){const i=(e.method||"GET").toUpperCase(),a=new Headers(e.headers||{});["POST","PUT","DELETE","PATCH"].includes(i)&&(We||await et(),We&&a.set("X-CSRF-Token",We),!a.has("Content-Type")&&e.body&&typeof e.body=="string"&&a.set("Content-Type","application/json"));const l=await fetch(t,{...e,headers:a});if(!l.ok){let s=`${l.status} ${l.statusText}`;try{const p=await l.json();p.detail?s=p.detail.message||p.detail:p.error&&(s=p.error)}catch{}throw new ft(s,l.status)}return l.json()}const se={getMediaUrl(t){return`/api/v1/media/${encodeURIComponent(t)}`},async listCaptures(t={}){const e=new URLSearchParams;return t.scenario&&e.set("scenario",t.scenario),t.review_status&&e.set("review_status",t.review_status),t.query&&e.set("query",t.query),t.sort_by&&e.set("sort_by",t.sort_by),t.sort_desc!==void 0&&e.set("sort_desc",String(t.sort_desc)),t.limit!==void 0&&e.set("limit",String(t.limit)),t.offset!==void 0&&e.set("offset",String(t.offset)),Se(`/api/v1/captures?${e.toString()}`)},async getCapture(t){return(await Se(`/api/v1/captures/${encodeURIComponent(t)}`)).data},async deriveFrame(t,e,i=!1){return Se("/api/v1/derivations/frame",{method:"POST",body:JSON.stringify({capture_id:t,at_ms:e,run_async:i})})},async deriveCrop(t,e,i=!1){return Se("/api/v1/derivations/crop",{method:"POST",body:JSON.stringify({frame_ref:t,rect:e,run_async:i})})},async deriveClip(t,e,i,a=!1){return Se("/api/v1/derivations/clip",{method:"POST",body:JSON.stringify({capture_id:t,from_ms:e,to_ms:i,run_async:a})})},async deriveAudio(t,e,i){return Se("/api/v1/derivations/audio",{method:"POST",body:JSON.stringify({capture_id:t,from_ms:e,to_ms:i})})},async deriveCompare(t){return Se("/api/v1/derivations/compare",{method:"POST",body:JSON.stringify(t)})},async getJob(t){return Se(`/api/v1/jobs/${encodeURIComponent(t)}`)},async listOperations(t={}){const e=new URLSearchParams;return t.capture_id&&e.set("capture_id",t.capture_id),t.limit&&e.set("limit",String(t.limit)),t.offset&&e.set("offset",String(t.offset)),Se(`/api/v1/operations?${e.toString()}`)},async listReviews(t={}){const e=new URLSearchParams;return t.target_type&&e.set("target_type",t.target_type),t.target_id&&e.set("target_id",t.target_id),Se(`/api/v1/reviews?${e.toString()}`)},async saveReview(t){return Se("/api/v1/reviews",{method:"POST",body:JSON.stringify(t)})},async inspect(t){const e=new URLSearchParams;return t.capture_id&&e.set("capture_id",t.capture_id),t.object_name&&e.set("object_name",t.object_name),t.scope&&e.set("scope",t.scope),Se(`/api/v1/inspect?${e.toString()}`)}};async function tt(){return(await Se("/api/v1/replay")).data}function _t(t){return Se("/api/v1/replay/capture",{method:"POST",body:JSON.stringify({view:t})})}const oe=t=>t.replaceAll("_"," ");function ee(t,e={}){const i=new URLSearchParams(t);for(const[a,l]of Object.entries(e))l===null||l===""?i.delete(a):i.set(a,l);return"#/map?"+i}function n(t,e="",i=""){const a=document.createElement(t);return e&&(a.textContent=e,a.dir="auto"),i&&(a.className=i),a}function re(t,e,i=""){const a=document.createElementNS("http://www.w3.org/2000/svg",t);for(const[l,s]of Object.entries(e))a.setAttribute(l,String(s));return i&&(a.textContent=i,a.setAttribute("unicode-bidi","plaintext")),a}function H(t,e){const i=n("a",t);return i.href=e,i}function _e(t,e){const i=n("button",t,"btn btn-sm");return i.onclick=e,i}function he(t,e,i,a){const l=n("label",t),s=n("select");s.setAttribute("aria-label",t);for(const[p,y]of e)s.add(new Option(y,p));return s.value=i,s.onchange=()=>a(s.value),l.append(s),l}async function mt(t){const e=await t.json();if(!t.ok){const i=e.detail??e.error??t.statusText;if((i==null?void 0:i.code)==="reference_conflict"){const a=l=>l.length?l.join(", "):"none";throw Error(`Approved evidence changed. Expected ${a(i.expected)}. Current ${a(i.actual)}. Reload before reviewing again.`)}throw(i==null?void 0:i.code)==="branch_head_conflict"?Error(`Branch moved from ${i.expected_revision} to ${i.actual_revision}. Reload before reviewing again.`):(i==null?void 0:i.code)==="assignment_conflict"?Error("The evidence assignment changed. Reload before reviewing again."):Error(typeof i=="string"?i:JSON.stringify(i))}return e}async function pe(t,e){return mt(await fetch("/api/v1/history/"+t,{signal:e}))}async function Ue(t,e){const i=await et();return mt(await fetch("/api/v1/history/"+t,{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":i.token},body:JSON.stringify(e)}))}function Be(t,e,i,a=!1){const l=new URLSearchParams({project:t});return i!==void 0&&l.set("frame",String(i)),a&&l.set("crop","true"),"/api/v1/history/observations/"+encodeURIComponent(e.id)+"/media?"+l}function Ne(t,e,i=(l=>(l=e.frame)==null?void 0:l.identity.ordinal)()??0,a=!1){const s=n("img");return s.alt=e.revision+" · frame "+i,s.src=Be(t,e,i,a),s.loading="lazy",s}function kt(t){let e=[],i=0,a=0;const l=15;let s="",p="",y="created_at",m=!0,h=0;t.innerHTML=`
    <div class="container">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 20px; flex-wrap: wrap; gap: 12px;">
        <div>
          <h1>Library</h1>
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
          <input type="text" id="search-input" aria-label="Search library" placeholder="Screens, events, build, branch, date, resolution…" style="flex: 1 1 240px;" />
          <select id="scenario-filter" aria-label="Scenario" style="flex: 0 1 180px;">
            <option value="">All Scenarios</option>
          </select>
          <select id="review-filter" aria-label="Review status">
            <option value="">All Review Statuses</option>
            ${Object.entries(ut).map(([R,b])=>`<option value="${R}">${b}</option>`).join("")}
          </select>
          <select id="sort-filter" style="flex: 0 1 160px;">
            <option value="created_at:desc">Newest First</option>
            <option value="created_at:asc">Oldest First</option>
            <option value="duration_ms:desc">Longest Duration</option>
          </select>
        </div>
      </div>

      <div id="subject-matches" class="history-tools" aria-live="polite"></div>
      <!-- Captures List Container -->
      <div id="captures-content">
        <div style="text-align: center; padding: 40px; color: var(--text-muted);">Loading captures...</div>
      </div>

      <!-- Pagination -->
      <div id="pagination-controls" style="display: flex; justify-content: space-between; align-items: center; margin-top: 16px;"></div>
    </div>
  `;const o=t.querySelector("#refresh-btn"),f=t.querySelector("#search-input"),c=t.querySelector("#scenario-filter"),d=t.querySelector("#review-filter"),S=t.querySelector("#sort-filter"),w=t.querySelector("#captures-content"),v=t.querySelector("#pagination-controls"),L=t.querySelector("#subject-matches");let k;async function u(R){if(k==null||k.abort(),L.replaceChildren(),!R)return;const b=R.toLowerCase();["changed","unchanged","missing","uncovered"].includes(b)&&L.append(H("Show "+b+" subjects","#/map?mode=history&view=list&status="+b));const E=k=new AbortController;try{const T=await pe("query/find?"+new URLSearchParams({text:R}),E.signal);E.signal.aborted||L.append(...T.map(C=>H(C.label,C.address)))}catch{E.signal.aborted||L.append("Subject search unavailable")}}async function $(){const R=++h;u(s.trim());try{const b=await se.listCaptures({scenario:p||void 0,review_status:d.value||void 0,query:s.trim()||void 0,sort_by:y,sort_desc:m,limit:l,offset:a*l});if(R!==h||!w.isConnected)return;if(e=b.captures,i=b.total,!e.length&&i&&a)return a=Math.ceil(i/l)-1,$();c.replaceChildren(new Option("All Scenarios",""),...b.scenarios.map(E=>{const T=new Option(E,E);return T.dir="auto",T})),c.value=p,_()}catch(b){if(R!==h||!w.isConnected)return;w.innerHTML=`
        <div class="notice-box" style="background: var(--danger-bg); color: var(--danger); border-color: var(--danger);">
          Error loading captures: ${J(b.message)}
        </div>
      `}}function _(){var E,T;if(e.length===0){w.innerHTML=`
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
      `,v.innerHTML="";return}let R=e.map(C=>{const I=C.duration_ms?`${(C.duration_ms/1e3).toFixed(1)}s`:"unknown dur",B=C.resolution?`${C.resolution[0]}×${C.resolution[1]}`:"unknown res",A=C.status==="completed"?'<span class="badge badge-success">Completed</span>':'<span class="badge badge-warning">Incomplete</span>';return`
          <tr>
            <td><div class="capture-row-identity">
              ${C.thumbnail_artifact_id?`<img class="capture-thumb" src="${se.getMediaUrl(C.thumbnail_artifact_id)}" alt="" loading="lazy">`:""}
              <a href="#/captures/${encodeURIComponent(C.capture_id)}" dir="auto">${J(C.scenario||"Unspecified scenario")}</a>
            </div></td>
            <td>${me(C.capture_id,"#/captures/"+encodeURIComponent(C.capture_id))}</td>
            <td class="compact-cell" title="${J(new Date(C.created_at).toLocaleString())}">${Ct(C.created_at)}</td>
            <td class="compact-cell">${B} · ${I}</td>
            <td>${C.build?me(C.build):"unknown"}</td>
            <td>${A}</td>
            <td>${Ze(C.review_status??"unreviewed")}</td>
            <td class="compact-cell">${C.events_count} events · ${C.derived_count} derived</td>
            <td style="text-align: right; white-space: nowrap;">
              <a href="#/captures/${encodeURIComponent(C.capture_id)}" class="btn btn-sm btn-primary">Inspect</a>
              <a href="#/compare?before=${encodeURIComponent(C.capture_id)}" class="btn btn-sm">Compare</a>
            </td>
          </tr>
        `}).join("");w.innerHTML=`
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
            ${R}
          </tbody>
        </table>
      </div>
    `;const b=Math.ceil(i/l)||1;v.innerHTML=`
      <div style="font-size: 12px; color: var(--text-muted);">
        Showing ${a*l+1}–${Math.min((a+1)*l,i)} of ${i} captures
      </div>
      <div style="display: flex; gap: 8px;">
        <button id="prev-page" class="btn btn-sm" ${a===0?"disabled":""}>Previous</button>
        <span style="font-size: 12px; display: flex; align-items: center; color: var(--text-muted);">
          Page ${a+1} of ${b}
        </span>
        <button id="next-page" class="btn btn-sm" ${a+1>=b?"disabled":""}>Next</button>
      </div>
    `,(E=t.querySelector("#prev-page"))==null||E.addEventListener("click",()=>{a>0&&(a--,$())}),(T=t.querySelector("#next-page"))==null||T.addEventListener("click",()=>{(a+1)*l<i&&(a++,$())})}o.addEventListener("click",()=>{$()}),f.addEventListener("input",()=>{s=f.value,a=0,$()}),c.addEventListener("change",()=>{p=c.value,a=0,$()}),d.addEventListener("change",()=>{a=0,$()}),S.addEventListener("change",()=>{const[R,b]=S.value.split(":");y=R,m=b==="desc",a=0,$()}),$();const M=window.setInterval(()=>{w.contains(document.activeElement)||$()},5e3),r=new MutationObserver(()=>{w.isConnected||(clearInterval(M),r.disconnect())});r.observe(document.body,{childList:!0,subtree:!0})}const Ve=new Intl.RelativeTimeFormat(void 0,{numeric:"auto",style:"short"});function Ct(t){const e=new Date(t),i=(e.getTime()-Date.now())/1e3;return Number.isFinite(i)?Math.abs(i)<60?Ve.format(0,"second"):Math.abs(i)<3600?Ve.format(Math.trunc(i/60),"minute"):Math.abs(i)<86400?Ve.format(Math.trunc(i/3600),"hour"):Math.abs(i)<604800?Ve.format(Math.trunc(i/86400),"day"):J(e.toLocaleDateString()):"Unknown"}async function Rt(t,e,i){var R,b;t.innerHTML=`
    <div class="container">
      <div style="text-align: center; padding: 60px; color: var(--text-muted);">
        Loading capture evidence bundle ${J(e)}...
      </div>
    </div>
  `;let a,l=[];try{a=await se.getCapture(e),l=(await se.listReviews({target_type:"capture",target_id:e})).reviews||[]}catch(E){t.innerHTML=`
      <div class="container">
        <div style="margin-bottom: 16px;"><a href="#/captures" class="btn btn-sm">&larr; Back to Captures</a></div>
        <div class="notice-box" style="background: var(--danger-bg); color: var(--danger); border-color: var(--danger);">
          Failed to load capture '${J(e)}': ${J(E.message)}
        </div>
      </div>
    `;return}const s=a.manifest,p=((R=a.video.probe)==null?void 0:R.duration_ms)??0,y=a.frames_index||[],m=!!((b=a.video.probe)!=null&&b.has_audio);let h="evidence",o=null,f=null,c=0,d=null,S=null,w=1,v=1,L=!1;const k=i.get("t");k&&(c=parseInt(k,10)||0);const u=i.get("event");if(u&&a.events){const E=a.events.find(T=>T.event===u);E&&(f=E,c=E.video_seek_ms??c)}const $=i.get("artifact");if($&&a.artifacts){const E=a.artifacts.find(T=>T.id===$);E&&(o=E.id===a.video.artifact_id?null:E,E.timestamp_ms!=null&&(c=E.timestamp_ms))}function _(E){if(c=E,y.length>0){let T,C=1/0;for(const I of y){const B=I.encoded_pts_ms;if(B==null)continue;const A=Math.abs(B-E);A<C&&(C=A,T=I)}d=(T==null?void 0:T.sim_tick)??null,S=(T==null?void 0:T.sim_time_ms)??null}}_(c);function M(){const E=new Set(a.artifacts.map(A=>A.id)),T=new Map;for(const A of a.artifacts){const q=A.source_artifact_id;!q||!E.has(q)||(T.has(q)||T.set(q,[]),T.get(q).push(A))}const C=new Set;function I(A,q){if(C.has(A.id))return"";C.add(A.id);const g=(o==null?void 0:o.id)===A.id||!o&&A.id===a.video.artifact_id,P=["image","diff","contact_sheet"].includes(A.kind)?`<img src="${se.getMediaUrl(A.id)}" loading="lazy" alt="">`:"";return`<div class="evidence-row${g?" evidence-selected":""}" style="--depth: ${Math.min(q,3)}">
        <button class="evidence-select" type="button" data-artifact-id="${J(A.id)}" aria-label="Inspect ${J(A.kind)} ${J(Xe(A.id))}" aria-pressed="${g}">
          ${P}<span><span class="badge badge-${A.kind==="video"?"info":"neutral"}">${J(A.kind.toUpperCase())}</span>
          ${A.timestamp_ms==null?"":`<span class="code-pill">${A.timestamp_ms} ms</span>`}</span>
        </button>
        <div class="evidence-id">${me(A.id)}
          ${A.legacy?'<span class="badge badge-neutral">Legacy evidence</span>':""}
          ${A.width&&A.height?`<span>${A.width}×${A.height}</span>`:""}
          ${A.source_artifact_id&&!E.has(A.source_artifact_id)?`<span>Parent ${me(A.source_artifact_id)}</span>`:""}
          ${A.crop_rect?`<span>Crop [${A.crop_rect.join(",")}]</span>`:""}
        </div>
      </div>${(T.get(A.id)??[]).map(F=>I(F,q+1)).join("")}`}return[...a.artifacts.filter(A=>!A.source_artifact_id||!E.has(A.source_artifact_id)),...a.artifacts].map(A=>I(A,0)).join("")}function r(){var Ae,we;const E=(Ae=o==null?void 0:o.transform_params)==null?void 0:Ae.frame;t.innerHTML=`
      <div class="container">
        <!-- Top Metadata Header -->
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 16px; flex-wrap: wrap; gap: 12px;">
          <div>
            <div class="capture-location">
              <a href="#/captures" class="btn btn-sm" style="color: var(--text-muted);">&larr; Captures</a>
              <h1 dir="auto">${J(s.scenario||"Capture")}</h1>
              ${Ze(((we=l[0])==null?void 0:we.decision)??"unreviewed")}
            </div>
            <div style="color: var(--text-muted); font-size: 12px; display: flex; gap: 12px; flex-wrap: wrap;">
              ${me(e)}
              <span><strong>Build:</strong> ${s.build?me(s.build):"unknown"}</span>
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
                    ${m?`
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
                    <span>${p} ms</span>
                  </div>
                  <div class="timeline-track" id="timeline-track">
                    <div class="timeline-playhead" id="timeline-playhead" style="left: ${p?Math.min(100,Math.max(0,c/p*100)):0}%;"></div>
                    ${a.events.map((x,U)=>{var Ce;if(x.video_seek_ms==null||p<=0)return"";const W=Math.min(100,Math.max(0,x.video_seek_ms/p*100)),K=f===x,te=(Ce=x.event.match(/(?:^|[._-])(view|input|audio|music|sound)(?:$|[._-])/i))==null?void 0:Ce[1].toLowerCase(),de=te==="view"||te==="input"?te:te?"audio":"other",fe=`${x.event} · ${x.video_seek_ms}ms`;return`
                          <button type="button" class="timeline-marker marker-${de} ${K?"active":""}"
                               data-event-index="${U}" style="left: ${W}%;"
                               title="${J(fe)}" aria-label="${J(fe)}" aria-pressed="${K}"></button>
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
                      <button id="open-audio-modal-btn" class="btn btn-sm" ${m?"":"disabled"}>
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
                <button class="tab-btn ${h==="reviews"?"active":""}" data-tab="reviews">Reviews (${l.length})</button>
              </div>

              <!-- TAB: Evidence / Artifacts -->
              <div id="tab-evidence" style="${h==="evidence"?"display:block;":"display:none;"}">
                <div class="evidence-tree">
                  ${M()}
                </div>
              </div>

              <!-- TAB: Gameplay Events -->
              <div id="tab-events" style="${h==="events"?"display:block;":"display:none;"}">
                <div style="margin-bottom: 12px; font-size: 12px; color: var(--text-muted);">
                  Select a mapped event to seek the video. Use the seek controls for events without a video clock.
                </div>
                <div style="display: flex; flex-direction: column; gap: 6px; max-height: 480px; overflow-y: auto;">
                  ${a.events.map((x,U)=>{var fe;const W=f===x,K=x.occurrence??a.events.filter(Ce=>Ce.event===x.event).indexOf(x),te=`${x.event} · ${x.timestamp_ms} ms`,de=Array.isArray((fe=x.data)==null?void 0:fe.controls)?x.data.controls.length:null;return`
                        <div class="card event-row${W?" event-selected":""}">
                          <div class="event-heading">
                            <strong dir="auto">${J(te)}</strong>
                            ${x.video_seek_ms==null?"":`<button type="button" class="btn btn-sm" data-event-list-index="${U}">Seek</button>`}
                          </div>
                          <div class="event-meta">
                            <span>Occurrence ${K} · ${x.video_seek_ms==null?"No video mapping":`Seek ${x.video_seek_ms} ms`}</span>
                            <span>Sim tick ${x.sim_tick??"N/A"}</span>
                          </div>
                          ${x.data&&Object.keys(x.data).length?Ye(de===null?"Event data":`${de} controls`,x.data):""}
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
                  ${a.runtime.objects?Object.entries(a.runtime.objects).map(([x,U])=>Ye(`${x} · ${(U==null?void 0:U.provenance)||"recorded"}`,U)).join(""):'<div style="color: var(--text-muted); font-size: 12px;">No recorded objects in runtime.json</div>'}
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
                  ${l.length===0?'<div style="color: var(--text-muted); font-size: 12px;">No reviews recorded yet for this capture.</div>':l.map(x=>`
                            <div class="card" style="padding: 10px;">
                              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                                ${Ze(x.decision)}
                                <span style="font-size: 11px; color: var(--text-muted);">${new Date(x.updated_at).toLocaleString()}</span>
                              </div>
                              <div style="font-size: 12px; font-weight: 600; margin-bottom: 4px;">By: ${J(x.reviewer)}</div>
                              ${x.observations?`<div style="font-size: 12px; margin-bottom: 4px;"><strong>Obs:</strong> ${J(x.observations)}</div>`:""}
                              ${x.hypotheses?`<div style="font-size: 12px; margin-bottom: 4px;"><strong>Hyp:</strong> ${J(x.hypotheses)}</div>`:""}
                              ${x.limitations?`<div style="font-size: 12px; margin-bottom: 4px; color: var(--text-muted);"><strong>Lim:</strong> ${J(x.limitations)}</div>`:""}

                              ${x.revisions&&x.revisions.length>1?`
                                <details style="margin-top: 6px; font-size: 11px; color: var(--text-muted);">
                                  <summary style="cursor: pointer;">${x.revisions.length} revision(s) in history</summary>
                                  <div style="padding-top: 4px; display: flex; flex-direction: column; gap: 4px;">
                                    ${x.revisions.map((U,W)=>`<div>#${W+1} (${U.decision}) by ${J(U.reviewer)} @ ${new Date(U.timestamp).toLocaleTimeString()}: ${J(U.observations||"no notes")}</div>`).join("")}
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
    `;const T=t.querySelector("#media-viewport-container"),C=t.querySelector("#play-pause-btn"),I=t.querySelector("#time-display"),B=t.querySelector("#playback-rate"),A=t.querySelector("#volume-slider"),q=t.querySelector("#fit-zoom-btn"),g=t.querySelector("#view-video-btn"),P=t.querySelector("#timeline-track"),F=t.querySelector("#timeline-playhead"),O=t.querySelector("#prev-frame-btn"),N=t.querySelector("#extract-frame-btn"),ne=t.querySelector("#next-frame-btn"),G=t.querySelector("#copy-cli-btn"),Q=t.querySelector("#crop-toolbar"),j=t.querySelector("#crop-x"),z=t.querySelector("#crop-y"),X=t.querySelector("#crop-w"),V=t.querySelector("#crop-h"),Y=t.querySelector("#apply-crop-btn"),ce=t.querySelector("#crop-ancestry");let ie=!o||o.kind==="video";B.value=String(w),A&&(A.value=String(v));const ge=t.querySelector("#seek-clock"),be=t.querySelector("#sim-clock");function ue(){ge.textContent=`Seek ${c} ms`,be.textContent=d===null?"Sim clock N/A":`Sim tick ${d}${S===null?"":` · ${S} ms`}`,N.disabled||(N.textContent=`Extract Frame @ ${c}ms`)}function ve(x,U=!1){var K;_(x),U&&o&&(o=null,(K=t.querySelector("#decoded-frame"))==null||K.remove(),t.querySelector("#open-crop-modal-btn").disabled=!0,ie=!0,ae(),D());const W=T.querySelector("video");W&&(W.currentTime=x/1e3),F.style.left=`${p?x/p*100:0}%`,ue()}function ae(){if(C.disabled=!ie||!a.video.available,B.disabled=C.disabled,A&&(A.disabled=C.disabled),ie){Q.style.display="none",g.style.display=o?"inline-flex":"none",T.innerHTML=`
          <video id="main-video" playsinline preload="auto" style="width: 100%; height: 100%; ${L?"object-fit: none;":"object-fit: contain;"}">
            <source src="${se.getMediaUrl((o==null?void 0:o.id)??a.video.artifact_id??`${e}_video`)}" type="video/mp4" />
          </video>
        `;const x=T.querySelector("#main-video");o||(x.currentTime=c/1e3),x.playbackRate=w,x.volume=v,C.textContent="Play",x.addEventListener("timeupdate",()=>{const U=Math.round(x.currentTime*1e3),W=x.duration||p/1e3||1;if(!o&&x.isConnected){_(U);const Ce=Math.min(100,Math.max(0,x.currentTime/W*100));F.style.left=`${Ce}%`}const K=Math.floor(x.currentTime/60),te=Math.floor(x.currentTime%60),de=Math.floor(W/60),fe=Math.floor(W%60);I.textContent=`${K}:${te.toString().padStart(2,"0")} / ${de}:${fe.toString().padStart(2,"0")}`,ue()}),x.addEventListener("play",()=>{C.textContent="Pause"}),x.addEventListener("pause",()=>{C.textContent="Play"}),C.onclick=()=>{x.paused?x.play():x.pause()},B.onchange=()=>{x.playbackRate=w=Number(B.value)},A&&(A.oninput=()=>{x.volume=v=Number(A.value)})}else if(o&&o.kind==="image")g.style.display="inline-flex",Q.style.display="block",o.source_artifact_id?ce.innerHTML="Parent "+me(o.source_artifact_id):ce.textContent="Root Frame",T.innerHTML=`
          <div style="position: relative; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;">
            <img id="active-image" src="${se.getMediaUrl(o.id)}" style="max-width: 100%; max-height: 100%; ${L?"object-fit: none;":"object-fit: contain;"} user-select: none;" />
            <canvas id="crop-canvas" class="crop-overlay-canvas"></canvas>
          </div>
        `,ke();else if(o){Q.style.display="none",g.style.display="inline-flex";const x=se.getMediaUrl(o.id);T.innerHTML=o.kind==="audio"?`<audio controls src="${x}"></audio>`:`<img src="${x}" alt="Derived evidence" style="max-width: 100%; max-height: 100%;">`}}ae(),ue(),q.onclick=()=>{L=!L,ae()},g.onclick=()=>{ie=!0,o=null,r()};function ke(){const x=T.querySelector("#active-image"),U=T.querySelector("#crop-canvas");if(!x||!U)return;const W=U.getContext("2d");if(!W)return;function K(){U.width=U.clientWidth,U.height=U.clientHeight,je()}window.addEventListener("resize",K),x.onload=K,K();let te=!1,de=0,fe=0,Ce=0,ze=0;function He(){const Re=U.width,Me=U.height,xe=x.naturalWidth||1440,qe=x.naturalHeight||900,Le=Math.min(Re/xe,Me/qe),Te=xe*Le,Oe=qe*Le,Pe=(Re-Te)/2,Ee=(Me-Oe)/2;return{nW:xe,nH:qe,scale:Le,offsetX:Pe,offsetY:Ee,rW:Te,rH:Oe}}function je(){W.clearRect(0,0,U.width,U.height);const Re=parseInt(j.value,10)||0,Me=parseInt(z.value,10)||0,xe=parseInt(X.value,10)||0,qe=parseInt(V.value,10)||0,Le=He(),Te=Le.offsetX+Re*Le.scale,Oe=Le.offsetY+Me*Le.scale,Pe=xe*Le.scale,Ee=qe*Le.scale;W.fillStyle="rgba(0, 0, 0, 0.4)",W.fillRect(0,0,U.width,U.height),W.clearRect(Te,Oe,Pe,Ee),W.strokeStyle="#38bdf8",W.lineWidth=2,W.strokeRect(Te,Oe,Pe,Ee)}U.onmousedown=Re=>{const Me=U.getBoundingClientRect();de=Re.clientX-Me.left,fe=Re.clientY-Me.top,te=!0},U.onmousemove=Re=>{if(!te)return;const Me=U.getBoundingClientRect();Ce=Re.clientX-Me.left,ze=Re.clientY-Me.top;const xe=He(),qe=Math.min(de,Ce),Le=Math.min(fe,ze),Te=Math.abs(Ce-de),Oe=Math.abs(ze-fe),Pe=Math.max(0,Math.round((qe-xe.offsetX)/xe.scale)),Ee=Math.max(0,Math.round((Le-xe.offsetY)/xe.scale)),at=Math.min(xe.nW-Pe,Math.round(Te/xe.scale)),st=Math.min(xe.nH-Ee,Math.round(Oe/xe.scale));at>0&&st>0&&(j.value=String(Pe),z.value=String(Ee),X.value=String(at),V.value=String(st),je())},U.onmouseup=()=>{te=!1,je()},[j,z,X,V].forEach(Re=>{Re.oninput=je}),je()}Y.onclick=async()=>{if(!o)return;const x=parseInt(j.value,10),U=parseInt(z.value,10),W=parseInt(X.value,10),K=parseInt(V.value,10);Y.disabled=!0,Y.textContent="Cropping...";try{const te=await se.deriveCrop(o.id,[x,U,W,K]);te.artifact&&(a.artifacts.push(te.artifact),o=te.artifact,r())}catch(te){alert(`Failed to create crop: ${te.message}`)}finally{Y.disabled=!1,Y.textContent="Create Crop"}};function ye(x){h=x,t.querySelectorAll("[data-tab]").forEach(U=>{const W=U.dataset.tab===x;U.classList.toggle("active",W),t.querySelector("#tab-"+U.dataset.tab).style.display=W?"block":"none"})}function D(){t.querySelectorAll("[data-artifact-id]").forEach(x=>{const U=x.dataset.artifactId===((o==null?void 0:o.id)??a.video.artifact_id);x.setAttribute("aria-pressed",String(U)),x.parentElement.classList.toggle("evidence-selected",U)})}function le(x){const U=a.events[x];f=U,U.video_seek_ms!=null&&ve(U.video_seek_ms,!0);for(const W of P.querySelectorAll(".timeline-marker")){const K=Number(W.dataset.eventIndex)===x;W.classList.toggle("active",K),W.setAttribute("aria-pressed",String(K))}for(const[W,K]of[...t.querySelectorAll(".event-row")].entries())K.classList.toggle("event-selected",W===x);ye("events")}P.onclick=x=>{const U=x.target.closest("[data-event-index]");if(U){le(Number(U.dataset.eventIndex));return}const W=P.getBoundingClientRect(),K=Math.max(0,Math.min(1,(x.clientX-W.left)/W.width));ve(Math.round(K*p),!0)},O.onclick=()=>ve(Math.max(0,c-50),!0),ne.onclick=()=>ve(Math.min(p,c+50),!0),N.onclick=async()=>{N.disabled=!0,N.textContent="Extracting...";try{const x=await se.deriveFrame(e,c);x.artifact&&(a.artifacts.some(U=>U.id===x.artifact.id)||a.artifacts.push(x.artifact),o=x.artifact,ie=!1,r())}catch(x){alert(`Failed to extract frame: ${x.message}`)}finally{N.disabled=!1,ue()}},G.onclick=()=>{const x=`framediff frame ${e} --at-ms ${c}`;navigator.clipboard.writeText(x),G.textContent="Copied!",setTimeout(()=>{G.textContent="Copy CLI Cmd"},2e3)},t.querySelectorAll("[data-tab]").forEach(x=>{x.onclick=()=>ye(x.dataset.tab)}),t.querySelectorAll("[data-artifact-id]").forEach(x=>{x.onclick=()=>{var W;const U=a.artifacts.find(K=>K.id===x.dataset.artifactId);U&&(o=U.id===a.video.artifact_id?null:U,U.timestamp_ms!=null&&_(U.timestamp_ms),r(),(W=[...t.querySelectorAll("[data-artifact-id]")].find(K=>K.dataset.artifactId===U.id))==null||W.focus({preventScroll:!0}))}}),t.querySelectorAll("[data-event-list-index]").forEach(x=>{x.onclick=()=>le(Number(x.dataset.eventListIndex))});const Z=t.querySelector("#save-review-btn");Z&&(Z.onclick=async()=>{const x=t.querySelector("#review-author").value||"reviewer",U=t.querySelector("#review-decision").value,W=t.querySelector("#review-obs").value,K=t.querySelector("#review-hyp").value,te=t.querySelector("#review-lim").value;Z.disabled=!0,Z.textContent="Saving...";try{(await se.saveReview({target_type:"capture",target_id:e,reviewer:x,decision:U,observations:W,hypotheses:K,limitations:te})).ok&&(l=(await se.listReviews({target_type:"capture",target_id:e})).reviews||[],h="reviews",r())}catch(de){alert(`Failed to save review: ${de.message}`)}finally{Z.disabled=!1,Z.textContent="Save Review Record"}})}r()}function nt(t,e){if(!e.length)return;const i=n("div","","media-viewport-tools"),a=e.map(y=>{const m=n("div","","media-viewport-scroll");return y.before(m),m.append(y),m.tabIndex=0,m.setAttribute("aria-label",y.alt||"Comparison image"),m}),l=y=>{t.classList.toggle("media-native",y),s.setAttribute("aria-pressed",String(!y)),p.setAttribute("aria-pressed",String(y));for(const m of a)m.scrollTo(0,0)},s=_e("Fit",()=>l(!1)),p=_e("1:1",()=>l(!0));p.title="Show one source pixel per CSS pixel",i.append(s,p),t.before(i),l(!1);for(const y of a)y.onscroll=()=>{for(const m of a){if(m===y)continue;const h=Math.min(y.scrollLeft,m.scrollWidth-m.clientWidth),o=Math.min(y.scrollTop,m.scrollHeight-m.clientHeight);(m.scrollLeft!==h||m.scrollTop!==o)&&m.scrollTo(h,o)}}}function Lt(t,e,i,a,l,s){var w;const p=se.getMediaUrl,y=[{key:"swipe",label:"Swipe",enabled:!!(e&&i)},{key:"still",label:"Side-by-Side",enabled:!!a},{key:"diff",label:"Pixel Diff",enabled:!!l},{key:"video",label:"Synced Video",enabled:!!s}],m=(w=y.find(v=>v.enabled))==null?void 0:w.key;t.innerHTML=`
    <div class="tabs-header compare-tabs" role="tablist" aria-label="Comparison mode">
      ${y.map(({key:v,label:L,enabled:k})=>`<button type="button" class="tab-btn" role="tab"
        id="cmp-tab-${v}" aria-controls="cmp-panel-${v}" aria-selected="false" tabindex="-1"
        data-mode="${v}" ${k?"":"disabled"}>${L}</button>`).join("")}
    </div>
    ${m?"":'<p class="notice-box">No comparison media available.</p>'}
    <section id="cmp-panel-swipe" role="tabpanel" aria-labelledby="cmp-tab-swipe" hidden>
      <div class="compare-stage">
        <div class="swipe-images">
          ${e&&i?`<img src="${p(e)}" alt="Baseline frame">
          <img src="${p(i)}" alt="Target frame" class="swipe-after">
          <div class="swipe-line" aria-hidden="true"></div>
          <input class="swipe-handle" aria-label="Baseline and target split" type="range" min="0" max="100" value="50">`:""}
        </div>
      </div>
      <div class="compare-controls"><span>Before</span>
        <label>Target opacity <input id="target-opacity" type="range" min="0" max="100" value="100"></label>
        <span>After</span></div>
    </section>
    <section id="cmp-panel-still" role="tabpanel" aria-labelledby="cmp-tab-still" hidden>
      <div class="compare-stage">${a?`<img src="${p(a.id)}" alt="Aligned baseline and target frames side by side">`:""}</div>
      ${a?`<div class="compare-controls"><a href="${p(a.id)}" target="_blank" rel="noopener">Full size</a></div>`:""}
    </section>
    <section id="cmp-panel-diff" role="tabpanel" aria-labelledby="cmp-tab-diff" hidden>
      <div class="compare-stage">
        <canvas role="img" aria-label="Pixel differences over the baseline frame"></canvas>
      </div>
      <div class="compare-controls">
        <output aria-live="polite"></output>
        <label>Threshold <input id="cmp-threshold" type="range" min="0" max="255" value="0"> <span>0</span></label>
        <label>Opacity <input id="cmp-opacity" type="range" min="0" max="100" value="100"></label>
        ${l?`<a href="${p(l.id)}" target="_blank" rel="noopener">Raw diff</a>`:""}
      </div>
    </section>
    <section id="cmp-panel-video" role="tabpanel" aria-labelledby="cmp-tab-video" hidden>
      <div class="compare-stage">${s?`<video controls playsinline preload="none" src="${p(s.id)}"></video>`:"No synchronized clip available"}</div>
    </section>
  `;const h=t.querySelector("#cmp-panel-still .compare-stage");h&&nt(h,[...h.querySelectorAll("img")]);const o=[...t.querySelectorAll("[data-mode]")].filter(v=>!v.disabled);let f=!1;function c(v){var L;for(const k of o){const u=k.dataset.mode===v;k.classList.toggle("active",u),k.setAttribute("aria-selected",String(u)),k.tabIndex=u?0:-1,t.querySelector("#cmp-panel-"+k.dataset.mode).hidden=!u}v!=="video"&&((L=t.querySelector("video"))==null||L.pause()),v==="diff"&&l&&!f&&(f=!0,At(t,p(l.id),e?p(e):""))}for(const[v,L]of o.entries())L.onclick=()=>c(L.dataset.mode),L.onkeydown=k=>{const u={ArrowLeft:(v+o.length-1)%o.length,ArrowRight:(v+1)%o.length,Home:0,End:o.length-1}[k.key];u!==void 0&&(k.preventDefault(),c(o[u].dataset.mode),o[u].focus())};m&&c(m);const d=t.querySelector(".swipe-handle"),S=t.querySelector("#target-opacity");S.oninput=()=>{d&&(d.value="0",d.parentElement.style.setProperty("--split","0%"),t.querySelector(".swipe-after").style.opacity=String(S.valueAsNumber/100))},d==null||d.addEventListener("input",()=>d.parentElement.style.setProperty("--split",d.value+"%"))}async function At(t,e,i){const a=t.querySelector("canvas"),l=t.querySelector("output"),s=t.querySelector("#cmp-threshold"),p=t.querySelector("#cmp-opacity"),y=async m=>{const h=new Image;return h.src=m,await h.decode(),h};l.textContent="Loading pixel differences…";try{let m=function(){let k=0;for(let u=0;u<S.length;u++){const $=S[u]>s.valueAsNumber;L.data[u*4]=255,L.data[u*4+1]=64,L.data[u*4+3]=$?255:0,$&&k++}v.putImageData(L,0,0),s.nextElementSibling.textContent=s.value,l.textContent=`${(k/S.length*100).toFixed(2)}% pixels changed · ${k.toLocaleString()} / ${S.length.toLocaleString()}`,h()},h=function(){c.clearRect(0,0,a.width,a.height),f&&c.drawImage(f,0,0),c.globalAlpha=p.valueAsNumber/100,c.drawImage(w,0,0),c.globalAlpha=1};const[o,f]=await Promise.all([y(e),i?y(i):null]);a.width=o.naturalWidth,a.height=o.naturalHeight;const c=a.getContext("2d");c.drawImage(o,0,0);const{data:d}=c.getImageData(0,0,a.width,a.height),S=new Uint8Array(a.width*a.height);for(let k=0;k<S.length;k++)S[k]=Math.max(d[k*4],d[k*4+1],d[k*4+2]);const w=document.createElement("canvas");w.width=a.width,w.height=a.height;const v=w.getContext("2d"),L=v.createImageData(a.width,a.height);s.oninput=m,p.oninput=h,m()}catch{l.textContent="Pixel metrics unavailable. Open the raw diff to inspect the artifact."}}async function Mt(t,e){var $,_,M;t.innerHTML=`
    <div class="container">
      <div style="text-align: center; padding: 60px; color: var(--text-muted);">
        Loading comparison tool...
      </div>
    </div>
  `;let i=[];try{i=(await se.listCaptures({limit:100})).captures}catch(r){t.innerHTML=`<div class="container"><div class="notice-box danger">Failed to list captures: ${J(r.message)}</div></div>`;return}let a=e.get("before")||(($=i[0])==null?void 0:$.capture_id)||"",l=e.get("after")||((_=i[1])==null?void 0:_.capture_id)||((M=i[0])==null?void 0:M.capture_id)||"",s=e.has("event")?"event":"manual",p=e.get("event")||"fountain_observed",y=0,m,h=0,o,f=36,c=!1,d=[],S=null,w=[];async function v(){if(!a||!l)return;const r=`${a}:${l}`;try{w=(await se.listReviews({target_type:"comparison",target_id:r})).reviews||[]}catch{}}async function L(){if(!(!a||!l)){c=!0,S=null,u();try{const r={before_capture_id:a,after_capture_id:l,generate_clip:!0,generate_diff:!0};s==="event"?(r.event_name=p,r.before_occurrence=y,r.after_occurrence=m??y):s==="sim_tick"?r.sim_tick=f:(r.before_ms=h,r.after_ms=o??h);const R=await se.deriveCompare(r);d=R.artifacts||[],S=R.metadata||null,await v()}catch(r){alert(`Comparison error: ${r.message}`)}finally{c=!1,u()}}}function k(){return w.length?`<div class="compare-review-history">
      <h3>Previous Comparison Reviews</h3>
      ${w.map(r=>`<div class="card">
        <div class="compare-review-meta">
          <span class="badge badge-${r.decision==="accepted"?"success":r.decision==="needs_work"?"danger":"neutral"}">
            ${J(r.decision.toUpperCase())}
          </span>
          <time>${new Date(r.updated_at).toLocaleString()}</time>
        </div>
        <div dir="auto">${J(r.reviewer)}</div>
        ${r.observations?`<div dir="auto">${J(r.observations)}</div>`:""}
        ${r.hypotheses?`<div dir="auto">${J(r.hypotheses)}</div>`:""}
        ${r.limitations?`<div dir="auto">${J(r.limitations)}</div>`:""}
      </div>`).join("")}
    </div>`:""}function u(){var F,O;const r=i.find(N=>N.capture_id===a),R=i.find(N=>N.capture_id===l),b=[];r&&R&&(r.scenario!==R.scenario&&b.push({severity:"warning",msg:`Scenario mismatch: '${r.scenario}' vs '${R.scenario}'`}),r.build!==R.build&&b.push({severity:"info",msg:`Different builds: ${r.build?me(r.build,void 0,7):"unknown"} vs ${R.build?me(R.build,void 0,7):"unknown"}`,markup:!0}),r.resolution&&R.resolution&&(r.resolution[0]!==R.resolution[0]||r.resolution[1]!==R.resolution[1])&&b.push({severity:"warning",msg:`Resolution mismatch: ${r.resolution.join("x")} vs ${R.resolution.join("x")}`}),r.seed!==R.seed&&b.push({severity:"info",msg:`Different RNG seed: ${r.seed} vs ${R.seed}`}));const E=d.find(N=>N.id.includes("cmp_sbs")),T=d.find(N=>N.id.includes("cmp_diff")||N.kind==="diff"),C=d.find(N=>N.kind==="video"&&N.id.includes("cmp_clip"));t.innerHTML=`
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
              <select id="before-select" ${c?"disabled":""} style="width: 100%;">
                ${i.map(N=>`<option dir="auto" value="${J(N.capture_id)}" ${N.capture_id===a?"selected":""}>
                        ${J(N.scenario||"default")} · ${J(N.capture_id)}
                      </option>`).join("")}
              </select>
            </div>
            <div style="flex: 1 1 240px;">
              <label for="after-select" style="font-size: 12px; font-weight: 600; display: block; margin-bottom: 4px;">After (Target) Capture</label>
              <select id="after-select" ${c?"disabled":""} style="width: 100%;">
                ${i.map(N=>`<option dir="auto" value="${J(N.capture_id)}" ${N.capture_id===l?"selected":""}>
                        ${J(N.scenario||"default")} · ${J(N.capture_id)}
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
                <input type="text" id="event-name-input" value="${J(p)}" style="width: 180px;" placeholder="e.g. fountain_observed" />
              </label>
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Before occurrence</span>
                <input type="number" id="event-occ-input" value="${y}" min="0" style="width: 70px;" />
              </label>
              <label style="font-size: 12px;">After occurrence
                <input type="number" id="after-occ-input" value="${m??""}" min="0" placeholder="Same as before" />
              </label>
            `:s==="sim_tick"?`
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Simulation Tick:</span>
                <input type="number" id="sim-tick-input" value="${f}" min="0" style="width: 90px;" />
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
          ${b.length>0?`
            <div style="display: flex; flex-direction: column; gap: 6px;">
              ${b.map(N=>`
                <div class="notice-box ${N.severity}" style="margin-bottom: 0; padding: 6px 12px; font-size: 12px;">
                  <span>&bull;</span>
                  <span>${N.markup?N.msg:J(N.msg)}</span>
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
              <a href="#/captures/${encodeURIComponent(a)}">Baseline · ${J(((F=r==null?void 0:r.build)==null?void 0:F.slice(0,8))??(r==null?void 0:r.scenario)??a)}</a>
              <a href="#/captures/${encodeURIComponent(l)}">Candidate · ${J(((O=R==null?void 0:R.build)==null?void 0:O.slice(0,8))??(R==null?void 0:R.scenario)??l)}</a>
              <div><strong>Alignment Basis:</strong> <code>${J(S.alignment_basis)}</code></div>
              <div><strong>Before decoded frame</strong> <code>${J(S.before_timestamp_ms)}ms</code></div>
              <div><strong>After decoded frame</strong> <code>${J(S.after_timestamp_ms)}ms</code></div>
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
                <div id="cmp-previous-reviews">${k()}</div>
              </details>
            </div>
          </div>
        `:`
          <div class="card" style="text-align: center; padding: 48px 20px; color: var(--text-muted);">
            ${c?"Generating aligned media…":'Select captures and click "Generate Aligned Comparison" to begin.'}
          </div>
        `}
      </div>
    `;const I=t.querySelector("#compare-media");I&&S&&Lt(I,S.before_frame_artifact_id,S.after_frame_artifact_id,E,T,C);const B=t.querySelector("#before-select"),A=t.querySelector("#after-select"),q=t.querySelector("#align-mode-select"),g=t.querySelector("#run-compare-btn");B.onchange=()=>{a=B.value,S=null,u()},A.onchange=()=>{l=A.value,S=null,u()},q.onchange=()=>{s=q.value,u()},g.onclick=()=>{if(s==="event"){p=t.querySelector("#event-name-input").value,y=parseInt(t.querySelector("#event-occ-input").value,10)||0;const N=t.querySelector("#after-occ-input").value;m=N===""?void 0:Number(N)}else if(s==="sim_tick")f=parseInt(t.querySelector("#sim-tick-input").value,10)||0;else{h=parseInt(t.querySelector("#manual-ms-input").value,10)||0;const N=t.querySelector("#after-ms-input").value;o=N===""?void 0:Number(N)}L()};const P=t.querySelector("#save-cmp-review-btn");P&&(P.onclick=async()=>{const N=t.querySelector("#cmp-reviewer").value||"reviewer",ne=t.querySelector("#cmp-decision").value,G=t.querySelector("#cmp-obs").value,Q=t.querySelector("#cmp-hyp").value,j=t.querySelector("#cmp-lim").value,z=t.querySelector("#cmp-review-status"),X=t.querySelector("#cmp-previous-reviews"),V=`${S.before_capture_id??a}:${S.after_capture_id??l}`;z.textContent="",P.disabled=!0,P.textContent="Saving...";try{const{review:Y}=await se.saveReview({target_type:"comparison",target_id:V,reviewer:N,decision:ne,observations:G,hypotheses:Q,limitations:j});X.isConnected&&(w=[Y,...w.filter(ce=>ce.id!==Y.id)],X.innerHTML=k(),z.textContent="Review saved.")}catch(Y){z.textContent=`Failed saving review: ${Y.message}`}finally{P.textContent="Save Comparison Review",P.disabled=!1}})}u()}let Je=!1;async function vt(t,e){const i=window.location.hash,a=n("section","","replay-page");t.replaceChildren(a),a.append(n("h1","Game replay"));const l=n("p","Loading replay…");l.setAttribute("role","status"),a.append(l);try{const s=await tt();if(!a.isConnected)return;if(l.textContent="",s.build){const g=n("p","","recorded-build");g.innerHTML="Recorded build "+me(s.build),l.before(g)}const p=e.get("view")||s.start,y=Object.prototype.hasOwnProperty.call(s.views,p)?s.views[p]:void 0,m=n("div","","replay-layout"),h=n("aside","","replay-directory"),o=n("input");o.type="search",o.placeholder="Find a view",o.setAttribute("aria-label","Find a view");const f=n("ul"),c=Object.values(s.views).map(g=>{const P=n("li"),F=H(g.label,g.link);return g.key===p&&F.setAttribute("aria-current","page"),P.append(F),{row:P,text:`${g.label} ${g.key} ${g.screen} ${g.phase||""}`.toLowerCase()}});f.append(...c.map(({row:g})=>g)),o.oninput=()=>{const g=o.value.trim().toLowerCase();for(const{row:P,text:F}of c)P.hidden=!F.includes(g)},h.onkeydown=g=>{if(g.key!=="ArrowUp"&&g.key!=="ArrowDown")return;const P=g.target;if(P!==o&&!f.contains(P))return;const F=[...f.querySelectorAll("li:not([hidden]) a")];if(!F.length)return;g.preventDefault();const O=F.indexOf(P),N=g.key==="ArrowDown"?0:F.length-1,ne=O===-1?N:Math.max(0,Math.min(F.length-1,O+(g.key==="ArrowDown"?1:-1)));F[ne].focus()};const d=n("details");d.append(n("summary","Full recordings"));for(const g of s.journeys)d.append(H(g.key.replaceAll("-"," "),g.link));h.append(o,f,d);const S=n("div","","replay-player");if(m.append(h,S),a.append(m),!y){l.textContent="Choose a recorded view from the list.";return}const w=n("nav","","replay-breadcrumb");w.setAttribute("aria-label","Replay path");const v=[s.start],L=new Map([[s.start,null]]);for(const g of v){if(g===p)break;for(const P of s.views[g].actions)L.has(P.target)||(L.set(P.target,g),v.push(P.target))}const k=[p];for(let g=L.get(p);g;g=L.get(g))k.unshift(g);for(const g of k)if(g===p){const P=n("span",y.label);P.setAttribute("aria-current","page"),w.append(P)}else{const P=n("span","›");P.setAttribute("aria-hidden","true"),w.append(H(s.views[g].label,s.views[g].link),P)}const u=n("div","","replay-stage");u.classList.toggle("show-hotspots",Je);const[$,_]=y.size;u.style.aspectRatio=`${$} / ${_}`;const M=n("img");M.src=se.getMediaUrl(y.poster),M.alt=y.label,u.append(M);const r=n("div","","replay-controls"),R=n("div","","replay-controls"),b=n("span");b.setAttribute("role","status");const E=_e("Recapture this view",async()=>{E.disabled=!0,b.textContent="Recording view…";try{const{job_id:g}=await _t(y.key);for(;a.isConnected;){const{job:P}=await se.getJob(g);if(P.status==="failed")throw new Error(P.error);if(P.status==="succeeded"){b.replaceChildren(H("Open fresh capture",P.result.capture_link));break}await new Promise(F=>setTimeout(F,1e3))}}catch(g){b.textContent=String(g instanceof Error?g.message:g)}finally{E.disabled=!1}});R.append(H("Open source capture",y.capture_link),E,b);const T=n("div","","replay-stage-header"),C=n("label","","hotspot-toggle"),I=n("input");I.type="checkbox",I.checked=Je,I.onchange=()=>{Je=I.checked,u.classList.toggle("show-hotspots",Je)},C.append(I,"Show Hotspots"),T.append(w),y.actions.some(g=>g.rect)&&T.append(C),S.append(T,u,r,R);let B;const A=g=>{if(B)return;const P=s.views[g.target];l.textContent=`Loading ${g.label}…`;const F=n("video");B=F,F.src=se.getMediaUrl(g.clip),F.playsInline=!0,F.controls=!0;const O=()=>{!a.isConnected||window.location.hash!==i||(i===P.link?vt(t,new URLSearchParams({view:P.key})):window.location.hash=P.link)};F.onended=O,F.onplaying=()=>{l.textContent=`Playing ${g.label}…`};const N=H(`Continue to ${P.label}`,P.link);N.className="btn btn-sm",N.onclick=G=>{i!==P.link||G.metaKey||G.ctrlKey||G.shiftKey||G.altKey||(G.preventDefault(),O())};const ne=()=>{l.textContent="Playback failed. You can still open the recorded destination."};F.onerror=ne,C.hidden=!0,u.replaceChildren(F),r.replaceChildren(N),F.focus({preventScroll:!0}),F.play().catch(G=>{G.name==="NotAllowedError"&&!F.error?l.textContent=`Press Play to watch ${g.label}.`:ne()})};for(const g of y.actions){const P=s.views[g.target],F=()=>A(g),O=_e(g.label,F);if(O.title=`Open ${P.label}`,r.append(O),!g.rect)continue;const[N,ne,G,Q]=g.rect,j=_e("",F);j.className="replay-hotspot",j.dir="auto",j.setAttribute("aria-label",g.label),j.title=g.label,Object.assign(j.style,{left:`${N/$*100}%`,top:`${ne/_*100}%`,width:`${G/$*100}%`,height:`${Q/_*100}%`}),u.append(j)}const q=e.get("input");if(q!==null){const g=y.actions.find(P=>P.input===q);g?A(g):l.textContent="This action is no longer recorded for this view."}}catch(s){l.textContent=String(s instanceof Error?s.message:s)}}function jt(t){let e=[],i=null,a="",l="";t.innerHTML=`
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
  `;const s=t.querySelector("#refresh-ops-btn"),p=t.querySelector("#caller-filter"),y=t.querySelector("#status-filter"),m=t.querySelector("#ops-content");async function h(){try{e=(await se.listOperations({limit:100})).operations||[],o()}catch(f){m.innerHTML=`<div class="notice-box danger">Failed loading operations: ${J(f.message)}</div>`}}function o(){const f=e.filter(d=>!(a&&d.caller!==a||l&&d.status!==l));if(f.length===0){m.innerHTML=`
        <div class="card" style="text-align: center; padding: 40px 20px; color: var(--text-muted);">
          No operations recorded matching filters.
        </div>
      `;return}const c=f.map(d=>{const S=i===d.id;let w=`<span class="badge badge-neutral">${d.status}</span>`;d.status==="succeeded"?w='<span class="badge badge-success">SUCCEEDED</span>':d.status==="failed"?w='<span class="badge badge-danger">FAILED</span>':d.status==="running"?w='<span class="badge badge-warning">RUNNING</span>':d.status==="interrupted"&&(w='<span class="badge badge-danger">INTERRUPTED</span>');const v=d.caller==="cli"?'<span class="badge badge-neutral" style="font-weight: 600;">CLI</span>':'<span class="badge badge-info" style="font-weight: 600;">UI</span>',L=d.duration_ms!==null&&d.duration_ms!==void 0?`${d.duration_ms}ms`:"-";return`
          <tr data-op-row-id="${J(d.id)}">
            <td>${me(d.id)}</td>
            <td dir="auto">
              <button type="button" class="btn btn-sm" data-expand-op aria-expanded="${S}">${J(d.name)}</button>
              <span class="activity-summary" dir="auto" title="${J(ot(d))}">${J(ot(d))}</span>
            </td>
            <td>${v}</td>
            <td>
              ${d.capture_id?me(d.capture_id,"#/captures/"+encodeURIComponent(d.capture_id)):'<span style="color: var(--text-muted);">-</span>'}
            </td>
            <td>${w}</td>
            <td style="font-size: 11px; color: var(--text-muted);">${J(d.stage||"-")}</td>
            <td style="font-family: var(--font-mono); font-size: 11px;">${L}</td>
            <td style="font-size: 11px; color: var(--text-muted); white-space: nowrap;">
              ${new Date(d.started_at).toLocaleTimeString()}
            </td>
          </tr>
          ${S?`
            <tr style="background-color: var(--bg-surface-alt);">
              <td colspan="8" style="padding: 14px;">
                <div style="display: flex; flex-direction: column; gap: 8px;">
                  <div class="activity-payloads">
                    ${Ye("Input parameters",d.inputs)}
                    ${Ye("Output results",d.outputs)}
                  </div>
                  ${d.error?`
                    <div class="notice-box danger" style="margin-bottom: 0;">
                      <strong>Error:</strong> ${J(d.error)}
                    </div>
                  `:""}
                  ${d.artifact_ids&&d.artifact_ids.length>0?`
                    <div style="font-size: 12px;">
                      <strong>Generated Artifacts:</strong>
                      <div class="activity-artifacts">${d.artifact_ids.map(k=>me(k,se.getMediaUrl(k))).join("")}</div>
                    </div>
                  `:""}
                </div>
              </td>
            </tr>
          `:""}
        `}).join("");m.innerHTML=`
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
    `,m.querySelectorAll("[data-op-row-id]").forEach(d=>{d.addEventListener("click",S=>{var L,k;const w=S.target.closest("button, a");if(w&&!w.hasAttribute("data-expand-op"))return;const v=d.dataset.opRowId;i=i===v?null:v,o(),w&&((k=(L=[...m.querySelectorAll("[data-op-row-id]")].find(u=>u.dataset.opRowId===v))==null?void 0:L.querySelector("[data-expand-op]"))==null||k.focus())})})}s.onclick=()=>h(),p.onchange=()=>{a=p.value,o()},y.onchange=()=>{l=y.value,o()},h()}function ot(t){const e=t.inputs;if(t.name==="compare_captures"){const i=e.before_ms??e.at_ms??0,a=e.after_ms??e.at_ms??i,l=e.event_occurrence??0,s=e.event_name?`${e.event_name} · occurrence ${e.before_occurrence??l} vs ${e.after_occurrence??l}`:e.sim_tick!=null?`Tick ${e.sim_tick}`:`${i}ms vs ${a}ms`,p=[e.generate_clip&&"clip",e.generate_diff&&"diff"].filter(Boolean).join(" + ");return[s,p].filter(Boolean).join(" · ")}return e.at_ms!=null?`${e.at_ms}ms`:e.from_ms!=null&&e.to_ms!=null?`${e.from_ms}–${e.to_ms}ms`:Object.entries(e).filter(([i,a])=>i!=="capture_id"&&(typeof a=="string"||typeof a=="number")).slice(0,2).map(([i,a])=>`${i.replaceAll("_"," ")} ${typeof a=="string"?Xe(a):a}`).join(" · ")}function ht(t,e){return ee(t,{rev:e.revision,obs:e.id,variant:e.variant_key,compare:null,frame:null,pair:null,crop:null,decision:null})}function Ge(t,e,i,a,l){var h;const s=n("figure"),p=((h=i.frame)==null?void 0:h.actual_ms)??i.at_ms;if(i.end_ms!==void 0){const o=n("video");o.controls=!0,o.preload="metadata";const f=(p??0)/1e3,c=i.end_ms/1e3;o.src=Be(t.id,i)+`#t=${f},${c}`,o.ontimeupdate=()=>{o.currentTime>=c&&o.pause()},o.onplay=()=>{(o.currentTime<f||o.currentTime>=c-.01)&&(o.currentTime=f)},s.append(o)}else s.append(Ne(t.id,i,void 0,l));const y=p===void 0?"":` · ${p.toFixed(1)}${i.end_ms===void 0?"":"–"+i.end_ms} ms`,m=n("figcaption",`${a} · ${i.revision}${y} · `);return m.append(H("Open original",ht(e,i))),s.append(m),s}function Ie(t,e="",i,a){const l=n("input");l.type="number",l.step="any",l.min=i,a!==void 0&&(l.max=a),l.value=e,l.setAttribute("aria-label",t);const s=n("label",t);return s.append(l),{field:l,label:s}}function Ke(t,e=""){const i=n("input");i.value=e,i.setAttribute("aria-label",t);const a=n("label",t);return a.append(i),{field:i,label:a}}function gt(t,e,i,a){const l=n("form","","history-tools"),s=n("select");s.setAttribute("aria-label","Motion alignment"),s.add(new Option("Common input or event","event")),s.add(new Option("Manual anchors","manual"));const p=Ke("Input or event",i.event===a.event?i.event:""),y=Ie("Event occurrence (zero-based)","0","0");y.field.step="1";const m=Ie("Baseline anchor (ms)","","0"),h=Ie("Candidate anchor (ms)","","0"),o=Ke("Manual anchor label"),f=Ie("Maximum sample gap (ms)","","0"),c=()=>{const L=s.value==="manual";for(const k of[m,h,o])k.label.hidden=!L,k.field.required=L;for(const k of[p,y])k.label.hidden=L,k.field.required=!L};c(),s.onchange=c;const d=n("button","Align motion","btn btn-sm"),S=n("input");S.type="checkbox";const w=n("label","Plot center of visual changes ");w.append(S),l.append(s,p.label,y.label,m.label,h.label,o.label,f.label,w,d);const v=n("div");l.onsubmit=async L=>{var u,$,_;L.preventDefault();const k=new URLSearchParams({project:e.id,before:i.id,after:a.id});s.value==="manual"?(k.set("before_anchor_ms",m.field.value),k.set("after_anchor_ms",h.field.value),k.set("manual_label",o.field.value.trim())):(k.set("event",p.field.value.trim()),k.set("occurrence",y.field.value)),S.checked&&k.set("trajectory","true"),f.field.value&&k.set("max_gap_ms",f.field.value),d.disabled=!0,v.replaceChildren(n("p","Aligning original timelines…"));try{const M=await pe("motion?"+k),r=g=>g==null?"Unknown":`${Number(g.toFixed(3))} ms`,R=M.alignment_method?` · ${oe(M.alignment_method)}`:"";v.replaceChildren(n("p",`${oe(M.status)}${R}${M.manual_label?" · "+M.manual_label:""}`)),M.reason&&v.append(n("p",M.reason)),M.onset_delta_ms!=null&&v.append(n("p",`Candidate onset shift ${r(M.onset_delta_ms)}`));const b=n("table","","history-motion-table"),E=n("tr");for(const g of["Measure","Baseline","Candidate"])E.append(n("th",g));const T=n("thead");T.append(E);const C=n("tbody"),I=[M.before,M.after],B=[...t.querySelectorAll("video")];if(M.before&&M.after&&B.length===2){const g=[M.before.anchor_ms,M.after.anchor_ms],P=[i,a].map((N,ne)=>{var G;return(((G=N.frame)==null?void 0:G.actual_ms)??N.at_ms??0)-g[ne]}),F=Math.max(...P),O=Math.min(i.end_ms-g[0],a.end_ms-g[1]);if(O>F){const N=n("button","Play aligned intervals","btn btn-sm");N.onclick=async()=>{const ne=()=>B.forEach(G=>G.pause());B.forEach((G,Q)=>{G.currentTime=(F+g[Q])/1e3,G.addEventListener("pause",ne,{once:!0})});try{await Promise.all(B.map(Q=>Q.play()));const G=()=>{if(B.some(z=>z.paused)||!N.isConnected)return ne();const Q=B[0].currentTime*1e3-g[0];if(Q>=O)return ne();const j=(Q+g[1])/1e3;Math.abs(B[1].currentTime-j)>.05&&!B[1].seeking&&(B[1].currentTime=j),requestAnimationFrame(G)};G()}catch(G){ne(),v.append(n("p",String(G)))}},v.append(N)}}const A=g=>g?g.map(r).join(" to "):"Unknown",q=[["Recorded frame interval (mean / p95)",g=>{var P,F;return[(P=g.recorded_pacing)==null?void 0:P.mean_ms,(F=g.recorded_pacing)==null?void 0:F.p95_ms].map(r).join(" / ")}],["Original timeline",g=>oe(g.timing_domain??"unknown")],["Anchor",g=>r(g.anchor_ms)],["Onset after anchor",g=>r(g.onset_ms)],["Onset sampling bounds",g=>A(g.onset_range_ms)],["Active duration",g=>r(g.duration_ms)],["Recovery after anchor",g=>r(g.recovery_ms)],["Recovery sampling bounds",g=>A(g.recovery_range_ms)],["Sampling gaps (original timeline)",g=>g.sampling_gaps.map(P=>A([P.from_ms,P.to_ms])).join(", ")||"None"]];for(const[g,P]of q){const F=n("tr"),O=n("th",g);O.scope="row",F.append(O,...I.map(N=>n("td",N?P(N):"Unknown"))),C.append(F)}b.append(T,C),v.append(b);for(const[g,P]of I.entries()){if(!P)continue;const F=n("details"),O=g===0?"Baseline":"Candidate",N=g===0?i:a;if((u=P.change_centroids)!=null&&u.length){const{width:G,height:Q}=N.media,j=n("figure"),z=n("figcaption",O+" · Center of changes relative to pre-event frame"),X=re("svg",{viewBox:"0 0 "+G+" "+Q,width:"100%",role:"img","aria-label":z.textContent});X.style.maxWidth="32rem",X.append(re("image",{href:Be(e.id,N,N.frame.identity.ordinal),width:G,height:Q}),re("polyline",{points:P.change_centroids.map(V=>[V.x,V.y].join(",")).join(" "),fill:"none",stroke:"#ffbd3f","stroke-width":G/300}));for(const V of P.change_centroids){const Y=re("circle",{cx:V.x,cy:V.y,r:G/150,fill:"#00dbff"});Y.append(re("title",{},r(V.aligned_ms))),X.append(Y)}j.append(z,X),v.append(j)}const ne=n("ul");for(const G of P.frames){const Q=n("li",`${r(G.video_ms)} original · ${r(G.aligned_ms)} aligned · `);Q.append(H(`Frame ${G.ordinal}`,Be(e.id,N,G.ordinal))),G.ordinal<((($=N.frame)==null?void 0:$.identity.ordinal)??0)&&((_=Q.lastChild)==null||_.remove()),ne.append(Q)}F.append(n("summary",`${O} original and aligned frame times`),ne),v.append(F)}}catch(M){v.replaceChildren(n("p",String(M),"notice-box danger"))}finally{d.disabled=!1}},t.append(n("h4","Motion alignment"),l,v)}function qt(t,e,i,a,l,s){const p=n("details","","history-edit");p.append(n("summary","Set pixel masks and tolerances"));const y=n("form","","history-tools"),m=Ke("Native masks [x, y, width, height]",JSON.stringify((s==null?void 0:s.masks)??[])),h=Ie("Channel tolerance (0–255)",String((s==null?void 0:s.channel_tolerance)??0),"0","255");h.field.step="1";const o=Ie("Allowed changed pixels (%)",String(((s==null?void 0:s.allowed_changed_ratio)??0)*100),"0","100"),f=Ke("Policy reason");f.field.required=!0;const c=n("output"),d=n("button","Save pixel policy","btn btn-sm");y.append(m.label,h.label,o.label,f.label,d,c),y.onsubmit=async S=>{S.preventDefault(),d.disabled=!0;try{await Ue("policy?"+new URLSearchParams({project:e.id,rev:l}),{subject:a,variant:i.variant,masks:JSON.parse(m.field.value),channel_tolerance:Number(h.field.value),allowed_changed_ratio:Number(o.field.value)/100,reason:f.field.value.trim()}),location.reload()}catch(w){c.textContent=String(w),d.disabled=!1}},p.append(y),t.append(p)}async function Tt(t,e,i,a,l){var L,k,u,$;const s=e.get("rev"),p=n("details","","history-comparison");p.open=e.has("compare"),p.append(n("summary","Compare revisions")),t.append(p);const y=n("form","","history-tools"),m=n("select");m.setAttribute("aria-label","Comparison mode");for(const[_,M]of[["previous","Previous recorded version"],["pair","Revision pair"],["merge_base","Against merge base"],["approved","Against approved evidence"]])m.add(new Option(M,_));m.value=e.get("compare")||"previous";const h=n("select");h.setAttribute("aria-label","Comparison target");const o=()=>{h.hidden=m.value==="previous";const M=(m.value==="approved"?i.refs.filter(r=>r.kind==="branch"):i.refs).map(r=>[r.name,`${r.kind} · ${r.name}`]);m.value!=="approved"&&M.push(...i.revisions.filter(r=>r!==s).map(r=>[r,r])),h.replaceChildren(...M.map(([r,R])=>new Option(R,r))),M.some(([r])=>r===e.get("against"))&&(h.value=e.get("against"))};o(),m.onchange=o;const f=n("button","Compare","btn btn-sm");y.append(m,h,f),y.onsubmit=_=>{_.preventDefault(),(h.hidden||h.value)&&(location.hash=ee(e,{compare:m.value,against:h.hidden?null:h.value,pixelView:null,pair:null}))},p.append(y);const c=e.get("compare"),d=e.get("against");if(!c||c!=="previous"&&!d)return;const S=e.get("pixelView")||"pair",w=S==="crop",v=new URLSearchParams({project:i.id,head:s,subject:a.id,mode:c,crop:String(w)});d&&v.set(c==="approved"?"branch":"base",d),e.has("variant")&&v.set("variant",e.get("variant")),(l==null?void 0:l.revision)===s&&a.history.some(_=>_.id===l.id)&&(!e.has("variant")||e.get("variant")===l.variant_key)&&v.set("head_observation",l.id);try{const _=await pe("compare?"+v);p.append(n("p",`Comparison · ${oe(_.status)}`)),_.reason&&p.append(n("p",_.reason));for(const C of _.first_observed_changes){const I=(L=C.unobserved_revisions)!=null&&L.length?` · Unsampled revisions ${C.unobserved_revisions.join(", ")}`:"",B=C.previous_revisions.join(", "),A=n("p","First observed change at ");A.append(H(C.revision,C.address),` · Previous samples ${B}${I}`),p.append(A)}if(_.status==="conflict"&&((k=_.approved_reference)!=null&&k.alternatives.length)){const C=n("ul");for(const I of _.approved_reference.alternatives){const B=n("li");B.append(H(`${I.branch} · ${oe(I.action)} · ${I.observation}`,ee(e,{decision:I.id,compare:null}))),C.append(B)}p.append(C)}for(const[C,I]of[["Baseline",_.base],["Candidate",_.head]]){if(I!=null&&I.exact)continue;const B=n("p",`${C} · No exact evidence${I!=null&&I.revision?` at ${I.revision}`:""}. `,"history-gap");for(const[A,q]of((I==null?void 0:I.nearest_ancestors)??[]).entries())A&&B.append(" · "),B.append(H("View ancestor at "+q.revision,ht(e,q)));p.append(B)}const M=(u=_.base)==null?void 0:u.exact,r=_.head.exact;if(!M||!r)return;const R=n("div","","history-native-pair"),b=_.pixels,E=M.end_ms!==void 0&&r.end_ms!==void 0;b&&p.append(he("Pixel view",[["pair","Side by side"],["overlay","Overlay"],["swipe","Swipe"],["diff","Diff"],["crop","Marked region"]],S,C=>{location.hash=ee(e,{pixelView:C})}));const T=(b==null?void 0:b.visuals)&&(S==="overlay"||S==="swipe");if(T){R.className="compare-stage";const C=n("div","","swipe-images"),I=Ne(i.id,r),B=n("input");if(B.type="range",B.value="50",C.append(Ne(i.id,M),I),S==="swipe")I.className="swipe-after",B.className="swipe-handle",B.setAttribute("aria-label","Baseline and candidate split"),B.oninput=()=>C.style.setProperty("--split",B.value+"%"),C.append(n("div","","swipe-line"),B);else{const A=n("label","Candidate opacity ");I.style.opacity="0.5",B.oninput=()=>{I.style.opacity=String(B.valueAsNumber/100)},A.append(B),p.append(A)}R.append(C)}else if(b!=null&&b.visuals&&S==="diff"){const C=n("img");C.alt="Pixel differences above tolerance",C.src=b.visuals[S],R.append(C)}else R.append(Ge(i,e,M,"Baseline",w&&(b==null?void 0:b.status)==="compared"),Ge(i,e,r,"Candidate",w&&(b==null?void 0:b.status)==="compared"));if(p.append(R),T||nt(R,[...R.querySelectorAll("img")]),E&&gt(p,i,M,r),b){if(b.status==="compared"){p.append(n("p",`${($=b.dimensions)==null?void 0:$.join(" × ")} native pixels · ${b.changed_pixels} of ${b.compared_pixels} changed · ${b.masked_pixels} masked`),n("p",b.nominate_for_review?"Pixel changes exceed the review tolerance.":"Pixel changes within tolerance.")),b.global_luminance_ssim!=null&&p.append(n("p","Global luminance SSIM · "+b.global_luminance_ssim.toFixed(4)));for(const[C,I]of Object.entries(b.variation??{})){if(!I.repeats)continue;const B=A=>`${(A*100).toPrecision(3)}%`;p.append(n("p",`${C} repeat variation · ${I.repeats} independent runs · ${B(I.min_changed_ratio)}–${B(I.max_changed_ratio)}`))}}else p.append(n("p",`Pixels · ${oe(b.status)}${b.reason?" · "+b.reason:""}`,"history-gap"));b.policy&&p.append(n("p",`Policy from ${b.policy.revision} · ${b.policy.reason}`)),qt(p,i,r,a.id,s,b.policy)}}catch(_){p.append(n("p",String(_),"notice-box danger"))}}const bt=t=>t.refs.filter(e=>e.kind==="branch");function it(t,e){return ee(t,{decision:e.id,compare:null,reviewQueue:null})}function Ot(t,e){return ee(t,{rev:e.revision,subject:e.subject,variant:e.variant_key,obs:e.observation,frame:null,pair:null,crop:null,compare:null,decision:null,reviewQueue:null})}function yt(t,e){const i=n("li");return i.append(H(`${oe(e.action)} · ${e.reviewer} · ${e.branch} · ${e.revision}`,it(t,e)),n("p",e.reason),H("Open reviewed evidence",Ot(t,e))),i}async function Pt(t,e,i){var o;const a=bt(i);if(!a.length&&!e.has("decision"))return;const l=n("details","","history-review");l.open=e.has("reviewQueue")||e.has("decision"),l.append(n("summary","Review queue")),t.append(l);const s=e.get("reviewBranch")||((o=a.find(f=>f.rev===e.get("rev")))==null?void 0:o.name)||"",p=n("div","","history-tools");p.append(he("Review branch",[["","Select branch"],...a.map(f=>[f.name,f.name])],s,f=>{const c=a.find(d=>d.name===f);location.hash=ee(e,{reviewBranch:f,rev:(c==null?void 0:c.rev)??e.get("rev"),reviewQueue:"1",decision:null,obs:null,frame:null,pair:null,crop:null})})),l.append(p);const y=e.get("decision");if(y)try{const f=await pe("decisions/"+encodeURIComponent(y)+"?"+new URLSearchParams({project:i.id})),c=n("ul");c.append(yt(e,f));const d=n("p");d.innerHTML="Artifact SHA-256 "+me(f.artifact),l.append(n("h3","Saved decision"),c,d,n("p",new Date(f.created_at).toLocaleString()),H("Decision JSON",f.address))}catch(f){l.append(n("p",String(f),"notice-box danger"))}if(!s)return;const m=n("div");l.append(m);const h=async()=>{if(!(!l.open||m.childElementCount)){m.append(n("p",`Loading ${s}…`));try{const f=new URLSearchParams({project:i.id,branch:s}),c=await pe("review-queue?"+f),d=n("ul","","subject-list");for(const S of c.items){const w=n("li");w.append(H(S.key,ee(e,{rev:c.revision,subject:S.subject,obs:S.observation.id,variant:S.observation.variant_key,frame:null,pair:null,crop:null,reviewBranch:s,reviewQueue:null,decision:null,compare:null})),n("span",`${oe(S.status)} · ${S.observation.variant_key}`)),S.decision&&w.append(H("View decision",it(e,S.decision))),d.append(w)}m.replaceChildren(n("p",`${s} · ${c.revision}`),c.items.length?d:n("p","No observations to review at this branch head."))}catch(f){m.replaceChildren(n("p",String(f),"notice-box danger"))}}};l.ontoggle=()=>{h()},h()}async function wt(t,e,i,a,l,s,p,y){var B,A;const m=bt(i);if(!m.length)return;const h=e.get("rev"),o=e.get("reviewBranch")||((B=m.find(q=>q.rev===h))==null?void 0:B.name)||"",f=m.find(q=>q.name===o),c=e.get("variant")??(l==null?void 0:l.variant_key),d=n("section","","history-review");if(d.append(n("h3","Approved evidence")),t.append(d),!f||!c){d.append(n("p","Choose a review branch and a variant to see its approved evidence."));return}const S=new URLSearchParams({project:i.id,branch:o,subject:a.id,variant:c});let w;const v=f.rev===h;try{w=await pe("approved?"+S)}catch(q){d.append(n("p",String(q),"notice-box danger"));return}d.append(n("p",`${o} · ${oe(w.status)}`),H("Current reference JSON",w.address));const L=w.reference?[w.reference]:w.alternatives;if(L.length){const q=n("ul");q.append(...L.map(g=>yt(e,g))),d.append(q)}if(!v){d.append(H("Review at branch head",ee(e,{rev:f.rev,obs:null,frame:null,pair:null,crop:null,compare:null,decision:null})));return}if(y!==void 0&&y!==(((A=w.reference)==null?void 0:A.id)??null)){if(d.append(n("p","The reference changed while opening this review.")),p){const q=n("button","Refresh reference","btn btn-sm");q.onclick=p,d.append(q)}return}const k=(l==null?void 0:l.variant_key)===c&&a.history.some(q=>q.id===l.id)?l:null,u=new Map;k&&u.set(k.id,`Selected evidence from ${k.revision} · ${k.id}`);for(const q of L)u.has(q.observation)||u.set(q.observation,`${q.branch} · ${q.observation}`);if(!u.size)return;const $=n("form","","history-tools"),_=[];if(k&&_.push(["request_changes","Request changes"]),k&&(w.status==="unapproved"||w.status==="withdrawn")&&_.push(["approve","Approve"]),(w.status==="approved"||w.status==="conflict")&&_.push(["supersede",w.status==="conflict"?"Resolve approval conflict":"Supersede approval"],["withdraw","Withdraw approval"]),!_.length)return;let M=_[0][0],r=u.keys().next().value;const R=n("input");R.required=!0,R.placeholder="Reviewer",R.setAttribute("aria-label","Reviewer");const b=n("textarea");b.required=!0,b.placeholder="Reason for decision",b.setAttribute("aria-label","Decision reason");const E=`review-draft:${i.id}:${o}:${(k==null?void 0:k.id)??h}`,T=JSON.parse(sessionStorage.getItem(E)??"{}");R.value=T.reviewer??"",b.value=T.reason??"",$.oninput=()=>sessionStorage.setItem(E,JSON.stringify({reviewer:R.value,reason:b.value}));const C=n("button","Save decision","btn btn-sm"),I=n("output");$.append(he("Review action",_,M,q=>{M=q}),he("Evidence for decision",[...u],r,q=>{r=q}),R,b,C,I),$.onsubmit=async q=>{q.preventDefault(),C.disabled=!0;try{const g=new URLSearchParams({project:i.id,rev:h,branch:o}),P=await Ue("review?"+g,{action:M,observation:r,subject:a.id,reviewer:R.value.trim(),reason:b.value.trim(),expected:w.expected});if(sessionStorage.removeItem(E),s){s(P);return}const F=it(e,P);location.hash===F?location.reload():location.hash=F}catch(g){if(I.textContent=String(g),C.disabled=!1,I.textContent.startsWith("Error: Approved evidence changed.")){const P=n("button","Refresh reference","btn btn-sm");P.type="button",P.onclick=()=>{sessionStorage.setItem(E,JSON.stringify({reviewer:R.value,reason:b.value})),p?p():location.reload()},$.append(P)}}},d.append($)}function Et(t,e){const i=n("details");i.append(n("summary","Subject history")),t.append(i);const a=new URLSearchParams({project:e.get("project"),subject:e.get("subject"),rev:e.get("rev")}),l=n("p");l.setAttribute("role","status");const s=n("ul"),p=_e("Next samples",()=>void y());i.ontoggle=()=>{!i.open||i.contains(l)||(i.append(l,s,p),y())};async function y(){p.disabled=!0;try{const m=await pe("query/timeline?"+a),h=new Map,o=new Set,f=new Set,c=new Set,d=[];for(const v of m.items){(v.match==="exact"?c:f).add(v.variant_key),v.run!==null&&o.add(JSON.stringify([v.revision,v.run]));const L=JSON.stringify([v.revision,v.variant_key,v.event,v.occurrence,v.region,v.end_ms!==null]),k=h.get(L)??new Set;k.add(v.visual_digest),h.set(L,k);const u=n("li");u.append(H(v.revision,v.address)," · ",n("code",v.variant_key)),d.push(u)}const S=[...h.values()].filter(v=>v.size>1).length;l.textContent=`${m.items.length} samples · ${o.size} recorded runs · ${S} of ${h.size} comparable groups varied on this page`;const w=[...f].filter(v=>!c.has(v));s.replaceChildren(...d),w.length&&s.append(n("li","Historical variants without exact evidence on this page · "+w.join(" · "))),p.hidden=!m.next_cursor,m.next_cursor&&a.set("cursor",m.next_cursor)}catch(m){l.textContent=String(m)}finally{p.disabled=!1}}}function rt(t){const e=new Map;return new Map(t.events.map(i=>{const a=i.occurrence??e.get(i.event)??0;return e.set(i.event,a+1),[JSON.stringify([i.event,a]),i]}))}function It(t,e,i){if(!e.capture||!i.capture)return;const a=n("details");a.append(n("summary","Gameplay events and runtime")),t.append(a),a.ontoggle=async()=>{if(!a.open||a.childElementCount>1)return;const l=n("p","Loading recording context…");a.append(l);try{const s=await se.getCapture(e.capture),p=e.capture===i.capture?s:await se.getCapture(i.capture),y=rt(s),m=rt(p),h=[];for(const f of new Set([...y.keys(),...m.keys()])){const c=y.get(f),d=m.get(f);if(JSON.stringify(c)!==JSON.stringify(d)){const[S,w]=JSON.parse(f);h.push({event:S,occurrence:w,baseline:c??null,candidate:d??null})}}const o=Object.fromEntries([...new Set([...Object.keys(s.runtime),...Object.keys(p.runtime)])].filter(f=>JSON.stringify(s.runtime[f])!==JSON.stringify(p.runtime[f])).map(f=>[f,{baseline:s.runtime[f]??null,candidate:p.runtime[f]??null}]));a.append(n("p",`${h.length} event differences across the full source recordings.`),n("pre",JSON.stringify({events:h.slice(0,50),runtime:o},null,2),"review-context-data")),h.length>50&&a.append(n("p","Showing the first 50 event differences.")),a.append(H("Open candidate recording","#/captures/"+encodeURIComponent(i.capture)))}catch(s){a.append(n("p",String(s),"notice-box danger"))}finally{l.remove()}}}function lt(t,e,i,a){const l=n("details","","review-notes");l.append(n("summary",a+" notes")),t.append(l);const s=n("div");l.append(s);const p=new URLSearchParams({project:e,observation:i.id});async function y(){try{const h=await pe("annotations?"+p);if(!l.isConnected)return;s.replaceChildren();for(const o of h.filter(f=>f.action==="note")){const f=n("section","","review-thread");f.append(n("strong",o.author),n("p",o.text)),o.region&&f.append(n("code","Native region "+o.region.join(", "))),o.frame!==null&&f.append(H(`Frame ${o.frame}`,Be(e,i,o.frame)));const c=h.filter(d=>d.thread===o.id);for(const d of c)f.append(n("p",d.action==="resolve"?"Resolved by "+d.author:`${d.author} · ${d.text}`));c.some(d=>d.action==="resolve")||f.append(m(o.id)),s.append(f)}s.append(m(null))}catch(h){s.replaceChildren(n("p",String(h),"notice-box danger"))}}function m(h){const o=n("form","","review-note-form"),f=n("input");f.required=!0,f.placeholder="Author",f.maxLength=120,f.setAttribute("aria-label","Note author");const c=n("textarea");c.placeholder=h?"Reply":"Note",c.maxLength=8e3,c.setAttribute("aria-label",c.placeholder);const d=n("details");d.append(n("summary","Anchor to a frame or region"));const S=["Frame ordinal","X","Y","Width","Height"].map(u=>{const $=n("input");$.type="number",$.min=["Width","Height"].includes(u)?"1":"0";const _=n("label",u);return _.append($),d.append(_),$}),w=n("button",h?"Reply":"Save note","btn btn-sm");w.value=h?"reply":"note";const v=n("output");if(o.append(f,c),h||o.append(d),o.append(w),h){const u=n("button","Resolve thread","btn btn-sm");u.value="resolve",o.append(u)}o.append(v);let L=crypto.randomUUID(),k="";return o.onsubmit=async u=>{var E;u.preventDefault();const $=((E=u.submitter)==null?void 0:E.value)||w.value,[_,...M]=S.map(T=>T.value);if(M.some(Boolean)&&!M.every(Boolean)){v.textContent="Enter all four native region values.";return}const r={observation:i.id,action:$,thread:h,author:f.value.trim(),text:c.value.trim(),frame:_===""?null:Number(_),region:M.every(Boolean)?M.map(Number):null},R=JSON.stringify(r);R!==k&&(L=crypto.randomUUID()),k=R;const b=[...o.querySelectorAll("button")];b.forEach(T=>{T.disabled=!0});try{await Ue("annotations?"+new URLSearchParams({project:e,request_id:L}),r),await y()}catch(T){v.textContent=String(T)}finally{b.forEach(T=>{T.disabled=!1})}},o}l.ontoggle=()=>{l.open&&!s.childElementCount&&y()}}const $e=(t,e)=>ee(t,e).replace("#/map?","#/review?");async function Nt(t,e){var p,y,m,h;const i=n("section","","container review-workspace"),a=n("header","","workspace-heading"),l=n("div","","history-tools"),s=n("p","Loading review…");s.setAttribute("role","status"),a.append(n("h1","Review"),l),i.append(a,s),t.append(i);try{const o=await pe("projects");if(!i.isConnected)return;const f=e.get("project"),c=f?o.find(D=>D.id===f):o.find(D=>D.refs.some(le=>le.kind==="branch"))??o[0];if(!c){s.replaceChildren(f?"This project is unavailable. Import the history pack to reopen this link. ":"Publish visual history on a branch to review exact evidence. ",H("Open Captures","#/captures"));return}o.length>1&&l.append(he("Project",o.map(D=>[D.id,D.name]),c.id,D=>{location.hash=$e(new URLSearchParams,{project:D})}));const d=(c==null?void 0:c.refs.filter(D=>D.kind==="branch"))??[],S=e.get("branch"),w=S?d.find(D=>D.name===S):d[0];if(!w){s.replaceChildren(S?"This branch is unavailable in local history. ":"Publish visual history on a branch to review exact evidence. ",H("Open Captures","#/captures"));return}const v=e.get("rev")??w.rev,L=new URLSearchParams({project:c.id,branch:w.name,rev:v}),k=new URLSearchParams(L),u=e.get("submission");u&&(L.set("submission",u),k.set("submission",u),l.append(n("code",u,"review-revision"),H("Show whole revision",$e(L,{submission:null}))));const $=e.get("text")??"",_=e.get("variant")??"";_&&k.set("variant",_),$&&k.set("text",$),e.has("cursor")&&k.set("cursor",e.get("cursor")),l.append(he("Branch",d.map(D=>[D.name,D.name]),w.name,D=>{location.hash=$e(new URLSearchParams,{project:c.id,branch:D})}),n("code",v,"review-revision")),v!==w.rev&&l.append(H("Go to branch head",$e(L,{rev:w.rev,submission:null})));const M=n("form","","history-tools"),r=n("input");r.type="search",r.placeholder="Find a subject",r.setAttribute("aria-label","Find a subject"),r.value=$;const R=[["","All variants"],...c.variants.map(D=>[D,D])],b=he("Variant",R,_,D=>{location.hash=$e(L,{text:r.value.trim(),variant:D})});M.append(r,b,n("button","Search","btn btn-sm")),M.onsubmit=D=>{D.preventDefault(),location.hash=$e(L,{text:r.value.trim(),variant:_})},l.append(M);const E=new URLSearchParams(k);E.delete("submission"),u&&E.set("record",u);const T=await pe("query/review-items?"+E);if(!i.isConnected)return;s.remove();const C=n("div","","review-grid"),I=n("details","","review-queue-pane");I.open=!window.matchMedia("(max-width: 950px)").matches,I.append(n("summary","Evidence queue"));const B=n("ul","","review-list"),A=n("section","","review-evidence"),q=n("details","","review-info");q.open=!window.matchMedia("(max-width: 950px)").matches,q.append(n("summary","Reference and decision")),C.append(I,A,q),I.append(B),i.append(C);const g=T.items.filter(D=>D.mute).length,P=e.has("showMuted"),F=T.items.filter(D=>P||!D.mute||D.observation.id===e.get("obs"));g&&I.append(H(P?"Hide muted":`Show muted (${g} on this page)`,$e(k,{showMuted:P?null:"1",obs:e.get("obs"),baseObs:e.get("baseObs")})));let O=F.find(D=>D.observation.id===e.get("obs"))??(e.has("obs")?void 0:F.find(D=>D.approval_gate==="pending")??F[0]);const N=D=>{var le;return $e(k,{obs:D.observation.id,baseObs:((le=D.baseline)==null?void 0:le.id)??"none",decision:null,showMuted:P?"1":null})};for(const D of F){const le=n("li"),Z=H(D.label,N(D));Z.className="review-item",D===O&&Z.setAttribute("aria-current","true"),Z.append(n("small",`${oe(D.comparison)} · ${oe(D.status)}${D.mute?" · muted":""}`),n("code",D.observation.variant_key)),le.append(Z),B.append(le)}T.next_cursor&&I.append(H("Next page",$e(k,{cursor:T.next_cursor}))),k.has("cursor")&&I.append(H("First page",$e(k,{cursor:null})));const ne=e.get("obs");if(!O&&ne){const D=new URLSearchParams({project:c.id,branch:w.name,rev:v,observation:ne});if(u&&D.set("record",u),O=(await pe("query/review-items?"+D)).items[0],!O)throw Error("The requested evidence is outside this review scope.")}const G=O==null?void 0:O.observation.id;if(!G){A.append(n("p","No exact observations match this revision and filter."));return}const Q=D=>pe("observations/"+encodeURIComponent(D)+"?"+new URLSearchParams({project:c.id})),j=e.get("baseObs"),z=j==="none"?void 0:j??((p=O==null?void 0:O.baseline)==null?void 0:p.id),X=z===((y=O==null?void 0:O.baseline)==null?void 0:y.id);!ne&&O&&i.isConnected&&history.replaceState(null,"",N(O));const[V,Y]=await Promise.all([Q(G),z?Q(z):null]);if(!i.isConnected)return;if(V.revision!==v)throw Error("The observation belongs to another revision.");const ce=(O==null?void 0:O.subject)??V.subject,ie=new URLSearchParams(L);ie.set("subject",ce),ie.set("variant",V.variant_key),ie.set("reviewBranch",w.name),A.append(n("h2",(O==null?void 0:O.label)??ce));const ge=O?F.indexOf(O):-1,be=n("nav","","review-navigation");be.setAttribute("aria-label","Browse evidence");const ue=F[ge-1],ve=F[ge+1];ge>0&&ue&&be.append(H("Previous",N(ue))),ge>=0&&ve&&be.append(H("Next",N(ve)));const ae=F.slice(ge+1).find(D=>D.approval_gate==="pending");ae&&ae!==ve&&be.append(H("Next to review",N(ae))),A.append(be);const ke=n("div","","history-native-pair review-media");Y&&ke.append(Ge(c,ie,Y,"Baseline",!1)),ke.append(Ge(c,ie,V,"Candidate",!1)),O!=null&&O.observation.event&&A.append(n("p",`Event ${O.observation.event} · occurrence ${O.observation.occurrence??0}`,"review-revision")),A.append(ke),nt(ke,[...ke.querySelectorAll("img")]),(Y==null?void 0:Y.end_ms)!==void 0&&V.end_ms!==void 0&&gt(A,c,Y,V);const ye=n("p");if(O&&(X&&(ye.textContent=`Comparison · ${oe(O.comparison)}`),q.append(ye),q.append(n("p",`Decision · ${oe(O.status)}`),n("p",`CI when approval is required · ${oe(O.approval_gate)}`))),X||q.append(n("p","This link opens the original comparison."),H("Review against current reference",$e(L,{obs:G}))),Y&&(O!=null&&O.baseline_decision)&&Y.id===((m=O.baseline)==null?void 0:m.id)?q.append(H("Why this baseline",ee(ie,{decision:O.baseline_decision}))):Y||q.append(n("p","No single approved baseline is available. Inspect the candidate and reference history.")),e.has("decision")&&q.append(H("Open saved decision",ee(ie,{decision:e.get("decision")}))),Y){const D=new URLSearchParams({project:c.id,subject:ce,head:v,base:Y.revision,mode:"pair",variant:V.variant_key,head_observation:V.id,base_observation:Y.id,regions:"true"});V.region&&D.set("crop","true"),pe("compare?"+D).then(le=>{var Ae;if(!i.isConnected||(X||(ye.textContent=`Pinned comparison · ${oe(le.status)}`),!le.pixels))return;const Z=le.pixels;q.append(n("p",Z.status==="compared"?`Pixel policy · ${Z.within_tolerance?"within tolerance":"exceeds tolerance"} · ${Z.changed_pixels} / ${Z.compared_pixels} pixels changed`:`Pixel policy · ${oe(Z.status)}`));for(const[we,x]of Object.entries(Z.variation??{})){if(!((Ae=x.observations)!=null&&Ae.length))continue;const U=n("details"),W=K=>K===null?"—":(K*100).toPrecision(3)+"%";U.append(n("summary",`${we} repeats · ${W(x.min_changed_ratio)}–${W(x.max_changed_ratio)}`));for(const[K,te]of x.observations.entries()){const de=we==="baseline"?Y:V;U.append(H(`Open repeat ${K+1}`,ee(ie,{rev:de.revision,obs:te})),n("br"))}q.append(U)}if(Z.visuals){const we=n("details","","review-diff");we.append(n("summary","Pixel diff"));const x=n("img");x.src=Z.visuals.diff,x.loading="lazy",x.alt="Changed pixels after applying the saved policy";const U=n("div","","review-diff-image"),W=n("span","","region-highlight");W.hidden=!0,U.append(x,W),we.append(U);const K=Z.regions,te=Z.region;K!=null&&K.items.length&&te&&we.append(he("Changed region",[["","All changes"],...K.items.map((de,fe)=>[String(fe),`${fe+1} · ${de.changed_pixels} pixels`])],"",de=>{const fe=de===""?void 0:K.items[Number(de)];if(W.hidden=!fe,!fe)return;const[Ce,ze,He,je]=fe.bounds;W.style.left=(Ce-te[0])/te[2]*100+"%",W.style.top=(ze-te[1])/te[3]*100+"%",W.style.width=He/te[2]*100+"%",W.style.height=je/te[3]*100+"%"}),n("p",K.truncated?`Showing 100 of ${K.total} regions`:`${K.total} regions`)),A.append(we)}}).catch(le=>q.append(n("p",String(le),"notice-box danger")))}if(Y&&(It(q,Y,V),lt(q,c.id,Y,"Baseline")),lt(q,c.id,V,"Candidate"),Et(q,ie),O!=null&&O.fingerprint&&Y&&((h=O.baseline)==null?void 0:h.id)===Y.id){const D=n("details");D.append(n("summary",O.mute?"Muted recurrence":"Mute exact recurrence")),O.mute&&D.append(n("p",`${O.mute.author} · ${O.mute.text}`));const le=n("form","","review-note-form"),Z=n("input");Z.placeholder="Author",Z.setAttribute("aria-label","Mute author"),Z.required=!0,Z.maxLength=120;const Ae=n("input");Ae.placeholder="Reason",Ae.setAttribute("aria-label","Mute reason"),Ae.required=!0;const we=n("button",O.mute?"Unmute":"Mute","btn btn-sm"),x=n("output");le.append(Z,Ae,we,x),D.append(le),q.append(D),le.onsubmit=async U=>{U.preventDefault(),we.disabled=!0;try{await Ue("annotations?"+new URLSearchParams({project:c.id,request_id:crypto.randomUUID()}),{action:O.mute?"unmute":"mute",observation:V.id,baseline:Y.id,fingerprint:O.fingerprint,author:Z.value.trim(),text:Ae.value.trim()});const W=N(O);location.hash===W?location.reload():location.hash=W}catch(W){x.textContent=String(W),we.disabled=!1}}}if(!X)return;await wt(q,ie,c,{id:ce,history:[V]},V,D=>{location.hash=$e(L,{text:$,variant:_,obs:V.id,baseObs:z??"none",decision:D.id})},()=>{const D=$e(k,{obs:V.id,baseObs:null,decision:null});D===location.hash?location.reload():location.hash=D},O==null?void 0:O.baseline_decision)}catch(o){i.isConnected&&i.append(n("p",String(o),"notice-box danger"),H("Refresh review",$e(e,{cursor:null}))),s.remove()}}const Ut=["uncovered","observed","added","changed","unchanged","missing","never_observed","retired"];function Qe(t,e){var i;return ee(t,{subject:e.id,obs:((i=e.observation)==null?void 0:i.id)??null,frame:null,pair:null,crop:null})}function xt(t,e,i){const a=n("img");return a.loading="lazy",a.alt=i,a.src="/api/v1/history/observations/"+encodeURIComponent(e)+"/thumbnail?"+new URLSearchParams({project:t}),a}function $t(t,e,i,a=!0){const l=new Map(e.map(u=>[u.id,u])),s=new Set(t.map(u=>u.id));function p(u){if(!u)return;const $=l.get(u);$&&(s.add(u),$.inside.forEach(p))}for(const u of t)u.inside.forEach(p),p(u.source),p(u.target);const y=e.filter(u=>s.has(u.id)&&u.kind!=="transition"),m=new Set(y.map(u=>u.id)),h=new Map;for(const u of y)for(const $ of u.inside)h.has($)||h.set($,[]),h.get($).push(u);const o=t.filter(u=>u.kind==="transition"),f=new Map;let c=16;const d=re("svg",{xmlns:"http://www.w3.org/2000/svg",role:"group","aria-label":"Screen map"}),S=re("g",{});function w(u){return re("a",{href:Qe(i,u),tabindex:0,"aria-label":u.label+", "+oe(u.coverage)})}const v=Math.max(320,...y.map(u=>u.label.length*9+72))+(a?84:0);function L(u,$){const _=12+Math.min($,3)*16,M=w(u);if(f.has(u.id)){M.append(re("text",{x:_+9,y:c+15,fill:"#2455a1","font-size":13},"↳ "+u.label+" (shared)")),S.append(M),c+=27;return}f.set(u.id,c+22);const r=_+(a&&u.observation?92:10);if(M.append(re("rect",{x:_,y:c,width:v-_,height:54,rx:6,fill:u.coverage==="observed"?"#f1f5f9":"#fdf8ed",stroke:"#94a3b8","stroke-dasharray":u.status==="proposed"?"4 3":""}),re("text",{x:r,y:c+22,fill:"#172338","font-size":15},u.label),re("text",{x:r,y:c+41,fill:"#475569","font-size":11},[u.kind,u.status,oe(u.coverage),u.change].filter(Boolean).join(" · "))),a&&u.observation){const R=re("foreignObject",{x:_+5,y:c+4,width:80,height:46}),b=xt(i.get("project"),u.observation.id,u.observation.revision);b.style.cssText="width:100%;height:100%;object-fit:contain",R.append(b),M.append(R)}S.append(M),c+=66;for(const R of h.get(u.id)??[])L(R,$+1)}for(const u of y.filter($=>!$.inside.some(_=>m.has(_))))L(u,0);const k=v+40+o.length*22+Math.max(160,...o.map(u=>u.label.length*9));return o.forEach((u,$)=>{const _=f.get(u.source??""),M=f.get(u.target??"");if(_===void 0||M===void 0)return;const r=v+22+$*22,R=w(u),b=M+12,E=`M${v} ${_} H${r} V${b} H${v+2} m7 -4 -7 4 7 4`,T=u.label+" · "+oe(u.coverage);R.append(re("path",{d:E,fill:"none",stroke:"#4d75ad","stroke-width":2}),re("path",{d:E,fill:"none",stroke:"transparent","stroke-width":12}),re("text",{x:r+5,y:(_+b)/2,fill:"#2455a1","font-size":12,stroke:"#fff","stroke-width":3,"paint-order":"stroke"},T)),d.append(R)}),d.setAttribute("viewBox",`0 0 ${k} ${c}`),d.setAttribute("width",String(k)),d.setAttribute("height",String(c)),d.append(S),d}function Bt(t,e,i,a){const l=re("svg",{xmlns:"http://www.w3.org/2000/svg","font-family":"sans-serif"}),s=["Visual map · "+a+" · "+i.get("rev"),["variant","q","status","flow"].filter(o=>i.has(o)).map(o=>o+"="+i.get(o)).join(" · "),"Coverage: observed here · missing here · never observed · retired"];let p=24,y=720;for(const o of s.filter(Boolean))l.append(re("text",{x:12,y:p},o)),y=Math.max(y,o.length*9),p+=25;for(const[o,f]of t){l.append(re("text",{x:12,y:p},o));const c=$t(f,e,i,!1);c.querySelectorAll("a").forEach(d=>d.removeAttribute("href")),c.setAttribute("y",String(p+=8)),l.append(c),p+=Number(c.getAttribute("height"))+20,y=Math.max(y,Number(c.getAttribute("width")))}l.setAttribute("width",String(y)),l.setAttribute("height",String(p));const m=new Blob([new XMLSerializer().serializeToString(l)],{type:"image/svg+xml"}),h=H("Download diagram",URL.createObjectURL(m));h.download="visual-map.svg",h.click(),setTimeout(()=>URL.revokeObjectURL(h.href),1e3)}function ct(t){const e=n("details","","history-group"),i=n("summary","Unassigned recordings");e.append(i);const a=new URLSearchParams;t.has("project")&&a.set("project",t.get("project"));const l=pe("inbox?"+a);return l.then(s=>{i.append(" ",n("span",String(s.length),"badge badge-neutral"))},s=>{e.children.length===1&&e.append(n("p",String(s),"notice-box danger"))}),e.ontoggle=async()=>{if(!e.open||e.children.length>1)return;e.ontoggle=null;const s=n("p","Loading recordings…");e.append(s);try{const p=await l;if(!p.length){s.textContent="All indexed recordings have an assignment.";return}const y=new Map;for(const f of p){const c=f.scenario||"Unspecified";y.has(c)||y.set(c,[]),y.get(c).push(f)}const m=new Map,h=[];for(const[f,c]of[...y].sort(([d],[S])=>d.localeCompare(S))){const d=n("details","","recording-group"),S=n("summary",f);S.append(" ",n("span",String(c.length),"badge badge-neutral"));const w=n("ul","","subject-list");for(const{capture_id:v}of c){const L=n("li");L.innerHTML=me(v,"#/captures/"+encodeURIComponent(v)),h.push({row:L,id:v}),w.append(L)}d.append(S,w),e.append(d)}s.remove();const o=await tt().catch(()=>null);for(const f of Object.values((o==null?void 0:o.views)??{})){const c=f.capture_id??f.capture_link.split("?")[0].split("/").pop();c&&!m.has(c)&&m.set(c,f.link)}for(const{row:f,id:c}of h){const d=m.get(c);d&&f.append(H("Replay",d))}}catch(p){s.textContent=String(p),s.className="notice-box danger"}},e}async function zt(t,e){const i=new URLSearchParams({project:e.get("project"),head:e.get("rev")});e.has("variant")&&i.set("variant",e.get("variant"));const a=e.get("baseline");async function l(){var d,S;if(!a)return pe("query/diff?"+i);i.set("base",a);const f=await pe("query/changes?"+i),c=[];for(const w of f.items){if(w.status==="unchanged")continue;const v=(d=w.head)==null?void 0:d.exact,L=(S=w.base)==null?void 0:S.exact,k=new URL(w.address,location.href),u=new URLSearchParams(k.hash.split("?")[1]),$=w.status==="missing"&&v&&!L?"new":w.status;c.push({label:w.key,status:$,candidate:v,baseline:L,reason:$==="new"?void 0:w.reason,address:ee(u,{compare:"pair",against:a,variant:e.get("variant")})})}return{items:c,checked:f.items.length,next_cursor:f.next_cursor,missing_coverage:0}}const s=n("p");s.setAttribute("role","status");const p=n("ul","","history-items");let y=0,m=0;const h=_e("Load more comparisons",()=>{o()});t.append(s,p,h);async function o(){var f,c;h.disabled=!0,s.textContent="Checking stored observations…";try{const d=await l();for(const S of d.items){const w=n("li"),v=H("",S.address);for(const L of[S.baseline,S.candidate])L&&v.append(xt(e.get("project"),L.id,L.revision));v.append(n("span",S.label)),w.append(v,n("small",[oe(S.status),((f=S.candidate)==null?void 0:f.variant_key)??((c=S.baseline)==null?void 0:c.variant_key),S.reason].filter(Boolean).join(" · "))),p.append(w),S.status==="changed"&&(m+=1)}y+=d.checked,s.textContent=y?`${m} changed · ${y} checked`:"No recorded observations for this selection.",d.missing_coverage&&s.append(" · ",H(d.missing_coverage+" subjects without evidence",ee(e,{mode:"history",view:"list",status:"uncovered"}))),h.hidden=!d.next_cursor,d.next_cursor&&i.set("cursor",d.next_cursor)}catch(d){s.textContent=String(d),h.textContent="Retry"}finally{h.disabled=!1}}await o()}let De;async function Dt(t,e){var i;try{const a=await pe("projects");if(!a.length){const r=n("p");r.innerHTML="No mapped subjects yet. Record a game window with "+me("framediff record")+" or ",r.append(H("browse imported recordings","#/captures")),t.append(r,ct(e));return}const l=e.get("project"),s=l?a.find(r=>r.id===l||r.name===l):a[0];if(!s)throw Error("Unknown project");const p=s.name,y=e.get("rev")||s.revisions[0],m=new URLSearchParams(e);m.set("project",s.id),m.set("rev",y);const h=s.refs.find(r=>r.name===y&&r.kind==="branch");h&&m.set("reviewBranch",h.name);const o={obs:null,frame:null,pair:null,crop:null},f=r=>{location.hash=ee(m,r)},c=n("div","","history-tools");if(c.append(he("Project",a.map(r=>[r.id,r.name]),s.id,r=>{location.hash=ee(new URLSearchParams,{project:r,mode:e.get("mode")})}),he("Revision",[...s.revisions.map(r=>[r,r]),...s.refs.map(r=>[r.name,r.kind+" · "+r.name])],y,r=>{var R;return f({...o,rev:r,reviewBranch:((R=s.refs.find(b=>b.name===r&&b.kind==="branch"))==null?void 0:R.name)??null})}),he("Variant",[["","All observed variants"],...s.variants.map(r=>[r,r])],e.get("variant")??"",r=>f({...o,variant:r}))),t.append(c),e.get("mode")==="diff"){c.append(he("Baseline",[["","Previous observation"],...s.refs.map(r=>[r.name,r.kind+" · "+r.name]),...s.revisions.map(r=>[r,r])],e.get("baseline")??"",r=>f({baseline:r}))),await zt(t,m);return}const d=new URLSearchParams({project:s.id,rev:y});e.has("variant")&&d.set("variant",e.get("variant"));const S=JSON.stringify([d.toString(),s.heads]),w=(De==null?void 0:De.key)===S?De.data:await pe("map?"+d);if(!t.isConnected)return;De={key:S,data:w},m.set("rev",w.revision),await Pt(t,m,s);let v;if(e.has("subject"))if(v=w.subjects.find(r=>r.id===e.get("subject")),v){d.set("subject",v.id);const r=m.get("reviewBranch")||((i=s.refs.find(b=>b.kind==="branch"&&b.rev===w.revision))==null?void 0:i.name);r&&s.refs.some(b=>b.kind==="branch"&&b.name===r&&b.rev===w.revision)&&d.set("branch",r);const R=await pe("map?"+d);await Ht(t,m,R,w.subjects,s)}else t.append(n("p","This subject is absent from the selected revision."));const L=n("form","","history-tools"),k=n("input");k.type="search",k.placeholder="Search labels, keys and aliases",k.setAttribute("aria-label","Search subjects"),k.value=e.get("q")??"",L.onsubmit=r=>{r.preventDefault(),f({q:k.value.trim()})};const u=e.get("flow")??"",$=[...new Set(w.subjects.map(r=>r.flow||"Ungrouped"))].sort(),_=e.get("status")??"";L.append(k,he("Flow",[["","All flows"],...$.map(r=>[r,r])],u,r=>f({flow:r})),he("Coverage",[["","All coverage"],...Ut.map(r=>[r,oe(r)])],_,r=>f({status:r})),he("View",[["graph","Graph"],["list","List"]],e.get("view")||"graph",r=>f({view:r}))),t.append(L);const M=new Map;for(const r of w.subjects){const R=r.flow||"Ungrouped";u&&u!==R||(_==="uncovered"?!["missing","never_observed"].includes(r.coverage):_&&_!==r.coverage&&_!==r.change)||[r.label,r.key,...r.aliases].join(" ").toLowerCase().includes(k.value.toLowerCase())&&(M.has(R)||M.set(R,[]),M.get(R).push(r))}M.size?t.append(_e("Export diagram",()=>Bt(M,w.subjects,m,p))):t.append(n("p","No mapped subjects match these filters."));for(const[r,R]of M){const b=n("details","","history-group"),E=JSON.stringify(["gobs-flow",p,r]);b.open=sessionStorage.getItem(E)!=="closed",b.append(n("summary",r+" · "+R.length));const T=n("div");b.append(T);let C=100;const I=()=>{T.replaceChildren();const B=R.slice(0,C);if(e.get("view")==="list"){const A=n("ul","","subject-list");for(const q of B){const g=n("li");g.append(H(q.label,Qe(m,q)),n("span",[q.kind,q.status,oe(q.coverage),q.change].filter(Boolean).join(" · "))),A.append(g)}T.append(A)}else T.append($t(B,w.subjects,m));R.length>C&&T.append(_e(`Show more subjects (${C} of ${R.length})`,()=>{C+=100,I()}))};b.ontoggle=()=>{sessionStorage.setItem(E,b.open?"open":"closed"),b.open&&!T.hasChildNodes()&&I()},b.open&&I(),t.append(b)}t.append(ct(m))}catch(a){t.append(n("p",String(a),"notice-box danger"))}}async function Ht(t,e,i,a,l){var L,k;const s=e.get("project"),p=n("article","","history-drawer"),y={subject:null,obs:null,frame:null,pair:null,crop:null},m=n("nav","","history-crumbs");m.setAttribute("aria-label","Breadcrumb"),m.append(H("Map",ee(e,y)),document.createTextNode(" / "),H(i.flow||"Ungrouped",ee(e,{...y,flow:i.flow||"Ungrouped"})));for(const u of i.inside){const $=a.find(_=>_.id===u);$&&m.append(document.createTextNode(" / "),H($.label,Qe(e,$)))}m.append(document.createTextNode(" / "+i.label)),p.append(m,n("h2",i.label),n("p",[i.key,i.kind,i.status,oe(i.coverage),i.change].filter(Boolean).join(" · "))),t.append(p);for(const[u,$]of[["From",i.source?[i.source]:[]],["To",i.target?[i.target]:[]],["Contained in",i.inside],["Predecessors",i.predecessors]]){if(!$.length)continue;const _=n("p",u+" ");$.forEach(M=>{const r=a.find(R=>R.id===M);r&&_.append(H(r.label,Qe(e,r)),document.createTextNode(" "))}),p.append(_)}const h=e.get("obs");let o=h?i.history.find(u=>u.id===h):i.observation;if(h&&!o)try{o=await pe("observations/"+encodeURIComponent(h)+"?"+new URLSearchParams({project:s})),p.append(n("p","Bookmarked evidence with a different current assignment.","history-gap"))}catch{}if(h&&!o&&p.append(n("p","This observation is unavailable in the selected subject history.")),o){e.set("obs",o.id),t.isConnected&&history.replaceState(null,"",ee(e));const u=((L=o.frame)==null?void 0:L.identity.ordinal)??0,$=o.last_frame??0,_=Number(e.get("frame")??u);if(!Number.isInteger(_)||_<u||_>$)throw Error("Frame outside marked interval");const M=e.get("crop")==="1",r=o.revision!==e.get("rev")?"Inherited from "+o.revision:"Observed at "+o.revision,R=e.has("variant")&&o.variant_key!==e.get("variant");p.append(n("p",r+(R?" · Alternate variant "+o.variant_key:""),o.revision!==e.get("rev")||R?"history-gap":"")),o.assignment&&p.append(n("p","Assignment correction · "+o.assignment.reason));const b=n("div","","history-actions"),E=i.history.find(C=>C.id===e.get("pair"));if(e.has("pair")&&!E)throw Error("Unknown comparison observation");if(E){const C=n("div","","history-pair");for(const I of[E,o]){const B=n("figure");B.append(Ne(s,I,I===o?_:void 0,M),n("figcaption",I.revision+" · "+I.variant_key)),C.append(B)}p.append(C),b.append(H("Back to observation",ee(e,{pair:null})))}else if(o.end_ms!==void 0&&!e.has("frame")&&!M){const C=n("video");C.controls=!0,C.preload="metadata";const I=Math.max(0,(o.at_ms??0)-250)/1e3,B=Math.min(o.media.duration_ms??o.end_ms,o.end_ms+250)/1e3;C.src=Be(s,o)+`#t=${I},${B}`,C.ontimeupdate=()=>{C.currentTime>=B&&C.pause()},C.onplay=()=>{(C.currentTime<I||C.currentTime>=B-.01)&&(C.currentTime=I)},p.append(C,n("p",`Marked interval ${o.at_ms}–${o.end_ms} ms · playback ${I*1e3}–${Math.round(B*1e3)} ms`))}else p.append(Ne(s,o,_,M));o.frame&&(_>u&&b.append(H("Previous frame",ee(e,{frame:String(_-1)}))),b.append(H("Frame "+_,ee(e,{frame:String(_)}))),_<$&&b.append(H("Next frame",ee(e,{frame:String(_+1)}))),o.end_ms!==void 0&&b.append(H("Play interval",ee(e,{frame:null,crop:null,pair:null})))),o.region&&b.append(H(M?"Full frame":"Crop to region",ee(e,{crop:M?null:"1"})));const T=e.get("reviewBranch")||((k=l.refs.find(C=>C.kind==="branch"&&C.rev===o.revision))==null?void 0:k.name);if(T){const C=new URLSearchParams({project:s,branch:T,rev:o.revision,obs:o.id});b.append(H("Open in Review","#/review?"+C))}p.append(b)}if(i.history.length){p.append(n("h3","Observation history"));const u=n("ul","","history-items");for(const $ of i.history){const _=n("li"),M=H("",ee(e,{obs:$.id,frame:null,crop:null,pair:null}));M.append(Ne(s,$),n("span",$.revision+" · "+$.variant_key));const r=$.captured_at||$.created_at,R=$.branch_review?`${oe($.branch_review.status)} on ${$.branch_review.branch}`:void 0,b=$.review?`Earlier review · ${oe($.review.decision)}`:void 0;_.append(M,n("small",[$.method,R??b??"No review in this view",($.captured_at?"captured ":"indexed ")+new Date(r).toLocaleString()].join(" · "))),o&&$.id!==o.id&&_.append(H("Compare frames",ee(e,{pair:$.id}))),u.append(_)}p.append(u)}await wt(p,e,l,i,o),await Tt(p,e,l,i,o);const f=n("details","","history-edit");f.append(n("summary","Correct subject or links"));const c=n("form","","history-tools"),d=n("input");d.value=i.label,d.required=!0,d.setAttribute("aria-label","Subject label"),c.append(d);const S={};if(i.kind==="transition")for(const u of["source","target"])c.append(he(u==="source"?"From":"To",a.map($=>[$.id,$.label]),i[u]??"",$=>{S[u]=$}));else{const u=n("label","Contained in"),$=n("select");$.multiple=!0;for(const _ of a.filter(M=>M.id!==i.id&&M.kind!=="transition"))$.add(new Option(_.label,_.id,!1,i.inside.includes(_.id)));$.onchange=()=>{S.inside=[...$.selectedOptions].map(_=>_.value)},u.append($),c.append(u)}const w=n("button","Save correction","btn btn-sm"),v=n("output");if(c.append(w,v),c.onsubmit=async u=>{u.preventDefault(),w.disabled=!0;try{await Ue("subject?"+new URLSearchParams({project:s,rev:e.get("rev")}),{op:"relink",subject:i.id,label:d.value,...S}),location.reload()}catch($){v.textContent=String($),w.disabled=!1}},f.append(c),p.append(f),o&&i.history.some(u=>u.id===o.id)){const u=o,$=n("details","","history-edit"),_=n("form","","history-tools"),M=n("select");M.setAttribute("aria-label","New subject");for(const E of a.filter(T=>T.id!==i.id&&T.coverage!=="retired"))M.add(new Option(E.label,E.id));if(!M.options.length)return;$.append(n("summary","Correct evidence assignment"));const r=n("input");r.setAttribute("aria-label","Correction reason"),r.placeholder="Reason for reassignment",r.required=!0;const R=n("button","Reassign observation","btn btn-sm"),b=n("output");_.append(M,r,R,b),_.onsubmit=async E=>{E.preventDefault(),R.disabled=!0;try{await Ue("assignment?"+new URLSearchParams({project:s,rev:e.get("rev")}),{observation:u.id,subject:M.value,reason:r.value}),location.hash=ee(e,{subject:M.value,pair:null})}catch(T){b.textContent=String(T),R.disabled=!1}},$.append(_),p.append($)}}function Ft(t){const e=[t.start],i=new Map([[t.start,0]]);for(const j of e)for(const z of t.views[j].actions)i.has(z.target)||(i.set(z.target,i.get(j)+1),e.push(z.target));const a=e.flatMap(j=>t.views[j].actions.map(z=>({source:j,action:z,forward:i.get(z.target)>i.get(j)}))),l=a.filter(j=>j.forward),s=a.filter(j=>!j.forward),p=(j,z)=>l.filter(({source:X,action:V})=>(z==="source"?X:V.target)===j).length,y=216,m=172,h=200,o=new Map,f=new Map(e.map(j=>{const z=i.get(j),X=o.get(z)??0;return o.set(z,X+1),[j,{x:24+z*(y+h),y:24+X*(m+32)}]})),c=48+o.size*y+(o.size-1)*h,d=48+Math.max(...o.values())*(m+32)-32,S=n("div","","route-view"),w=n("div","","route-toolbar"),v=n("div","","route-panel");v.setAttribute("role","region"),v.setAttribute("aria-label","Recorded route graph. Use arrow keys to pan."),v.tabIndex=0;const L=n("div","","route-graph");L.style.width=`${c}px`,L.style.height=`${d}px`;const k=re("svg",{width:c,height:d,"aria-hidden":"true"}),u=re("defs",{}),$=re("marker",{id:"route-arrow",markerWidth:8,markerHeight:8,refX:8,refY:4,orient:"auto",markerUnits:"userSpaceOnUse"});$.append(re("path",{d:"M0 0 L8 4 L0 8 Z",fill:"currentColor"})),u.append($),k.append(u),S.append(w,v),v.append(L),L.append(k);const _=[],M=new Map;let r,R,b;function E(){const j=r??R??b;for(const{source:z,target:X,nodes:V}of _){const Y=j===z||j===X;for(const ce of V)ce.classList.toggle("route-dimmed",!!j&&!Y),ce.classList.toggle("route-connected",Y)}}const T=({source:j,action:z},X)=>{const V=H(X,"#/replay?"+new URLSearchParams({view:j,input:z.input}));return V.dir="auto",V.title=`${z.label} · ${t.views[j].label} → ${t.views[z.target].label}`,V};for(const j of e){const z=t.views[j],{x:X,y:V}=f.get(j),Y=n("div","","route-node");Object.assign(Y.style,{left:`${X}px`,top:`${V}px`,width:`${y}px`,height:`${m}px`});const ce=H("",z.link);ce.className="route-card";const ie=n("img");ie.alt="",ie.src=se.getMediaUrl(z.poster),ie.draggable=!1;const ge=n("strong",z.label);ge.dir="auto",ge.title=z.label,ce.append(ie,ge),j===t.start&&ce.append(n("span","Start","route-start")),Y.append(ce);const be=n("div","","route-node-controls"),ue=_e("◎",()=>{b=b===j?void 0:j;for(const[ae,ke]of M)ke.setAttribute("aria-pressed",String(ae===b));E()});ue.title="Isolate edges for "+z.label,ue.setAttribute("aria-label",ue.title),ue.setAttribute("aria-pressed","false"),M.set(j,ue),be.append(ue);const ve=s.filter(ae=>ae.source===j||ae.action.target===j);if(ve.length){const ae=n("details","","route-returns");ae.append(n("summary",`↩ ${ve.length} ${ve.length===1?"return":"returns"}`));const ke=n("div");for(const ye of ve){const D=ye.source===j,le=t.views[D?ye.action.target:ye.source],Z=T(ye,`${ye.action.label} · ${D?"→":"←"} ${le.label}`);ke.append(Z),_.push({source:ye.source,target:ye.action.target,nodes:[Z]})}ae.append(ke),ae.ontoggle=()=>Y.classList.toggle("route-menu-open",ae.open),be.append(ae)}Y.append(be),Y.onpointerenter=()=>{r=j,E()},Y.onpointerleave=()=>{r=void 0,E()},Y.addEventListener("focusin",()=>{R=j,E()}),Y.addEventListener("focusout",ae=>{Y.contains(ae.relatedTarget)||(R=void 0,E())}),L.append(Y)}const C=new Map,I=new Map,B=(j,z,X)=>{const V=(j.get(z)??0)+1;return j.set(z,V),(V-(X+1)/2)*Math.min(28,(m-28)/X)};for(const j of l){const{source:z,action:X}=j,V=f.get(z),Y=f.get(X.target),ce=V.x+y,ie=Y.x,ge=V.y+m/2+B(C,z,p(z,"source")),be=Y.y+m/2+B(I,X.target,p(X.target,"target")),ue=(ce+ie)/2,ve=re("path",{d:`M${ce} ${ge} H${ue} C${ie-20} ${ge} ${ue} ${be} ${ie} ${be}`,"marker-end":"url(#route-arrow)",class:"route-line"});k.append(ve);const ae=T(j,X.label);ae.className="route-action",Object.assign(ae.style,{left:`${ue}px`,top:`${ge}px`}),L.append(ae),_.push({source:z,target:X.target,nodes:[ve,ae]})}let A=1,q=0,g=0;const P=n("output","100%");P.setAttribute("aria-label","Graph zoom");const F=()=>Math.min(1,v.clientWidth/c,v.clientHeight/d),O=()=>{const j=(z,X)=>X>=0?X/2:Math.max(X,Math.min(0,z));q=j(q,v.clientWidth-c*A),g=j(g,v.clientHeight-d*A),L.style.transform=`translate(${q}px, ${g}px) scale(${A})`,P.textContent=`${Math.round(A*100)}%`},N=(j,z=v.clientWidth/2,X=v.clientHeight/2)=>{const V=Math.max(Math.min(.25,F()||.25),Math.min(2,j));q=z-(z-q)*V/A,g=X-(X-g)*V/A,A=V,O()},ne=_e("−",()=>N(A/1.25));ne.setAttribute("aria-label","Zoom out");const G=_e("+",()=>N(A*1.25));G.setAttribute("aria-label","Zoom in"),w.append(_e("Fit to Screen",()=>N(F())),ne,P,G),v.addEventListener("wheel",j=>{j.preventDefault();const z=v.getBoundingClientRect();N(A*(j.deltaY<0?1.12:1/1.12),j.clientX-z.left,j.clientY-z.top)},{passive:!1}),v.onkeydown=j=>{if(j.target!==v)return;const z={ArrowLeft:[50,0],ArrowRight:[-50,0],ArrowUp:[0,50],ArrowDown:[0,-50]}[j.key];z&&(j.preventDefault(),q+=z[0],g+=z[1],O())};let Q;return v.onpointerdown=j=>{!j.isPrimary||j.button!==0||j.target.closest("button, summary, .route-returns")||(Q={id:j.pointerId,startX:j.clientX,startY:j.clientY,x:q,y:g,moved:!1})},v.onpointermove=j=>{if(!Q||j.pointerId!==Q.id)return;const z=j.clientX-Q.startX,X=j.clientY-Q.startY;!Q.moved&&Math.hypot(z,X)<5||(Q.moved||v.setPointerCapture(Q.id),Q.moved=!0,q=Q.x+z,g=Q.y+X,O())},v.onpointerup=v.onpointercancel=()=>{Q=void 0},v.onpointerleave=()=>{Q!=null&&Q.moved||(Q=void 0)},v.ondragstart=j=>j.preventDefault(),v.addEventListener("focusin",j=>{v.scrollLeft=v.scrollTop=0;const z=j.target.closest(".route-node, .route-action");if(!z)return;const X=z.getBoundingClientRect(),V=v.getBoundingClientRect();q+=X.left<V.left?V.left-X.left:Math.min(0,V.right-X.right),g+=X.top<V.top?V.top-X.top:Math.min(0,V.bottom-X.bottom),O()}),requestAnimationFrame(O),S}async function Vt(t,e){const i=n("section","","container history-view"),a=n("nav","","map-modes");a.setAttribute("aria-label","Visual map views");const l=H("Recorded routes","#/map?mode=routes"),s=H("Visual history","#/map?mode=history"),p=H("Visual diff",ee(new URLSearchParams,{mode:"diff",project:e.get("project"),rev:e.get("rev"),variant:e.get("variant")}));a.append(l,H("Playable replay","#/replay"),s,p,H("Review","#/review"),H("Activity","#/activity")),i.append(n("h1",e.get("mode")==="diff"?"Overview":"Visual map"),a),t.replaceChildren(i);const y=e.get("mode"),m=()=>(l.removeAttribute("aria-current"),(y==="diff"?p:s).setAttribute("aria-current","page"),Dt(i,e));if(y!=="routes"&&e.size)return m();l.setAttribute("aria-current","page");const h=n("section","","recorded-routes");i.append(h);const o=async()=>{const f=n("p","Loading recorded routes…");f.setAttribute("role","status"),h.replaceChildren(f);try{const c=await tt();if(!i.isConnected)return;const d=Ft(c);if(h.replaceChildren(d),c.build){const S=n("p","","recorded-build");S.innerHTML="Recorded build "+me(c.build),h.prepend(S)}}catch(c){if(!i.isConnected)return;c instanceof ft&&c.status===404?y==="routes"?f.textContent=c.message:(h.remove(),await m()):(f.className="notice-box danger",f.textContent=`Could not load recorded routes. ${c instanceof Error?c.message:c}`,h.append(_e("Retry",o)))}};await o()}const dt=document.getElementById("app");async function Jt(){let t=null;try{t=(await et()).project}catch(a){console.warn("Could not load session project info:",a)}dt.innerHTML=`
    <header class="app-header">
      <div class="header-left">
        <a href="#/map?mode=diff" class="brand">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>
          </svg>
          <span>FrameDiff</span>
        </a>
        ${t?`<div class="project-context">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 8 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/></svg>
                <span>${J(t.project_id)}</span>
              </div>`:""}
      </div>

      <nav class="nav-links" aria-label="Inspector">
        <a href="#/map?mode=diff" class="nav-link" id="nav-overview">Overview</a>
        <a href="#/map?mode=routes" class="nav-link" id="nav-explore">Explore</a>
        <a href="#/compare" class="nav-link" id="nav-compare">Compare</a>
        <a href="#/map?mode=history" class="nav-link" id="nav-history">History</a>
        <a href="#/captures" class="nav-link" id="nav-captures">Library</a>
      </nav>

      <div class="header-right">
        <button id="copy-link-btn" class="btn btn-sm" title="Copy current local URL">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
          Copy Link
        </button>
      </div>
    </header>

    <main id="main-content"></main>
  `,St(dt);const e=document.getElementById("copy-link-btn");e.onclick=()=>{navigator.clipboard.writeText(window.location.href),e.textContent="Copied!",setTimeout(()=>{e.innerHTML=`
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
        Copy Link
      `},2e3)};function i(){const a=document.createElement("div");document.getElementById("main-content").replaceChildren(a);const l=window.location.hash||"#/map?mode=diff",[s,p]=l.slice(1).split("?"),y=new URLSearchParams(p||""),m=s.split("/")[1],h=m==="map"?y.get("mode")==="diff"?"overview":y.get("mode")==="routes"||!y.size?"explore":"history":{review:"overview",activity:"overview",replay:"explore"}[m]||m;if(document.querySelectorAll(".nav-link").forEach(o=>{const f=o.id==="nav-"+h;o.classList.toggle("active",f),f?o.setAttribute("aria-current","page"):o.removeAttribute("aria-current")}),s==="/review")Nt(a,y);else if(s==="/map")Vt(a,y);else if(s==="/replay")vt(a,y);else if(s.startsWith("/captures/")){const o=decodeURIComponent(s.slice(10));Rt(a,o,y)}else s==="/compare"?Mt(a,y):s==="/activity"?jt(a):kt(a)}window.addEventListener("hashchange",i),i()}Jt();
