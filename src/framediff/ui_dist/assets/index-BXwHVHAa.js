(function(){const e=document.createElement("link").relList;if(e&&e.supports&&e.supports("modulepreload"))return;for(const l of document.querySelectorAll('link[rel="modulepreload"]'))i(l);new MutationObserver(l=>{for(const s of l)if(s.type==="childList")for(const d of s.addedNodes)d.tagName==="LINK"&&d.rel==="modulepreload"&&i(d)}).observe(document,{childList:!0,subtree:!0});function n(l){const s={};return l.integrity&&(s.integrity=l.integrity),l.referrerPolicy&&(s.referrerPolicy=l.referrerPolicy),l.crossOrigin==="use-credentials"?s.credentials="include":l.crossOrigin==="anonymous"?s.credentials="omit":s.credentials="same-origin",s}function i(l){if(l.ep)return;l.ep=!0;const s=n(l);fetch(l.href,s)}})();const X=t=>String(t).replace(/[&<>"']/g,e=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[e]);function nt(t,e=8){return t.replace(/[a-f0-9]{64}(?![a-f0-9])/gi,n=>n.slice(0,e))}function _t(t,e,n=!1){return`<button type="button" class="btn btn-sm copy-control ${n?"copy-icon":""}"
    data-copy="${X(t)}" title="${X(e)}" aria-label="${X(e)}">${n?"⧉":X(e)}</button>`}function ge(t,e,n=8){const i=e?"a":"code";return`<span class="identifier" dir="ltr"><${i} title="${X(t)}"${e?` href="${X(e)}"`:""}>${X(nt(t,n))}</${i}>${_t(t,`Copy ${nt(t,n)}`,!0)}</span>`}function at(t,e){const n=JSON.stringify(e??null,null,2);return`<details class="json-details"><summary dir="auto">${X(t)}</summary>
    ${_t(n,"Copy JSON")}<pre class="code-block" dir="ltr">${X(n)}</pre></details>`}function It(t){const e=document.createElement("span");e.className="copy-status",e.setAttribute("role","status"),t.append(e),t.addEventListener("click",async n=>{const i=n.target.closest("button[data-copy]");if(!i)return;const l=i.textContent;i.disabled=!0;try{await navigator.clipboard.writeText(i.dataset.copy),e.textContent="Copied to clipboard",i.textContent=i.classList.contains("copy-icon")?"✓":"Copied"}catch{e.textContent="Clipboard unavailable",i.textContent=i.classList.contains("copy-icon")?"!":"Copy failed"}finally{window.setTimeout(()=>{i.textContent=l,i.disabled=!1,e.textContent=""},1400)}})}const kt={unreviewed:"Unreviewed",accepted:"Accepted",needs_work:"Rejected",inconclusive:"Inconclusive"};function ct(t){return`<span class="badge badge-${t==="accepted"?"success":t==="needs_work"?"danger":"neutral"}">${kt[t]}</span>`}let tt=null,Ye=null;async function rt(){return Ye||(Ye=fetch("/api/v1/session").then(t=>{if(!t.ok)throw new Error(`Failed to bootstrap session: ${t.statusText}`);return t.json()}).then(t=>(tt=t.csrf_token,{token:t.csrf_token,project:t.project})),Ye)}class Ct extends Error{constructor(e,n){super(e),this.status=n}}async function he(t,e={}){const n=(e.method||"GET").toUpperCase(),i=new Headers(e.headers||{});["POST","PUT","DELETE","PATCH"].includes(n)&&(tt||await rt(),tt&&i.set("X-CSRF-Token",tt),!i.has("Content-Type")&&e.body&&typeof e.body=="string"&&i.set("Content-Type","application/json"));const l=await fetch(t,{...e,headers:i});if(!l.ok){let s=`${l.status} ${l.statusText}`;try{const d=await l.json();d.detail?s=d.detail.message||d.detail:d.error&&(s=d.error)}catch{}throw new Ct(s,l.status)}return l.json()}const se={getMediaUrl(t){return`/api/v1/media/${encodeURIComponent(t)}`},async listCaptures(t={}){const e=new URLSearchParams;return t.scenario&&e.set("scenario",t.scenario),t.review_status&&e.set("review_status",t.review_status),t.query&&e.set("query",t.query),t.sort_by&&e.set("sort_by",t.sort_by),t.sort_desc!==void 0&&e.set("sort_desc",String(t.sort_desc)),t.limit!==void 0&&e.set("limit",String(t.limit)),t.offset!==void 0&&e.set("offset",String(t.offset)),he(`/api/v1/captures?${e.toString()}`)},async getCapture(t){return(await he(`/api/v1/captures/${encodeURIComponent(t)}`)).data},async deriveFrame(t,e,n=!1){return he("/api/v1/derivations/frame",{method:"POST",body:JSON.stringify({capture_id:t,at_ms:e,run_async:n})})},async deriveCrop(t,e,n=!1){return he("/api/v1/derivations/crop",{method:"POST",body:JSON.stringify({frame_ref:t,rect:e,run_async:n})})},async deriveClip(t,e,n,i=!1){return he("/api/v1/derivations/clip",{method:"POST",body:JSON.stringify({capture_id:t,from_ms:e,to_ms:n,run_async:i})})},async deriveAudio(t,e,n){return he("/api/v1/derivations/audio",{method:"POST",body:JSON.stringify({capture_id:t,from_ms:e,to_ms:n})})},async deriveCompare(t){return he("/api/v1/derivations/compare",{method:"POST",body:JSON.stringify(t)})},async getJob(t){return he(`/api/v1/jobs/${encodeURIComponent(t)}`)},async listOperations(t={}){const e=new URLSearchParams;return t.capture_id&&e.set("capture_id",t.capture_id),t.limit&&e.set("limit",String(t.limit)),t.offset&&e.set("offset",String(t.offset)),he(`/api/v1/operations?${e.toString()}`)},async listReviews(t={}){const e=new URLSearchParams;return t.target_type&&e.set("target_type",t.target_type),t.target_id&&e.set("target_id",t.target_id),he(`/api/v1/reviews?${e.toString()}`)},async saveReview(t){return he("/api/v1/reviews",{method:"POST",body:JSON.stringify(t)})},async inspect(t){const e=new URLSearchParams;return t.capture_id&&e.set("capture_id",t.capture_id),t.object_name&&e.set("object_name",t.object_name),t.scope&&e.set("scope",t.scope),he(`/api/v1/inspect?${e.toString()}`)}};async function pt(){return(await he("/api/v1/replay")).data}function Ut(t){return he("/api/v1/replay/capture",{method:"POST",body:JSON.stringify({view:t})})}async function Bt(){return he("/api/v1/sync-state")}async function Dt(t={}){const e=new URLSearchParams;t.project&&e.set("project",t.project),t.head&&e.set("head",t.head),t.against&&e.set("against",t.against),t.variant&&e.set("variant",t.variant),t.branch&&e.set("branch",t.branch);const n=e.toString();return he(n?`/api/v1/status?${n}`:"/api/v1/status")}async function ht(t){return he("/api/v1/status/approve",{method:"POST",body:JSON.stringify(t)})}async function zt(t={}){return he("/api/v1/snapshot",{method:"POST",body:JSON.stringify(t)})}const oe=t=>t.replaceAll("_"," ");function te(t,e={}){const n=new URLSearchParams(t);for(const[i,l]of Object.entries(e))l===null||l===""?n.delete(i):n.set(i,l);return"#/map?"+n}function a(t,e="",n=""){const i=document.createElement(t);return e&&(i.textContent=e,i.dir="auto"),n&&(i.className=n),i}function re(t,e,n=""){const i=document.createElementNS("http://www.w3.org/2000/svg",t);for(const[l,s]of Object.entries(e))i.setAttribute(l,String(s));return n&&(i.textContent=n,i.setAttribute("unicode-bidi","plaintext")),i}function z(t,e){const n=a("a",t);return n.href=e,n}function we(t,e){const n=a("button",t,"btn btn-sm");return n.onclick=e,n}function pe(t,e,n,i){const l=a("label",t),s=a("select");s.setAttribute("aria-label",t);for(const[d,y]of e)s.add(new Option(y,d));return s.value=n,s.onchange=()=>i(s.value),l.append(s),l}async function Rt(t){const e=await t.json();if(!t.ok){const n=e.detail??e.error??t.statusText;if((n==null?void 0:n.code)==="reference_conflict"){const i=l=>l.length?l.join(", "):"none";throw Error(`Approved evidence changed. Expected ${i(n.expected)}. Current ${i(n.actual)}. Reload before reviewing again.`)}throw(n==null?void 0:n.code)==="branch_head_conflict"?Error(`Branch moved from ${n.expected_revision} to ${n.actual_revision}. Reload before reviewing again.`):(n==null?void 0:n.code)==="assignment_conflict"?Error("The evidence assignment changed. Reload before reviewing again."):Error(typeof n=="string"?n:JSON.stringify(n))}return e}async function ue(t,e){return Rt(await fetch("/api/v1/history/"+t,{signal:e}))}async function Fe(t,e){const n=await rt();return Rt(await fetch("/api/v1/history/"+t,{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":n.token},body:JSON.stringify(e)}))}function Ve(t,e,n,i=!1){const l=new URLSearchParams({project:t});return n!==void 0&&l.set("frame",String(n)),i&&l.set("crop","true"),"/api/v1/history/observations/"+encodeURIComponent(e.id)+"/media?"+l}function He(t,e,n=(l=>(l=e.frame)==null?void 0:l.identity.ordinal)()??0,i=!1){const s=a("img");return s.alt=e.revision+" · frame "+n,s.src=Ve(t,e,n,i),s.loading="lazy",s}function Ht(t){let e=[],n=0,i=0;const l=15;let s="",d="",y="created_at",m=!0,h=0;t.innerHTML=`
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
            ${Object.entries(kt).map(([_,w])=>`<option value="${_}">${w}</option>`).join("")}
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
  `;const r=t.querySelector("#refresh-btn"),f=t.querySelector("#search-input"),c=t.querySelector("#scenario-filter"),p=t.querySelector("#review-filter"),C=t.querySelector("#sort-filter"),S=t.querySelector("#captures-content"),v=t.querySelector("#pagination-controls"),M=t.querySelector("#subject-matches");let L;async function u(_){if(L==null||L.abort(),M.replaceChildren(),!_)return;const w=_.toLowerCase();["changed","unchanged","missing","uncovered"].includes(w)&&M.append(z("Show "+w+" subjects","#/map?mode=history&view=list&status="+w));const U=L=new AbortController;try{const P=await ue("query/find?"+new URLSearchParams({text:_}),U.signal);U.signal.aborted||M.append(...P.map(A=>z(A.label,A.address)))}catch{U.signal.aborted||M.append("Subject search unavailable")}}async function R(){const _=++h;u(s.trim());try{const w=await se.listCaptures({scenario:d||void 0,review_status:p.value||void 0,query:s.trim()||void 0,sort_by:y,sort_desc:m,limit:l,offset:i*l});if(_!==h||!S.isConnected)return;if(e=w.captures,n=w.total,!e.length&&n&&i)return i=Math.ceil(n/l)-1,R();c.replaceChildren(new Option("All Scenarios",""),...w.scenarios.map(U=>{const P=new Option(U,U);return P.dir="auto",P})),c.value=d,x()}catch(w){if(_!==h||!S.isConnected)return;S.innerHTML=`
        <div class="notice-box" style="background: var(--danger-bg); color: var(--danger); border-color: var(--danger);">
          Error loading captures: ${X(w.message)}
        </div>
      `}}function x(){var U,P;if(e.length===0){S.innerHTML=`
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
      `,v.innerHTML="";return}let _=e.map(A=>{const I=A.duration_ms?`${(A.duration_ms/1e3).toFixed(1)}s`:"unknown dur",B=A.resolution?`${A.resolution[0]}×${A.resolution[1]}`:"unknown res",j=A.status==="completed"?'<span class="badge badge-success">Completed</span>':'<span class="badge badge-warning">Incomplete</span>';return`
          <tr>
            <td><div class="capture-row-identity">
              ${A.thumbnail_artifact_id?`<img class="capture-thumb" src="${se.getMediaUrl(A.thumbnail_artifact_id)}" alt="" loading="lazy">`:""}
              <a href="#/captures/${encodeURIComponent(A.capture_id)}" dir="auto">${X(A.scenario||"Unspecified scenario")}</a>
            </div></td>
            <td>${ge(A.capture_id,"#/captures/"+encodeURIComponent(A.capture_id))}</td>
            <td class="compact-cell" title="${X(new Date(A.created_at).toLocaleString())}">${Ft(A.created_at)}</td>
            <td class="compact-cell">${B} · ${I}</td>
            <td>${A.build?ge(A.build):"unknown"}</td>
            <td>${j}</td>
            <td>${ct(A.review_status??"unreviewed")}</td>
            <td class="compact-cell">${A.events_count} events · ${A.derived_count} derived</td>
            <td style="text-align: right; white-space: nowrap;">
              <a href="#/captures/${encodeURIComponent(A.capture_id)}" class="btn btn-sm btn-primary">Inspect</a>
              <a href="#/compare?before=${encodeURIComponent(A.capture_id)}" class="btn btn-sm">Compare</a>
            </td>
          </tr>
        `}).join("");S.innerHTML=`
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
            ${_}
          </tbody>
        </table>
      </div>
    `;const w=Math.ceil(n/l)||1;v.innerHTML=`
      <div style="font-size: 12px; color: var(--text-muted);">
        Showing ${i*l+1}–${Math.min((i+1)*l,n)} of ${n} captures
      </div>
      <div style="display: flex; gap: 8px;">
        <button id="prev-page" class="btn btn-sm" ${i===0?"disabled":""}>Previous</button>
        <span style="font-size: 12px; display: flex; align-items: center; color: var(--text-muted);">
          Page ${i+1} of ${w}
        </span>
        <button id="next-page" class="btn btn-sm" ${i+1>=w?"disabled":""}>Next</button>
      </div>
    `,(U=t.querySelector("#prev-page"))==null||U.addEventListener("click",()=>{i>0&&(i--,R())}),(P=t.querySelector("#next-page"))==null||P.addEventListener("click",()=>{(i+1)*l<n&&(i++,R())})}r.addEventListener("click",()=>{R()}),f.addEventListener("input",()=>{s=f.value,i=0,R()}),c.addEventListener("change",()=>{d=c.value,i=0,R()}),p.addEventListener("change",()=>{i=0,R()}),C.addEventListener("change",()=>{const[_,w]=C.value.split(":");y=_,m=w==="desc",i=0,R()}),R();const g=window.setInterval(()=>{S.contains(document.activeElement)||R()},5e3),o=new MutationObserver(()=>{S.isConnected||(clearInterval(g),o.disconnect())});o.observe(document.body,{childList:!0,subtree:!0})}const Ge=new Intl.RelativeTimeFormat(void 0,{numeric:"auto",style:"short"});function Ft(t){const e=new Date(t),n=(e.getTime()-Date.now())/1e3;return Number.isFinite(n)?Math.abs(n)<60?Ge.format(0,"second"):Math.abs(n)<3600?Ge.format(Math.trunc(n/60),"minute"):Math.abs(n)<86400?Ge.format(Math.trunc(n/3600),"hour"):Math.abs(n)<604800?Ge.format(Math.trunc(n/86400),"day"):X(e.toLocaleDateString()):"Unknown"}async function Vt(t,e,n){var _,w;t.innerHTML=`
    <div class="container">
      <div style="text-align: center; padding: 60px; color: var(--text-muted);">
        Loading capture evidence bundle ${X(e)}...
      </div>
    </div>
  `;let i,l=[];try{i=await se.getCapture(e),l=(await se.listReviews({target_type:"capture",target_id:e})).reviews||[]}catch(U){t.innerHTML=`
      <div class="container">
        <div style="margin-bottom: 16px;"><a href="#/captures" class="btn btn-sm">&larr; Back to Captures</a></div>
        <div class="notice-box" style="background: var(--danger-bg); color: var(--danger); border-color: var(--danger);">
          Failed to load capture '${X(e)}': ${X(U.message)}
        </div>
      </div>
    `;return}const s=i.manifest,d=((_=i.video.probe)==null?void 0:_.duration_ms)??0,y=i.frames_index||[],m=!!((w=i.video.probe)!=null&&w.has_audio);let h="evidence",r=null,f=null,c=0,p=null,C=null,S=1,v=1,M=!1;const L=n.get("t");L&&(c=parseInt(L,10)||0);const u=n.get("event");if(u&&i.events){const U=i.events.find(P=>P.event===u);U&&(f=U,c=U.video_seek_ms??c)}const R=n.get("artifact");if(R&&i.artifacts){const U=i.artifacts.find(P=>P.id===R);U&&(r=U.id===i.video.artifact_id?null:U,U.timestamp_ms!=null&&(c=U.timestamp_ms))}function x(U){if(c=U,y.length>0){let P,A=1/0;for(const I of y){const B=I.encoded_pts_ms;if(B==null)continue;const j=Math.abs(B-U);j<A&&(A=j,P=I)}p=(P==null?void 0:P.sim_tick)??null,C=(P==null?void 0:P.sim_time_ms)??null}}x(c);function g(){const U=new Set(i.artifacts.map(j=>j.id)),P=new Map;for(const j of i.artifacts){const O=j.source_artifact_id;!O||!U.has(O)||(P.has(O)||P.set(O,[]),P.get(O).push(j))}const A=new Set;function I(j,O){if(A.has(j.id))return"";A.add(j.id);const b=(r==null?void 0:r.id)===j.id||!r&&j.id===i.video.artifact_id,N=["image","diff","contact_sheet"].includes(j.kind)?`<img src="${se.getMediaUrl(j.id)}" loading="lazy" alt="">`:"";return`<div class="evidence-row${b?" evidence-selected":""}" style="--depth: ${Math.min(O,3)}">
        <button class="evidence-select" type="button" data-artifact-id="${X(j.id)}" aria-label="Inspect ${X(j.kind)} ${X(nt(j.id))}" aria-pressed="${b}">
          ${N}<span><span class="badge badge-${j.kind==="video"?"info":"neutral"}">${X(j.kind.toUpperCase())}</span>
          ${j.timestamp_ms==null?"":`<span class="code-pill">${j.timestamp_ms} ms</span>`}</span>
        </button>
        <div class="evidence-id">${ge(j.id)}
          ${j.legacy?'<span class="badge badge-neutral">Legacy evidence</span>':""}
          ${j.width&&j.height?`<span>${j.width}×${j.height}</span>`:""}
          ${j.source_artifact_id&&!U.has(j.source_artifact_id)?`<span>Parent ${ge(j.source_artifact_id)}</span>`:""}
          ${j.crop_rect?`<span>Crop [${j.crop_rect.join(",")}]</span>`:""}
        </div>
      </div>${(P.get(j.id)??[]).map(F=>I(F,O+1)).join("")}`}return[...i.artifacts.filter(j=>!j.source_artifact_id||!U.has(j.source_artifact_id)),...i.artifacts].map(j=>I(j,0)).join("")}function o(){var Me,Se;const U=(Me=r==null?void 0:r.transform_params)==null?void 0:Me.frame;t.innerHTML=`
      <div class="container">
        <!-- Top Metadata Header -->
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 16px; flex-wrap: wrap; gap: 12px;">
          <div>
            <div class="capture-location">
              <a href="#/captures" class="btn btn-sm" style="color: var(--text-muted);">&larr; Captures</a>
              <h1 dir="auto">${X(s.scenario||"Capture")}</h1>
              ${ct(((Se=l[0])==null?void 0:Se.decision)??"unreviewed")}
            </div>
            <div style="color: var(--text-muted); font-size: 12px; display: flex; gap: 12px; flex-wrap: wrap;">
              ${ge(e)}
              <span><strong>Build:</strong> ${s.build?ge(s.build):"unknown"}</span>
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
                    <button id="view-video-btn" class="btn btn-sm" ${r?"":'style="display:none"'}>View Video</button>
                  </div>
                </div>
                <div class="timeline-track-wrap">
                  <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--text-muted);">
                    <span>0 ms</span>
                    <span style="font-weight: 600;">Event Timeline (${i.events.length} events)</span>
                    <span>${d} ms</span>
                  </div>
                  <div class="timeline-track" id="timeline-track">
                    <div class="timeline-playhead" id="timeline-playhead" style="left: ${d?Math.min(100,Math.max(0,c/d*100)):0}%;"></div>
                    ${i.events.map((k,D)=>{var Ce;if(k.video_seek_ms==null||d<=0)return"";const K=Math.min(100,Math.max(0,k.video_seek_ms/d*100)),Z=f===k,ae=(Ce=k.event.match(/(?:^|[._-])(view|input|audio|music|sound)(?:$|[._-])/i))==null?void 0:Ce[1].toLowerCase(),fe=ae==="view"||ae==="input"?ae:ae?"audio":"other",ve=`${k.event} · ${k.video_seek_ms}ms`;return`
                          <button type="button" class="timeline-marker marker-${fe} ${Z?"active":""}"
                               data-event-index="${D}" style="left: ${K}%;"
                               title="${X(ve)}" aria-label="${X(ve)}" aria-pressed="${Z}"></button>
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
                      <button id="open-crop-modal-btn" class="btn btn-sm" ${!r||r.kind!=="image"?"disabled":""}>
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
                    ${U?`<span class="code-pill" id="decoded-frame">Decoded ${Number(U.actual_ms.toFixed(3))} ms · frame ${U.identity.ordinal} · PTS ${U.identity.pts}</span>`:""}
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
                <button class="tab-btn ${h==="evidence"?"active":""}" data-tab="evidence">Evidence</button>
                <button class="tab-btn ${h==="events"?"active":""}" data-tab="events">Events</button>
                <button class="tab-btn ${h==="runtime"?"active":""}" data-tab="runtime">Runtime</button>
                <button class="tab-btn ${h==="reviews"?"active":""}" data-tab="reviews">Reviews (${l.length})</button>
              </div>

              <!-- TAB: Evidence / Artifacts -->
              <div id="tab-evidence" style="${h==="evidence"?"display:block;":"display:none;"}">
                <div class="evidence-tree">
                  ${g()}
                </div>
              </div>

              <!-- TAB: Gameplay Events -->
              <div id="tab-events" style="${h==="events"?"display:block;":"display:none;"}">
                <div style="margin-bottom: 12px; font-size: 12px; color: var(--text-muted);">
                  Select a mapped event to seek the video. Use the seek controls for events without a video clock.
                </div>
                <div style="display: flex; flex-direction: column; gap: 6px; max-height: 480px; overflow-y: auto;">
                  ${i.events.map((k,D)=>{var ve;const K=f===k,Z=k.occurrence??i.events.filter(Ce=>Ce.event===k.event).indexOf(k),ae=`${k.event} · ${k.timestamp_ms} ms`,fe=Array.isArray((ve=k.data)==null?void 0:ve.controls)?k.data.controls.length:null;return`
                        <div class="card event-row${K?" event-selected":""}">
                          <div class="event-heading">
                            <strong dir="auto">${X(ae)}</strong>
                            ${k.video_seek_ms==null?"":`<button type="button" class="btn btn-sm" data-event-list-index="${D}">Seek</button>`}
                          </div>
                          <div class="event-meta">
                            <span>Occurrence ${Z} · ${k.video_seek_ms==null?"No video mapping":`Seek ${k.video_seek_ms} ms`}</span>
                            <span>Sim tick ${k.sim_tick??"N/A"}</span>
                          </div>
                          ${k.data&&Object.keys(k.data).length?at(fe===null?"Event data":`${fe} controls`,k.data):""}
                        </div>
                      `}).join("")}
                </div>
              </div>

              <!-- TAB: Recorded Runtime Snapshot -->
              <div id="tab-runtime" style="${h==="runtime"?"display:block;":"display:none;"}">
                <!-- Provenance & Scope Alert -->
                <div class="notice-box info" style="margin-bottom: 10px; font-size: 12px;">
                  ${i.runtime_snapshot_timestamped?`<strong>Recorded Runtime Snapshot (${i.runtime.timestamp_ms??0}ms, tick ${i.runtime.sim_tick??0}):</strong> Historical snapshot does not silently interpolate state across frames.`:"<strong>Capture-Level Snapshot:</strong> No specific timestamp recorded; represents overall scenario initial state. Does not update with frame selection."}
                </div>

                <div style="margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center;">
                  <span style="font-weight: 600; font-size: 12px;">Recorded Runtime Objects</span>
                  <span class="badge badge-info">recorded_runtime</span>
                </div>

                <div style="display: flex; flex-direction: column; gap: 8px; max-height: 440px; overflow-y: auto;">
                  ${i.runtime.objects?Object.entries(i.runtime.objects).map(([k,D])=>at(`${k} · ${(D==null?void 0:D.provenance)||"recorded"}`,D)).join(""):'<div style="color: var(--text-muted); font-size: 12px;">No recorded objects in runtime.json</div>'}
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
                  ${l.length===0?'<div style="color: var(--text-muted); font-size: 12px;">No reviews recorded yet for this capture.</div>':l.map(k=>`
                            <div class="card" style="padding: 10px;">
                              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                                ${ct(k.decision)}
                                <span style="font-size: 11px; color: var(--text-muted);">${new Date(k.updated_at).toLocaleString()}</span>
                              </div>
                              <div style="font-size: 12px; font-weight: 600; margin-bottom: 4px;">By: ${X(k.reviewer)}</div>
                              ${k.observations?`<div style="font-size: 12px; margin-bottom: 4px;"><strong>Obs:</strong> ${X(k.observations)}</div>`:""}
                              ${k.hypotheses?`<div style="font-size: 12px; margin-bottom: 4px;"><strong>Hyp:</strong> ${X(k.hypotheses)}</div>`:""}
                              ${k.limitations?`<div style="font-size: 12px; margin-bottom: 4px; color: var(--text-muted);"><strong>Lim:</strong> ${X(k.limitations)}</div>`:""}

                              ${k.revisions&&k.revisions.length>1?`
                                <details style="margin-top: 6px; font-size: 11px; color: var(--text-muted);">
                                  <summary style="cursor: pointer;">${k.revisions.length} revision(s) in history</summary>
                                  <div style="padding-top: 4px; display: flex; flex-direction: column; gap: 4px;">
                                    ${k.revisions.map((D,K)=>`<div>#${K+1} (${D.decision}) by ${X(D.reviewer)} @ ${new Date(D.timestamp).toLocaleTimeString()}: ${X(D.observations||"no notes")}</div>`).join("")}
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
    `;const P=t.querySelector("#media-viewport-container"),A=t.querySelector("#play-pause-btn"),I=t.querySelector("#time-display"),B=t.querySelector("#playback-rate"),j=t.querySelector("#volume-slider"),O=t.querySelector("#fit-zoom-btn"),b=t.querySelector("#view-video-btn"),N=t.querySelector("#timeline-track"),F=t.querySelector("#timeline-playhead"),$=t.querySelector("#prev-frame-btn"),E=t.querySelector("#extract-frame-btn"),V=t.querySelector("#next-frame-btn"),Y=t.querySelector("#copy-cli-btn"),Q=t.querySelector("#crop-toolbar"),T=t.querySelector("#crop-x"),q=t.querySelector("#crop-y"),W=t.querySelector("#crop-w"),J=t.querySelector("#crop-h"),G=t.querySelector("#apply-crop-btn"),le=t.querySelector("#crop-ancestry");let ie=!r||r.kind==="video";B.value=String(S),j&&(j.value=String(v));const be=t.querySelector("#seek-clock"),ye=t.querySelector("#sim-clock");function de(){be.textContent=`Seek ${c} ms`,ye.textContent=p===null?"Sim clock N/A":`Sim tick ${p}${C===null?"":` · ${C} ms`}`,E.disabled||(E.textContent=`Extract Frame @ ${c}ms`)}function me(k,D=!1){var Z;x(k),D&&r&&(r=null,(Z=t.querySelector("#decoded-frame"))==null||Z.remove(),t.querySelector("#open-crop-modal-btn").disabled=!0,ie=!0,ne(),H());const K=P.querySelector("video");K&&(K.currentTime=k/1e3),F.style.left=`${d?k/d*100:0}%`,de()}function ne(){if(A.disabled=!ie||!i.video.available,B.disabled=A.disabled,j&&(j.disabled=A.disabled),ie){Q.style.display="none",b.style.display=r?"inline-flex":"none",P.innerHTML=`
          <video id="main-video" playsinline preload="auto" style="width: 100%; height: 100%; ${M?"object-fit: none;":"object-fit: contain;"}">
            <source src="${se.getMediaUrl((r==null?void 0:r.id)??i.video.artifact_id??`${e}_video`)}" type="video/mp4" />
          </video>
        `;const k=P.querySelector("#main-video");r||(k.currentTime=c/1e3),k.playbackRate=S,k.volume=v,A.textContent="Play",k.addEventListener("timeupdate",()=>{const D=Math.round(k.currentTime*1e3),K=k.duration||d/1e3||1;if(!r&&k.isConnected){x(D);const Ce=Math.min(100,Math.max(0,k.currentTime/K*100));F.style.left=`${Ce}%`}const Z=Math.floor(k.currentTime/60),ae=Math.floor(k.currentTime%60),fe=Math.floor(K/60),ve=Math.floor(K%60);I.textContent=`${Z}:${ae.toString().padStart(2,"0")} / ${fe}:${ve.toString().padStart(2,"0")}`,de()}),k.addEventListener("play",()=>{A.textContent="Pause"}),k.addEventListener("pause",()=>{A.textContent="Play"}),A.onclick=()=>{k.paused?k.play():k.pause()},B.onchange=()=>{k.playbackRate=S=Number(B.value)},j&&(j.oninput=()=>{k.volume=v=Number(j.value)})}else if(r&&r.kind==="image")b.style.display="inline-flex",Q.style.display="block",r.source_artifact_id?le.innerHTML="Parent "+ge(r.source_artifact_id):le.textContent="Root Frame",P.innerHTML=`
          <div style="position: relative; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;">
            <img id="active-image" src="${se.getMediaUrl(r.id)}" style="max-width: 100%; max-height: 100%; ${M?"object-fit: none;":"object-fit: contain;"} user-select: none;" />
            <canvas id="crop-canvas" class="crop-overlay-canvas"></canvas>
          </div>
        `,xe();else if(r){Q.style.display="none",b.style.display="inline-flex";const k=se.getMediaUrl(r.id);P.innerHTML=r.kind==="audio"?`<audio controls src="${k}"></audio>`:`<img src="${k}" alt="Derived evidence" style="max-width: 100%; max-height: 100%;">`}}ne(),de(),O.onclick=()=>{M=!M,ne()},b.onclick=()=>{ie=!0,r=null,o()};function xe(){const k=P.querySelector("#active-image"),D=P.querySelector("#crop-canvas");if(!k||!D)return;const K=D.getContext("2d");if(!K)return;function Z(){D.width=D.clientWidth,D.height=D.clientHeight,qe()}window.addEventListener("resize",Z),k.onload=Z,Z();let ae=!1,fe=0,ve=0,Ce=0,Je=0;function Xe(){const Re=D.width,je=D.height,_e=k.naturalWidth||1440,Te=k.naturalHeight||900,Le=Math.min(Re/_e,je/Te),Ee=_e*Le,Oe=Te*Le,Pe=(Re-Ee)/2,Ne=(je-Oe)/2;return{nW:_e,nH:Te,scale:Le,offsetX:Pe,offsetY:Ne,rW:Ee,rH:Oe}}function qe(){K.clearRect(0,0,D.width,D.height);const Re=parseInt(T.value,10)||0,je=parseInt(q.value,10)||0,_e=parseInt(W.value,10)||0,Te=parseInt(J.value,10)||0,Le=Xe(),Ee=Le.offsetX+Re*Le.scale,Oe=Le.offsetY+je*Le.scale,Pe=_e*Le.scale,Ne=Te*Le.scale;K.fillStyle="rgba(0, 0, 0, 0.4)",K.fillRect(0,0,D.width,D.height),K.clearRect(Ee,Oe,Pe,Ne),K.strokeStyle="#38bdf8",K.lineWidth=2,K.strokeRect(Ee,Oe,Pe,Ne)}D.onmousedown=Re=>{const je=D.getBoundingClientRect();fe=Re.clientX-je.left,ve=Re.clientY-je.top,ae=!0},D.onmousemove=Re=>{if(!ae)return;const je=D.getBoundingClientRect();Ce=Re.clientX-je.left,Je=Re.clientY-je.top;const _e=Xe(),Te=Math.min(fe,Ce),Le=Math.min(ve,Je),Ee=Math.abs(Ce-fe),Oe=Math.abs(Je-ve),Pe=Math.max(0,Math.round((Te-_e.offsetX)/_e.scale)),Ne=Math.max(0,Math.round((Le-_e.offsetY)/_e.scale)),mt=Math.min(_e.nW-Pe,Math.round(Ee/_e.scale)),vt=Math.min(_e.nH-Ne,Math.round(Oe/_e.scale));mt>0&&vt>0&&(T.value=String(Pe),q.value=String(Ne),W.value=String(mt),J.value=String(vt),qe())},D.onmouseup=()=>{ae=!1,qe()},[T,q,W,J].forEach(Re=>{Re.oninput=qe}),qe()}G.onclick=async()=>{if(!r)return;const k=parseInt(T.value,10),D=parseInt(q.value,10),K=parseInt(W.value,10),Z=parseInt(J.value,10);G.disabled=!0,G.textContent="Cropping...";try{const ae=await se.deriveCrop(r.id,[k,D,K,Z]);ae.artifact&&(i.artifacts.push(ae.artifact),r=ae.artifact,o())}catch(ae){alert(`Failed to create crop: ${ae.message}`)}finally{G.disabled=!1,G.textContent="Create Crop"}};function $e(k){h=k,t.querySelectorAll("[data-tab]").forEach(D=>{const K=D.dataset.tab===k;D.classList.toggle("active",K),t.querySelector("#tab-"+D.dataset.tab).style.display=K?"block":"none"})}function H(){t.querySelectorAll("[data-artifact-id]").forEach(k=>{const D=k.dataset.artifactId===((r==null?void 0:r.id)??i.video.artifact_id);k.setAttribute("aria-pressed",String(D)),k.parentElement.classList.toggle("evidence-selected",D)})}function ce(k){const D=i.events[k];f=D,D.video_seek_ms!=null&&me(D.video_seek_ms,!0);for(const K of N.querySelectorAll(".timeline-marker")){const Z=Number(K.dataset.eventIndex)===k;K.classList.toggle("active",Z),K.setAttribute("aria-pressed",String(Z))}for(const[K,Z]of[...t.querySelectorAll(".event-row")].entries())Z.classList.toggle("event-selected",K===k);$e("events")}N.onclick=k=>{const D=k.target.closest("[data-event-index]");if(D){ce(Number(D.dataset.eventIndex));return}const K=N.getBoundingClientRect(),Z=Math.max(0,Math.min(1,(k.clientX-K.left)/K.width));me(Math.round(Z*d),!0)},$.onclick=()=>me(Math.max(0,c-50),!0),V.onclick=()=>me(Math.min(d,c+50),!0),E.onclick=async()=>{E.disabled=!0,E.textContent="Extracting...";try{const k=await se.deriveFrame(e,c);k.artifact&&(i.artifacts.some(D=>D.id===k.artifact.id)||i.artifacts.push(k.artifact),r=k.artifact,ie=!1,o())}catch(k){alert(`Failed to extract frame: ${k.message}`)}finally{E.disabled=!1,de()}},Y.onclick=()=>{const k=`framediff frame ${e} --at-ms ${c}`;navigator.clipboard.writeText(k),Y.textContent="Copied!",setTimeout(()=>{Y.textContent="Copy CLI Cmd"},2e3)},t.querySelectorAll("[data-tab]").forEach(k=>{k.onclick=()=>$e(k.dataset.tab)}),t.querySelectorAll("[data-artifact-id]").forEach(k=>{k.onclick=()=>{var K;const D=i.artifacts.find(Z=>Z.id===k.dataset.artifactId);D&&(r=D.id===i.video.artifact_id?null:D,D.timestamp_ms!=null&&x(D.timestamp_ms),o(),(K=[...t.querySelectorAll("[data-artifact-id]")].find(Z=>Z.dataset.artifactId===D.id))==null||K.focus({preventScroll:!0}))}}),t.querySelectorAll("[data-event-list-index]").forEach(k=>{k.onclick=()=>ce(Number(k.dataset.eventListIndex))});const ee=t.querySelector("#save-review-btn");ee&&(ee.onclick=async()=>{const k=t.querySelector("#review-author").value||"reviewer",D=t.querySelector("#review-decision").value,K=t.querySelector("#review-obs").value,Z=t.querySelector("#review-hyp").value,ae=t.querySelector("#review-lim").value;ee.disabled=!0,ee.textContent="Saving...";try{(await se.saveReview({target_type:"capture",target_id:e,reviewer:k,decision:D,observations:K,hypotheses:Z,limitations:ae})).ok&&(l=(await se.listReviews({target_type:"capture",target_id:e})).reviews||[],h="reviews",o())}catch(fe){alert(`Failed to save review: ${fe.message}`)}finally{ee.disabled=!1,ee.textContent="Save Review Record"}})}o()}function ut(t,e){if(!e.length)return;const n=a("div","","media-viewport-tools"),i=e.map(y=>{const m=a("div","","media-viewport-scroll");return y.before(m),m.append(y),m.tabIndex=0,m.setAttribute("aria-label",y.alt||"Comparison image"),m}),l=y=>{t.classList.toggle("media-native",y),s.setAttribute("aria-pressed",String(!y)),d.setAttribute("aria-pressed",String(y));for(const m of i)m.scrollTo(0,0)},s=we("Fit",()=>l(!1)),d=we("1:1",()=>l(!0));d.title="Show one source pixel per CSS pixel",n.append(s,d),t.before(n),l(!1);for(const y of i)y.onscroll=()=>{for(const m of i){if(m===y)continue;const h=Math.min(y.scrollLeft,m.scrollWidth-m.clientWidth),r=Math.min(y.scrollTop,m.scrollHeight-m.clientHeight);(m.scrollLeft!==h||m.scrollTop!==r)&&m.scrollTo(h,r)}}}function Jt(t,e,n,i,l,s){var S;const d=se.getMediaUrl,y=[{key:"swipe",label:"Swipe",enabled:!!(e&&n)},{key:"still",label:"Side-by-Side",enabled:!!i},{key:"diff",label:"Pixel Diff",enabled:!!l},{key:"video",label:"Synced Video",enabled:!!s}],m=(S=y.find(v=>v.enabled))==null?void 0:S.key;t.innerHTML=`
    <div class="tabs-header compare-tabs" role="tablist" aria-label="Comparison mode">
      ${y.map(({key:v,label:M,enabled:L})=>`<button type="button" class="tab-btn" role="tab"
        id="cmp-tab-${v}" aria-controls="cmp-panel-${v}" aria-selected="false" tabindex="-1"
        data-mode="${v}" ${L?"":"disabled"}>${M}</button>`).join("")}
    </div>
    ${m?"":'<p class="notice-box">No comparison media available.</p>'}
    <section id="cmp-panel-swipe" role="tabpanel" aria-labelledby="cmp-tab-swipe" hidden>
      <div class="compare-stage">
        <div class="swipe-images">
          ${e&&n?`<img src="${d(e)}" alt="Baseline frame">
          <img src="${d(n)}" alt="Target frame" class="swipe-after">
          <div class="swipe-line" aria-hidden="true"></div>
          <input class="swipe-handle" aria-label="Baseline and target split" type="range" min="0" max="100" value="50">`:""}
        </div>
      </div>
      <div class="compare-controls"><span>Before</span>
        <label>Target opacity <input id="target-opacity" type="range" min="0" max="100" value="100"></label>
        <span>After</span></div>
    </section>
    <section id="cmp-panel-still" role="tabpanel" aria-labelledby="cmp-tab-still" hidden>
      <div class="compare-stage">${i?`<img src="${d(i.id)}" alt="Aligned baseline and target frames side by side">`:""}</div>
      ${i?`<div class="compare-controls"><a href="${d(i.id)}" target="_blank" rel="noopener">Full size</a></div>`:""}
    </section>
    <section id="cmp-panel-diff" role="tabpanel" aria-labelledby="cmp-tab-diff" hidden>
      <div class="compare-stage">
        <canvas role="img" aria-label="Pixel differences over the baseline frame"></canvas>
      </div>
      <div class="compare-controls">
        <output aria-live="polite"></output>
        <label>Threshold <input id="cmp-threshold" type="range" min="0" max="255" value="0"> <span>0</span></label>
        <label>Opacity <input id="cmp-opacity" type="range" min="0" max="100" value="100"></label>
        ${l?`<a href="${d(l.id)}" target="_blank" rel="noopener">Raw diff</a>`:""}
      </div>
    </section>
    <section id="cmp-panel-video" role="tabpanel" aria-labelledby="cmp-tab-video" hidden>
      <div class="compare-stage">${s?`<video controls playsinline preload="none" src="${d(s.id)}"></video>`:"No synchronized clip available"}</div>
    </section>
  `;const h=t.querySelector("#cmp-panel-still .compare-stage");h&&ut(h,[...h.querySelectorAll("img")]);const r=[...t.querySelectorAll("[data-mode]")].filter(v=>!v.disabled);let f=!1;function c(v){var M;for(const L of r){const u=L.dataset.mode===v;L.classList.toggle("active",u),L.setAttribute("aria-selected",String(u)),L.tabIndex=u?0:-1,t.querySelector("#cmp-panel-"+L.dataset.mode).hidden=!u}v!=="video"&&((M=t.querySelector("video"))==null||M.pause()),v==="diff"&&l&&!f&&(f=!0,Wt(t,d(l.id),e?d(e):""))}for(const[v,M]of r.entries())M.onclick=()=>c(M.dataset.mode),M.onkeydown=L=>{const u={ArrowLeft:(v+r.length-1)%r.length,ArrowRight:(v+1)%r.length,Home:0,End:r.length-1}[L.key];u!==void 0&&(L.preventDefault(),c(r[u].dataset.mode),r[u].focus())};m&&c(m);const p=t.querySelector(".swipe-handle"),C=t.querySelector("#target-opacity");C.oninput=()=>{p&&(p.value="0",p.parentElement.style.setProperty("--split","0%"),t.querySelector(".swipe-after").style.opacity=String(C.valueAsNumber/100))},p==null||p.addEventListener("input",()=>p.parentElement.style.setProperty("--split",p.value+"%"))}async function Wt(t,e,n){const i=t.querySelector("canvas"),l=t.querySelector("output"),s=t.querySelector("#cmp-threshold"),d=t.querySelector("#cmp-opacity"),y=async m=>{const h=new Image;return h.src=m,await h.decode(),h};l.textContent="Loading pixel differences…";try{let m=function(){let L=0;for(let u=0;u<C.length;u++){const R=C[u]>s.valueAsNumber;M.data[u*4]=255,M.data[u*4+1]=64,M.data[u*4+3]=R?255:0,R&&L++}v.putImageData(M,0,0),s.nextElementSibling.textContent=s.value,l.textContent=`${(L/C.length*100).toFixed(2)}% pixels changed · ${L.toLocaleString()} / ${C.length.toLocaleString()}`,h()},h=function(){c.clearRect(0,0,i.width,i.height),f&&c.drawImage(f,0,0),c.globalAlpha=d.valueAsNumber/100,c.drawImage(S,0,0),c.globalAlpha=1};const[r,f]=await Promise.all([y(e),n?y(n):null]);i.width=r.naturalWidth,i.height=r.naturalHeight;const c=i.getContext("2d");c.drawImage(r,0,0);const{data:p}=c.getImageData(0,0,i.width,i.height),C=new Uint8Array(i.width*i.height);for(let L=0;L<C.length;L++)C[L]=Math.max(p[L*4],p[L*4+1],p[L*4+2]);const S=document.createElement("canvas");S.width=i.width,S.height=i.height;const v=S.getContext("2d"),M=v.createImageData(i.width,i.height);s.oninput=m,d.oninput=h,m()}catch{l.textContent="Pixel metrics unavailable. Open the raw diff to inspect the artifact."}}async function Xt(t,e){var R,x,g;t.innerHTML=`
    <div class="container">
      <div style="text-align: center; padding: 60px; color: var(--text-muted);">
        Loading comparison tool...
      </div>
    </div>
  `;let n=[];try{n=(await se.listCaptures({limit:100})).captures}catch(o){t.innerHTML=`<div class="container"><div class="notice-box danger">Failed to list captures: ${X(o.message)}</div></div>`;return}let i=e.get("before")||((R=n[0])==null?void 0:R.capture_id)||"",l=e.get("after")||((x=n[1])==null?void 0:x.capture_id)||((g=n[0])==null?void 0:g.capture_id)||"",s=e.has("event")?"event":"manual",d=e.get("event")||"fountain_observed",y=0,m,h=0,r,f=36,c=!1,p=[],C=null,S=[];async function v(){if(!i||!l)return;const o=`${i}:${l}`;try{S=(await se.listReviews({target_type:"comparison",target_id:o})).reviews||[]}catch{}}async function M(){if(!(!i||!l)){c=!0,C=null,u();try{const o={before_capture_id:i,after_capture_id:l,generate_clip:!0,generate_diff:!0};s==="event"?(o.event_name=d,o.before_occurrence=y,o.after_occurrence=m??y):s==="sim_tick"?o.sim_tick=f:(o.before_ms=h,o.after_ms=r??h);const _=await se.deriveCompare(o);p=_.artifacts||[],C=_.metadata||null,await v()}catch(o){alert(`Comparison error: ${o.message}`)}finally{c=!1,u()}}}function L(){return S.length?`<div class="compare-review-history">
      <h3>Previous Comparison Reviews</h3>
      ${S.map(o=>`<div class="card">
        <div class="compare-review-meta">
          <span class="badge badge-${o.decision==="accepted"?"success":o.decision==="needs_work"?"danger":"neutral"}">
            ${X(o.decision.toUpperCase())}
          </span>
          <time>${new Date(o.updated_at).toLocaleString()}</time>
        </div>
        <div dir="auto">${X(o.reviewer)}</div>
        ${o.observations?`<div dir="auto">${X(o.observations)}</div>`:""}
        ${o.hypotheses?`<div dir="auto">${X(o.hypotheses)}</div>`:""}
        ${o.limitations?`<div dir="auto">${X(o.limitations)}</div>`:""}
      </div>`).join("")}
    </div>`:""}function u(){var F,$;const o=n.find(E=>E.capture_id===i),_=n.find(E=>E.capture_id===l),w=[];o&&_&&(o.scenario!==_.scenario&&w.push({severity:"warning",msg:`Scenario mismatch: '${o.scenario}' vs '${_.scenario}'`}),o.build!==_.build&&w.push({severity:"info",msg:`Different builds: ${o.build?ge(o.build,void 0,7):"unknown"} vs ${_.build?ge(_.build,void 0,7):"unknown"}`,markup:!0}),o.resolution&&_.resolution&&(o.resolution[0]!==_.resolution[0]||o.resolution[1]!==_.resolution[1])&&w.push({severity:"warning",msg:`Resolution mismatch: ${o.resolution.join("x")} vs ${_.resolution.join("x")}`}),o.seed!==_.seed&&w.push({severity:"info",msg:`Different RNG seed: ${o.seed} vs ${_.seed}`}));const U=p.find(E=>E.id.includes("cmp_sbs")),P=p.find(E=>E.id.includes("cmp_diff")||E.kind==="diff"),A=p.find(E=>E.kind==="video"&&E.id.includes("cmp_clip"));t.innerHTML=`
      <div class="container">
        <!-- Header -->
        <header class="workspace-heading"><h1>Capture Comparison</h1></header>

        <!-- Capture Selectors and Alignment Toolbar -->
        <details class="compare-setup" ${C?"":"open"}>
          <summary>${C?"Edit alignment and captures":"Captures and alignment"}</summary>
          <div class="compare-setup-fields">
          <div style="display: flex; gap: 16px; flex-wrap: wrap; margin-bottom: 16px;">
            <div style="flex: 1 1 240px;">
              <label for="before-select" style="font-size: 12px; font-weight: 600; display: block; margin-bottom: 4px;">Before (Baseline) Capture</label>
              <select id="before-select" ${c?"disabled":""} style="width: 100%;">
                ${n.map(E=>`<option dir="auto" value="${X(E.capture_id)}" ${E.capture_id===i?"selected":""}>
                        ${X(E.scenario||"default")} · ${X(E.capture_id)}
                      </option>`).join("")}
              </select>
            </div>
            <div style="flex: 1 1 240px;">
              <label for="after-select" style="font-size: 12px; font-weight: 600; display: block; margin-bottom: 4px;">After (Target) Capture</label>
              <select id="after-select" ${c?"disabled":""} style="width: 100%;">
                ${n.map(E=>`<option dir="auto" value="${X(E.capture_id)}" ${E.capture_id===l?"selected":""}>
                        ${X(E.scenario||"default")} · ${X(E.capture_id)}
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
                <input type="text" id="event-name-input" value="${X(d)}" style="width: 180px;" placeholder="e.g. fountain_observed" />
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
                <input type="number" id="after-ms-input" value="${r??""}" min="0" placeholder="Same as before" />
              </label>
            `}
            <button id="run-compare-btn" class="btn btn-primary" ${c?"disabled":""} style="margin-left: auto;">
              ${c?"Generating Comparison...":"Generate Aligned Comparison"}
            </button>
          </div>

          <!-- Compatibility Caveats Banner -->
          ${w.length>0?`
            <div style="display: flex; flex-direction: column; gap: 6px;">
              ${w.map(E=>`
                <div class="notice-box ${E.severity}" style="margin-bottom: 0; padding: 6px 12px; font-size: 12px;">
                  <span>&bull;</span>
                  <span>${E.markup?E.msg:X(E.msg)}</span>
                </div>
              `).join("")}
            </div>
          `:""}
          </div>
        </details>

        <!-- Comparison Results Area -->
        ${C?`
          <div style="display: flex; flex-direction: column; gap: 20px;">
            <!-- Alignment Metadata Bar -->
            <div class="compare-context">
              <a href="#/captures/${encodeURIComponent(i)}">Baseline · ${X(((F=o==null?void 0:o.build)==null?void 0:F.slice(0,8))??(o==null?void 0:o.scenario)??i)}</a>
              <a href="#/captures/${encodeURIComponent(l)}">Candidate · ${X((($=_==null?void 0:_.build)==null?void 0:$.slice(0,8))??(_==null?void 0:_.scenario)??l)}</a>
              <div><strong>Alignment Basis:</strong> <code>${X(C.alignment_basis)}</code></div>
              <div><strong>Before decoded frame</strong> <code>${X(C.before_timestamp_ms)}ms</code></div>
              <div><strong>After decoded frame</strong> <code>${X(C.after_timestamp_ms)}ms</code></div>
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
                <div id="cmp-previous-reviews">${L()}</div>
              </details>
            </div>
          </div>
        `:`
          <div class="card" style="text-align: center; padding: 48px 20px; color: var(--text-muted);">
            ${c?"Generating aligned media…":'Select captures and click "Generate Aligned Comparison" to begin.'}
          </div>
        `}
      </div>
    `;const I=t.querySelector("#compare-media");I&&C&&Jt(I,C.before_frame_artifact_id,C.after_frame_artifact_id,U,P,A);const B=t.querySelector("#before-select"),j=t.querySelector("#after-select"),O=t.querySelector("#align-mode-select"),b=t.querySelector("#run-compare-btn");B.onchange=()=>{i=B.value,C=null,u()},j.onchange=()=>{l=j.value,C=null,u()},O.onchange=()=>{s=O.value,u()},b.onclick=()=>{if(s==="event"){d=t.querySelector("#event-name-input").value,y=parseInt(t.querySelector("#event-occ-input").value,10)||0;const E=t.querySelector("#after-occ-input").value;m=E===""?void 0:Number(E)}else if(s==="sim_tick")f=parseInt(t.querySelector("#sim-tick-input").value,10)||0;else{h=parseInt(t.querySelector("#manual-ms-input").value,10)||0;const E=t.querySelector("#after-ms-input").value;r=E===""?void 0:Number(E)}M()};const N=t.querySelector("#save-cmp-review-btn");N&&(N.onclick=async()=>{const E=t.querySelector("#cmp-reviewer").value||"reviewer",V=t.querySelector("#cmp-decision").value,Y=t.querySelector("#cmp-obs").value,Q=t.querySelector("#cmp-hyp").value,T=t.querySelector("#cmp-lim").value,q=t.querySelector("#cmp-review-status"),W=t.querySelector("#cmp-previous-reviews"),J=`${C.before_capture_id??i}:${C.after_capture_id??l}`;q.textContent="",N.disabled=!0,N.textContent="Saving...";try{const{review:G}=await se.saveReview({target_type:"comparison",target_id:J,reviewer:E,decision:V,observations:Y,hypotheses:Q,limitations:T});W.isConnected&&(S=[G,...S.filter(le=>le.id!==G.id)],W.innerHTML=L(),q.textContent="Review saved.")}catch(G){q.textContent=`Failed saving review: ${G.message}`}finally{N.textContent="Save Comparison Review",N.disabled=!1}})}u()}let Ke=!1;async function Lt(t,e){const n=window.location.hash,i=a("section","","replay-page");t.replaceChildren(i),i.append(a("h1","Game replay"));const l=a("p","Loading replay…");l.setAttribute("role","status"),i.append(l);try{const s=await pt();if(!i.isConnected)return;if(l.textContent="",s.build){const b=a("p","","recorded-build");b.innerHTML="Recorded build "+ge(s.build),l.before(b)}const d=e.get("view")||s.start,y=Object.prototype.hasOwnProperty.call(s.views,d)?s.views[d]:void 0,m=a("div","","replay-layout"),h=a("aside","","replay-directory"),r=a("input");r.type="search",r.placeholder="Find a view",r.setAttribute("aria-label","Find a view");const f=a("ul"),c=Object.values(s.views).map(b=>{const N=a("li"),F=z(b.label,b.link);return b.key===d&&F.setAttribute("aria-current","page"),N.append(F),{row:N,text:`${b.label} ${b.key} ${b.screen} ${b.phase||""}`.toLowerCase()}});f.append(...c.map(({row:b})=>b)),r.oninput=()=>{const b=r.value.trim().toLowerCase();for(const{row:N,text:F}of c)N.hidden=!F.includes(b)},h.onkeydown=b=>{if(b.key!=="ArrowUp"&&b.key!=="ArrowDown")return;const N=b.target;if(N!==r&&!f.contains(N))return;const F=[...f.querySelectorAll("li:not([hidden]) a")];if(!F.length)return;b.preventDefault();const $=F.indexOf(N),E=b.key==="ArrowDown"?0:F.length-1,V=$===-1?E:Math.max(0,Math.min(F.length-1,$+(b.key==="ArrowDown"?1:-1)));F[V].focus()};const p=a("details");p.append(a("summary","Full recordings"));for(const b of s.journeys)p.append(z(b.key.replaceAll("-"," "),b.link));h.append(r,f,p);const C=a("div","","replay-player");if(m.append(h,C),i.append(m),!y){l.textContent="Choose a recorded view from the list.";return}const S=a("nav","","replay-breadcrumb");S.setAttribute("aria-label","Replay path");const v=[s.start],M=new Map([[s.start,null]]);for(const b of v){if(b===d)break;for(const N of s.views[b].actions)M.has(N.target)||(M.set(N.target,b),v.push(N.target))}const L=[d];for(let b=M.get(d);b;b=M.get(b))L.unshift(b);for(const b of L)if(b===d){const N=a("span",y.label);N.setAttribute("aria-current","page"),S.append(N)}else{const N=a("span","›");N.setAttribute("aria-hidden","true"),S.append(z(s.views[b].label,s.views[b].link),N)}const u=a("div","","replay-stage");u.classList.toggle("show-hotspots",Ke);const[R,x]=y.size;u.style.aspectRatio=`${R} / ${x}`;const g=a("img");g.src=se.getMediaUrl(y.poster),g.alt=y.label,u.append(g);const o=a("div","","replay-controls"),_=a("div","","replay-controls"),w=a("span");w.setAttribute("role","status");const U=we("Recapture this view",async()=>{U.disabled=!0,w.textContent="Recording view…";try{const{job_id:b}=await Ut(y.key);for(;i.isConnected;){const{job:N}=await se.getJob(b);if(N.status==="failed")throw new Error(N.error);if(N.status==="succeeded"){w.replaceChildren(z("Open fresh capture",N.result.capture_link));break}await new Promise(F=>setTimeout(F,1e3))}}catch(b){w.textContent=String(b instanceof Error?b.message:b)}finally{U.disabled=!1}});_.append(z("Open source capture",y.capture_link),U,w);const P=a("div","","replay-stage-header"),A=a("label","","hotspot-toggle"),I=a("input");I.type="checkbox",I.checked=Ke,I.onchange=()=>{Ke=I.checked,u.classList.toggle("show-hotspots",Ke)},A.append(I,"Show Hotspots"),P.append(S),y.actions.some(b=>b.rect)&&P.append(A),C.append(P,u,o,_);let B;const j=b=>{if(B)return;const N=s.views[b.target];l.textContent=`Loading ${b.label}…`;const F=a("video");B=F,F.src=se.getMediaUrl(b.clip),F.playsInline=!0,F.controls=!0;const $=()=>{!i.isConnected||window.location.hash!==n||(n===N.link?Lt(t,new URLSearchParams({view:N.key})):window.location.hash=N.link)};F.onended=$,F.onplaying=()=>{l.textContent=`Playing ${b.label}…`};const E=z(`Continue to ${N.label}`,N.link);E.className="btn btn-sm",E.onclick=Y=>{n!==N.link||Y.metaKey||Y.ctrlKey||Y.shiftKey||Y.altKey||(Y.preventDefault(),$())};const V=()=>{l.textContent="Playback failed. You can still open the recorded destination."};F.onerror=V,A.hidden=!0,u.replaceChildren(F),o.replaceChildren(E),F.focus({preventScroll:!0}),F.play().catch(Y=>{Y.name==="NotAllowedError"&&!F.error?l.textContent=`Press Play to watch ${b.label}.`:V()})};for(const b of y.actions){const N=s.views[b.target],F=()=>j(b),$=we(b.label,F);if($.title=`Open ${N.label}`,o.append($),!b.rect)continue;const[E,V,Y,Q]=b.rect,T=we("",F);T.className="replay-hotspot",T.dir="auto",T.setAttribute("aria-label",b.label),T.title=b.label,Object.assign(T.style,{left:`${E/R*100}%`,top:`${V/x*100}%`,width:`${Y/R*100}%`,height:`${Q/x*100}%`}),u.append(T)}const O=e.get("input");if(O!==null){const b=y.actions.find(N=>N.input===O);b?j(b):l.textContent="This action is no longer recorded for this view."}}catch(s){l.textContent=String(s instanceof Error?s.message:s)}}function Yt(t){let e=[],n=null,i="",l="";t.innerHTML=`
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
  `;const s=t.querySelector("#refresh-ops-btn"),d=t.querySelector("#caller-filter"),y=t.querySelector("#status-filter"),m=t.querySelector("#ops-content");async function h(){try{e=(await se.listOperations({limit:100})).operations||[],r()}catch(f){m.innerHTML=`<div class="notice-box danger">Failed loading operations: ${X(f.message)}</div>`}}function r(){const f=e.filter(p=>!(i&&p.caller!==i||l&&p.status!==l));if(f.length===0){m.innerHTML=`
        <div class="card" style="text-align: center; padding: 40px 20px; color: var(--text-muted);">
          No operations recorded matching filters.
        </div>
      `;return}const c=f.map(p=>{const C=n===p.id;let S=`<span class="badge badge-neutral">${p.status}</span>`;p.status==="succeeded"?S='<span class="badge badge-success">SUCCEEDED</span>':p.status==="failed"?S='<span class="badge badge-danger">FAILED</span>':p.status==="running"?S='<span class="badge badge-warning">RUNNING</span>':p.status==="interrupted"&&(S='<span class="badge badge-danger">INTERRUPTED</span>');const v=p.caller==="cli"?'<span class="badge badge-neutral" style="font-weight: 600;">CLI</span>':'<span class="badge badge-info" style="font-weight: 600;">UI</span>',M=p.duration_ms!==null&&p.duration_ms!==void 0?`${p.duration_ms}ms`:"-";return`
          <tr data-op-row-id="${X(p.id)}">
            <td>${ge(p.id)}</td>
            <td dir="auto">
              <button type="button" class="btn btn-sm" data-expand-op aria-expanded="${C}">${X(p.name)}</button>
              <span class="activity-summary" dir="auto" title="${X(gt(p))}">${X(gt(p))}</span>
            </td>
            <td>${v}</td>
            <td>
              ${p.capture_id?ge(p.capture_id,"#/captures/"+encodeURIComponent(p.capture_id)):'<span style="color: var(--text-muted);">-</span>'}
            </td>
            <td>${S}</td>
            <td style="font-size: 11px; color: var(--text-muted);">${X(p.stage||"-")}</td>
            <td style="font-family: var(--font-mono); font-size: 11px;">${M}</td>
            <td style="font-size: 11px; color: var(--text-muted); white-space: nowrap;">
              ${new Date(p.started_at).toLocaleTimeString()}
            </td>
          </tr>
          ${C?`
            <tr style="background-color: var(--bg-surface-alt);">
              <td colspan="8" style="padding: 14px;">
                <div style="display: flex; flex-direction: column; gap: 8px;">
                  <div class="activity-payloads">
                    ${at("Input parameters",p.inputs)}
                    ${at("Output results",p.outputs)}
                  </div>
                  ${p.error?`
                    <div class="notice-box danger" style="margin-bottom: 0;">
                      <strong>Error:</strong> ${X(p.error)}
                    </div>
                  `:""}
                  ${p.artifact_ids&&p.artifact_ids.length>0?`
                    <div style="font-size: 12px;">
                      <strong>Generated Artifacts:</strong>
                      <div class="activity-artifacts">${p.artifact_ids.map(L=>ge(L,se.getMediaUrl(L))).join("")}</div>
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
    `,m.querySelectorAll("[data-op-row-id]").forEach(p=>{p.addEventListener("click",C=>{var M,L;const S=C.target.closest("button, a");if(S&&!S.hasAttribute("data-expand-op"))return;const v=p.dataset.opRowId;n=n===v?null:v,r(),S&&((L=(M=[...m.querySelectorAll("[data-op-row-id]")].find(u=>u.dataset.opRowId===v))==null?void 0:M.querySelector("[data-expand-op]"))==null||L.focus())})})}s.onclick=()=>h(),d.onchange=()=>{i=d.value,r()},y.onchange=()=>{l=y.value,r()},h()}function gt(t){const e=t.inputs;if(t.name==="compare_captures"){const n=e.before_ms??e.at_ms??0,i=e.after_ms??e.at_ms??n,l=e.event_occurrence??0,s=e.event_name?`${e.event_name} · occurrence ${e.before_occurrence??l} vs ${e.after_occurrence??l}`:e.sim_tick!=null?`Tick ${e.sim_tick}`:`${n}ms vs ${i}ms`,d=[e.generate_clip&&"clip",e.generate_diff&&"diff"].filter(Boolean).join(" + ");return[s,d].filter(Boolean).join(" · ")}return e.at_ms!=null?`${e.at_ms}ms`:e.from_ms!=null&&e.to_ms!=null?`${e.from_ms}–${e.to_ms}ms`:Object.entries(e).filter(([n,i])=>n!=="capture_id"&&(typeof i=="string"||typeof i=="number")).slice(0,2).map(([n,i])=>`${n.replaceAll("_"," ")} ${typeof i=="string"?nt(i):i}`).join(" · ")}function At(t,e){return te(t,{rev:e.revision,obs:e.id,variant:e.variant_key,compare:null,frame:null,pair:null,crop:null,decision:null})}function it(t,e,n,i,l){var h;const s=a("figure"),d=((h=n.frame)==null?void 0:h.actual_ms)??n.at_ms;if(n.end_ms!==void 0){const r=a("video");r.controls=!0,r.preload="metadata";const f=(d??0)/1e3,c=n.end_ms/1e3;r.src=Ve(t.id,n)+`#t=${f},${c}`,r.ontimeupdate=()=>{r.currentTime>=c&&r.pause()},r.onplay=()=>{(r.currentTime<f||r.currentTime>=c-.01)&&(r.currentTime=f)},s.append(r)}else s.append(He(t.id,n,void 0,l));const y=d===void 0?"":` · ${d.toFixed(1)}${n.end_ms===void 0?"":"–"+n.end_ms} ms`,m=a("figcaption",`${i} · ${n.revision}${y} · `);return m.append(z("Open original",At(e,n))),s.append(m),s}function De(t,e="",n,i){const l=a("input");l.type="number",l.step="any",l.min=n,i!==void 0&&(l.max=i),l.value=e,l.setAttribute("aria-label",t);const s=a("label",t);return s.append(l),{field:l,label:s}}function st(t,e=""){const n=a("input");n.value=e,n.setAttribute("aria-label",t);const i=a("label",t);return i.append(n),{field:n,label:i}}function Mt(t,e,n,i){const l=a("form","","history-tools"),s=a("select");s.setAttribute("aria-label","Motion alignment"),s.add(new Option("Common input or event","event")),s.add(new Option("Manual anchors","manual"));const d=st("Input or event",n.event===i.event?n.event:""),y=De("Event occurrence (zero-based)","0","0");y.field.step="1";const m=De("Baseline anchor (ms)","","0"),h=De("Candidate anchor (ms)","","0"),r=st("Manual anchor label"),f=De("Maximum sample gap (ms)","","0"),c=()=>{const M=s.value==="manual";for(const L of[m,h,r])L.label.hidden=!M,L.field.required=M;for(const L of[d,y])L.label.hidden=M,L.field.required=!M};c(),s.onchange=c;const p=a("button","Align motion","btn btn-sm"),C=a("input");C.type="checkbox";const S=a("label","Plot center of visual changes ");S.append(C),l.append(s,d.label,y.label,m.label,h.label,r.label,f.label,S,p);const v=a("div");l.onsubmit=async M=>{var u,R,x;M.preventDefault();const L=new URLSearchParams({project:e.id,before:n.id,after:i.id});s.value==="manual"?(L.set("before_anchor_ms",m.field.value),L.set("after_anchor_ms",h.field.value),L.set("manual_label",r.field.value.trim())):(L.set("event",d.field.value.trim()),L.set("occurrence",y.field.value)),C.checked&&L.set("trajectory","true"),f.field.value&&L.set("max_gap_ms",f.field.value),p.disabled=!0,v.replaceChildren(a("p","Aligning original timelines…"));try{const g=await ue("motion?"+L),o=b=>b==null?"Unknown":`${Number(b.toFixed(3))} ms`,_=g.alignment_method?` · ${oe(g.alignment_method)}`:"";v.replaceChildren(a("p",`${oe(g.status)}${_}${g.manual_label?" · "+g.manual_label:""}`)),g.reason&&v.append(a("p",g.reason)),g.onset_delta_ms!=null&&v.append(a("p",`Candidate onset shift ${o(g.onset_delta_ms)}`));const w=a("table","","history-motion-table"),U=a("tr");for(const b of["Measure","Baseline","Candidate"])U.append(a("th",b));const P=a("thead");P.append(U);const A=a("tbody"),I=[g.before,g.after],B=[...t.querySelectorAll("video")];if(g.before&&g.after&&B.length===2){const b=[g.before.anchor_ms,g.after.anchor_ms],N=[n,i].map((E,V)=>{var Y;return(((Y=E.frame)==null?void 0:Y.actual_ms)??E.at_ms??0)-b[V]}),F=Math.max(...N),$=Math.min(n.end_ms-b[0],i.end_ms-b[1]);if($>F){const E=a("button","Play aligned intervals","btn btn-sm");E.onclick=async()=>{const V=()=>B.forEach(Y=>Y.pause());B.forEach((Y,Q)=>{Y.currentTime=(F+b[Q])/1e3,Y.addEventListener("pause",V,{once:!0})});try{await Promise.all(B.map(Q=>Q.play()));const Y=()=>{if(B.some(q=>q.paused)||!E.isConnected)return V();const Q=B[0].currentTime*1e3-b[0];if(Q>=$)return V();const T=(Q+b[1])/1e3;Math.abs(B[1].currentTime-T)>.05&&!B[1].seeking&&(B[1].currentTime=T),requestAnimationFrame(Y)};Y()}catch(Y){V(),v.append(a("p",String(Y)))}},v.append(E)}}const j=b=>b?b.map(o).join(" to "):"Unknown",O=[["Recorded frame interval (mean / p95)",b=>{var N,F;return[(N=b.recorded_pacing)==null?void 0:N.mean_ms,(F=b.recorded_pacing)==null?void 0:F.p95_ms].map(o).join(" / ")}],["Original timeline",b=>oe(b.timing_domain??"unknown")],["Anchor",b=>o(b.anchor_ms)],["Onset after anchor",b=>o(b.onset_ms)],["Onset sampling bounds",b=>j(b.onset_range_ms)],["Active duration",b=>o(b.duration_ms)],["Recovery after anchor",b=>o(b.recovery_ms)],["Recovery sampling bounds",b=>j(b.recovery_range_ms)],["Sampling gaps (original timeline)",b=>b.sampling_gaps.map(N=>j([N.from_ms,N.to_ms])).join(", ")||"None"]];for(const[b,N]of O){const F=a("tr"),$=a("th",b);$.scope="row",F.append($,...I.map(E=>a("td",E?N(E):"Unknown"))),A.append(F)}w.append(P,A),v.append(w);for(const[b,N]of I.entries()){if(!N)continue;const F=a("details"),$=b===0?"Baseline":"Candidate",E=b===0?n:i;if((u=N.change_centroids)!=null&&u.length){const{width:Y,height:Q}=E.media,T=a("figure"),q=a("figcaption",$+" · Center of changes relative to pre-event frame"),W=re("svg",{viewBox:"0 0 "+Y+" "+Q,width:"100%",role:"img","aria-label":q.textContent});W.style.maxWidth="32rem",W.append(re("image",{href:Ve(e.id,E,E.frame.identity.ordinal),width:Y,height:Q}),re("polyline",{points:N.change_centroids.map(J=>[J.x,J.y].join(",")).join(" "),fill:"none",stroke:"#ffbd3f","stroke-width":Y/300}));for(const J of N.change_centroids){const G=re("circle",{cx:J.x,cy:J.y,r:Y/150,fill:"#00dbff"});G.append(re("title",{},o(J.aligned_ms))),W.append(G)}T.append(q,W),v.append(T)}const V=a("ul");for(const Y of N.frames){const Q=a("li",`${o(Y.video_ms)} original · ${o(Y.aligned_ms)} aligned · `);Q.append(z(`Frame ${Y.ordinal}`,Ve(e.id,E,Y.ordinal))),Y.ordinal<(((R=E.frame)==null?void 0:R.identity.ordinal)??0)&&((x=Q.lastChild)==null||x.remove()),V.append(Q)}F.append(a("summary",`${$} original and aligned frame times`),V),v.append(F)}}catch(g){v.replaceChildren(a("p",String(g),"notice-box danger"))}finally{p.disabled=!1}},t.append(a("h4","Motion alignment"),l,v)}function Gt(t,e,n,i,l,s){const d=a("details","","history-edit");d.append(a("summary","Set pixel masks and tolerances"));const y=a("form","","history-tools"),m=st("Native masks [x, y, width, height]",JSON.stringify((s==null?void 0:s.masks)??[])),h=De("Channel tolerance (0–255)",String((s==null?void 0:s.channel_tolerance)??0),"0","255");h.field.step="1";const r=De("Allowed changed pixels (%)",String(((s==null?void 0:s.allowed_changed_ratio)??0)*100),"0","100"),f=st("Policy reason");f.field.required=!0;const c=a("output"),p=a("button","Save pixel policy","btn btn-sm");y.append(m.label,h.label,r.label,f.label,p,c),y.onsubmit=async C=>{C.preventDefault(),p.disabled=!0;try{await Fe("policy?"+new URLSearchParams({project:e.id,rev:l}),{subject:i,variant:n.variant,masks:JSON.parse(m.field.value),channel_tolerance:Number(h.field.value),allowed_changed_ratio:Number(r.field.value)/100,reason:f.field.value.trim()}),location.reload()}catch(S){c.textContent=String(S),p.disabled=!1}},d.append(y),t.append(d)}async function Kt(t,e,n,i,l){var M,L,u,R;const s=e.get("rev"),d=a("details","","history-comparison");d.open=e.has("compare"),d.append(a("summary","Compare revisions")),t.append(d);const y=a("form","","history-tools"),m=a("select");m.setAttribute("aria-label","Comparison mode");for(const[x,g]of[["previous","Previous recorded version"],["pair","Revision pair"],["merge_base","Against merge base"],["approved","Against approved evidence"]])m.add(new Option(g,x));m.value=e.get("compare")||"previous";const h=a("select");h.setAttribute("aria-label","Comparison target");const r=()=>{h.hidden=m.value==="previous";const g=(m.value==="approved"?n.refs.filter(o=>o.kind==="branch"):n.refs).map(o=>[o.name,`${o.kind} · ${o.name}`]);m.value!=="approved"&&g.push(...n.revisions.filter(o=>o!==s).map(o=>[o,o])),h.replaceChildren(...g.map(([o,_])=>new Option(_,o))),g.some(([o])=>o===e.get("against"))&&(h.value=e.get("against"))};r(),m.onchange=r;const f=a("button","Compare","btn btn-sm");y.append(m,h,f),y.onsubmit=x=>{x.preventDefault(),(h.hidden||h.value)&&(location.hash=te(e,{compare:m.value,against:h.hidden?null:h.value,pixelView:null,pair:null}))},d.append(y);const c=e.get("compare"),p=e.get("against");if(!c||c!=="previous"&&!p)return;const C=e.get("pixelView")||"pair",S=C==="crop",v=new URLSearchParams({project:n.id,head:s,subject:i.id,mode:c,crop:String(S)});p&&v.set(c==="approved"?"branch":"base",p),e.has("variant")&&v.set("variant",e.get("variant")),(l==null?void 0:l.revision)===s&&i.history.some(x=>x.id===l.id)&&(!e.has("variant")||e.get("variant")===l.variant_key)&&v.set("head_observation",l.id);try{const x=await ue("compare?"+v);d.append(a("p",`Comparison · ${oe(x.status)}`)),x.reason&&d.append(a("p",x.reason));for(const A of x.first_observed_changes){const I=(M=A.unobserved_revisions)!=null&&M.length?` · Unsampled revisions ${A.unobserved_revisions.join(", ")}`:"",B=A.previous_revisions.join(", "),j=a("p","First observed change at ");j.append(z(A.revision,A.address),` · Previous samples ${B}${I}`),d.append(j)}if(x.status==="conflict"&&((L=x.approved_reference)!=null&&L.alternatives.length)){const A=a("ul");for(const I of x.approved_reference.alternatives){const B=a("li");B.append(z(`${I.branch} · ${oe(I.action)} · ${I.observation}`,te(e,{decision:I.id,compare:null}))),A.append(B)}d.append(A)}for(const[A,I]of[["Baseline",x.base],["Candidate",x.head]]){if(I!=null&&I.exact)continue;const B=a("p",`${A} · No exact evidence${I!=null&&I.revision?` at ${I.revision}`:""}. `,"history-gap");for(const[j,O]of((I==null?void 0:I.nearest_ancestors)??[]).entries())j&&B.append(" · "),B.append(z("View ancestor at "+O.revision,At(e,O)));d.append(B)}const g=(u=x.base)==null?void 0:u.exact,o=x.head.exact;if(!g||!o)return;const _=a("div","","history-native-pair"),w=x.pixels,U=g.end_ms!==void 0&&o.end_ms!==void 0;w&&d.append(pe("Pixel view",[["pair","Side by side"],["overlay","Overlay"],["swipe","Swipe"],["diff","Diff"],["crop","Marked region"]],C,A=>{location.hash=te(e,{pixelView:A})}));const P=(w==null?void 0:w.visuals)&&(C==="overlay"||C==="swipe");if(P){_.className="compare-stage";const A=a("div","","swipe-images"),I=He(n.id,o),B=a("input");if(B.type="range",B.value="50",A.append(He(n.id,g),I),C==="swipe")I.className="swipe-after",B.className="swipe-handle",B.setAttribute("aria-label","Baseline and candidate split"),B.oninput=()=>A.style.setProperty("--split",B.value+"%"),A.append(a("div","","swipe-line"),B);else{const j=a("label","Candidate opacity ");I.style.opacity="0.5",B.oninput=()=>{I.style.opacity=String(B.valueAsNumber/100)},j.append(B),d.append(j)}_.append(A)}else if(w!=null&&w.visuals&&C==="diff"){const A=a("img");A.alt="Pixel differences above tolerance",A.src=w.visuals[C],_.append(A)}else _.append(it(n,e,g,"Baseline",S&&(w==null?void 0:w.status)==="compared"),it(n,e,o,"Candidate",S&&(w==null?void 0:w.status)==="compared"));if(d.append(_),P||ut(_,[..._.querySelectorAll("img")]),U&&Mt(d,n,g,o),w){if(w.status==="compared"){d.append(a("p",`${(R=w.dimensions)==null?void 0:R.join(" × ")} native pixels · ${w.changed_pixels} of ${w.compared_pixels} changed · ${w.masked_pixels} masked`),a("p",w.nominate_for_review?"Pixel changes exceed the review tolerance.":"Pixel changes within tolerance.")),w.global_luminance_ssim!=null&&d.append(a("p","Global luminance SSIM · "+w.global_luminance_ssim.toFixed(4)));for(const[A,I]of Object.entries(w.variation??{})){if(!I.repeats)continue;const B=j=>`${(j*100).toPrecision(3)}%`;d.append(a("p",`${A} repeat variation · ${I.repeats} independent runs · ${B(I.min_changed_ratio)}–${B(I.max_changed_ratio)}`))}}else d.append(a("p",`Pixels · ${oe(w.status)}${w.reason?" · "+w.reason:""}`,"history-gap"));w.policy&&d.append(a("p",`Policy from ${w.policy.revision} · ${w.policy.reason}`)),Gt(d,n,o,i.id,s,w.policy)}}catch(x){d.append(a("p",String(x),"notice-box danger"))}}const jt=t=>t.refs.filter(e=>e.kind==="branch");function ft(t,e){return te(t,{decision:e.id,compare:null,reviewQueue:null})}function Qt(t,e){return te(t,{rev:e.revision,subject:e.subject,variant:e.variant_key,obs:e.observation,frame:null,pair:null,crop:null,compare:null,decision:null,reviewQueue:null})}function qt(t,e){const n=a("li");return n.append(z(`${oe(e.action)} · ${e.reviewer} · ${e.branch} · ${e.revision}`,ft(t,e)),a("p",e.reason),z("Open reviewed evidence",Qt(t,e))),n}async function Zt(t,e,n){var r;const i=jt(n);if(!i.length&&!e.has("decision"))return;const l=a("details","","history-review");l.open=e.has("reviewQueue")||e.has("decision"),l.append(a("summary","Review queue")),t.append(l);const s=e.get("reviewBranch")||((r=i.find(f=>f.rev===e.get("rev")))==null?void 0:r.name)||"",d=a("div","","history-tools");d.append(pe("Review branch",[["","Select branch"],...i.map(f=>[f.name,f.name])],s,f=>{const c=i.find(p=>p.name===f);location.hash=te(e,{reviewBranch:f,rev:(c==null?void 0:c.rev)??e.get("rev"),reviewQueue:"1",decision:null,obs:null,frame:null,pair:null,crop:null})})),l.append(d);const y=e.get("decision");if(y)try{const f=await ue("decisions/"+encodeURIComponent(y)+"?"+new URLSearchParams({project:n.id})),c=a("ul");c.append(qt(e,f));const p=a("p");p.innerHTML="Artifact SHA-256 "+ge(f.artifact),l.append(a("h3","Saved decision"),c,p,a("p",new Date(f.created_at).toLocaleString()),z("Decision JSON",f.address))}catch(f){l.append(a("p",String(f),"notice-box danger"))}if(!s)return;const m=a("div");l.append(m);const h=async()=>{if(!(!l.open||m.childElementCount)){m.append(a("p",`Loading ${s}…`));try{const f=new URLSearchParams({project:n.id,branch:s}),c=await ue("review-queue?"+f),p=a("ul","","subject-list");for(const C of c.items){const S=a("li");S.append(z(C.key,te(e,{rev:c.revision,subject:C.subject,obs:C.observation.id,variant:C.observation.variant_key,frame:null,pair:null,crop:null,reviewBranch:s,reviewQueue:null,decision:null,compare:null})),a("span",`${oe(C.status)} · ${C.observation.variant_key}`)),C.decision&&S.append(z("View decision",ft(e,C.decision))),p.append(S)}m.replaceChildren(a("p",`${s} · ${c.revision}`),c.items.length?p:a("p","No observations to review at this branch head."))}catch(f){m.replaceChildren(a("p",String(f),"notice-box danger"))}}};l.ontoggle=()=>{h()},h()}async function Tt(t,e,n,i,l,s,d,y){var B,j;const m=jt(n);if(!m.length)return;const h=e.get("rev"),r=e.get("reviewBranch")||((B=m.find(O=>O.rev===h))==null?void 0:B.name)||"",f=m.find(O=>O.name===r),c=e.get("variant")??(l==null?void 0:l.variant_key),p=a("section","","history-review");if(p.append(a("h3","Approved evidence")),t.append(p),!f||!c){p.append(a("p","Choose a review branch and a variant to see its approved evidence."));return}const C=new URLSearchParams({project:n.id,branch:r,subject:i.id,variant:c});let S;const v=f.rev===h;try{S=await ue("approved?"+C)}catch(O){p.append(a("p",String(O),"notice-box danger"));return}p.append(a("p",`${r} · ${oe(S.status)}`),z("Current reference JSON",S.address));const M=S.reference?[S.reference]:S.alternatives;if(M.length){const O=a("ul");O.append(...M.map(b=>qt(e,b))),p.append(O)}if(!v){p.append(z("Review at branch head",te(e,{rev:f.rev,obs:null,frame:null,pair:null,crop:null,compare:null,decision:null})));return}if(y!==void 0&&y!==(((j=S.reference)==null?void 0:j.id)??null)){if(p.append(a("p","The reference changed while opening this review.")),d){const O=a("button","Refresh reference","btn btn-sm");O.onclick=d,p.append(O)}return}const L=(l==null?void 0:l.variant_key)===c&&i.history.some(O=>O.id===l.id)?l:null,u=new Map;L&&u.set(L.id,`Selected evidence from ${L.revision} · ${L.id}`);for(const O of M)u.has(O.observation)||u.set(O.observation,`${O.branch} · ${O.observation}`);if(!u.size)return;const R=a("form","","history-tools"),x=[];if(L&&x.push(["request_changes","Request changes"]),L&&(S.status==="unapproved"||S.status==="withdrawn")&&x.push(["approve","Approve"]),(S.status==="approved"||S.status==="conflict")&&x.push(["supersede",S.status==="conflict"?"Resolve approval conflict":"Supersede approval"],["withdraw","Withdraw approval"]),!x.length)return;let g=x[0][0],o=u.keys().next().value;const _=a("input");_.required=!0,_.placeholder="Reviewer",_.setAttribute("aria-label","Reviewer");const w=a("textarea");w.required=!0,w.placeholder="Reason for decision",w.setAttribute("aria-label","Decision reason");const U=`review-draft:${n.id}:${r}:${(L==null?void 0:L.id)??h}`,P=JSON.parse(sessionStorage.getItem(U)??"{}");_.value=P.reviewer??"",w.value=P.reason??"",R.oninput=()=>sessionStorage.setItem(U,JSON.stringify({reviewer:_.value,reason:w.value}));const A=a("button","Save decision","btn btn-sm"),I=a("output");R.append(pe("Review action",x,g,O=>{g=O}),pe("Evidence for decision",[...u],o,O=>{o=O}),_,w,A,I),R.onsubmit=async O=>{O.preventDefault(),A.disabled=!0;try{const b=new URLSearchParams({project:n.id,rev:h,branch:r}),N=await Fe("review?"+b,{action:g,observation:o,subject:i.id,reviewer:_.value.trim(),reason:w.value.trim(),expected:S.expected});if(sessionStorage.removeItem(U),s){s(N);return}const F=ft(e,N);location.hash===F?location.reload():location.hash=F}catch(b){if(I.textContent=String(b),A.disabled=!1,I.textContent.startsWith("Error: Approved evidence changed.")){const N=a("button","Refresh reference","btn btn-sm");N.type="button",N.onclick=()=>{sessionStorage.setItem(U,JSON.stringify({reviewer:_.value,reason:w.value})),d?d():location.reload()},R.append(N)}}},p.append(R)}function en(t,e){const n=a("details");n.append(a("summary","Subject history")),t.append(n);const i=new URLSearchParams({project:e.get("project"),subject:e.get("subject"),rev:e.get("rev")}),l=a("p");l.setAttribute("role","status");const s=a("ul"),d=we("Next samples",()=>void y());n.ontoggle=()=>{!n.open||n.contains(l)||(n.append(l,s,d),y())};async function y(){d.disabled=!0;try{const m=await ue("query/timeline?"+i),h=new Map,r=new Set,f=new Set,c=new Set,p=[];for(const v of m.items){(v.match==="exact"?c:f).add(v.variant_key),v.run!==null&&r.add(JSON.stringify([v.revision,v.run]));const M=JSON.stringify([v.revision,v.variant_key,v.event,v.occurrence,v.region,v.end_ms!==null]),L=h.get(M)??new Set;L.add(v.visual_digest),h.set(M,L);const u=a("li");u.append(z(v.revision,v.address)," · ",a("code",v.variant_key)),p.push(u)}const C=[...h.values()].filter(v=>v.size>1).length;l.textContent=`${m.items.length} samples · ${r.size} recorded runs · ${C} of ${h.size} comparable groups varied on this page`;const S=[...f].filter(v=>!c.has(v));s.replaceChildren(...p),S.length&&s.append(a("li","Historical variants without exact evidence on this page · "+S.join(" · "))),d.hidden=!m.next_cursor,m.next_cursor&&i.set("cursor",m.next_cursor)}catch(m){l.textContent=String(m)}finally{d.disabled=!1}}}function bt(t){const e=new Map;return new Map(t.events.map(n=>{const i=n.occurrence??e.get(n.event)??0;return e.set(n.event,i+1),[JSON.stringify([n.event,i]),n]}))}function tn(t,e,n){if(!e.capture||!n.capture)return;const i=a("details");i.append(a("summary","Gameplay events and runtime")),t.append(i),i.ontoggle=async()=>{if(!i.open||i.childElementCount>1)return;const l=a("p","Loading recording context…");i.append(l);try{const s=await se.getCapture(e.capture),d=e.capture===n.capture?s:await se.getCapture(n.capture),y=bt(s),m=bt(d),h=[];for(const f of new Set([...y.keys(),...m.keys()])){const c=y.get(f),p=m.get(f);if(JSON.stringify(c)!==JSON.stringify(p)){const[C,S]=JSON.parse(f);h.push({event:C,occurrence:S,baseline:c??null,candidate:p??null})}}const r=Object.fromEntries([...new Set([...Object.keys(s.runtime),...Object.keys(d.runtime)])].filter(f=>JSON.stringify(s.runtime[f])!==JSON.stringify(d.runtime[f])).map(f=>[f,{baseline:s.runtime[f]??null,candidate:d.runtime[f]??null}]));i.append(a("p",`${h.length} event differences across the full source recordings.`),a("pre",JSON.stringify({events:h.slice(0,50),runtime:r},null,2),"review-context-data")),h.length>50&&i.append(a("p","Showing the first 50 event differences.")),i.append(z("Open candidate recording","#/captures/"+encodeURIComponent(n.capture)))}catch(s){i.append(a("p",String(s),"notice-box danger"))}finally{l.remove()}}}function yt(t,e,n,i){const l=a("details","","review-notes");l.append(a("summary",i+" notes")),t.append(l);const s=a("div");l.append(s);const d=new URLSearchParams({project:e,observation:n.id});async function y(){try{const h=await ue("annotations?"+d);if(!l.isConnected)return;s.replaceChildren();for(const r of h.filter(f=>f.action==="note")){const f=a("section","","review-thread");f.append(a("strong",r.author),a("p",r.text)),r.region&&f.append(a("code","Native region "+r.region.join(", "))),r.frame!==null&&f.append(z(`Frame ${r.frame}`,Ve(e,n,r.frame)));const c=h.filter(p=>p.thread===r.id);for(const p of c)f.append(a("p",p.action==="resolve"?"Resolved by "+p.author:`${p.author} · ${p.text}`));c.some(p=>p.action==="resolve")||f.append(m(r.id)),s.append(f)}s.append(m(null))}catch(h){s.replaceChildren(a("p",String(h),"notice-box danger"))}}function m(h){const r=a("form","","review-note-form"),f=a("input");f.required=!0,f.placeholder="Author",f.maxLength=120,f.setAttribute("aria-label","Note author");const c=a("textarea");c.placeholder=h?"Reply":"Note",c.maxLength=8e3,c.setAttribute("aria-label",c.placeholder);const p=a("details");p.append(a("summary","Anchor to a frame or region"));const C=["Frame ordinal","X","Y","Width","Height"].map(u=>{const R=a("input");R.type="number",R.min=["Width","Height"].includes(u)?"1":"0";const x=a("label",u);return x.append(R),p.append(x),R}),S=a("button",h?"Reply":"Save note","btn btn-sm");S.value=h?"reply":"note";const v=a("output");if(r.append(f,c),h||r.append(p),r.append(S),h){const u=a("button","Resolve thread","btn btn-sm");u.value="resolve",r.append(u)}r.append(v);let M=crypto.randomUUID(),L="";return r.onsubmit=async u=>{var U;u.preventDefault();const R=((U=u.submitter)==null?void 0:U.value)||S.value,[x,...g]=C.map(P=>P.value);if(g.some(Boolean)&&!g.every(Boolean)){v.textContent="Enter all four native region values.";return}const o={observation:n.id,action:R,thread:h,author:f.value.trim(),text:c.value.trim(),frame:x===""?null:Number(x),region:g.every(Boolean)?g.map(Number):null},_=JSON.stringify(o);_!==L&&(M=crypto.randomUUID()),L=_;const w=[...r.querySelectorAll("button")];w.forEach(P=>{P.disabled=!0});try{await Fe("annotations?"+new URLSearchParams({project:e,request_id:M}),o),await y()}catch(P){v.textContent=String(P)}finally{w.forEach(P=>{P.disabled=!1})}},r}l.ontoggle=()=>{l.open&&!s.childElementCount&&y()}}const ke=(t,e)=>te(t,e).replace("#/map?","#/review?");async function nn(t,e){var d,y,m,h;const n=a("section","","container review-workspace"),i=a("header","","workspace-heading"),l=a("div","","history-tools"),s=a("p","Loading review…");s.setAttribute("role","status"),i.append(a("h1","Review"),l),n.append(i,s),t.append(n);try{const r=await ue("projects");if(!n.isConnected)return;const f=e.get("project"),c=f?r.find(H=>H.id===f):r.find(H=>H.refs.some(ce=>ce.kind==="branch"))??r[0];if(!c){s.replaceChildren(f?"This project is unavailable. Import the history pack to reopen this link. ":"Publish visual history on a branch to review exact evidence. ",z("Open Captures","#/captures"));return}r.length>1&&l.append(pe("Project",r.map(H=>[H.id,H.name]),c.id,H=>{location.hash=ke(new URLSearchParams,{project:H})}));const p=(c==null?void 0:c.refs.filter(H=>H.kind==="branch"))??[],C=e.get("branch"),S=C?p.find(H=>H.name===C):p[0];if(!S){s.replaceChildren(C?"This branch is unavailable in local history. ":"Publish visual history on a branch to review exact evidence. ",z("Open Captures","#/captures"));return}const v=e.get("rev")??S.rev,M=new URLSearchParams({project:c.id,branch:S.name,rev:v}),L=new URLSearchParams(M),u=e.get("submission");u&&(M.set("submission",u),L.set("submission",u),l.append(a("code",u,"review-revision"),z("Show whole revision",ke(M,{submission:null}))));const R=e.get("text")??"",x=e.get("variant")??"";x&&L.set("variant",x),R&&L.set("text",R),e.has("cursor")&&L.set("cursor",e.get("cursor")),l.append(pe("Branch",p.map(H=>[H.name,H.name]),S.name,H=>{location.hash=ke(new URLSearchParams,{project:c.id,branch:H})}),a("code",v,"review-revision")),v!==S.rev&&l.append(z("Go to branch head",ke(M,{rev:S.rev,submission:null})));const g=a("form","","history-tools"),o=a("input");o.type="search",o.placeholder="Find a subject",o.setAttribute("aria-label","Find a subject"),o.value=R;const _=[["","All variants"],...c.variants.map(H=>[H,H])],w=pe("Variant",_,x,H=>{location.hash=ke(M,{text:o.value.trim(),variant:H})});g.append(o,w,a("button","Search","btn btn-sm")),g.onsubmit=H=>{H.preventDefault(),location.hash=ke(M,{text:o.value.trim(),variant:x})},l.append(g);const U=new URLSearchParams(L);U.delete("submission"),u&&U.set("record",u);const P=await ue("query/review-items?"+U);if(!n.isConnected)return;s.remove();const A=a("div","","review-grid"),I=a("details","","review-queue-pane");I.open=!window.matchMedia("(max-width: 950px)").matches,I.append(a("summary","Evidence queue"));const B=a("ul","","review-list"),j=a("section","","review-evidence"),O=a("details","","review-info");O.open=!window.matchMedia("(max-width: 950px)").matches,O.append(a("summary","Reference and decision")),A.append(I,j,O),I.append(B),n.append(A);const b=P.items.filter(H=>H.mute).length,N=e.has("showMuted"),F=P.items.filter(H=>N||!H.mute||H.observation.id===e.get("obs"));b&&I.append(z(N?"Hide muted":`Show muted (${b} on this page)`,ke(L,{showMuted:N?null:"1",obs:e.get("obs"),baseObs:e.get("baseObs")})));let $=F.find(H=>H.observation.id===e.get("obs"))??(e.has("obs")?void 0:F.find(H=>H.approval_gate==="pending")??F[0]);const E=H=>{var ce;return ke(L,{obs:H.observation.id,baseObs:((ce=H.baseline)==null?void 0:ce.id)??"none",decision:null,showMuted:N?"1":null})};for(const H of F){const ce=a("li"),ee=z(H.label,E(H));ee.className="review-item",H===$&&ee.setAttribute("aria-current","true"),ee.append(a("small",`${oe(H.comparison)} · ${oe(H.status)}${H.mute?" · muted":""}`),a("code",H.observation.variant_key)),ce.append(ee),B.append(ce)}P.next_cursor&&I.append(z("Next page",ke(L,{cursor:P.next_cursor}))),L.has("cursor")&&I.append(z("First page",ke(L,{cursor:null})));const V=e.get("obs");if(!$&&V){const H=new URLSearchParams({project:c.id,branch:S.name,rev:v,observation:V});if(u&&H.set("record",u),$=(await ue("query/review-items?"+H)).items[0],!$)throw Error("The requested evidence is outside this review scope.")}const Y=$==null?void 0:$.observation.id;if(!Y){j.append(a("p","No exact observations match this revision and filter."));return}const Q=H=>ue("observations/"+encodeURIComponent(H)+"?"+new URLSearchParams({project:c.id})),T=e.get("baseObs"),q=T==="none"?void 0:T??((d=$==null?void 0:$.baseline)==null?void 0:d.id),W=q===((y=$==null?void 0:$.baseline)==null?void 0:y.id);!V&&$&&n.isConnected&&history.replaceState(null,"",E($));const[J,G]=await Promise.all([Q(Y),q?Q(q):null]);if(!n.isConnected)return;if(J.revision!==v)throw Error("The observation belongs to another revision.");const le=($==null?void 0:$.subject)??J.subject,ie=new URLSearchParams(M);ie.set("subject",le),ie.set("variant",J.variant_key),ie.set("reviewBranch",S.name),j.append(a("h2",($==null?void 0:$.label)??le));const be=$?F.indexOf($):-1,ye=a("nav","","review-navigation");ye.setAttribute("aria-label","Browse evidence");const de=F[be-1],me=F[be+1];be>0&&de&&ye.append(z("Previous",E(de))),be>=0&&me&&ye.append(z("Next",E(me)));const ne=F.slice(be+1).find(H=>H.approval_gate==="pending");ne&&ne!==me&&ye.append(z("Next to review",E(ne))),j.append(ye);const xe=a("div","","history-native-pair review-media");G&&xe.append(it(c,ie,G,"Baseline",!1)),xe.append(it(c,ie,J,"Candidate",!1)),$!=null&&$.observation.event&&j.append(a("p",`Event ${$.observation.event} · occurrence ${$.observation.occurrence??0}`,"review-revision")),j.append(xe),ut(xe,[...xe.querySelectorAll("img")]),(G==null?void 0:G.end_ms)!==void 0&&J.end_ms!==void 0&&Mt(j,c,G,J);const $e=a("p");if($&&(W&&($e.textContent=`Comparison · ${oe($.comparison)}`),O.append($e),O.append(a("p",`Decision · ${oe($.status)}`),a("p",`CI when approval is required · ${oe($.approval_gate)}`))),W||O.append(a("p","This link opens the original comparison."),z("Review against current reference",ke(M,{obs:Y}))),G&&($!=null&&$.baseline_decision)&&G.id===((m=$.baseline)==null?void 0:m.id)?O.append(z("Why this baseline",te(ie,{decision:$.baseline_decision}))):G||O.append(a("p","No single approved baseline is available. Inspect the candidate and reference history.")),e.has("decision")&&O.append(z("Open saved decision",te(ie,{decision:e.get("decision")}))),G){const H=new URLSearchParams({project:c.id,subject:le,head:v,base:G.revision,mode:"pair",variant:J.variant_key,head_observation:J.id,base_observation:G.id,regions:"true"});J.region&&H.set("crop","true"),ue("compare?"+H).then(ce=>{var Me;if(!n.isConnected||(W||($e.textContent=`Pinned comparison · ${oe(ce.status)}`),!ce.pixels))return;const ee=ce.pixels;O.append(a("p",ee.status==="compared"?`Pixel policy · ${ee.within_tolerance?"within tolerance":"exceeds tolerance"} · ${ee.changed_pixels} / ${ee.compared_pixels} pixels changed`:`Pixel policy · ${oe(ee.status)}`));for(const[Se,k]of Object.entries(ee.variation??{})){if(!((Me=k.observations)!=null&&Me.length))continue;const D=a("details"),K=Z=>Z===null?"—":(Z*100).toPrecision(3)+"%";D.append(a("summary",`${Se} repeats · ${K(k.min_changed_ratio)}–${K(k.max_changed_ratio)}`));for(const[Z,ae]of k.observations.entries()){const fe=Se==="baseline"?G:J;D.append(z(`Open repeat ${Z+1}`,te(ie,{rev:fe.revision,obs:ae})),a("br"))}O.append(D)}if(ee.visuals){const Se=a("details","","review-diff");Se.append(a("summary","Pixel diff"));const k=a("img");k.src=ee.visuals.diff,k.loading="lazy",k.alt="Changed pixels after applying the saved policy";const D=a("div","","review-diff-image"),K=a("span","","region-highlight");K.hidden=!0,D.append(k,K),Se.append(D);const Z=ee.regions,ae=ee.region;Z!=null&&Z.items.length&&ae&&Se.append(pe("Changed region",[["","All changes"],...Z.items.map((fe,ve)=>[String(ve),`${ve+1} · ${fe.changed_pixels} pixels`])],"",fe=>{const ve=fe===""?void 0:Z.items[Number(fe)];if(K.hidden=!ve,!ve)return;const[Ce,Je,Xe,qe]=ve.bounds;K.style.left=(Ce-ae[0])/ae[2]*100+"%",K.style.top=(Je-ae[1])/ae[3]*100+"%",K.style.width=Xe/ae[2]*100+"%",K.style.height=qe/ae[3]*100+"%"}),a("p",Z.truncated?`Showing 100 of ${Z.total} regions`:`${Z.total} regions`)),j.append(Se)}}).catch(ce=>O.append(a("p",String(ce),"notice-box danger")))}if(G&&(tn(O,G,J),yt(O,c.id,G,"Baseline")),yt(O,c.id,J,"Candidate"),en(O,ie),$!=null&&$.fingerprint&&G&&((h=$.baseline)==null?void 0:h.id)===G.id){const H=a("details");H.append(a("summary",$.mute?"Muted recurrence":"Mute exact recurrence")),$.mute&&H.append(a("p",`${$.mute.author} · ${$.mute.text}`));const ce=a("form","","review-note-form"),ee=a("input");ee.placeholder="Author",ee.setAttribute("aria-label","Mute author"),ee.required=!0,ee.maxLength=120;const Me=a("input");Me.placeholder="Reason",Me.setAttribute("aria-label","Mute reason"),Me.required=!0;const Se=a("button",$.mute?"Unmute":"Mute","btn btn-sm"),k=a("output");ce.append(ee,Me,Se,k),H.append(ce),O.append(H),ce.onsubmit=async D=>{D.preventDefault(),Se.disabled=!0;try{await Fe("annotations?"+new URLSearchParams({project:c.id,request_id:crypto.randomUUID()}),{action:$.mute?"unmute":"mute",observation:J.id,baseline:G.id,fingerprint:$.fingerprint,author:ee.value.trim(),text:Me.value.trim()});const K=E($);location.hash===K?location.reload():location.hash=K}catch(K){k.textContent=String(K),Se.disabled=!1}}}if(!W)return;await Tt(O,ie,c,{id:le,history:[J]},J,H=>{location.hash=ke(M,{text:R,variant:x,obs:J.id,baseObs:q??"none",decision:H.id})},()=>{const H=ke(L,{obs:J.id,baseObs:null,decision:null});H===location.hash?location.reload():location.hash=H},$==null?void 0:$.baseline_decision)}catch(r){n.isConnected&&n.append(a("p",String(r),"notice-box danger"),z("Refresh review",ke(e,{cursor:null}))),s.remove()}}const an=["uncovered","observed","added","changed","unchanged","missing","never_observed","retired"];function ot(t,e){var n;return te(t,{subject:e.id,obs:((n=e.observation)==null?void 0:n.id)??null,frame:null,pair:null,crop:null})}function Et(t,e,n){const i=a("img");return i.loading="lazy",i.alt=n,i.src="/api/v1/history/observations/"+encodeURIComponent(e)+"/thumbnail?"+new URLSearchParams({project:t}),i}function Ot(t,e,n,i=!0){const l=new Map(e.map(u=>[u.id,u])),s=new Set(t.map(u=>u.id));function d(u){if(!u)return;const R=l.get(u);R&&(s.add(u),R.inside.forEach(d))}for(const u of t)u.inside.forEach(d),d(u.source),d(u.target);const y=e.filter(u=>s.has(u.id)&&u.kind!=="transition"),m=new Set(y.map(u=>u.id)),h=new Map;for(const u of y)for(const R of u.inside)h.has(R)||h.set(R,[]),h.get(R).push(u);const r=t.filter(u=>u.kind==="transition"),f=new Map;let c=16;const p=re("svg",{xmlns:"http://www.w3.org/2000/svg",role:"group","aria-label":"Screen map"}),C=re("g",{});function S(u){return re("a",{href:ot(n,u),tabindex:0,"aria-label":u.label+", "+oe(u.coverage)})}const v=Math.max(320,...y.map(u=>u.label.length*9+72))+(i?84:0);function M(u,R){const x=12+Math.min(R,3)*16,g=S(u);if(f.has(u.id)){g.append(re("text",{x:x+9,y:c+15,fill:"#2455a1","font-size":13},"↳ "+u.label+" (shared)")),C.append(g),c+=27;return}f.set(u.id,c+22);const o=x+(i&&u.observation?92:10);if(g.append(re("rect",{x,y:c,width:v-x,height:54,rx:6,fill:u.coverage==="observed"?"#f1f5f9":"#fdf8ed",stroke:"#94a3b8","stroke-dasharray":u.status==="proposed"?"4 3":""}),re("text",{x:o,y:c+22,fill:"#172338","font-size":15},u.label),re("text",{x:o,y:c+41,fill:"#475569","font-size":11},[u.kind,u.status,oe(u.coverage),u.change].filter(Boolean).join(" · "))),i&&u.observation){const _=re("foreignObject",{x:x+5,y:c+4,width:80,height:46}),w=Et(n.get("project"),u.observation.id,u.observation.revision);w.style.cssText="width:100%;height:100%;object-fit:contain",_.append(w),g.append(_)}C.append(g),c+=66;for(const _ of h.get(u.id)??[])M(_,R+1)}for(const u of y.filter(R=>!R.inside.some(x=>m.has(x))))M(u,0);const L=v+40+r.length*22+Math.max(160,...r.map(u=>u.label.length*9));return r.forEach((u,R)=>{const x=f.get(u.source??""),g=f.get(u.target??"");if(x===void 0||g===void 0)return;const o=v+22+R*22,_=S(u),w=g+12,U=`M${v} ${x} H${o} V${w} H${v+2} m7 -4 -7 4 7 4`,P=u.label+" · "+oe(u.coverage);_.append(re("path",{d:U,fill:"none",stroke:"#4d75ad","stroke-width":2}),re("path",{d:U,fill:"none",stroke:"transparent","stroke-width":12}),re("text",{x:o+5,y:(x+w)/2,fill:"#2455a1","font-size":12,stroke:"#fff","stroke-width":3,"paint-order":"stroke"},P)),p.append(_)}),p.setAttribute("viewBox",`0 0 ${L} ${c}`),p.setAttribute("width",String(L)),p.setAttribute("height",String(c)),p.append(C),p}function sn(t,e,n,i){const l=re("svg",{xmlns:"http://www.w3.org/2000/svg","font-family":"sans-serif"}),s=["Visual map · "+i+" · "+n.get("rev"),["variant","q","status","flow"].filter(r=>n.has(r)).map(r=>r+"="+n.get(r)).join(" · "),"Coverage: observed here · missing here · never observed · retired"];let d=24,y=720;for(const r of s.filter(Boolean))l.append(re("text",{x:12,y:d},r)),y=Math.max(y,r.length*9),d+=25;for(const[r,f]of t){l.append(re("text",{x:12,y:d},r));const c=Ot(f,e,n,!1);c.querySelectorAll("a").forEach(p=>p.removeAttribute("href")),c.setAttribute("y",String(d+=8)),l.append(c),d+=Number(c.getAttribute("height"))+20,y=Math.max(y,Number(c.getAttribute("width")))}l.setAttribute("width",String(y)),l.setAttribute("height",String(d));const m=new Blob([new XMLSerializer().serializeToString(l)],{type:"image/svg+xml"}),h=z("Download diagram",URL.createObjectURL(m));h.download="visual-map.svg",h.click(),setTimeout(()=>URL.revokeObjectURL(h.href),1e3)}function wt(t){const e=a("details","","history-group"),n=a("summary","Unassigned recordings");e.append(n);const i=new URLSearchParams;t.has("project")&&i.set("project",t.get("project"));const l=ue("inbox?"+i);return l.then(s=>{n.append(" ",a("span",String(s.length),"badge badge-neutral"))},s=>{e.children.length===1&&e.append(a("p",String(s),"notice-box danger"))}),e.ontoggle=async()=>{if(!e.open||e.children.length>1)return;e.ontoggle=null;const s=a("p","Loading recordings…");e.append(s);try{const d=await l;if(!d.length){s.textContent="All indexed recordings have an assignment.";return}const y=new Map;for(const f of d){const c=f.scenario||"Unspecified";y.has(c)||y.set(c,[]),y.get(c).push(f)}const m=new Map,h=[];for(const[f,c]of[...y].sort(([p],[C])=>p.localeCompare(C))){const p=a("details","","recording-group"),C=a("summary",f);C.append(" ",a("span",String(c.length),"badge badge-neutral"));const S=a("ul","","subject-list");for(const{capture_id:v}of c){const M=a("li");M.innerHTML=ge(v,"#/captures/"+encodeURIComponent(v)),h.push({row:M,id:v}),S.append(M)}p.append(C,S),e.append(p)}s.remove();const r=await pt().catch(()=>null);for(const f of Object.values((r==null?void 0:r.views)??{})){const c=f.capture_id??f.capture_link.split("?")[0].split("/").pop();c&&!m.has(c)&&m.set(c,f.link)}for(const{row:f,id:c}of h){const p=m.get(c);p&&f.append(z("Replay",p))}}catch(d){s.textContent=String(d),s.className="notice-box danger"}},e}async function on(t,e){const n=new URLSearchParams({project:e.get("project"),head:e.get("rev")});e.has("variant")&&n.set("variant",e.get("variant"));const i=e.get("baseline");async function l(){var p,C;if(!i)return ue("query/diff?"+n);n.set("base",i);const f=await ue("query/changes?"+n),c=[];for(const S of f.items){if(S.status==="unchanged")continue;const v=(p=S.head)==null?void 0:p.exact,M=(C=S.base)==null?void 0:C.exact,L=new URL(S.address,location.href),u=new URLSearchParams(L.hash.split("?")[1]),R=S.status==="missing"&&v&&!M?"new":S.status;c.push({label:S.key,status:R,candidate:v,baseline:M,reason:R==="new"?void 0:S.reason,address:te(u,{compare:"pair",against:i,variant:e.get("variant")})})}return{items:c,checked:f.items.length,next_cursor:f.next_cursor,missing_coverage:0}}const s=a("p");s.setAttribute("role","status");const d=a("ul","","history-items");let y=0,m=0;const h=we("Load more comparisons",()=>{r()});t.append(s,d,h);async function r(){var f,c;h.disabled=!0,s.textContent="Checking stored observations…";try{const p=await l();for(const C of p.items){const S=a("li"),v=z("",C.address);for(const M of[C.baseline,C.candidate])M&&v.append(Et(e.get("project"),M.id,M.revision));v.append(a("span",C.label)),S.append(v,a("small",[oe(C.status),((f=C.candidate)==null?void 0:f.variant_key)??((c=C.baseline)==null?void 0:c.variant_key),C.reason].filter(Boolean).join(" · "))),d.append(S),C.status==="changed"&&(m+=1)}y+=p.checked,s.textContent=y?`${m} changed · ${y} checked`:"No recorded observations for this selection.",p.missing_coverage&&s.append(" · ",z(p.missing_coverage+" subjects without evidence",te(e,{mode:"history",view:"list",status:"uncovered"}))),h.hidden=!p.next_cursor,p.next_cursor&&n.set("cursor",p.next_cursor)}catch(p){s.textContent=String(p),h.textContent="Retry"}finally{h.disabled=!1}}await r()}let Be;function rn(){Be=void 0}async function ln(t,e){var n;try{const i=await ue("projects");if(!i.length){const o=a("p");o.innerHTML="No mapped subjects yet. Record a game window with "+ge("framediff record")+" or ",o.append(z("browse imported recordings","#/captures")),t.append(o,wt(e));return}const l=e.get("project"),s=l?i.find(o=>o.id===l||o.name===l):i[0];if(!s)throw Error("Unknown project");const d=s.name,y=e.get("rev")||s.revisions[0],m=new URLSearchParams(e);m.set("project",s.id),m.set("rev",y);const h=s.refs.find(o=>o.name===y&&o.kind==="branch");h&&m.set("reviewBranch",h.name);const r={obs:null,frame:null,pair:null,crop:null},f=o=>{location.hash=te(m,o)},c=a("div","","history-tools");if(c.append(pe("Project",i.map(o=>[o.id,o.name]),s.id,o=>{location.hash=te(new URLSearchParams,{project:o,mode:e.get("mode")})}),pe("Revision",[...s.revisions.map(o=>[o,o]),...s.refs.map(o=>[o.name,o.kind+" · "+o.name])],y,o=>{var _;return f({...r,rev:o,reviewBranch:((_=s.refs.find(w=>w.name===o&&w.kind==="branch"))==null?void 0:_.name)??null})}),pe("Variant",[["","All observed variants"],...s.variants.map(o=>[o,o])],e.get("variant")??"",o=>f({...r,variant:o}))),t.append(c),e.get("mode")==="diff"){c.append(pe("Baseline",[["","Previous observation"],...s.refs.map(o=>[o.name,o.kind+" · "+o.name]),...s.revisions.map(o=>[o,o])],e.get("baseline")??"",o=>f({baseline:o}))),await on(t,m);return}const p=new URLSearchParams({project:s.id,rev:y});e.has("variant")&&p.set("variant",e.get("variant"));const C=JSON.stringify([p.toString(),s.heads]),S=(Be==null?void 0:Be.key)===C?Be.data:await ue("map?"+p);if(!t.isConnected)return;Be={key:C,data:S},m.set("rev",S.revision),await Zt(t,m,s);let v;if(e.has("subject"))if(v=S.subjects.find(o=>o.id===e.get("subject")),v){p.set("subject",v.id);const o=m.get("reviewBranch")||((n=s.refs.find(w=>w.kind==="branch"&&w.rev===S.revision))==null?void 0:n.name);o&&s.refs.some(w=>w.kind==="branch"&&w.name===o&&w.rev===S.revision)&&p.set("branch",o);const _=await ue("map?"+p);await cn(t,m,_,S.subjects,s)}else t.append(a("p","This subject is absent from the selected revision."));const M=a("form","","history-tools"),L=a("input");L.type="search",L.placeholder="Search labels, keys and aliases",L.setAttribute("aria-label","Search subjects"),L.value=e.get("q")??"",M.onsubmit=o=>{o.preventDefault(),f({q:L.value.trim()})};const u=e.get("flow")??"",R=[...new Set(S.subjects.map(o=>o.flow||"Ungrouped"))].sort(),x=e.get("status")??"";M.append(L,pe("Flow",[["","All flows"],...R.map(o=>[o,o])],u,o=>f({flow:o})),pe("Coverage",[["","All coverage"],...an.map(o=>[o,oe(o)])],x,o=>f({status:o})),pe("View",[["graph","Graph"],["list","List"]],e.get("view")||"graph",o=>f({view:o}))),t.append(M);const g=new Map;for(const o of S.subjects){const _=o.flow||"Ungrouped";u&&u!==_||(x==="uncovered"?!["missing","never_observed"].includes(o.coverage):x&&x!==o.coverage&&x!==o.change)||[o.label,o.key,...o.aliases].join(" ").toLowerCase().includes(L.value.toLowerCase())&&(g.has(_)||g.set(_,[]),g.get(_).push(o))}g.size?t.append(we("Export diagram",()=>sn(g,S.subjects,m,d))):t.append(a("p","No mapped subjects match these filters."));for(const[o,_]of g){const w=a("details","","history-group"),U=JSON.stringify(["gobs-flow",d,o]);w.open=sessionStorage.getItem(U)!=="closed",w.append(a("summary",o+" · "+_.length));const P=a("div");w.append(P);let A=100;const I=()=>{P.replaceChildren();const B=_.slice(0,A);if(e.get("view")==="list"){const j=a("ul","","subject-list");for(const O of B){const b=a("li");b.append(z(O.label,ot(m,O)),a("span",[O.kind,O.status,oe(O.coverage),O.change].filter(Boolean).join(" · "))),j.append(b)}P.append(j)}else P.append(Ot(B,S.subjects,m));_.length>A&&P.append(we(`Show more subjects (${A} of ${_.length})`,()=>{A+=100,I()}))};w.ontoggle=()=>{sessionStorage.setItem(U,w.open?"open":"closed"),w.open&&!P.hasChildNodes()&&I()},w.open&&I(),t.append(w)}t.append(wt(m))}catch(i){t.append(a("p",String(i),"notice-box danger"))}}async function cn(t,e,n,i,l){var M,L;const s=e.get("project"),d=a("article","","history-drawer"),y={subject:null,obs:null,frame:null,pair:null,crop:null},m=a("nav","","history-crumbs");m.setAttribute("aria-label","Breadcrumb"),m.append(z("Map",te(e,y)),document.createTextNode(" / "),z(n.flow||"Ungrouped",te(e,{...y,flow:n.flow||"Ungrouped"})));for(const u of n.inside){const R=i.find(x=>x.id===u);R&&m.append(document.createTextNode(" / "),z(R.label,ot(e,R)))}m.append(document.createTextNode(" / "+n.label)),d.append(m,a("h2",n.label),a("p",[n.key,n.kind,n.status,oe(n.coverage),n.change].filter(Boolean).join(" · "))),t.append(d);for(const[u,R]of[["From",n.source?[n.source]:[]],["To",n.target?[n.target]:[]],["Contained in",n.inside],["Predecessors",n.predecessors]]){if(!R.length)continue;const x=a("p",u+" ");R.forEach(g=>{const o=i.find(_=>_.id===g);o&&x.append(z(o.label,ot(e,o)),document.createTextNode(" "))}),d.append(x)}const h=e.get("obs");let r=h?n.history.find(u=>u.id===h):n.observation;if(h&&!r)try{r=await ue("observations/"+encodeURIComponent(h)+"?"+new URLSearchParams({project:s})),d.append(a("p","Bookmarked evidence with a different current assignment.","history-gap"))}catch{}if(h&&!r&&d.append(a("p","This observation is unavailable in the selected subject history.")),r){e.set("obs",r.id),t.isConnected&&history.replaceState(null,"",te(e));const u=((M=r.frame)==null?void 0:M.identity.ordinal)??0,R=r.last_frame??0,x=Number(e.get("frame")??u);if(!Number.isInteger(x)||x<u||x>R)throw Error("Frame outside marked interval");const g=e.get("crop")==="1",o=r.revision!==e.get("rev")?"Inherited from "+r.revision:"Observed at "+r.revision,_=e.has("variant")&&r.variant_key!==e.get("variant");d.append(a("p",o+(_?" · Alternate variant "+r.variant_key:""),r.revision!==e.get("rev")||_?"history-gap":"")),r.assignment&&d.append(a("p","Assignment correction · "+r.assignment.reason));const w=a("div","","history-actions"),U=n.history.find(A=>A.id===e.get("pair"));if(e.has("pair")&&!U)throw Error("Unknown comparison observation");if(U){const A=a("div","","history-pair");for(const I of[U,r]){const B=a("figure");B.append(He(s,I,I===r?x:void 0,g),a("figcaption",I.revision+" · "+I.variant_key)),A.append(B)}d.append(A),w.append(z("Back to observation",te(e,{pair:null})))}else if(r.end_ms!==void 0&&!e.has("frame")&&!g){const A=a("video");A.controls=!0,A.preload="metadata";const I=Math.max(0,(r.at_ms??0)-250)/1e3,B=Math.min(r.media.duration_ms??r.end_ms,r.end_ms+250)/1e3;A.src=Ve(s,r)+`#t=${I},${B}`,A.ontimeupdate=()=>{A.currentTime>=B&&A.pause()},A.onplay=()=>{(A.currentTime<I||A.currentTime>=B-.01)&&(A.currentTime=I)},d.append(A,a("p",`Marked interval ${r.at_ms}–${r.end_ms} ms · playback ${I*1e3}–${Math.round(B*1e3)} ms`))}else d.append(He(s,r,x,g));r.frame&&(x>u&&w.append(z("Previous frame",te(e,{frame:String(x-1)}))),w.append(z("Frame "+x,te(e,{frame:String(x)}))),x<R&&w.append(z("Next frame",te(e,{frame:String(x+1)}))),r.end_ms!==void 0&&w.append(z("Play interval",te(e,{frame:null,crop:null,pair:null})))),r.region&&w.append(z(g?"Full frame":"Crop to region",te(e,{crop:g?null:"1"})));const P=e.get("reviewBranch")||((L=l.refs.find(A=>A.kind==="branch"&&A.rev===r.revision))==null?void 0:L.name);if(P){const A=new URLSearchParams({project:s,branch:P,rev:r.revision,obs:r.id});w.append(z("Open in Review","#/review?"+A))}d.append(w)}if(n.history.length){d.append(a("h3","Observation history"));const u=a("ul","","history-items");for(const R of n.history){const x=a("li"),g=z("",te(e,{obs:R.id,frame:null,crop:null,pair:null}));g.append(He(s,R),a("span",R.revision+" · "+R.variant_key));const o=R.captured_at||R.created_at,_=R.branch_review?`${oe(R.branch_review.status)} on ${R.branch_review.branch}`:void 0,w=R.review?`Earlier review · ${oe(R.review.decision)}`:void 0;x.append(g,a("small",[R.method,_??w??"No review in this view",(R.captured_at?"captured ":"indexed ")+new Date(o).toLocaleString()].join(" · "))),r&&R.id!==r.id&&x.append(z("Compare frames",te(e,{pair:R.id}))),u.append(x)}d.append(u)}await Tt(d,e,l,n,r),await Kt(d,e,l,n,r);const f=a("details","","history-edit");f.append(a("summary","Correct subject or links"));const c=a("form","","history-tools"),p=a("input");p.value=n.label,p.required=!0,p.setAttribute("aria-label","Subject label"),c.append(p);const C={};if(n.kind==="transition")for(const u of["source","target"])c.append(pe(u==="source"?"From":"To",i.map(R=>[R.id,R.label]),n[u]??"",R=>{C[u]=R}));else{const u=a("label","Contained in"),R=a("select");R.multiple=!0;for(const x of i.filter(g=>g.id!==n.id&&g.kind!=="transition"))R.add(new Option(x.label,x.id,!1,n.inside.includes(x.id)));R.onchange=()=>{C.inside=[...R.selectedOptions].map(x=>x.value)},u.append(R),c.append(u)}const S=a("button","Save correction","btn btn-sm"),v=a("output");if(c.append(S,v),c.onsubmit=async u=>{u.preventDefault(),S.disabled=!0;try{await Fe("subject?"+new URLSearchParams({project:s,rev:e.get("rev")}),{op:"relink",subject:n.id,label:p.value,...C}),location.reload()}catch(R){v.textContent=String(R),S.disabled=!1}},f.append(c),d.append(f),r&&n.history.some(u=>u.id===r.id)){const u=r,R=a("details","","history-edit"),x=a("form","","history-tools"),g=a("select");g.setAttribute("aria-label","New subject");for(const U of i.filter(P=>P.id!==n.id&&P.coverage!=="retired"))g.add(new Option(U.label,U.id));if(!g.options.length)return;R.append(a("summary","Correct evidence assignment"));const o=a("input");o.setAttribute("aria-label","Correction reason"),o.placeholder="Reason for reassignment",o.required=!0;const _=a("button","Reassign observation","btn btn-sm"),w=a("output");x.append(g,o,_,w),x.onsubmit=async U=>{U.preventDefault(),_.disabled=!0;try{await Fe("assignment?"+new URLSearchParams({project:s,rev:e.get("rev")}),{observation:u.id,subject:g.value,reason:o.value}),location.hash=te(e,{subject:g.value,pair:null})}catch(P){w.textContent=String(P),_.disabled=!1}},R.append(x),d.append(R)}}function dn(t){const e=[t.start],n=new Map([[t.start,0]]);for(const T of e)for(const q of t.views[T].actions)n.has(q.target)||(n.set(q.target,n.get(T)+1),e.push(q.target));const i=e.flatMap(T=>t.views[T].actions.map(q=>({source:T,action:q,forward:n.get(q.target)>n.get(T)}))),l=i.filter(T=>T.forward),s=i.filter(T=>!T.forward),d=(T,q)=>l.filter(({source:W,action:J})=>(q==="source"?W:J.target)===T).length,y=216,m=172,h=200,r=new Map,f=new Map(e.map(T=>{const q=n.get(T),W=r.get(q)??0;return r.set(q,W+1),[T,{x:24+q*(y+h),y:24+W*(m+32)}]})),c=48+r.size*y+(r.size-1)*h,p=48+Math.max(...r.values())*(m+32)-32,C=a("div","","route-view"),S=a("div","","route-toolbar"),v=a("div","","route-panel");v.setAttribute("role","region"),v.setAttribute("aria-label","Recorded route graph. Use arrow keys to pan."),v.tabIndex=0;const M=a("div","","route-graph");M.style.width=`${c}px`,M.style.height=`${p}px`;const L=re("svg",{width:c,height:p,"aria-hidden":"true"}),u=re("defs",{}),R=re("marker",{id:"route-arrow",markerWidth:8,markerHeight:8,refX:8,refY:4,orient:"auto",markerUnits:"userSpaceOnUse"});R.append(re("path",{d:"M0 0 L8 4 L0 8 Z",fill:"currentColor"})),u.append(R),L.append(u),C.append(S,v),v.append(M),M.append(L);const x=[],g=new Map;let o,_,w;function U(){const T=o??_??w;for(const{source:q,target:W,nodes:J}of x){const G=T===q||T===W;for(const le of J)le.classList.toggle("route-dimmed",!!T&&!G),le.classList.toggle("route-connected",G)}}const P=({source:T,action:q},W)=>{const J=z(W,"#/replay?"+new URLSearchParams({view:T,input:q.input}));return J.dir="auto",J.title=`${q.label} · ${t.views[T].label} → ${t.views[q.target].label}`,J};for(const T of e){const q=t.views[T],{x:W,y:J}=f.get(T),G=a("div","","route-node");Object.assign(G.style,{left:`${W}px`,top:`${J}px`,width:`${y}px`,height:`${m}px`});const le=z("",q.link);le.className="route-card";const ie=a("img");ie.alt="",ie.src=se.getMediaUrl(q.poster),ie.draggable=!1;const be=a("strong",q.label);be.dir="auto",be.title=q.label,le.append(ie,be),T===t.start&&le.append(a("span","Start","route-start")),G.append(le);const ye=a("div","","route-node-controls"),de=we("◎",()=>{w=w===T?void 0:T;for(const[ne,xe]of g)xe.setAttribute("aria-pressed",String(ne===w));U()});de.title="Isolate edges for "+q.label,de.setAttribute("aria-label",de.title),de.setAttribute("aria-pressed","false"),g.set(T,de),ye.append(de);const me=s.filter(ne=>ne.source===T||ne.action.target===T);if(me.length){const ne=a("details","","route-returns");ne.append(a("summary",`↩ ${me.length} ${me.length===1?"return":"returns"}`));const xe=a("div");for(const $e of me){const H=$e.source===T,ce=t.views[H?$e.action.target:$e.source],ee=P($e,`${$e.action.label} · ${H?"→":"←"} ${ce.label}`);xe.append(ee),x.push({source:$e.source,target:$e.action.target,nodes:[ee]})}ne.append(xe),ne.ontoggle=()=>G.classList.toggle("route-menu-open",ne.open),ye.append(ne)}G.append(ye),G.onpointerenter=()=>{o=T,U()},G.onpointerleave=()=>{o=void 0,U()},G.addEventListener("focusin",()=>{_=T,U()}),G.addEventListener("focusout",ne=>{G.contains(ne.relatedTarget)||(_=void 0,U())}),M.append(G)}const A=new Map,I=new Map,B=(T,q,W)=>{const J=(T.get(q)??0)+1;return T.set(q,J),(J-(W+1)/2)*Math.min(28,(m-28)/W)};for(const T of l){const{source:q,action:W}=T,J=f.get(q),G=f.get(W.target),le=J.x+y,ie=G.x,be=J.y+m/2+B(A,q,d(q,"source")),ye=G.y+m/2+B(I,W.target,d(W.target,"target")),de=(le+ie)/2,me=re("path",{d:`M${le} ${be} H${de} C${ie-20} ${be} ${de} ${ye} ${ie} ${ye}`,"marker-end":"url(#route-arrow)",class:"route-line"});L.append(me);const ne=P(T,W.label);ne.className="route-action",Object.assign(ne.style,{left:`${de}px`,top:`${be}px`}),M.append(ne),x.push({source:q,target:W.target,nodes:[me,ne]})}let j=1,O=0,b=0;const N=a("output","100%");N.setAttribute("aria-label","Graph zoom");const F=()=>Math.min(1,v.clientWidth/c,v.clientHeight/p),$=()=>{const T=(q,W)=>W>=0?W/2:Math.max(W,Math.min(0,q));O=T(O,v.clientWidth-c*j),b=T(b,v.clientHeight-p*j),M.style.transform=`translate(${O}px, ${b}px) scale(${j})`,N.textContent=`${Math.round(j*100)}%`},E=(T,q=v.clientWidth/2,W=v.clientHeight/2)=>{const J=Math.max(Math.min(.25,F()||.25),Math.min(2,T));O=q-(q-O)*J/j,b=W-(W-b)*J/j,j=J,$()},V=we("−",()=>E(j/1.25));V.setAttribute("aria-label","Zoom out");const Y=we("+",()=>E(j*1.25));Y.setAttribute("aria-label","Zoom in"),S.append(we("Fit to Screen",()=>E(F())),V,N,Y),v.addEventListener("wheel",T=>{T.preventDefault();const q=v.getBoundingClientRect();E(j*(T.deltaY<0?1.12:1/1.12),T.clientX-q.left,T.clientY-q.top)},{passive:!1}),v.onkeydown=T=>{if(T.target!==v)return;const q={ArrowLeft:[50,0],ArrowRight:[-50,0],ArrowUp:[0,50],ArrowDown:[0,-50]}[T.key];q&&(T.preventDefault(),O+=q[0],b+=q[1],$())};let Q;return v.onpointerdown=T=>{!T.isPrimary||T.button!==0||T.target.closest("button, summary, .route-returns")||(Q={id:T.pointerId,startX:T.clientX,startY:T.clientY,x:O,y:b,moved:!1})},v.onpointermove=T=>{if(!Q||T.pointerId!==Q.id)return;const q=T.clientX-Q.startX,W=T.clientY-Q.startY;!Q.moved&&Math.hypot(q,W)<5||(Q.moved||v.setPointerCapture(Q.id),Q.moved=!0,O=Q.x+q,b=Q.y+W,$())},v.onpointerup=v.onpointercancel=()=>{Q=void 0},v.onpointerleave=()=>{Q!=null&&Q.moved||(Q=void 0)},v.ondragstart=T=>T.preventDefault(),v.addEventListener("focusin",T=>{v.scrollLeft=v.scrollTop=0;const q=T.target.closest(".route-node, .route-action");if(!q)return;const W=q.getBoundingClientRect(),J=v.getBoundingClientRect();O+=W.left<J.left?J.left-W.left:Math.min(0,J.right-W.right),b+=W.top<J.top?J.top-W.top:Math.min(0,J.bottom-W.bottom),$()}),requestAnimationFrame($),C}let ze=null,xt=!1,Qe=null,Ie=null,Ze=null,Ue=null;function Ae(t){if(!Ie)return;Ie.dataset.state=t;const e=Ie.querySelector(".sync-pill-label");e&&(t==="synced"?(e.textContent="Synced",Ie.title="Live-synced with local FrameDiff CLI and store"):t==="updating"?(e.textContent="Updating…",Ie.title="Refreshing after store change"):(e.textContent="Reconnecting…",Ie.title="Reconnecting to local FrameDiff server"))}function dt(t,e=!1){const n=t==null?void 0:t.state_version;if(n){if(Qe===null){Qe=n,Ae("synced");return}n!==Qe?(Qe=n,Ae("updating"),Ze!==null&&window.clearTimeout(Ze),window.dispatchEvent(new CustomEvent("framediff:sync",{detail:t})),Ze=window.setTimeout(()=>{Ze=null,Ae("synced")},650)):e&&Ae("synced")}}function Pt(){if(ze&&(ze.close(),ze=null),typeof EventSource>"u"){Ae("synced");return}const t=new EventSource("/api/v1/events");ze=t,t.addEventListener("hello",e=>{try{const n=JSON.parse(e.data);dt(n,!0)}catch{Ae("synced")}}),t.addEventListener("state-changed",e=>{try{const n=JSON.parse(e.data);dt(n)}catch{Ae("synced")}}),t.onopen=()=>{Ue!==null&&(window.clearTimeout(Ue),Ue=null),Ae("synced")},t.onerror=()=>{Ae("reconnecting"),t.readyState===EventSource.CLOSED&&Ue===null&&(Ue=window.setTimeout(()=>{Ue=null,Pt()},2e3))}}function pn(t){if(t&&(Ie=t),xt){Ae(ze&&ze.readyState===EventSource.OPEN?"synced":"reconnecting");return}xt=!0,Ae("synced"),Pt(),document.addEventListener("visibilitychange",()=>{document.visibilityState==="visible"&&Bt().then(e=>dt(e)).catch(()=>Ae("reconnecting"))})}function Nt(t){const e=n=>{t(n.detail)};return window.addEventListener("framediff:sync",e),()=>window.removeEventListener("framediff:sync",e)}const lt=[{key:"modified",label:"Modified",symbol:"M"},{key:"added",label:"Added",symbol:"A"},{key:"removed",label:"Removed",symbol:"D"},{key:"missing",label:"Missing",symbol:"?"},{key:"attention",label:"Needs attention",symbol:"!"},{key:"within_tolerance",label:"Within tolerance",symbol:"~"},{key:"unchanged",label:"Unchanged",symbol:"="}],un=[["","All kinds"],["screen","Screens"],["state","States / Hover"],["effect","Effects"],["transition","Transitions"],["overlay","Overlays"]];function et(t){if(!t)return"none";if(t.includes("-dirty-")){const[e,n]=t.split("-dirty-");return`${e.slice(0,8)}-dirty-${n.slice(0,6)}`}return/^[0-9a-f]{40}$/i.test(t)?t.slice(0,8):t.length>26?`${t.slice(0,23)}…`:t}function fn(t){var i;const e=t.metrics||{},n=[];if(e.changed_ratio!==void 0&&n.push(`${(e.changed_ratio*100).toFixed(1)}% changed`),e.global_luminance_ssim!==void 0&&n.push(`SSIM ${e.global_luminance_ssim.toFixed(3)}`),e.duration_ms!==void 0){const l=Math.round(e.start_ms??0),s=Math.round(e.end_ms??e.duration_ms);let d=`clip ${l}–${s} ms`;e.duration_delta_ms&&(d+=` (${e.duration_delta_ms>0?"+":""}${e.duration_delta_ms} ms)`),n.push(d)}if(e.onset_delta_ms!==void 0&&n.push(`onset ${e.onset_delta_ms>0?"+":""}${e.onset_delta_ms} ms`),!n.length&&((i=t.head)!=null&&i.is_clip)){const l=Math.round(t.head.start_ms??0),s=Math.round(t.head.end_ms??0);n.push(`clip ${l}–${s} ms`)}return!n.length&&t.reason&&n.push(t.reason),n.join(" · ")}function We(t,e,n){const i=a("div","","status-thumb-slot");if(!t)return i.append(a("div",n==="Before"?"No baseline":"No capture","status-thumb-placeholder")),i;const l=a("img");if(l.loading="lazy",l.alt=`${e} (${n})`,l.src=t.thumbnail_url,i.append(l),i.append(a("span",n,"status-thumb-role")),t.is_clip){const s=Math.round((t.end_ms??0)-(t.start_ms??0));i.append(a("span",`▶ ${s} ms`,"clip-badge"))}return i}function mn(t){const e=a("div","","status-empty");e.append(a("h2","No visual snapshots yet"));const n=t==null?void 0:t.mode,i=a("p",n==="web"?"Capture your configured web pages, hover states, and transitions to start tracking visual changes.":"Snapshot a folder of screenshots/clips, capture a web app, or record a desktop window to build your baseline.");e.append(i);const l=a("ul","","status-empty-commands"),s=[];if(n==="web")s.push(["framediff snapshot --web","Run Playwright steps configured in framediff.json"],["framediff status","View Added / Modified / Removed visuals in your terminal"],["framediff approve --all","Accept current visuals as your branch baseline"]);else{const d=(t==null?void 0:t.source_dir)||"visual-captures";s.push([`framediff snapshot ${d}`,"Snapshot PNG/WebP stills and MP4/WebM clips from a folder"],["framediff snapshot --web","Capture web pages, hover states, and effects with Playwright"],["framediff record","Record a desktop window interactively"])}for(const[d,y]of s){const m=a("li");m.innerHTML=`${ge(d)} <span>${y}</span>`,l.append(m)}return e.append(l),e}async function vn(t,e){var R;const n=a("div","","status-view");t.append(n);let i=e.get("bucket")||"actionable",l=e.get("kind")||"",s=e.get("project")||"",d=e.get("rev")||"",y=e.get("baseline")||"",m=e.get("variant")||"",h=!1,r=!1,f=null;const c=await rt().catch(()=>null),p=((R=c==null?void 0:c.project)==null?void 0:R.capture)??null,C=x=>{const g=new URLSearchParams(e);g.set("mode","diff");for(const[o,_]of Object.entries(x))_===null||_===""?g.delete(o):g.set(o,_);location.hash="#/map?"+g.toString()};let S=!1,v=!1;async function M(){if(n.isConnected){if(S){v=!0;return}S=!0;try{const[x,g]=await Promise.all([ue("projects").catch(()=>[]),Dt({project:s||void 0,head:d||void 0,against:y||void 0,variant:m||void 0})]);if(!n.isConnected)return;L(x,g)}catch(x){if(!n.isConnected)return;n.replaceChildren(a("p",`Could not load visual status: ${x instanceof Error?x.message:String(x)}`,"notice-box danger"))}finally{S=!1,v&&(v=!1,M())}}}function L(x,g){n.replaceChildren();const o=x.find($=>$.id===s||$.name===s)||x.find($=>$.id===g.project_id||$.name===g.project)||x[0],_=a("div","","status-toolbar history-tools");if(x.length&&_.append(pe("Project",x.map($=>[$.id,$.name]),(o==null?void 0:o.id)??"",$=>{s=$,C({project:$,rev:null,baseline:null,variant:null})})),o){const $=[["",`Latest (${et(g.revision)})`],...o.refs.map(V=>[V.name,`${V.kind} · ${V.name}`]),...o.revisions.map(V=>[V,et(V)])];_.append(pe("Revision",$,d,V=>{d=V,C({rev:V||null})}));const E=[["",g.baseline_mode==="approved"?`Branch approved (${g.branch})`:"Previous observation"],...o.refs.map(V=>[V.name,`${V.kind} · ${V.name}`]),...o.revisions.map(V=>[V,et(V)])];_.append(pe("Baseline",E,y,V=>{y=V,C({baseline:V||null})})),o.variants.length&&_.append(pe("Variant",[["","All observed variants"],...o.variants.map(V=>[V,V])],m,V=>{m=V,C({variant:V||null})}))}_.append(pe("Kind",un,l,$=>{l=$,L(x,g)}));const w=a("div","","status-actions");if(!!(p&&(p.mode==="folder"||p.mode==="web"))){const $=we(h?"Capturing…":"Re-capture",async()=>{var E,V;if(!h){h=!0,f={text:"Running capture snapshot…",kind:"info"},L(x,g);try{const Y=await zt({web:(p==null?void 0:p.mode)==="web"});let Q=!1;for(;!Q&&n.isConnected;){await new Promise(W=>window.setTimeout(W,400));const T=await se.getJob(Y.job_id),q=(E=T.job)==null?void 0:E.status;q==="succeeded"?(Q=!0,f=null):q==="failed"&&(Q=!0,f={text:((V=T.job)==null?void 0:V.error)||"Capture failed",kind:"danger"})}}catch(Y){f={text:Y instanceof Error?Y.message:String(Y),kind:"danger"}}finally{h=!1,await M()}}});$.disabled=h,$.className="btn btn-sm",w.append($)}const P=(g.counts.added||0)+(g.counts.modified||0)+(g.counts.within_tolerance||0);if(P>0){const $=we(r?"Approving…":`Approve all (${P})`,async()=>{if(!r){r=!0,L(x,g);try{await ht({all:!0,head:g.revision,branch:g.branch,project:(o==null?void 0:o.id)??g.project}),f=null}catch(E){f={text:E instanceof Error?E.message:String(E),kind:"danger"}}finally{r=!1,await M()}}});$.disabled=r,$.className="btn btn-sm btn-primary",w.append($)}if(w.childElementCount&&_.append(w),n.append(_),f&&n.append(a("p",f.text,`notice-box ${f.kind==="danger"?"danger":""}`)),!g.revision||g.total===0){n.append(mn(p));return}const A=a("p","","status-summary-line");A.setAttribute("role","status");const I=g.branch||"detached",B=g.baseline||"initial";if(A.append(document.createTextNode(`On ${I} (${et(g.revision)}) · compared against ${B} · ${g.checked} checked`)),g.counts.missing>0){const $=new URLSearchParams;o!=null&&o.id&&$.set("project",o.id),g.revision&&$.set("rev",g.revision),A.append(" · ",z(`${g.counts.missing} subject${g.counts.missing===1?"":"s"} without evidence`,te($,{mode:"history",view:"list",status:"uncovered"})))}n.append(A);const j=a("div","","status-strip");j.setAttribute("role","tablist");const O=a("button",`All (${g.total})`,"status-chip status-chip-all");O.type="button",O.setAttribute("aria-pressed",String(i==="all")),O.onclick=()=>{i=i==="all"?"actionable":"all",L(x,g)},j.append(O);for(const $ of lt){const E=g.counts[$.key]||0,V=a("button",`${$.label} (${E})`,`status-chip status-chip-${$.key}`);V.type="button",V.dataset.bucket=$.key,V.setAttribute("aria-pressed",String(i===$.key)),V.onclick=()=>{i=i===$.key?"actionable":$.key,L(x,g)},j.append(V)}n.append(j);const b=$=>!l||$.kind===l,N=i==="all"?lt.map($=>$.key):i==="actionable"?g.clean?["within_tolerance","unchanged"]:["modified","added","removed","missing","attention","within_tolerance"]:[i];if(g.clean&&i==="actionable"){const $=a("div","","status-clean-banner");$.append(a("strong","Visual workspace clean"),a("span",` · All ${g.counts.unchanged} tracked visual${g.counts.unchanged===1?"":"s"} match the baseline.`)),n.append($)}let F=0;for(const $ of N){const E=(g.groups[$]||[]).filter(b);if(!E.length)continue;const V=lt.find(q=>q.key===$),Y=a("section","",`status-group status-group-${$}`),Q=a("h2","","status-group-heading");Q.append(a("span",V.symbol,`status-symbol status-symbol-${$}`),document.createTextNode(` ${V.label} `),a("span",String(E.length),"badge badge-neutral")),Y.append(Q);const T=a("ul","","status-grid history-items");for(const q of E){F+=1;const W=a("li","",`status-card status-card-${q.status}`),J=z("",q.compare_url);J.className="status-card-media",q.base&&q.head?J.append(We(q.base,q.label,"Before"),We(q.head,q.label,"After")):q.head?J.append(We(q.head,q.label,"Captured")):q.base?J.append(We(q.base,q.label,"Removed")):J.append(We(null,q.label,"After"));const G=a("div","","status-card-body"),le=a("div","","status-card-title"),ie=z(q.label,q.compare_url);ie.className="status-card-name",le.append(ie,a("span",q.kind,"kind-tag")),G.append(le);const be=a("div",q.key,"status-card-key");G.append(be);const ye=fn(q);ye&&G.append(a("div",ye,"status-card-metrics"));const de=a("div","","status-card-actions"),me=z("Inspect diff",q.compare_url);if(me.className="btn btn-sm",de.append(me),["added","modified","within_tolerance"].includes(q.status)&&q.head){const ne=we("Approve",async()=>{ne.disabled=!0,ne.textContent="Approving…";try{await ht({subjects:[q.subject],head:g.revision,branch:g.branch,project:(o==null?void 0:o.id)??g.project}),await M()}catch(xe){f={text:xe instanceof Error?xe.message:String(xe),kind:"danger"},await M()}});ne.className="btn btn-sm btn-primary",de.append(ne)}G.append(de),W.append(J,G),T.append(W)}Y.append(T),n.append(Y)}F===0&&n.append(a("p","No visuals match the selected filters.","status-empty-filter"))}const u=Nt(()=>{if(!n.isConnected){u();return}M()});await M()}async function $t(t,e){const n=a("section","","container history-view"),i=a("nav","","map-modes");i.setAttribute("aria-label","Visual map views");const l=z("Recorded routes","#/map?mode=routes"),s=z("Visual history","#/map?mode=history"),d=z("Visual diff",te(new URLSearchParams,{mode:"diff",project:e.get("project"),rev:e.get("rev"),variant:e.get("variant")}));i.append(l,z("Playable replay","#/replay"),s,d,z("Review","#/review"),z("Activity","#/activity")),n.append(a("h1",e.get("mode")==="diff"?"Overview":"Visual map"),i),t.replaceChildren(n);const y=e.get("mode");if(y==="diff")return l.removeAttribute("aria-current"),d.setAttribute("aria-current","page"),vn(n,e);const m=()=>(l.removeAttribute("aria-current"),s.setAttribute("aria-current","page"),ln(n,e));if(y!=="routes"&&e.size)return m();l.setAttribute("aria-current","page");const h=a("section","","recorded-routes");n.append(h);const r=async()=>{const f=a("p","Loading recorded routes…");f.setAttribute("role","status"),h.replaceChildren(f);try{const c=await pt();if(!n.isConnected)return;const p=dn(c);if(h.replaceChildren(p),c.build){const C=a("p","","recorded-build");C.innerHTML="Recorded build "+ge(c.build),h.prepend(C)}}catch(c){if(!n.isConnected)return;c instanceof Ct&&c.status===404?y==="routes"?f.textContent=c.message:(h.remove(),await m()):(f.className="notice-box danger",f.textContent=`Could not load recorded routes. ${c instanceof Error?c.message:c}`,h.append(we("Retry",r)))}};await r()}const St=document.getElementById("app");async function hn(){let t=null;try{t=(await rt()).project}catch(i){console.warn("Could not load session project info:",i)}St.innerHTML=`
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
                <span>${X(t.project_id)}</span>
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
        <span id="sync-pill" class="sync-pill" data-state="synced" role="status" title="Live-synced with local FrameDiff CLI and store">
          <span class="sync-dot" aria-hidden="true"></span>
          <span class="sync-pill-label">Synced</span>
        </span>
        <button id="copy-link-btn" class="btn btn-sm" title="Copy current local URL">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
          Copy Link
        </button>
      </div>
    </header>

    <main id="main-content"></main>
  `,It(St),pn(document.getElementById("sync-pill")),Nt(()=>rn());const e=document.getElementById("copy-link-btn");e.onclick=()=>{navigator.clipboard.writeText(window.location.href),e.textContent="Copied!",setTimeout(()=>{e.innerHTML=`
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
        Copy Link
      `},2e3)};function n(){const i=document.createElement("div");document.getElementById("main-content").replaceChildren(i);const l=window.location.hash||"#/map?mode=diff",[s,d]=l.slice(1).split("?"),y=new URLSearchParams(d||""),m=s.split("/")[1],h=m==="status"?"overview":m==="map"?y.get("mode")==="diff"?"overview":y.get("mode")==="routes"||!y.size?"explore":"history":{review:"overview",activity:"overview",replay:"explore"}[m]||m;if(document.querySelectorAll(".nav-link").forEach(r=>{const f=r.id==="nav-"+h;r.classList.toggle("active",f),f?r.setAttribute("aria-current","page"):r.removeAttribute("aria-current")}),s==="/status"){const r=new URLSearchParams(y);r.set("mode","diff"),$t(i,r)}else if(s==="/review")nn(i,y);else if(s==="/map")$t(i,y);else if(s==="/replay")Lt(i,y);else if(s.startsWith("/captures/")){const r=decodeURIComponent(s.slice(10));Vt(i,r,y)}else s==="/compare"?Xt(i,y):s==="/activity"?Yt(i):Ht(i)}window.addEventListener("hashchange",n),n()}hn();
