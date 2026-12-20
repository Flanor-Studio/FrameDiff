(function(){const e=document.createElement("link").relList;if(e&&e.supports&&e.supports("modulepreload"))return;for(const i of document.querySelectorAll('link[rel="modulepreload"]'))s(i);new MutationObserver(i=>{for(const o of i)if(o.type==="childList")for(const f of o.addedNodes)f.tagName==="LINK"&&f.rel==="modulepreload"&&s(f)}).observe(document,{childList:!0,subtree:!0});function a(i){const o={};return i.integrity&&(o.integrity=i.integrity),i.referrerPolicy&&(o.referrerPolicy=i.referrerPolicy),i.crossOrigin==="use-credentials"?o.credentials="include":i.crossOrigin==="anonymous"?o.credentials="omit":o.credentials="same-origin",o}function s(i){if(i.ep)return;i.ep=!0;const o=a(i);fetch(i.href,o)}})();const W=t=>String(t).replace(/[&<>"']/g,e=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[e]);function nt(t,e=8){return t.replace(/[a-f0-9]{64}(?![a-f0-9])/gi,a=>a.slice(0,e))}function Rt(t,e,a=!1){return`<button type="button" class="btn btn-sm copy-control ${a?"copy-icon":""}"
    data-copy="${W(t)}" title="${W(e)}" aria-label="${W(e)}">${a?"⧉":W(e)}</button>`}function ye(t,e,a=8){const s=e?"a":"code";return`<span class="identifier" dir="ltr"><${s} title="${W(t)}"${e?` href="${W(e)}"`:""}>${W(nt(t,a))}</${s}>${Rt(t,`Copy ${nt(t,a)}`,!0)}</span>`}function at(t,e){const a=JSON.stringify(e??null,null,2);return`<details class="json-details"><summary dir="auto">${W(t)}</summary>
    ${Rt(a,"Copy JSON")}<pre class="code-block" dir="ltr">${W(a)}</pre></details>`}function zt(t){const e=document.createElement("span");e.className="copy-status",e.setAttribute("role","status"),t.append(e),t.addEventListener("click",async a=>{const s=a.target.closest("button[data-copy]");if(!s)return;const i=s.textContent;s.disabled=!0;try{await navigator.clipboard.writeText(s.dataset.copy),e.textContent="Copied to clipboard",s.textContent=s.classList.contains("copy-icon")?"✓":"Copied"}catch{e.textContent="Clipboard unavailable",s.textContent=s.classList.contains("copy-icon")?"!":"Copy failed"}finally{window.setTimeout(()=>{s.textContent=i,s.disabled=!1,e.textContent=""},1400)}})}const Lt={unreviewed:"Unreviewed",accepted:"Accepted",needs_work:"Rejected",inconclusive:"Inconclusive"};function dt(t){return`<span class="badge badge-${t==="accepted"?"success":t==="needs_work"?"danger":"neutral"}">${Lt[t]}</span>`}let He=null;function rt(){if(He)return He;const t=fetch("/api/v1/session",{cache:"no-store"}).then(async e=>{if(!e.ok)throw new Error(`Failed to bootstrap session: ${e.statusText}`);const a=await e.json();return{token:a.csrf_token,project:a.project}}).catch(e=>{throw He===t&&(He=null),e});return He=t}function At(t){return(!t||He===t)&&(He=null),rt()}async function Mt(t,e){const a=new Headers(e.headers);typeof e.body=="string"&&!a.has("Content-Type")&&a.set("Content-Type","application/json");const s=rt();a.set("X-CSRF-Token",(await s).token);const i=await fetch(t,{...e,headers:a});if(i.status!==403)return i;const o=await i.clone().json().catch(()=>null);return(o==null?void 0:o.code)!=="invalid_csrf"?i:(a.set("X-CSRF-Token",(await At(s)).token),fetch(t,{...e,headers:a}))}class jt extends Error{constructor(e,a){super(e),this.status=a}}async function be(t,e={}){const a=(e.method||"GET").toUpperCase(),s=await(["POST","PUT","DELETE","PATCH"].includes(a)?Mt(t,e):fetch(t,e));if(!s.ok){let i=`${s.status} ${s.statusText}`;try{const o=await s.json();o.detail?i=o.detail.message||o.detail:o.error&&(i=o.error)}catch{}throw new jt(i,s.status)}return s.json()}const oe={getMediaUrl(t){return`/api/v1/media/${encodeURIComponent(t)}`},async listCaptures(t={}){const e=new URLSearchParams;return t.scenario&&e.set("scenario",t.scenario),t.review_status&&e.set("review_status",t.review_status),t.query&&e.set("query",t.query),t.sort_by&&e.set("sort_by",t.sort_by),t.sort_desc!==void 0&&e.set("sort_desc",String(t.sort_desc)),t.limit!==void 0&&e.set("limit",String(t.limit)),t.offset!==void 0&&e.set("offset",String(t.offset)),be(`/api/v1/captures?${e.toString()}`)},async getCapture(t){return(await be(`/api/v1/captures/${encodeURIComponent(t)}`)).data},async deriveFrame(t,e,a=!1){return be("/api/v1/derivations/frame",{method:"POST",body:JSON.stringify({capture_id:t,at_ms:e,run_async:a})})},async deriveCrop(t,e,a=!1){return be("/api/v1/derivations/crop",{method:"POST",body:JSON.stringify({frame_ref:t,rect:e,run_async:a})})},async deriveClip(t,e,a,s=!1){return be("/api/v1/derivations/clip",{method:"POST",body:JSON.stringify({capture_id:t,from_ms:e,to_ms:a,run_async:s})})},async deriveAudio(t,e,a){return be("/api/v1/derivations/audio",{method:"POST",body:JSON.stringify({capture_id:t,from_ms:e,to_ms:a})})},async deriveCompare(t){return be("/api/v1/derivations/compare",{method:"POST",body:JSON.stringify(t)})},async getJob(t,e){return be(`/api/v1/jobs/${encodeURIComponent(t)}`,{signal:e})},async listOperations(t={}){const e=new URLSearchParams;return t.capture_id&&e.set("capture_id",t.capture_id),t.limit&&e.set("limit",String(t.limit)),t.offset&&e.set("offset",String(t.offset)),be(`/api/v1/operations?${e.toString()}`)},async listReviews(t={}){const e=new URLSearchParams;return t.target_type&&e.set("target_type",t.target_type),t.target_id&&e.set("target_id",t.target_id),be(`/api/v1/reviews?${e.toString()}`)},async saveReview(t){return be("/api/v1/reviews",{method:"POST",body:JSON.stringify(t)})},async inspect(t){const e=new URLSearchParams;return t.capture_id&&e.set("capture_id",t.capture_id),t.object_name&&e.set("object_name",t.object_name),t.scope&&e.set("scope",t.scope),be(`/api/v1/inspect?${e.toString()}`,{method:"POST"})}};async function ft(){return(await be("/api/v1/replay")).data}function Ht(t){return be("/api/v1/replay/capture",{method:"POST",body:JSON.stringify({view:t})})}async function Ft(){return be("/api/v1/sync-state")}async function Vt(t={}){const e=new URLSearchParams;t.project&&e.set("project",t.project),t.head&&e.set("head",t.head),t.against&&e.set("against",t.against),t.variant&&e.set("variant",t.variant),t.branch&&e.set("branch",t.branch);const a=e.toString();return be(a?`/api/v1/status?${a}`:"/api/v1/status")}async function yt(t){return be("/api/v1/status/approve",{method:"POST",body:JSON.stringify(t)})}async function Jt(t={}){return be("/api/v1/snapshot",{method:"POST",body:JSON.stringify(t)})}const re=t=>t.replaceAll("_"," ");function ee(t,e={}){const a=new URLSearchParams(t);for(const[s,i]of Object.entries(e))i===null||i===""?a.delete(s):a.set(s,i);return"#/map?"+a}function n(t,e="",a=""){const s=document.createElement(t);return e&&(s.textContent=e,s.dir="auto"),a&&(s.className=a),s}function le(t,e,a=""){const s=document.createElementNS("http://www.w3.org/2000/svg",t);for(const[i,o]of Object.entries(e))s.setAttribute(i,String(o));return a&&(s.textContent=a,s.setAttribute("unicode-bidi","plaintext")),s}function D(t,e){const a=n("a",t);return a.href=/^(#|\/(?![\/\\])|https?:\/\/)/i.test(e)?e:"#/",a}function xe(t,e){const a=n("button",t,"btn btn-sm");return a.onclick=e,a}function de(t,e,a,s){const i=n("label",t),o=n("select");o.setAttribute("aria-label",t);for(const[f,y]of e)o.add(new Option(y,f));return o.value=a,o.onchange=()=>s(o.value),i.append(o),i}async function Tt(t){if(!t.ok){const e=await t.json().catch(()=>null),a=(e==null?void 0:e.detail)??(e==null?void 0:e.error)??(t.statusText||String(t.status));if((a==null?void 0:a.code)==="reference_conflict"){const s=i=>i.length?i.join(", "):"none";throw Error(`Approved evidence changed. Expected ${s(a.expected)}. Current ${s(a.actual)}. Reload before reviewing again.`)}throw(a==null?void 0:a.code)==="branch_head_conflict"?Error(`Branch moved from ${a.expected_revision} to ${a.actual_revision}. Reload before reviewing again.`):(a==null?void 0:a.code)==="assignment_conflict"?Error("The evidence assignment changed. Reload before reviewing again."):Error(typeof a=="string"?a:JSON.stringify(a))}return t.json()}async function pe(t,e){return Tt(await fetch("/api/v1/history/"+t,{signal:e}))}async function We(t,e){return Tt(await Mt("/api/v1/history/"+t,{method:"POST",body:JSON.stringify(e)}))}function Xe(t,e,a,s=!1){const i=new URLSearchParams({project:t});return a!==void 0&&i.set("frame",String(a)),s&&i.set("crop","true"),"/api/v1/history/observations/"+encodeURIComponent(e.id)+"/media?"+i}function Je(t,e,a=(i=>(i=e.frame)==null?void 0:i.identity.ordinal)()??0,s=!1){const o=n("img");return o.alt=e.revision+" · frame "+a,o.src=Xe(t,e,a,s),o.loading="lazy",o}function Wt(t,e){let a=[],s=0,i=0;const o=15;let f="",y="",b="created_at",x=!0,l=0;t.innerHTML=`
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
            ${Object.entries(Lt).map(([L,H])=>`<option value="${L}">${H}</option>`).join("")}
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
  `;const u=t.querySelector("#refresh-btn"),c=t.querySelector("#search-input"),m=t.querySelector("#scenario-filter"),v=t.querySelector("#review-filter"),C=t.querySelector("#sort-filter"),g=t.querySelector("#captures-content"),T=t.querySelector("#pagination-controls"),R=t.querySelector("#subject-matches");let d,$;async function M(L){if(d==null||d.abort(),R.replaceChildren(),!L)return;const H=L.toLowerCase();["changed","unchanged","missing","uncovered"].includes(H)&&R.append(D("Show "+H+" subjects","#/map?mode=history&view=list&status="+H));const V=d=new AbortController;try{const A=await pe("query/find?"+new URLSearchParams({text:L}),V.signal);V.signal.aborted||R.append(...A.map(_=>D(_.label,_.address)))}catch{V.signal.aborted||R.append("Subject search unavailable")}}async function w(){window.clearTimeout($);const L=++l;M(f.trim());try{const H=await oe.listCaptures({scenario:y||void 0,review_status:v.value||void 0,query:f.trim()||void 0,sort_by:b,sort_desc:x,limit:o,offset:i*o});if(L!==l||!g.isConnected)return;if(a=H.captures,s=H.total,!a.length&&s&&i)return i=Math.ceil(s/o)-1,w();m.replaceChildren(new Option("All Scenarios",""),...H.scenarios.map(V=>{const A=new Option(V,V);return A.dir="auto",A})),m.value=y,r()}catch(H){if(L!==l||!g.isConnected)return;g.innerHTML=`
        <div class="notice-box" style="background: var(--danger-bg); color: var(--danger); border-color: var(--danger);">
          Error loading captures: ${W(H.message)}
        </div>
      `}}function r(){var V,A;if(a.length===0){g.innerHTML=`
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
      `,T.innerHTML="";return}let L=a.map(_=>{const U=_.duration_ms?`${(_.duration_ms/1e3).toFixed(1)}s`:"unknown dur",X=_.resolution?`${_.resolution[0]}×${_.resolution[1]}`:"unknown res",q=_.status==="completed"?'<span class="badge badge-success">Completed</span>':'<span class="badge badge-warning">Incomplete</span>';return`
          <tr>
            <td><div class="capture-row-identity">
              ${_.thumbnail_artifact_id?`<img class="capture-thumb" src="${oe.getMediaUrl(_.thumbnail_artifact_id)}" alt="" loading="lazy">`:""}
              <a href="#/captures/${encodeURIComponent(_.capture_id)}" dir="auto">${W(_.scenario||"Unspecified scenario")}</a>
            </div></td>
            <td>${ye(_.capture_id,"#/captures/"+encodeURIComponent(_.capture_id))}</td>
            <td class="compact-cell" title="${W(new Date(_.created_at).toLocaleString())}">${Xt(_.created_at)}</td>
            <td class="compact-cell">${X} · ${U}</td>
            <td>${_.build?ye(_.build):"unknown"}</td>
            <td>${q}</td>
            <td>${dt(_.review_status??"unreviewed")}</td>
            <td class="compact-cell">${_.events_count} events · ${_.derived_count} derived</td>
            <td style="text-align: right; white-space: nowrap;">
              <a href="#/captures/${encodeURIComponent(_.capture_id)}" class="btn btn-sm btn-primary">Inspect</a>
              <a href="#/compare?before=${encodeURIComponent(_.capture_id)}" class="btn btn-sm">Compare</a>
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
            ${L}
          </tbody>
        </table>
      </div>
    `;const H=Math.ceil(s/o)||1;T.innerHTML=`
      <div style="font-size: 12px; color: var(--text-muted);">
        Showing ${i*o+1}–${Math.min((i+1)*o,s)} of ${s} captures
      </div>
      <div style="display: flex; gap: 8px;">
        <button id="prev-page" class="btn btn-sm" ${i===0?"disabled":""}>Previous</button>
        <span style="font-size: 12px; display: flex; align-items: center; color: var(--text-muted);">
          Page ${i+1} of ${H}
        </span>
        <button id="next-page" class="btn btn-sm" ${i+1>=H?"disabled":""}>Next</button>
      </div>
    `,(V=t.querySelector("#prev-page"))==null||V.addEventListener("click",()=>{i>0&&(i--,w())}),(A=t.querySelector("#next-page"))==null||A.addEventListener("click",()=>{(i+1)*o<s&&(i++,w())})}u.addEventListener("click",()=>{w()}),c.addEventListener("input",()=>{f=c.value,i=0,l++,d==null||d.abort(),window.clearTimeout($),$=window.setTimeout(w,200)}),m.addEventListener("change",()=>{y=m.value,i=0,w()}),v.addEventListener("change",()=>{i=0,w()}),C.addEventListener("change",()=>{const[L,H]=C.value.split(":");b=L,x=H==="desc",i=0,w()}),w();const h=window.setInterval(()=>{g.contains(document.activeElement)||w()},5e3);e.addEventListener("abort",()=>{window.clearInterval(h),window.clearTimeout($),d==null||d.abort()},{once:!0})}const Qe=new Intl.RelativeTimeFormat(void 0,{numeric:"auto",style:"short"});function Xt(t){const e=new Date(t),a=(e.getTime()-Date.now())/1e3;return Number.isFinite(a)?Math.abs(a)<60?Qe.format(0,"second"):Math.abs(a)<3600?Qe.format(Math.trunc(a/60),"minute"):Math.abs(a)<86400?Qe.format(Math.trunc(a/3600),"hour"):Math.abs(a)<604800?Qe.format(Math.trunc(a/86400),"day"):W(e.toLocaleDateString()):"Unknown"}async function Yt(t,e,a,s){var H,V;t.innerHTML=`
    <div class="container">
      <div style="text-align: center; padding: 60px; color: var(--text-muted);">
        Loading capture evidence bundle ${W(e)}...
      </div>
    </div>
  `;let i,o=[];try{i=await oe.getCapture(e),o=(await oe.listReviews({target_type:"capture",target_id:e})).reviews||[]}catch(A){t.innerHTML=`
      <div class="container">
        <div style="margin-bottom: 16px;"><a href="#/captures" class="btn btn-sm">&larr; Back to Captures</a></div>
        <div class="notice-box" style="background: var(--danger-bg); color: var(--danger); border-color: var(--danger);">
          Failed to load capture '${W(e)}': ${W(A.message)}
        </div>
      </div>
    `;return}const f=i.manifest,y=((H=i.video.probe)==null?void 0:H.duration_ms)??0,b=i.frames_index||[],x=!!((V=i.video.probe)!=null&&V.has_audio);let l="evidence",u=null,c=null,m=0,v=null,C=null,g=1,T=1,R=!1;const d=a.get("t");d&&(m=parseInt(d,10)||0);const $=a.get("event");if($&&i.events){const A=i.events.find(_=>_.event===$);A&&(c=A,m=A.video_seek_ms??m)}const M=a.get("artifact");if(M&&i.artifacts){const A=i.artifacts.find(_=>_.id===M);A&&(u=A.id===i.video.artifact_id?null:A,A.timestamp_ms!=null&&(m=A.timestamp_ms))}function w(A){if(m=A,b.length>0){let _,U=1/0;for(const X of b){const q=X.encoded_pts_ms;if(q==null)continue;const p=Math.abs(q-A);p<U&&(U=p,_=X)}v=(_==null?void 0:_.sim_tick)??null,C=(_==null?void 0:_.sim_time_ms)??null}}w(m);function r(){const A=new Set(i.artifacts.map(p=>p.id)),_=new Map;for(const p of i.artifacts){const N=p.source_artifact_id;!N||!A.has(N)||(_.has(N)||_.set(N,[]),_.get(N).push(p))}const U=new Set;function X(p,N){if(U.has(p.id))return"";U.add(p.id);const F=(u==null?void 0:u.id)===p.id||!u&&p.id===i.video.artifact_id,E=["image","diff","contact_sheet"].includes(p.kind)?`<img src="${oe.getMediaUrl(p.id)}" loading="lazy" alt="">`:"";return`<div class="evidence-row${F?" evidence-selected":""}" style="--depth: ${Math.min(N,3)}">
        <button class="evidence-select" type="button" data-artifact-id="${W(p.id)}" aria-label="Inspect ${W(p.kind)} ${W(nt(p.id))}" aria-pressed="${F}">
          ${E}<span><span class="badge badge-${p.kind==="video"?"info":"neutral"}">${W(p.kind.toUpperCase())}</span>
          ${p.timestamp_ms==null?"":`<span class="code-pill">${p.timestamp_ms} ms</span>`}</span>
        </button>
        <div class="evidence-id">${ye(p.id)}
          ${p.legacy?'<span class="badge badge-neutral">Legacy evidence</span>':""}
          ${p.width&&p.height?`<span>${p.width}×${p.height}</span>`:""}
          ${p.source_artifact_id&&!A.has(p.source_artifact_id)?`<span>Parent ${ye(p.source_artifact_id)}</span>`:""}
          ${p.crop_rect?`<span>Crop [${p.crop_rect.join(",")}]</span>`:""}
        </div>
      </div>${(_.get(p.id)??[]).map(k=>X(k,N+1)).join("")}`}return[...i.artifacts.filter(p=>!p.source_artifact_id||!A.has(p.source_artifact_id)),...i.artifacts].map(p=>X(p,0)).join("")}let h;s.addEventListener("abort",()=>h==null?void 0:h.disconnect(),{once:!0});function L(){var Se,Te;if(s.aborted)return;h==null||h.disconnect();const A=(Se=u==null?void 0:u.transform_params)==null?void 0:Se.frame;t.innerHTML=`
      <div class="container">
        <!-- Top Metadata Header -->
        <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 16px; flex-wrap: wrap; gap: 12px;">
          <div>
            <div class="capture-location">
              <a href="#/captures" class="btn btn-sm" style="color: var(--text-muted);">&larr; Captures</a>
              <h1 dir="auto">${W(f.scenario||"Capture")}</h1>
              ${dt(((Te=o[0])==null?void 0:Te.decision)??"unreviewed")}
            </div>
            <div style="color: var(--text-muted); font-size: 12px; display: flex; gap: 12px; flex-wrap: wrap;">
              ${ye(e)}
              <span><strong>Build:</strong> ${f.build?ye(f.build):"unknown"}</span>
              <span><strong>Seed:</strong> ${f.seed??"none"}</span>
              <span><strong>Resolution:</strong> ${f.resolution?`${f.resolution[0]}x${f.resolution[1]}`:"unknown"}</span>
              <span><strong>Created:</strong> ${new Date(f.created_at).toLocaleString()}</span>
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
                    <button id="view-video-btn" class="btn btn-sm" ${u?"":'style="display:none"'}>View Video</button>
                  </div>
                </div>
                <div class="timeline-track-wrap">
                  <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--text-muted);">
                    <span>0 ms</span>
                    <span style="font-weight: 600;">Event Timeline (${i.events.length} events)</span>
                    <span>${y} ms</span>
                  </div>
                  <div class="timeline-track" id="timeline-track">
                    <div class="timeline-playhead" id="timeline-playhead" style="left: ${y?Math.min(100,Math.max(0,m/y*100)):0}%;"></div>
                    ${i.events.map((S,O)=>{var Re;if(S.video_seek_ms==null||y<=0)return"";const G=Math.min(100,Math.max(0,S.video_seek_ms/y*100)),Z=c===S,se=(Re=S.event.match(/(?:^|[._-])(view|input|audio|music|sound)(?:$|[._-])/i))==null?void 0:Re[1].toLowerCase(),_e=se==="view"||se==="input"?se:se?"audio":"other",Ce=`${S.event} · ${S.video_seek_ms}ms`;return`
                          <button type="button" class="timeline-marker marker-${_e} ${Z?"active":""}"
                               data-event-index="${O}" style="left: ${G}%;"
                               title="${W(Ce)}" aria-label="${W(Ce)}" aria-pressed="${Z}"></button>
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
                        Extract Frame @ ${m}ms
                      </button>
                      <button id="next-frame-btn" class="btn btn-sm" title="Seek ahead 50 ms">
                        50 ms &rarr;
                      </button>
                    </div>
                  </div>

                  <div class="transport-clocks">
                    <span class="code-pill" id="seek-clock" title="Approximate HTML video seek"></span>
                    <span class="code-pill" id="sim-clock"></span>
                    ${A?`<span class="code-pill" id="decoded-frame">Decoded ${Number(A.actual_ms.toFixed(3))} ms · frame ${W(String(A.identity.ordinal))} · PTS ${W(String(A.identity.pts))}</span>`:""}
                  </div>
                </div>
              </div>
            </div>

            <!-- Interactive Crop Form (visible when image artifact is active) -->
            <div id="crop-toolbar" class="card" style="padding: 12px; ${u&&u.kind==="image"?"display:block;":"display:none;"}">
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
                <button class="tab-btn ${l==="evidence"?"active":""}" data-tab="evidence">Evidence</button>
                <button class="tab-btn ${l==="events"?"active":""}" data-tab="events">Events</button>
                <button class="tab-btn ${l==="runtime"?"active":""}" data-tab="runtime">Runtime</button>
                <button class="tab-btn ${l==="reviews"?"active":""}" data-tab="reviews">Reviews (${o.length})</button>
              </div>

              <!-- TAB: Evidence / Artifacts -->
              <div id="tab-evidence" style="${l==="evidence"?"display:block;":"display:none;"}">
                <div class="evidence-tree">
                  ${r()}
                </div>
              </div>

              <!-- TAB: Gameplay Events -->
              <div id="tab-events" style="${l==="events"?"display:block;":"display:none;"}">
                <div style="margin-bottom: 12px; font-size: 12px; color: var(--text-muted);">
                  Select a mapped event to seek the video. Use the seek controls for events without a video clock.
                </div>
                <div style="display: flex; flex-direction: column; gap: 6px; max-height: 480px; overflow-y: auto;">
                  ${i.events.map((S,O)=>{var Ce;const G=c===S,Z=S.occurrence??i.events.filter(Re=>Re.event===S.event).indexOf(S),se=`${S.event} · ${S.timestamp_ms} ms`,_e=Array.isArray((Ce=S.data)==null?void 0:Ce.controls)?S.data.controls.length:null;return`
                        <div class="card event-row${G?" event-selected":""}">
                          <div class="event-heading">
                            <strong dir="auto">${W(se)}</strong>
                            ${S.video_seek_ms==null?"":`<button type="button" class="btn btn-sm" data-event-list-index="${O}">Seek</button>`}
                          </div>
                          <div class="event-meta">
                            <span>Occurrence ${Z} · ${S.video_seek_ms==null?"No video mapping":`Seek ${S.video_seek_ms} ms`}</span>
                            <span>Sim tick ${S.sim_tick??"N/A"}</span>
                          </div>
                          ${S.data&&Object.keys(S.data).length?at(_e===null?"Event data":`${_e} controls`,S.data):""}
                        </div>
                      `}).join("")}
                </div>
              </div>

              <!-- TAB: Recorded Runtime Snapshot -->
              <div id="tab-runtime" style="${l==="runtime"?"display:block;":"display:none;"}">
                <!-- Provenance & Scope Alert -->
                <div class="notice-box info" style="margin-bottom: 10px; font-size: 12px;">
                  ${i.runtime_snapshot_timestamped?`<strong>Recorded Runtime Snapshot (${W(String(i.runtime.timestamp_ms??0))}ms, tick ${W(String(i.runtime.sim_tick??0))}):</strong> Historical snapshot does not silently interpolate state across frames.`:"<strong>Capture-Level Snapshot:</strong> No specific timestamp recorded; represents overall scenario initial state. Does not update with frame selection."}
                </div>

                <div style="margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center;">
                  <span style="font-weight: 600; font-size: 12px;">Recorded Runtime Objects</span>
                  <span class="badge badge-info">recorded_runtime</span>
                </div>

                <div style="display: flex; flex-direction: column; gap: 8px; max-height: 440px; overflow-y: auto;">
                  ${i.runtime.objects?Object.entries(i.runtime.objects).map(([S,O])=>at(`${S} · ${(O==null?void 0:O.provenance)||"recorded"}`,O)).join(""):'<div style="color: var(--text-muted); font-size: 12px;">No recorded objects in runtime.json</div>'}
                </div>
              </div>

              <!-- TAB: Reviews -->
              <div id="tab-reviews" style="${l==="reviews"?"display:block;":"display:none;"}">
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
                  ${o.length===0?'<div style="color: var(--text-muted); font-size: 12px;">No reviews recorded yet for this capture.</div>':o.map(S=>`
                            <div class="card" style="padding: 10px;">
                              <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                                ${dt(S.decision)}
                                <span style="font-size: 11px; color: var(--text-muted);">${new Date(S.updated_at).toLocaleString()}</span>
                              </div>
                              <div style="font-size: 12px; font-weight: 600; margin-bottom: 4px;">By: ${W(S.reviewer)}</div>
                              ${S.observations?`<div style="font-size: 12px; margin-bottom: 4px;"><strong>Obs:</strong> ${W(S.observations)}</div>`:""}
                              ${S.hypotheses?`<div style="font-size: 12px; margin-bottom: 4px;"><strong>Hyp:</strong> ${W(S.hypotheses)}</div>`:""}
                              ${S.limitations?`<div style="font-size: 12px; margin-bottom: 4px; color: var(--text-muted);"><strong>Lim:</strong> ${W(S.limitations)}</div>`:""}

                              ${S.revisions&&S.revisions.length>1?`
                                <details style="margin-top: 6px; font-size: 11px; color: var(--text-muted);">
                                  <summary style="cursor: pointer;">${S.revisions.length} revision(s) in history</summary>
                                  <div style="padding-top: 4px; display: flex; flex-direction: column; gap: 4px;">
                                    ${S.revisions.map((O,G)=>`<div>#${G+1} (${O.decision}) by ${W(O.reviewer)} @ ${new Date(O.timestamp).toLocaleTimeString()}: ${W(O.observations||"no notes")}</div>`).join("")}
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
    `;const _=t.querySelector("#media-viewport-container"),U=t.querySelector("#play-pause-btn"),X=t.querySelector("#time-display"),q=t.querySelector("#playback-rate"),p=t.querySelector("#volume-slider"),N=t.querySelector("#fit-zoom-btn"),F=t.querySelector("#view-video-btn"),E=t.querySelector("#timeline-track"),k=t.querySelector("#timeline-playhead"),Q=t.querySelector("#prev-frame-btn"),P=t.querySelector("#extract-frame-btn"),K=t.querySelector("#next-frame-btn"),j=t.querySelector("#copy-cli-btn"),B=t.querySelector("#crop-toolbar"),I=t.querySelector("#crop-x"),J=t.querySelector("#crop-y"),Y=t.querySelector("#crop-w"),ne=t.querySelector("#crop-h"),ae=t.querySelector("#apply-crop-btn"),me=t.querySelector("#crop-ancestry");let ue=!u||u.kind==="video";q.value=String(g),p&&(p.value=String(T));const ve=t.querySelector("#seek-clock"),we=t.querySelector("#sim-clock");function te(){ve.textContent=`Seek ${m} ms`,we.textContent=v===null?"Sim clock N/A":`Sim tick ${v}${C===null?"":` · ${C} ms`}`,P.disabled||(P.textContent=`Extract Frame @ ${m}ms`)}function fe(S,O=!1){var Z;w(S),O&&u&&(u=null,(Z=t.querySelector("#decoded-frame"))==null||Z.remove(),ue=!0,he(),ie());const G=_.querySelector("video");G!=null&&G.readyState&&(G.currentTime=S/1e3),k.style.left=`${y?S/y*100:0}%`,te()}function he(){if(h==null||h.disconnect(),U.disabled=!ue||!i.video.available,q.disabled=U.disabled,p&&(p.disabled=U.disabled),ue){B.style.display="none",F.style.display=u?"inline-flex":"none",_.innerHTML=`
          <video id="main-video" playsinline preload="auto" style="width: 100%; height: 100%; ${R?"object-fit: none;":"object-fit: contain;"}">
            <source src="${oe.getMediaUrl((u==null?void 0:u.id)??i.video.artifact_id??`${e}_video`)}" type="video/mp4" />
          </video>
        `;const S=_.querySelector("#main-video");if(!u){const O=()=>{S.isConnected&&(S.currentTime=m/1e3)};S.readyState?O():S.addEventListener("loadedmetadata",O,{once:!0})}S.playbackRate=g,S.volume=T,U.textContent="Play",S.addEventListener("timeupdate",()=>{const O=Math.round(S.currentTime*1e3),G=S.duration||y/1e3||1;if(!u&&S.isConnected){w(O);const Re=Math.min(100,Math.max(0,S.currentTime/G*100));k.style.left=`${Re}%`}const Z=Math.floor(S.currentTime/60),se=Math.floor(S.currentTime%60),_e=Math.floor(G/60),Ce=Math.floor(G%60);X.textContent=`${Z}:${se.toString().padStart(2,"0")} / ${_e}:${Ce.toString().padStart(2,"0")}`,te()}),S.addEventListener("play",()=>{U.textContent="Pause"}),S.addEventListener("pause",()=>{U.textContent="Play"}),U.onclick=()=>{S.paused?S.play().catch(()=>{S.isConnected&&(U.textContent="Play")}):S.pause()},q.onchange=()=>{S.playbackRate=g=Number(q.value)},p&&(p.oninput=()=>{S.volume=T=Number(p.value)})}else if(u&&u.kind==="image")F.style.display="inline-flex",B.style.display="block",u.source_artifact_id?me.innerHTML="Parent "+ye(u.source_artifact_id):me.textContent="Root Frame",_.innerHTML=`
          <div style="position: relative; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;">
            <img id="active-image" src="${oe.getMediaUrl(u.id)}" style="width: 100%; height: 100%; ${R?"object-fit: none;":"object-fit: contain;"} user-select: none;" />
            <canvas id="crop-canvas" class="crop-overlay-canvas" style="touch-action: none;"></canvas>
          </div>
        `,z();else if(u){B.style.display="none",F.style.display="inline-flex";const S=oe.getMediaUrl(u.id);_.innerHTML=u.kind==="audio"?`<audio controls src="${S}"></audio>`:`<img src="${S}" alt="Derived evidence" style="max-width: 100%; max-height: 100%;">`}}he(),te(),N.onclick=()=>{var O;R=!R;const S=_.querySelector("video, img");S&&(S.style.objectFit=R?"none":"contain"),(O=_.querySelector("#crop-canvas"))==null||O.dispatchEvent(new Event("crop-resize"))},F.onclick=()=>{ue=!0,u=null,L()};function z(){const S=_.querySelector("#active-image"),O=_.querySelector("#crop-canvas");if(!S||!O)return;const G=O.getContext("2d");if(!G)return;function Z(){O.width=O.clientWidth,O.height=O.clientHeight,Ke()}h=new ResizeObserver(Z),h.observe(O),O.addEventListener("crop-resize",Z),S.onload=Z;let se=!1,_e=0,Ce=0,Re=0,Ye=0;function ht(){const $e=O.width,Ee=O.height,Le=S.naturalWidth,Ue=S.naturalHeight,Ae=R?1:Math.min($e/(Le||1),Ee/(Ue||1)),Oe=Le*Ae,Ie=Ue*Ae,Be=($e-Oe)/2,De=(Ee-Ie)/2;return{nW:Le,nH:Ue,scale:Ae,offsetX:Be,offsetY:De,rW:Oe,rH:Ie}}function Ke(){G.clearRect(0,0,O.width,O.height);const $e=parseInt(I.value,10)||0,Ee=parseInt(J.value,10)||0,Le=parseInt(Y.value,10)||0,Ue=parseInt(ne.value,10)||0,Ae=ht(),Oe=Ae.offsetX+$e*Ae.scale,Ie=Ae.offsetY+Ee*Ae.scale,Be=Le*Ae.scale,De=Ue*Ae.scale;G.fillStyle="rgba(0, 0, 0, 0.4)",G.fillRect(0,0,O.width,O.height),G.clearRect(Oe,Ie,Be,De),G.strokeStyle="#38bdf8",G.lineWidth=2,G.strokeRect(Oe,Ie,Be,De)}O.onpointerdown=$e=>{if($e.button!==0||!$e.isPrimary||!S.naturalWidth)return;O.setPointerCapture($e.pointerId);const Ee=O.getBoundingClientRect();_e=$e.clientX-Ee.left,Ce=$e.clientY-Ee.top,se=!0},O.onpointermove=$e=>{if(!se||!O.hasPointerCapture($e.pointerId))return;const Ee=O.getBoundingClientRect();Re=$e.clientX-Ee.left,Ye=$e.clientY-Ee.top;const Le=ht(),Ue=Math.min(_e,Re),Ae=Math.min(Ce,Ye),Oe=lt=>Math.min(Le.nW,Math.max(0,Math.round((lt-Le.offsetX)/Le.scale))),Ie=lt=>Math.min(Le.nH,Math.max(0,Math.round((lt-Le.offsetY)/Le.scale))),Be=Oe(Ue),De=Ie(Ae),gt=Oe(Math.max(_e,Re))-Be,bt=Ie(Math.max(Ce,Ye))-De;gt>0&&bt>0&&(I.value=String(Be),J.value=String(De),Y.value=String(gt),ne.value=String(bt),Ke())},O.onlostpointercapture=()=>{se=!1,Ke()},[I,J,Y,ne].forEach($e=>{$e.oninput=Ke}),Z()}ae.onclick=async()=>{if(!u)return;const S=parseInt(I.value,10),O=parseInt(J.value,10),G=parseInt(Y.value,10),Z=parseInt(ne.value,10);ae.disabled=!0,ae.textContent="Cropping...";try{const se=await oe.deriveCrop(u.id,[S,O,G,Z]);se.artifact&&(i.artifacts.push(se.artifact),u=se.artifact,L())}catch(se){alert(`Failed to create crop: ${se.message}`)}finally{ae.disabled=!1,ae.textContent="Create Crop"}};function ce(S){l=S,t.querySelectorAll("[data-tab]").forEach(O=>{const G=O.dataset.tab===S;O.classList.toggle("active",G),t.querySelector("#tab-"+O.dataset.tab).style.display=G?"block":"none"})}function ie(){t.querySelectorAll("[data-artifact-id]").forEach(S=>{const O=S.dataset.artifactId===((u==null?void 0:u.id)??i.video.artifact_id);S.setAttribute("aria-pressed",String(O)),S.parentElement.classList.toggle("evidence-selected",O)})}function je(S){const O=i.events[S];c=O,O.video_seek_ms!=null&&fe(O.video_seek_ms,!0);for(const G of E.querySelectorAll(".timeline-marker")){const Z=Number(G.dataset.eventIndex)===S;G.classList.toggle("active",Z),G.setAttribute("aria-pressed",String(Z))}for(const[G,Z]of[...t.querySelectorAll(".event-row")].entries())Z.classList.toggle("event-selected",G===S);ce("events")}E.onclick=S=>{const O=S.target.closest("[data-event-index]");if(O){je(Number(O.dataset.eventIndex));return}const G=E.getBoundingClientRect(),Z=Math.max(0,Math.min(1,(S.clientX-G.left)/G.width));fe(Math.round(Z*y),!0)},Q.onclick=()=>fe(Math.max(0,m-50),!0),K.onclick=()=>fe(Math.min(y,m+50),!0),P.onclick=async()=>{P.disabled=!0,P.textContent="Extracting...";try{const S=await oe.deriveFrame(e,m);S.artifact&&(i.artifacts.some(O=>O.id===S.artifact.id)||i.artifacts.push(S.artifact),u=S.artifact,ue=!1,L())}catch(S){alert(`Failed to extract frame: ${S.message}`)}finally{P.disabled=!1,te()}},j.onclick=async()=>{const S=`framediff frame ${e} --at-ms ${m}`;try{await navigator.clipboard.writeText(S)}catch{j.textContent="Copy failed";return}j.textContent="Copied!",setTimeout(()=>{j.textContent="Copy CLI Cmd"},2e3)},t.querySelectorAll("[data-tab]").forEach(S=>{S.onclick=()=>ce(S.dataset.tab)}),t.querySelectorAll("[data-artifact-id]").forEach(S=>{S.onclick=()=>{var G;const O=i.artifacts.find(Z=>Z.id===S.dataset.artifactId);O&&(u=O.id===i.video.artifact_id?null:O,O.timestamp_ms!=null&&w(O.timestamp_ms),L(),(G=[...t.querySelectorAll("[data-artifact-id]")].find(Z=>Z.dataset.artifactId===O.id))==null||G.focus({preventScroll:!0}))}}),t.querySelectorAll("[data-event-list-index]").forEach(S=>{S.onclick=()=>je(Number(S.dataset.eventListIndex))});const ge=t.querySelector("#save-review-btn");ge&&(ge.onclick=async()=>{const S=t.querySelector("#review-author").value||"reviewer",O=t.querySelector("#review-decision").value,G=t.querySelector("#review-obs").value,Z=t.querySelector("#review-hyp").value,se=t.querySelector("#review-lim").value;ge.disabled=!0,ge.textContent="Saving...";try{(await oe.saveReview({target_type:"capture",target_id:e,reviewer:S,decision:O,observations:G,hypotheses:Z,limitations:se})).ok&&(o=(await oe.listReviews({target_type:"capture",target_id:e})).reviews||[],l="reviews",L())}catch(_e){alert(`Failed to save review: ${_e.message}`)}finally{ge.disabled=!1,ge.textContent="Save Review Record"}})}L()}function mt(t,e){if(!e.length)return;const a=n("div","","media-viewport-tools"),s=e.map(y=>{const b=n("div","","media-viewport-scroll");return y.before(b),b.append(y),b.tabIndex=0,b.setAttribute("aria-label",y.alt||"Comparison image"),b}),i=y=>{t.classList.toggle("media-native",y),o.setAttribute("aria-pressed",String(!y)),f.setAttribute("aria-pressed",String(y));for(const b of s)b.scrollTo(0,0)},o=xe("Fit",()=>i(!1)),f=xe("1:1",()=>i(!0));f.title="Show one source pixel per CSS pixel",a.append(o,f),t.before(a),i(!1);for(const y of s)y.onscroll=()=>{for(const b of s){if(b===y)continue;const x=Math.min(y.scrollLeft,b.scrollWidth-b.clientWidth),l=Math.min(y.scrollTop,b.scrollHeight-b.clientHeight);(b.scrollLeft!==x||b.scrollTop!==l)&&b.scrollTo(x,l)}}}function Gt(t,e,a,s,i,o){var C;const f=oe.getMediaUrl,y=[{key:"swipe",label:"Swipe",enabled:!!(e&&a)},{key:"still",label:"Side-by-Side",enabled:!!s},{key:"diff",label:"Pixel Diff",enabled:!!i},{key:"video",label:"Synced Video",enabled:!!o}],b=(C=y.find(g=>g.enabled))==null?void 0:C.key;t.innerHTML=`
    <div class="tabs-header compare-tabs" role="tablist" aria-label="Comparison mode">
      ${y.map(({key:g,label:T,enabled:R})=>`<button type="button" class="tab-btn" role="tab"
        id="cmp-tab-${g}" aria-controls="cmp-panel-${g}" aria-selected="false" tabindex="-1"
        data-mode="${g}" ${R?"":"disabled"}>${T}</button>`).join("")}
    </div>
    ${b?"":'<p class="notice-box">No comparison media available.</p>'}
    <section id="cmp-panel-swipe" role="tabpanel" aria-labelledby="cmp-tab-swipe" hidden>
      <div class="compare-stage">
        <div class="swipe-images">
          ${e&&a?`<img src="${f(e)}" alt="Baseline frame">
          <img src="${f(a)}" alt="Target frame" class="swipe-after">
          <div class="swipe-line" aria-hidden="true"></div>
          <input class="swipe-handle" aria-label="Baseline and target split" type="range" min="0" max="100" value="50">`:""}
        </div>
      </div>
      <div class="compare-controls"><span>Before</span>
        <label>Target opacity <input id="target-opacity" type="range" min="0" max="100" value="100"></label>
        <span>After</span></div>
    </section>
    <section id="cmp-panel-still" role="tabpanel" aria-labelledby="cmp-tab-still" hidden>
      <div class="compare-stage">${s?`<img src="${f(s.id)}" alt="Aligned baseline and target frames side by side">`:""}</div>
      ${s?`<div class="compare-controls"><a href="${f(s.id)}" target="_blank" rel="noopener">Full size</a></div>`:""}
    </section>
    <section id="cmp-panel-diff" role="tabpanel" aria-labelledby="cmp-tab-diff" hidden>
      <div class="compare-stage">
        <canvas role="img" aria-label="Pixel differences over the baseline frame"></canvas>
      </div>
      <div class="compare-controls">
        <output aria-live="polite"></output>
        <label>Threshold <input id="cmp-threshold" type="range" min="0" max="255" value="0"> <span>0</span></label>
        <label>Opacity <input id="cmp-opacity" type="range" min="0" max="100" value="100"></label>
        ${i?`<a href="${f(i.id)}" target="_blank" rel="noopener">Raw diff</a>`:""}
      </div>
    </section>
    <section id="cmp-panel-video" role="tabpanel" aria-labelledby="cmp-tab-video" hidden>
      <div class="compare-stage">${o?`<video controls playsinline preload="none" src="${f(o.id)}"></video>`:"No synchronized clip available"}</div>
    </section>
  `;const x=t.querySelector("#cmp-panel-still .compare-stage");x&&mt(x,[...x.querySelectorAll("img")]);const l=[...t.querySelectorAll("[data-mode]")].filter(g=>!g.disabled);let u=!1;function c(g){var T;for(const R of l){const d=R.dataset.mode===g;R.classList.toggle("active",d),R.setAttribute("aria-selected",String(d)),R.tabIndex=d?0:-1,t.querySelector("#cmp-panel-"+R.dataset.mode).hidden=!d}g!=="video"&&((T=t.querySelector("video"))==null||T.pause()),g==="diff"&&i&&!u&&(u=!0,Kt(t,f(i.id),e?f(e):""))}for(const[g,T]of l.entries())T.onclick=()=>c(T.dataset.mode),T.onkeydown=R=>{const d={ArrowLeft:(g+l.length-1)%l.length,ArrowRight:(g+1)%l.length,Home:0,End:l.length-1}[R.key];d!==void 0&&(R.preventDefault(),c(l[d].dataset.mode),l[d].focus())};b&&c(b);const m=t.querySelector(".swipe-handle"),v=t.querySelector("#target-opacity");v.oninput=()=>{m&&(m.value="0",m.parentElement.style.setProperty("--split","0%"),t.querySelector(".swipe-after").style.opacity=String(v.valueAsNumber/100))},m==null||m.addEventListener("input",()=>m.parentElement.style.setProperty("--split",m.value+"%"))}async function Kt(t,e,a){const s=t.querySelector("canvas"),i=t.querySelector("output"),o=t.querySelector("#cmp-threshold"),f=t.querySelector("#cmp-opacity"),y=async b=>{const x=new Image;return x.src=b,await x.decode(),x};i.textContent="Loading pixel differences…";try{let b=function(){let R=0;for(let d=0;d<v.length;d++){const $=v[d]>o.valueAsNumber;T.data[d*4]=255,T.data[d*4+1]=64,T.data[d*4+3]=$?255:0,$&&R++}g.putImageData(T,0,0),o.nextElementSibling.textContent=o.value,i.textContent=`${(R/v.length*100).toFixed(2)}% pixels changed · ${R.toLocaleString()} / ${v.length.toLocaleString()}`,x()},x=function(){c.clearRect(0,0,s.width,s.height),u&&c.drawImage(u,0,0),c.globalAlpha=f.valueAsNumber/100,c.drawImage(C,0,0),c.globalAlpha=1};const[l,u]=await Promise.all([y(e),a?y(a):null]);s.width=l.naturalWidth,s.height=l.naturalHeight;const c=s.getContext("2d");c.drawImage(l,0,0);const{data:m}=c.getImageData(0,0,s.width,s.height),v=new Uint8Array(s.width*s.height);for(let R=0;R<v.length;R++)v[R]=Math.max(m[R*4],m[R*4+1],m[R*4+2]);const C=document.createElement("canvas");C.width=s.width,C.height=s.height;const g=C.getContext("2d"),T=g.createImageData(s.width,s.height);o.oninput=b,f.oninput=x,b()}catch{i.textContent="Pixel metrics unavailable. Open the raw diff to inspect the artifact."}}async function Qt(t,e){var $,M,w;t.innerHTML=`
    <div class="container">
      <div style="text-align: center; padding: 60px; color: var(--text-muted);">
        Loading comparison tool...
      </div>
    </div>
  `;let a=[];try{a=(await oe.listCaptures({limit:100})).captures}catch(r){t.innerHTML=`<div class="container"><div class="notice-box danger">Failed to list captures: ${W(r.message)}</div></div>`;return}let s=e.get("before")||(($=a[0])==null?void 0:$.capture_id)||"",i=e.get("after")||((M=a[1])==null?void 0:M.capture_id)||((w=a[0])==null?void 0:w.capture_id)||"",o=e.has("event")?"event":"manual",f=e.get("event")||"fountain_observed",y=0,b,x=0,l,u=36,c=!1,m=[],v=null,C=[];async function g(){if(!s||!i)return;const r=`${s}:${i}`;try{C=(await oe.listReviews({target_type:"comparison",target_id:r})).reviews||[]}catch{}}async function T(){if(!(!s||!i)){c=!0,v=null,d();try{const r={before_capture_id:s,after_capture_id:i,generate_clip:!0,generate_diff:!0};o==="event"?(r.event_name=f,r.before_occurrence=y,r.after_occurrence=b??y):o==="sim_tick"?r.sim_tick=u:(r.before_ms=x,r.after_ms=l??x);const h=await oe.deriveCompare(r);m=h.artifacts||[],v=h.metadata||null,await g()}catch(r){alert(`Comparison error: ${r.message}`)}finally{c=!1,d()}}}function R(){return C.length?`<div class="compare-review-history">
      <h3>Previous Comparison Reviews</h3>
      ${C.map(r=>`<div class="card">
        <div class="compare-review-meta">
          <span class="badge badge-${r.decision==="accepted"?"success":r.decision==="needs_work"?"danger":"neutral"}">
            ${W(r.decision.toUpperCase())}
          </span>
          <time>${new Date(r.updated_at).toLocaleString()}</time>
        </div>
        <div dir="auto">${W(r.reviewer)}</div>
        ${r.observations?`<div dir="auto">${W(r.observations)}</div>`:""}
        ${r.hypotheses?`<div dir="auto">${W(r.hypotheses)}</div>`:""}
        ${r.limitations?`<div dir="auto">${W(r.limitations)}</div>`:""}
      </div>`).join("")}
    </div>`:""}function d(){var F,E;const r=a.find(k=>k.capture_id===s),h=a.find(k=>k.capture_id===i),L=[];r&&h&&(r.scenario!==h.scenario&&L.push({severity:"warning",msg:`Scenario mismatch: '${r.scenario}' vs '${h.scenario}'`}),r.build!==h.build&&L.push({severity:"info",msg:`Different builds: ${r.build?ye(r.build,void 0,7):"unknown"} vs ${h.build?ye(h.build,void 0,7):"unknown"}`,markup:!0}),r.resolution&&h.resolution&&(r.resolution[0]!==h.resolution[0]||r.resolution[1]!==h.resolution[1])&&L.push({severity:"warning",msg:`Resolution mismatch: ${r.resolution.join("x")} vs ${h.resolution.join("x")}`}),r.seed!==h.seed&&L.push({severity:"info",msg:`Different RNG seed: ${r.seed} vs ${h.seed}`}));const H=m.find(k=>k.id.includes("cmp_sbs")),V=m.find(k=>k.id.includes("cmp_diff")||k.kind==="diff"),A=m.find(k=>k.kind==="video"&&k.id.includes("cmp_clip"));t.innerHTML=`
      <div class="container">
        <!-- Header -->
        <header class="workspace-heading"><h1>Capture Comparison</h1></header>

        <!-- Capture Selectors and Alignment Toolbar -->
        <details class="compare-setup" ${v?"":"open"}>
          <summary>${v?"Edit alignment and captures":"Captures and alignment"}</summary>
          <div class="compare-setup-fields">
          <div style="display: flex; gap: 16px; flex-wrap: wrap; margin-bottom: 16px;">
            <div style="flex: 1 1 240px;">
              <label for="before-select" style="font-size: 12px; font-weight: 600; display: block; margin-bottom: 4px;">Before (Baseline) Capture</label>
              <select id="before-select" ${c?"disabled":""} style="width: 100%;">
                ${a.map(k=>`<option dir="auto" value="${W(k.capture_id)}" ${k.capture_id===s?"selected":""}>
                        ${W(k.scenario||"default")} · ${W(k.capture_id)}
                      </option>`).join("")}
              </select>
            </div>
            <div style="flex: 1 1 240px;">
              <label for="after-select" style="font-size: 12px; font-weight: 600; display: block; margin-bottom: 4px;">After (Target) Capture</label>
              <select id="after-select" ${c?"disabled":""} style="width: 100%;">
                ${a.map(k=>`<option dir="auto" value="${W(k.capture_id)}" ${k.capture_id===i?"selected":""}>
                        ${W(k.scenario||"default")} · ${W(k.capture_id)}
                      </option>`).join("")}
              </select>
            </div>
            <div style="flex: 1 1 200px;">
              <label for="align-mode-select" style="font-size: 12px; font-weight: 600; display: block; margin-bottom: 4px;">Alignment Mode</label>
              <select id="align-mode-select" ${c?"disabled":""} style="width: 100%;">
                <option value="event" ${o==="event"?"selected":""}>By Gameplay Event</option>
                <option value="sim_tick" ${o==="sim_tick"?"selected":""}>By Simulation Tick</option>
                <option value="manual" ${o==="manual"?"selected":""}>By Manual Timestamp</option>
              </select>
            </div>
          </div>

          <!-- Alignment Parameters -->
          <div style="display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin-bottom: 16px; background: var(--bg-surface-alt); padding: 10px 14px; border-radius: var(--radius-md); border: 1px solid var(--border-color);">
            ${o==="event"?`
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Event Name:</span>
                <input type="text" id="event-name-input" value="${W(f)}" style="width: 180px;" placeholder="e.g. fountain_observed" />
              </label>
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Before occurrence</span>
                <input type="number" id="event-occ-input" value="${y}" min="0" style="width: 70px;" />
              </label>
              <label style="font-size: 12px;">After occurrence
                <input type="number" id="after-occ-input" value="${b??""}" min="0" placeholder="Same as before" />
              </label>
            `:o==="sim_tick"?`
              <label style="font-size: 12px; display: flex; align-items: center; gap: 6px;">
                <span>Simulation Tick:</span>
                <input type="number" id="sim-tick-input" value="${u}" min="0" style="width: 90px;" />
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
            <button id="run-compare-btn" class="btn btn-primary" ${c?"disabled":""} style="margin-left: auto;">
              ${c?"Generating Comparison...":"Generate Aligned Comparison"}
            </button>
          </div>

          <!-- Compatibility Caveats Banner -->
          ${L.length>0?`
            <div style="display: flex; flex-direction: column; gap: 6px;">
              ${L.map(k=>`
                <div class="notice-box ${k.severity}" style="margin-bottom: 0; padding: 6px 12px; font-size: 12px;">
                  <span>&bull;</span>
                  <span>${k.markup?k.msg:W(k.msg)}</span>
                </div>
              `).join("")}
            </div>
          `:""}
          </div>
        </details>

        <!-- Comparison Results Area -->
        ${v?`
          <div style="display: flex; flex-direction: column; gap: 20px;">
            <!-- Alignment Metadata Bar -->
            <div class="compare-context">
              <a href="#/captures/${encodeURIComponent(s)}">Baseline · ${W(((F=r==null?void 0:r.build)==null?void 0:F.slice(0,8))??(r==null?void 0:r.scenario)??s)}</a>
              <a href="#/captures/${encodeURIComponent(i)}">Candidate · ${W(((E=h==null?void 0:h.build)==null?void 0:E.slice(0,8))??(h==null?void 0:h.scenario)??i)}</a>
              <div><strong>Alignment Basis:</strong> <code>${W(v.alignment_basis)}</code></div>
              <div><strong>Before decoded frame</strong> <code>${W(v.before_timestamp_ms)}ms</code></div>
              <div><strong>After decoded frame</strong> <code>${W(v.after_timestamp_ms)}ms</code></div>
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
                <div id="cmp-previous-reviews">${R()}</div>
              </details>
            </div>
          </div>
        `:`
          <div class="card" style="text-align: center; padding: 48px 20px; color: var(--text-muted);">
            ${c?"Generating aligned media…":'Select captures and click "Generate Aligned Comparison" to begin.'}
          </div>
        `}
      </div>
    `;const _=t.querySelector("#compare-media");_&&v&&Gt(_,v.before_frame_artifact_id,v.after_frame_artifact_id,H,V,A);const U=t.querySelector("#before-select"),X=t.querySelector("#after-select"),q=t.querySelector("#align-mode-select"),p=t.querySelector("#run-compare-btn");U.onchange=()=>{s=U.value,v=null,d()},X.onchange=()=>{i=X.value,v=null,d()},q.onchange=()=>{o=q.value,d()},p.onclick=()=>{if(o==="event"){f=t.querySelector("#event-name-input").value,y=parseInt(t.querySelector("#event-occ-input").value,10)||0;const k=t.querySelector("#after-occ-input").value;b=k===""?void 0:Number(k)}else if(o==="sim_tick")u=parseInt(t.querySelector("#sim-tick-input").value,10)||0;else{x=parseInt(t.querySelector("#manual-ms-input").value,10)||0;const k=t.querySelector("#after-ms-input").value;l=k===""?void 0:Number(k)}T()};const N=t.querySelector("#save-cmp-review-btn");N&&(N.onclick=async()=>{const k=t.querySelector("#cmp-reviewer").value||"reviewer",Q=t.querySelector("#cmp-decision").value,P=t.querySelector("#cmp-obs").value,K=t.querySelector("#cmp-hyp").value,j=t.querySelector("#cmp-lim").value,B=t.querySelector("#cmp-review-status"),I=t.querySelector("#cmp-previous-reviews"),J=`${v.before_capture_id??s}:${v.after_capture_id??i}`;B.textContent="",N.disabled=!0,N.textContent="Saving...";try{const{review:Y}=await oe.saveReview({target_type:"comparison",target_id:J,reviewer:k,decision:Q,observations:P,hypotheses:K,limitations:j});I.isConnected&&(C=[Y,...C.filter(ne=>ne.id!==Y.id)],I.innerHTML=R(),B.textContent="Review saved.")}catch(Y){B.textContent=`Failed saving review: ${Y.message}`}finally{N.textContent="Save Comparison Review",N.disabled=!1}})}d()}let Ze=!1;async function qt(t,e){const a=window.location.hash,s=n("section","","replay-page");t.replaceChildren(s),s.append(n("h1","Game replay"));const i=n("p","Loading replay…");i.setAttribute("role","status"),s.append(i);try{const o=await ft();if(!s.isConnected)return;if(i.textContent="",o.build){const p=n("p","","recorded-build");p.innerHTML="Recorded build "+ye(o.build),i.before(p)}const f=e.get("view")||o.start,y=Object.prototype.hasOwnProperty.call(o.views,f)?o.views[f]:void 0,b=n("div","","replay-layout"),x=n("aside","","replay-directory"),l=n("input");l.type="search",l.placeholder="Find a view",l.setAttribute("aria-label","Find a view");const u=n("ul"),c=Object.values(o.views).map(p=>{const N=n("li"),F=D(p.label,p.link);return p.key===f&&F.setAttribute("aria-current","page"),N.append(F),{row:N,text:`${p.label} ${p.key} ${p.screen} ${p.phase||""}`.toLowerCase()}});u.append(...c.map(({row:p})=>p)),l.oninput=()=>{const p=l.value.trim().toLowerCase();for(const{row:N,text:F}of c)N.hidden=!F.includes(p)},x.onkeydown=p=>{if(p.key!=="ArrowUp"&&p.key!=="ArrowDown")return;const N=p.target;if(N!==l&&!u.contains(N))return;const F=[...u.querySelectorAll("li:not([hidden]) a")];if(!F.length)return;p.preventDefault();const E=F.indexOf(N),k=p.key==="ArrowDown"?0:F.length-1,Q=E===-1?k:Math.max(0,Math.min(F.length-1,E+(p.key==="ArrowDown"?1:-1)));F[Q].focus()};const m=n("details");m.append(n("summary","Full recordings"));for(const p of o.journeys)m.append(D(p.key.replaceAll("-"," "),p.link));x.append(l,u,m);const v=n("div","","replay-player");if(b.append(x,v),s.append(b),!y){i.textContent="Choose a recorded view from the list.";return}const C=n("nav","","replay-breadcrumb");C.setAttribute("aria-label","Replay path");const g=[o.start],T=new Map([[o.start,null]]);for(const p of g){if(p===f)break;for(const N of o.views[p].actions)T.has(N.target)||(T.set(N.target,p),g.push(N.target))}const R=[f];for(let p=T.get(f);p;p=T.get(p))R.unshift(p);for(const p of R)if(p===f){const N=n("span",y.label);N.setAttribute("aria-current","page"),C.append(N)}else{const N=n("span","›");N.setAttribute("aria-hidden","true"),C.append(D(o.views[p].label,o.views[p].link),N)}const d=n("div","","replay-stage");d.classList.toggle("show-hotspots",Ze);const[$,M]=y.size;d.style.aspectRatio=`${$} / ${M}`;const w=n("img");w.src=oe.getMediaUrl(y.poster),w.alt=y.label,d.append(w);const r=n("div","","replay-controls"),h=n("div","","replay-controls"),L=n("span");L.setAttribute("role","status");const H=xe("Recapture this view",async()=>{H.disabled=!0,L.textContent="Recording view…";try{const{job_id:p}=await Ht(y.key);for(;s.isConnected;){const{job:N}=await oe.getJob(p);if(N.status==="failed")throw new Error(N.error);if(N.status==="succeeded"){L.replaceChildren(D("Open fresh capture",N.result.capture_link));break}await new Promise(F=>setTimeout(F,1e3))}}catch(p){L.textContent=String(p instanceof Error?p.message:p)}finally{H.disabled=!1}});h.append(D("Open source capture",y.capture_link),H,L);const V=n("div","","replay-stage-header"),A=n("label","","hotspot-toggle"),_=n("input");_.type="checkbox",_.checked=Ze,_.onchange=()=>{Ze=_.checked,d.classList.toggle("show-hotspots",Ze)},A.append(_,"Show Hotspots"),V.append(C),y.actions.some(p=>p.rect)&&V.append(A),v.append(V,d,r,h);let U;const X=p=>{if(U)return;const N=o.views[p.target];i.textContent=`Loading ${p.label}…`;const F=n("video");U=F,F.src=oe.getMediaUrl(p.clip),F.playsInline=!0,F.controls=!0;const E=()=>{!s.isConnected||window.location.hash!==a||(a===N.link?qt(t,new URLSearchParams({view:N.key})):window.location.hash=N.link)};F.onended=E,F.onplaying=()=>{i.textContent=`Playing ${p.label}…`};const k=D(`Continue to ${N.label}`,N.link);k.className="btn btn-sm",k.onclick=P=>{a!==N.link||P.metaKey||P.ctrlKey||P.shiftKey||P.altKey||(P.preventDefault(),E())};const Q=()=>{i.textContent="Playback failed. You can still open the recorded destination."};F.onerror=Q,A.hidden=!0,d.replaceChildren(F),r.replaceChildren(k),F.focus({preventScroll:!0}),F.play().catch(P=>{P.name==="NotAllowedError"&&!F.error?i.textContent=`Press Play to watch ${p.label}.`:Q()})};for(const p of y.actions){const N=o.views[p.target],F=()=>X(p),E=xe(p.label,F);if(E.title=`Open ${N.label}`,r.append(E),!p.rect)continue;const[k,Q,P,K]=p.rect,j=xe("",F);j.className="replay-hotspot",j.dir="auto",j.setAttribute("aria-label",p.label),j.title=p.label,Object.assign(j.style,{left:`${k/$*100}%`,top:`${Q/M*100}%`,width:`${P/$*100}%`,height:`${K/M*100}%`}),d.append(j)}const q=e.get("input");if(q!==null){const p=y.actions.find(N=>N.input===q);p?X(p):i.textContent="This action is no longer recorded for this view."}}catch(o){i.textContent=String(o instanceof Error?o.message:o)}}function Zt(t){let e=[],a=null,s="",i="";t.innerHTML=`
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
  `;const o=t.querySelector("#refresh-ops-btn"),f=t.querySelector("#caller-filter"),y=t.querySelector("#status-filter"),b=t.querySelector("#ops-content");let x=0;async function l(){const c=++x;try{const m=await oe.listOperations({limit:100});if(c!==x||!t.isConnected)return;e=m.operations||[],u()}catch(m){if(c!==x||!t.isConnected)return;b.innerHTML=`<div class="notice-box danger">Failed loading operations: ${W(m.message)}</div>`}}function u(){const c=e.filter(v=>!(s&&v.caller!==s||i&&v.status!==i));if(c.length===0){b.innerHTML=`
        <div class="card" style="text-align: center; padding: 40px 20px; color: var(--text-muted);">
          No operations recorded matching filters.
        </div>
      `;return}const m=c.map(v=>{const C=a===v.id;let g=`<span class="badge badge-neutral">${v.status}</span>`;v.status==="succeeded"?g='<span class="badge badge-success">SUCCEEDED</span>':v.status==="failed"?g='<span class="badge badge-danger">FAILED</span>':v.status==="running"?g='<span class="badge badge-warning">RUNNING</span>':v.status==="interrupted"&&(g='<span class="badge badge-danger">INTERRUPTED</span>');const T=v.caller==="cli"?'<span class="badge badge-neutral" style="font-weight: 600;">CLI</span>':'<span class="badge badge-info" style="font-weight: 600;">UI</span>',R=v.duration_ms!==null&&v.duration_ms!==void 0?`${v.duration_ms}ms`:"-";return`
          <tr data-op-row-id="${W(v.id)}">
            <td>${ye(v.id)}</td>
            <td dir="auto">
              <button type="button" class="btn btn-sm" data-expand-op aria-expanded="${C}">${W(v.name)}</button>
              <span class="activity-summary" dir="auto" title="${W(wt(v))}">${W(wt(v))}</span>
            </td>
            <td>${T}</td>
            <td>
              ${v.capture_id?ye(v.capture_id,"#/captures/"+encodeURIComponent(v.capture_id)):'<span style="color: var(--text-muted);">-</span>'}
            </td>
            <td>${g}</td>
            <td style="font-size: 11px; color: var(--text-muted);">${W(v.stage||"-")}</td>
            <td style="font-family: var(--font-mono); font-size: 11px;">${R}</td>
            <td style="font-size: 11px; color: var(--text-muted); white-space: nowrap;">
              ${new Date(v.started_at).toLocaleTimeString()}
            </td>
          </tr>
          ${C?`
            <tr style="background-color: var(--bg-surface-alt);">
              <td colspan="8" style="padding: 14px;">
                <div style="display: flex; flex-direction: column; gap: 8px;">
                  <div class="activity-payloads">
                    ${at("Input parameters",v.inputs)}
                    ${at("Output results",v.outputs)}
                  </div>
                  ${v.error?`
                    <div class="notice-box danger" style="margin-bottom: 0;">
                      <strong>Error:</strong> ${W(v.error)}
                    </div>
                  `:""}
                  ${v.artifact_ids&&v.artifact_ids.length>0?`
                    <div style="font-size: 12px;">
                      <strong>Generated Artifacts:</strong>
                      <div class="activity-artifacts">${v.artifact_ids.map(d=>ye(d,oe.getMediaUrl(d))).join("")}</div>
                    </div>
                  `:""}
                </div>
              </td>
            </tr>
          `:""}
        `}).join("");b.innerHTML=`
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
            ${m}
          </tbody>
        </table>
      </div>
    `,b.querySelectorAll("[data-op-row-id]").forEach(v=>{v.addEventListener("click",C=>{var R,d;const g=C.target.closest("button, a");if(g&&!g.hasAttribute("data-expand-op"))return;const T=v.dataset.opRowId;a=a===T?null:T,u(),g&&((d=(R=[...b.querySelectorAll("[data-op-row-id]")].find($=>$.dataset.opRowId===T))==null?void 0:R.querySelector("[data-expand-op]"))==null||d.focus())})})}o.onclick=()=>l(),f.onchange=()=>{s=f.value,u()},y.onchange=()=>{i=y.value,u()},l()}function wt(t){const e=t.inputs;if(t.name==="compare_captures"){const a=e.before_ms??e.at_ms??0,s=e.after_ms??e.at_ms??a,i=e.event_occurrence??0,o=e.event_name?`${e.event_name} · occurrence ${e.before_occurrence??i} vs ${e.after_occurrence??i}`:e.sim_tick!=null?`Tick ${e.sim_tick}`:`${a}ms vs ${s}ms`,f=[e.generate_clip&&"clip",e.generate_diff&&"diff"].filter(Boolean).join(" + ");return[o,f].filter(Boolean).join(" · ")}return e.at_ms!=null?`${e.at_ms}ms`:e.from_ms!=null&&e.to_ms!=null?`${e.from_ms}–${e.to_ms}ms`:Object.entries(e).filter(([a,s])=>a!=="capture_id"&&(typeof s=="string"||typeof s=="number")).slice(0,2).map(([a,s])=>`${a.replaceAll("_"," ")} ${typeof s=="string"?nt(s):s}`).join(" · ")}function Et(t,e){return ee(t,{rev:e.revision,obs:e.id,variant:e.variant_key,compare:null,frame:null,pair:null,crop:null,decision:null})}function it(t,e,a,s,i){var x;const o=n("figure"),f=((x=a.frame)==null?void 0:x.actual_ms)??a.at_ms;if(a.end_ms!==void 0){const l=n("video");l.controls=!0,l.preload="metadata";const u=(f??0)/1e3,c=a.end_ms/1e3;l.src=Xe(t.id,a)+`#t=${u},${c}`,l.ontimeupdate=()=>{l.currentTime>=c&&l.pause()},l.onplay=()=>{(l.currentTime<u||l.currentTime>=c-.01)&&(l.currentTime=u)},o.append(l)}else o.append(Je(t.id,a,void 0,i));const y=f===void 0?"":` · ${f.toFixed(1)}${a.end_ms===void 0?"":"–"+a.end_ms} ms`,b=n("figcaption",`${s} · ${a.revision}${y} · `);return b.append(D("Open original",Et(e,a))),o.append(b),o}function Ve(t,e="",a,s){const i=n("input");i.type="number",i.step="any",i.min=a,s!==void 0&&(i.max=s),i.value=e,i.setAttribute("aria-label",t);const o=n("label",t);return o.append(i),{field:i,label:o}}function st(t,e=""){const a=n("input");a.value=e,a.setAttribute("aria-label",t);const s=n("label",t);return s.append(a),{field:a,label:s}}function Pt(t,e,a,s){const i=n("form","","history-tools"),o=n("select");o.setAttribute("aria-label","Motion alignment"),o.add(new Option("Common input or event","event")),o.add(new Option("Manual anchors","manual"));const f=st("Input or event",a.event===s.event?a.event:""),y=Ve("Event occurrence (zero-based)","0","0");y.field.step="1";const b=Ve("Baseline anchor (ms)","","0"),x=Ve("Candidate anchor (ms)","","0"),l=st("Manual anchor label"),u=Ve("Maximum sample gap (ms)","","0"),c=()=>{const T=o.value==="manual";for(const R of[b,x,l])R.label.hidden=!T,R.field.required=T;for(const R of[f,y])R.label.hidden=T,R.field.required=!T};c(),o.onchange=c;const m=n("button","Align motion","btn btn-sm"),v=n("input");v.type="checkbox";const C=n("label","Plot center of visual changes ");C.append(v),i.append(o,f.label,y.label,b.label,x.label,l.label,u.label,C,m);const g=n("div");i.onsubmit=async T=>{var d,$,M;T.preventDefault();const R=new URLSearchParams({project:e.id,before:a.id,after:s.id});o.value==="manual"?(R.set("before_anchor_ms",b.field.value),R.set("after_anchor_ms",x.field.value),R.set("manual_label",l.field.value.trim())):(R.set("event",f.field.value.trim()),R.set("occurrence",y.field.value)),v.checked&&R.set("trajectory","true"),u.field.value&&R.set("max_gap_ms",u.field.value),m.disabled=!0,g.replaceChildren(n("p","Aligning original timelines…"));try{const w=await pe("motion?"+R),r=p=>p==null?"Unknown":`${Number(p.toFixed(3))} ms`,h=w.alignment_method?` · ${re(w.alignment_method)}`:"";g.replaceChildren(n("p",`${re(w.status)}${h}${w.manual_label?" · "+w.manual_label:""}`)),w.reason&&g.append(n("p",w.reason)),w.onset_delta_ms!=null&&g.append(n("p",`Candidate onset shift ${r(w.onset_delta_ms)}`));const L=n("table","","history-motion-table"),H=n("tr");for(const p of["Measure","Baseline","Candidate"])H.append(n("th",p));const V=n("thead");V.append(H);const A=n("tbody"),_=[w.before,w.after],U=[...t.querySelectorAll("video")];if(w.before&&w.after&&U.length===2){const p=[w.before.anchor_ms,w.after.anchor_ms],N=[a,s].map((k,Q)=>{var P;return(((P=k.frame)==null?void 0:P.actual_ms)??k.at_ms??0)-p[Q]}),F=Math.max(...N),E=Math.min(a.end_ms-p[0],s.end_ms-p[1]);if(E>F){const k=n("button","Play aligned intervals","btn btn-sm");k.onclick=async()=>{const Q=()=>U.forEach(P=>P.pause());U.forEach((P,K)=>{P.currentTime=(F+p[K])/1e3,P.addEventListener("pause",Q,{once:!0})});try{await Promise.all(U.map(K=>K.play()));const P=()=>{if(U.some(B=>B.paused)||!k.isConnected)return Q();const K=U[0].currentTime*1e3-p[0];if(K>=E)return Q();const j=(K+p[1])/1e3;Math.abs(U[1].currentTime-j)>.05&&!U[1].seeking&&(U[1].currentTime=j),requestAnimationFrame(P)};P()}catch(P){Q(),g.append(n("p",String(P)))}},g.append(k)}}const X=p=>p?p.map(r).join(" to "):"Unknown",q=[["Recorded frame interval (mean / p95)",p=>{var N,F;return[(N=p.recorded_pacing)==null?void 0:N.mean_ms,(F=p.recorded_pacing)==null?void 0:F.p95_ms].map(r).join(" / ")}],["Original timeline",p=>re(p.timing_domain??"unknown")],["Anchor",p=>r(p.anchor_ms)],["Onset after anchor",p=>r(p.onset_ms)],["Onset sampling bounds",p=>X(p.onset_range_ms)],["Active duration",p=>r(p.duration_ms)],["Recovery after anchor",p=>r(p.recovery_ms)],["Recovery sampling bounds",p=>X(p.recovery_range_ms)],["Sampling gaps (original timeline)",p=>p.sampling_gaps.map(N=>X([N.from_ms,N.to_ms])).join(", ")||"None"]];for(const[p,N]of q){const F=n("tr"),E=n("th",p);E.scope="row",F.append(E,..._.map(k=>n("td",k?N(k):"Unknown"))),A.append(F)}L.append(V,A),g.append(L);for(const[p,N]of _.entries()){if(!N)continue;const F=n("details"),E=p===0?"Baseline":"Candidate",k=p===0?a:s;if((d=N.change_centroids)!=null&&d.length){const{width:P,height:K}=k.media,j=n("figure"),B=n("figcaption",E+" · Center of changes relative to pre-event frame"),I=le("svg",{viewBox:"0 0 "+P+" "+K,width:"100%",role:"img","aria-label":B.textContent});I.style.maxWidth="32rem",I.append(le("image",{href:Xe(e.id,k,k.frame.identity.ordinal),width:P,height:K}),le("polyline",{points:N.change_centroids.map(J=>[J.x,J.y].join(",")).join(" "),fill:"none",stroke:"#ffbd3f","stroke-width":P/300}));for(const J of N.change_centroids){const Y=le("circle",{cx:J.x,cy:J.y,r:P/150,fill:"#00dbff"});Y.append(le("title",{},r(J.aligned_ms))),I.append(Y)}j.append(B,I),g.append(j)}const Q=n("ul");for(const P of N.frames){const K=n("li",`${r(P.video_ms)} original · ${r(P.aligned_ms)} aligned · `);K.append(D(`Frame ${P.ordinal}`,Xe(e.id,k,P.ordinal))),P.ordinal<((($=k.frame)==null?void 0:$.identity.ordinal)??0)&&((M=K.lastChild)==null||M.remove()),Q.append(K)}F.append(n("summary",`${E} original and aligned frame times`),Q),g.append(F)}}catch(w){g.replaceChildren(n("p",String(w),"notice-box danger"))}finally{m.disabled=!1}},t.append(n("h4","Motion alignment"),i,g)}function en(t,e,a,s,i,o){const f=n("details","","history-edit");f.append(n("summary","Set pixel masks and tolerances"));const y=n("form","","history-tools"),b=st("Native masks [x, y, width, height]",JSON.stringify((o==null?void 0:o.masks)??[])),x=Ve("Channel tolerance (0–255)",String((o==null?void 0:o.channel_tolerance)??0),"0","255");x.field.step="1";const l=Ve("Allowed changed pixels (%)",String(((o==null?void 0:o.allowed_changed_ratio)??0)*100),"0","100"),u=st("Policy reason");u.field.required=!0;const c=n("output"),m=n("button","Save pixel policy","btn btn-sm");y.append(b.label,x.label,l.label,u.label,m,c),y.onsubmit=async v=>{v.preventDefault(),m.disabled=!0;try{await We("policy?"+new URLSearchParams({project:e.id,rev:i}),{subject:s,variant:a.variant,masks:JSON.parse(b.field.value),channel_tolerance:Number(x.field.value),allowed_changed_ratio:Number(l.field.value)/100,reason:u.field.value.trim()}),location.reload()}catch(C){c.textContent=String(C),m.disabled=!1}},f.append(y),t.append(f)}async function tn(t,e,a,s,i){var g,T,R,d;const o=e.get("rev"),f=n("details","","history-comparison");f.open=e.has("compare"),f.append(n("summary","Compare revisions")),t.append(f);const y=n("form","","history-tools"),b=n("select");b.setAttribute("aria-label","Comparison mode");for(const[$,M]of[["previous","Previous recorded version"],["pair","Revision pair"],["merge_base","Against merge base"],["approved","Against approved evidence"]])b.add(new Option(M,$));b.value=e.get("compare")||"previous";const x=n("select");x.setAttribute("aria-label","Comparison target");const l=()=>{x.hidden=b.value==="previous";const M=(b.value==="approved"?a.refs.filter(w=>w.kind==="branch"):a.refs).map(w=>[w.name,`${w.kind} · ${w.name}`]);b.value!=="approved"&&M.push(...a.revisions.filter(w=>w!==o).map(w=>[w,w])),x.replaceChildren(...M.map(([w,r])=>new Option(r,w))),M.some(([w])=>w===e.get("against"))&&(x.value=e.get("against"))};l(),b.onchange=l;const u=n("button","Compare","btn btn-sm");y.append(b,x,u),y.onsubmit=$=>{$.preventDefault(),(x.hidden||x.value)&&(location.hash=ee(e,{compare:b.value,against:x.hidden?null:x.value,pixelView:null,pair:null}))},f.append(y);const c=e.get("compare"),m=e.get("against");if(!c||c!=="previous"&&!m)return;let v=e.get("pixelView");const C=new URLSearchParams({project:a.id,head:o,subject:s.id,mode:c});(v==="pair"||v==="crop")&&C.set("crop",String(v==="crop")),m&&C.set(c==="approved"?"branch":"base",m),e.has("variant")&&C.set("variant",e.get("variant")),(i==null?void 0:i.revision)===o&&s.history.some($=>$.id===i.id)&&(!e.has("variant")||e.get("variant")===i.variant_key)&&C.set("head_observation",i.id);try{const $=await pe("compare?"+C);f.append(n("p",`Comparison · ${re($.status)}`)),$.reason&&f.append(n("p",$.reason));for(const A of $.first_observed_changes){const _=(g=A.unobserved_revisions)!=null&&g.length?` · Unsampled revisions ${A.unobserved_revisions.join(", ")}`:"",U=A.previous_revisions.join(", "),X=n("p","First observed change at ");X.append(D(A.revision,A.address),` · Previous samples ${U}${_}`),f.append(X)}if($.status==="conflict"&&((T=$.approved_reference)!=null&&T.alternatives.length)){const A=n("ul");for(const _ of $.approved_reference.alternatives){const U=n("li");U.append(D(`${_.branch} · ${re(_.action)} · ${_.observation}`,ee(e,{decision:_.id,compare:null}))),A.append(U)}f.append(A)}for(const[A,_]of[["Baseline",$.base],["Candidate",$.head]]){if(_!=null&&_.exact)continue;const U=n("p",`${A} · No exact evidence${_!=null&&_.revision?` at ${_.revision}`:""}. `,"history-gap");for(const[X,q]of((_==null?void 0:_.nearest_ancestors)??[]).entries())X&&U.append(" · "),U.append(D("View ancestor at "+q.revision,Et(e,q)));f.append(U)}const M=(R=$.base)==null?void 0:R.exact,w=$.head.exact;if(!M||!w)return;const r=n("div","","history-native-pair"),h=$.pixels,L=(h==null?void 0:h.status)==="compared"&&!!w.region&&JSON.stringify(h.region)===JSON.stringify(w.region)&&v!=="pair";v||(v=L?"crop":"pair");const H=M.end_ms!==void 0&&w.end_ms!==void 0;h&&f.append(de("Pixel view",[["pair","Full frame"],["overlay","Overlay"],["swipe","Swipe"],["diff","Diff"],["crop","Marked region"]],v,A=>{location.hash=ee(e,{pixelView:A})}));const V=(h==null?void 0:h.visuals)&&(v==="overlay"||v==="swipe");if(V){r.className="compare-stage";const A=n("div","","swipe-images"),_=Je(a.id,w,void 0,L),U=n("input");if(U.type="range",U.value="50",A.append(Je(a.id,M,void 0,L),_),v==="swipe")_.className="swipe-after",U.className="swipe-handle",U.setAttribute("aria-label","Baseline and candidate split"),U.oninput=()=>A.style.setProperty("--split",U.value+"%"),A.append(n("div","","swipe-line"),U);else{const X=n("label","Candidate opacity ");_.style.opacity="0.5",U.oninput=()=>{_.style.opacity=String(U.valueAsNumber/100)},X.append(U),f.append(X)}r.append(A)}else if(h!=null&&h.visuals&&v==="diff"){const A=n("img");A.alt="Pixel differences above tolerance",A.src=h.visuals[v],r.append(A)}else r.append(it(a,e,M,"Baseline",L&&(h==null?void 0:h.status)==="compared"),it(a,e,w,"Candidate",L&&(h==null?void 0:h.status)==="compared"));if(f.append(r),V||mt(r,[...r.querySelectorAll("img")]),H&&Pt(f,a,M,w),h){if(h.status==="compared"){f.append(n("p",`${(d=h.dimensions)==null?void 0:d.join(" × ")} native pixels · ${h.changed_pixels} of ${h.compared_pixels} changed · ${h.masked_pixels} masked`),n("p",h.nominate_for_review?"Pixel changes exceed the review tolerance.":"Pixel changes within tolerance.")),h.global_luminance_ssim!=null&&f.append(n("p","Global luminance SSIM · "+h.global_luminance_ssim.toFixed(4)));for(const[A,_]of Object.entries(h.variation??{})){if(!_.repeats)continue;const U=X=>`${(X*100).toPrecision(3)}%`;f.append(n("p",`${A} repeat variation · ${_.repeats} independent runs · ${U(_.min_changed_ratio)}–${U(_.max_changed_ratio)}`))}}else f.append(n("p",`Pixels · ${re(h.status)}${h.reason?" · "+h.reason:""}`,"history-gap"));h.policy&&f.append(n("p",`Policy from ${h.policy.revision} · ${h.policy.reason}`)),en(f,a,w,s.id,o,h.policy)}}catch($){f.append(n("p",String($),"notice-box danger"))}}const Nt=t=>t.refs.filter(e=>e.kind==="branch");function vt(t,e){return ee(t,{decision:e.id,compare:null,reviewQueue:null})}function nn(t,e){return ee(t,{rev:e.revision,subject:e.subject,variant:e.variant_key,obs:e.observation,frame:null,pair:null,crop:null,compare:null,decision:null,reviewQueue:null})}function Ot(t,e){const a=n("li");return a.append(D(`${re(e.action)} · ${e.reviewer} · ${e.branch} · ${e.revision}`,vt(t,e)),n("p",e.reason),D("Open reviewed evidence",nn(t,e))),a}async function an(t,e,a){var l;const s=Nt(a);if(!s.length&&!e.has("decision"))return;const i=n("details","","history-review");i.open=e.has("reviewQueue")||e.has("decision"),i.append(n("summary","Review queue")),t.append(i);const o=e.get("reviewBranch")||((l=s.find(u=>u.rev===e.get("rev")))==null?void 0:l.name)||"",f=n("div","","history-tools");f.append(de("Review branch",[["","Select branch"],...s.map(u=>[u.name,u.name])],o,u=>{const c=s.find(m=>m.name===u);location.hash=ee(e,{reviewBranch:u,rev:(c==null?void 0:c.rev)??e.get("rev"),reviewQueue:"1",decision:null,obs:null,frame:null,pair:null,crop:null})})),i.append(f);const y=e.get("decision");if(y)try{const u=await pe("decisions/"+encodeURIComponent(y)+"?"+new URLSearchParams({project:a.id})),c=n("ul");c.append(Ot(e,u));const m=n("p");m.innerHTML="Artifact SHA-256 "+ye(u.artifact),i.append(n("h3","Saved decision"),c,m,n("p",new Date(u.created_at).toLocaleString()),D("Decision JSON",u.address))}catch(u){i.append(n("p",String(u),"notice-box danger"))}if(!o)return;const b=n("div");i.append(b);const x=async()=>{if(!(!i.open||b.childElementCount)){b.append(n("p",`Loading ${o}…`));try{const u=new URLSearchParams({project:a.id,branch:o}),c=await pe("review-queue?"+u),m=n("ul","","subject-list");for(const v of c.items){const C=n("li");C.append(D(v.key,ee(e,{rev:c.revision,subject:v.subject,obs:v.observation.id,variant:v.observation.variant_key,frame:null,pair:null,crop:null,reviewBranch:o,reviewQueue:null,decision:null,compare:null})),n("span",`${re(v.status)} · ${v.observation.variant_key}`)),v.decision&&C.append(D("View decision",vt(e,v.decision))),m.append(C)}b.replaceChildren(n("p",`${o} · ${c.revision}`),c.items.length?m:n("p","No observations to review at this branch head."))}catch(u){b.replaceChildren(n("p",String(u),"notice-box danger"))}}};i.ontoggle=()=>{x()},x()}async function It(t,e,a,s,i,o,f,y){var U,X;const b=Nt(a);if(!b.length)return;const x=e.get("rev"),l=e.get("reviewBranch")||((U=b.find(q=>q.rev===x))==null?void 0:U.name)||"",u=b.find(q=>q.name===l),c=e.get("variant")??(i==null?void 0:i.variant_key),m=n("section","","history-review");if(m.append(n("h3","Approved evidence")),t.append(m),!u||!c){m.append(n("p","Choose a review branch and a variant to see its approved evidence."));return}const v=new URLSearchParams({project:a.id,branch:l,subject:s.id,variant:c});let C;const g=u.rev===x;try{C=await pe("approved?"+v)}catch(q){m.append(n("p",String(q),"notice-box danger"));return}m.append(n("p",`${l} · ${re(C.status)}`),D("Current reference JSON",C.address));const T=C.reference?[C.reference]:C.alternatives;if(T.length){const q=n("ul");q.append(...T.map(p=>Ot(e,p))),m.append(q)}if(!g){m.append(D("Review at branch head",ee(e,{rev:u.rev,obs:null,frame:null,pair:null,crop:null,compare:null,decision:null})));return}if(y!==void 0&&y!==(((X=C.reference)==null?void 0:X.id)??null)){if(m.append(n("p","The reference changed while opening this review.")),f){const q=n("button","Refresh reference","btn btn-sm");q.onclick=f,m.append(q)}return}const R=(i==null?void 0:i.variant_key)===c&&s.history.some(q=>q.id===i.id)?i:null,d=new Map;R&&d.set(R.id,`Selected evidence from ${R.revision} · ${R.id}`);for(const q of T)d.has(q.observation)||d.set(q.observation,`${q.branch} · ${q.observation}`);if(!d.size)return;const $=n("form","","history-tools"),M=[];if(R&&M.push(["request_changes","Request changes"]),R&&(C.status==="unapproved"||C.status==="withdrawn")&&M.push(["approve","Approve"]),(C.status==="approved"||C.status==="conflict")&&M.push(["supersede",C.status==="conflict"?"Resolve approval conflict":"Supersede approval"],["withdraw","Withdraw approval"]),!M.length)return;let w=M[0][0],r=d.keys().next().value;const h=n("input");h.required=!0,h.placeholder="Reviewer",h.setAttribute("aria-label","Reviewer");const L=n("textarea");L.required=!0,L.placeholder="Reason for decision",L.setAttribute("aria-label","Decision reason");const H=`review-draft:${a.id}:${l}:${(R==null?void 0:R.id)??x}`;try{const q=JSON.parse(sessionStorage.getItem(H)??"{}");h.value=typeof(q==null?void 0:q.reviewer)=="string"?q.reviewer:"",L.value=typeof(q==null?void 0:q.reason)=="string"?q.reason:""}catch{}const V=()=>{try{sessionStorage.setItem(H,JSON.stringify({reviewer:h.value,reason:L.value}))}catch{}};$.oninput=V;const A=n("button","Save decision","btn btn-sm"),_=n("output");$.append(de("Review action",M,w,q=>{w=q}),de("Evidence for decision",[...d],r,q=>{r=q}),h,L,A,_),$.onsubmit=async q=>{q.preventDefault(),A.disabled=!0;try{const p=new URLSearchParams({project:a.id,rev:x,branch:l}),N=await We("review?"+p,{action:w,observation:r,subject:s.id,reviewer:h.value.trim(),reason:L.value.trim(),expected:C.expected});try{sessionStorage.removeItem(H)}catch{}if(o){o(N);return}const F=vt(e,N);location.hash===F?location.reload():location.hash=F}catch(p){if(_.textContent=String(p),A.disabled=!1,_.textContent.startsWith("Error: Approved evidence changed.")){const N=n("button","Refresh reference","btn btn-sm");N.type="button",N.onclick=()=>{V(),f?f():location.reload()},$.append(N)}}},m.append($)}function sn(t,e){const a=n("details");a.append(n("summary","Subject history")),t.append(a);const s=new URLSearchParams({project:e.get("project"),subject:e.get("subject"),rev:e.get("rev")}),i=n("p");i.setAttribute("role","status");const o=n("ul"),f=xe("Next samples",()=>void y());a.ontoggle=()=>{!a.open||a.contains(i)||(a.append(i,o,f),y())};async function y(){f.disabled=!0;try{const b=await pe("query/timeline?"+s),x=new Map,l=new Set,u=new Set,c=new Set,m=[];for(const g of b.items){(g.match==="exact"?c:u).add(g.variant_key),g.run!==null&&l.add(JSON.stringify([g.revision,g.run]));const T=JSON.stringify([g.revision,g.variant_key,g.event,g.occurrence,g.region,g.end_ms!==null]),R=x.get(T)??new Set;R.add(g.visual_digest),x.set(T,R);const d=n("li");d.append(D(g.revision,g.address)," · ",n("code",g.variant_key)),m.push(d)}const v=[...x.values()].filter(g=>g.size>1).length;i.textContent=`${b.items.length} samples · ${l.size} recorded runs · ${v} of ${x.size} comparable groups varied on this page`;const C=[...u].filter(g=>!c.has(g));o.replaceChildren(...m),C.length&&o.append(n("li","Historical variants without exact evidence on this page · "+C.join(" · "))),f.hidden=!b.next_cursor,b.next_cursor&&s.set("cursor",b.next_cursor)}catch(b){i.textContent=String(b)}finally{f.disabled=!1}}}function xt(t){const e=new Map;return new Map(t.events.map(a=>{const s=a.occurrence??e.get(a.event)??0;return e.set(a.event,s+1),[JSON.stringify([a.event,s]),a]}))}function on(t,e,a){if(!e.capture||!a.capture)return;const s=n("details");s.append(n("summary","Gameplay events and runtime")),t.append(s);let i=!1,o=!1,f;s.ontoggle=async()=>{if(!s.open||i||o)return;o=!0,f==null||f.remove();const y=n("p","Loading recording context…");s.append(y);try{const b=await oe.getCapture(e.capture),x=e.capture===a.capture?b:await oe.getCapture(a.capture),l=xt(b),u=xt(x),c=[];for(const v of new Set([...l.keys(),...u.keys()])){const C=l.get(v),g=u.get(v);if(JSON.stringify(C)!==JSON.stringify(g)){const[T,R]=JSON.parse(v);c.push({event:T,occurrence:R,baseline:C??null,candidate:g??null})}}const m=Object.fromEntries([...new Set([...Object.keys(b.runtime),...Object.keys(x.runtime)])].filter(v=>JSON.stringify(b.runtime[v])!==JSON.stringify(x.runtime[v])).map(v=>[v,{baseline:b.runtime[v]??null,candidate:x.runtime[v]??null}]));s.append(n("p",`${c.length} event differences across the full source recordings.`),n("pre",JSON.stringify({events:c.slice(0,50),runtime:m},null,2),"review-context-data")),c.length>50&&s.append(n("p","Showing the first 50 event differences.")),s.append(D("Open candidate recording","#/captures/"+encodeURIComponent(a.capture))),i=!0}catch(b){f=n("p",String(b),"notice-box danger"),s.append(f)}finally{y.remove(),o=!1}}}function $t(t,e,a,s){const i=n("details","","review-notes");i.append(n("summary",s+" notes")),t.append(i);const o=n("div");i.append(o);const f=new URLSearchParams({project:e,observation:a.id});async function y(){try{const x=await pe("annotations?"+f);if(!i.isConnected)return;o.replaceChildren();for(const l of x.filter(u=>u.action==="note")){const u=n("section","","review-thread");u.append(n("strong",l.author),n("p",l.text)),l.region&&u.append(n("code","Native region "+l.region.join(", "))),l.frame!==null&&u.append(D(`Frame ${l.frame}`,Xe(e,a,l.frame)));const c=x.filter(m=>m.thread===l.id);for(const m of c)u.append(n("p",m.action==="resolve"?"Resolved by "+m.author:`${m.author} · ${m.text}`));c.some(m=>m.action==="resolve")||u.append(b(l.id)),o.append(u)}o.append(b(null))}catch(x){o.replaceChildren(n("p",String(x),"notice-box danger"))}}function b(x){const l=n("form","","review-note-form"),u=n("input");u.required=!0,u.placeholder="Author",u.maxLength=120,u.setAttribute("aria-label","Note author");const c=n("textarea");c.placeholder=x?"Reply":"Note",c.maxLength=8e3,c.setAttribute("aria-label",c.placeholder);const m=n("details");m.append(n("summary","Anchor to a frame or region"));const v=["Frame ordinal","X","Y","Width","Height"].map(d=>{const $=n("input");$.type="number",$.min=["Width","Height"].includes(d)?"1":"0";const M=n("label",d);return M.append($),m.append(M),$}),C=n("button",x?"Reply":"Save note","btn btn-sm");C.value=x?"reply":"note";const g=n("output");if(l.append(u,c),x||l.append(m),l.append(C),x){const d=n("button","Resolve thread","btn btn-sm");d.value="resolve",l.append(d)}l.append(g);let T=crypto.randomUUID(),R="";return l.onsubmit=async d=>{var H;d.preventDefault();const $=((H=d.submitter)==null?void 0:H.value)||C.value,[M,...w]=v.map(V=>V.value);if(w.some(Boolean)&&!w.every(Boolean)){g.textContent="Enter all four native region values.";return}const r={observation:a.id,action:$,thread:x,author:u.value.trim(),text:c.value.trim(),frame:M===""?null:Number(M),region:w.every(Boolean)?w.map(Number):null},h=JSON.stringify(r);h!==R&&(T=crypto.randomUUID()),R=h;const L=[...l.querySelectorAll("button")];L.forEach(V=>{V.disabled=!0});try{await We("annotations?"+new URLSearchParams({project:e,request_id:T}),r),await y()}catch(V){g.textContent=String(V)}finally{L.forEach(V=>{V.disabled=!1})}},l}i.ontoggle=()=>{i.open&&!o.childElementCount&&y()}}const ke=(t,e)=>ee(t,e).replace("#/map?","#/review?");async function rn(t,e){var f,y,b,x;const a=n("section","","container review-workspace"),s=n("header","","workspace-heading"),i=n("div","","history-tools"),o=n("p","Loading review…");o.setAttribute("role","status"),s.append(n("h1","Review"),i),a.append(s,o),t.append(a);try{const l=await pe("projects");if(!a.isConnected)return;const u=e.get("project"),c=u?l.find(z=>z.id===u):l.find(z=>z.refs.some(ce=>ce.kind==="branch"))??l[0];if(!c){o.replaceChildren(u?"This project is unavailable. Import the history pack to reopen this link. ":"Publish visual history on a branch to review exact evidence. ",D("Open Captures","#/captures"));return}l.length>1&&i.append(de("Project",l.map(z=>[z.id,z.name]),c.id,z=>{location.hash=ke(new URLSearchParams,{project:z})}));const m=(c==null?void 0:c.refs.filter(z=>z.kind==="branch"))??[],v=e.get("branch"),C=v?m.find(z=>z.name===v):m[0];if(!C){o.replaceChildren(v?"This branch is unavailable in local history. ":"Publish visual history on a branch to review exact evidence. ",D("Open Captures","#/captures"));return}const g=e.get("rev")??C.rev,T=new URLSearchParams({project:c.id,branch:C.name,rev:g}),R=new URLSearchParams(T),d=e.get("submission");d&&(T.set("submission",d),R.set("submission",d),i.append(n("code",d,"review-revision"),D("Show whole revision",ke(T,{submission:null}))));const $=e.get("text")??"",M=e.get("variant")??"";M&&R.set("variant",M),$&&R.set("text",$),e.has("cursor")&&R.set("cursor",e.get("cursor")),i.append(de("Branch",m.map(z=>[z.name,z.name]),C.name,z=>{location.hash=ke(new URLSearchParams,{project:c.id,branch:z})}),n("code",g,"review-revision")),g!==C.rev&&i.append(D("Go to branch head",ke(T,{rev:C.rev,submission:null})));const w=n("form","","history-tools"),r=n("input");r.type="search",r.placeholder="Find a subject",r.setAttribute("aria-label","Find a subject"),r.value=$;const h=[["","All variants"],...c.variants.map(z=>[z,z])],L=de("Variant",h,M,z=>{location.hash=ke(T,{text:r.value.trim(),variant:z})});w.append(r,L,n("button","Search","btn btn-sm")),w.onsubmit=z=>{z.preventDefault(),location.hash=ke(T,{text:r.value.trim(),variant:M})},i.append(w);const H=new URLSearchParams(R);H.delete("submission"),d&&H.set("record",d);const V=await pe("query/review-items?"+H);if(!a.isConnected)return;o.remove();const A=n("div","","review-grid"),_=n("details","","review-queue-pane");_.open=!window.matchMedia("(max-width: 950px)").matches,_.append(n("summary","Evidence queue"));const U=n("ul","","review-list"),X=n("section","","review-evidence"),q=n("details","","review-info");q.open=!window.matchMedia("(max-width: 950px)").matches,q.append(n("summary","Reference and decision")),A.append(_,X,q),_.append(U),a.append(A);const p=V.items.filter(z=>z.mute).length,N=e.has("showMuted"),F=V.items.filter(z=>N||!z.mute||z.observation.id===e.get("obs"));p&&_.append(D(N?"Hide muted":`Show muted (${p} on this page)`,ke(R,{showMuted:N?null:"1",obs:e.get("obs"),baseObs:e.get("baseObs")})));let E=F.find(z=>z.observation.id===e.get("obs"))??(e.has("obs")?void 0:F.find(z=>z.approval_gate==="pending")??F[0]);const k=z=>{var ce;return ke(R,{obs:z.observation.id,baseObs:((ce=z.baseline)==null?void 0:ce.id)??"none",decision:null,showMuted:N?"1":null})};for(const z of F){const ce=n("li"),ie=D(z.label,k(z));ie.className="review-item",z===E&&ie.setAttribute("aria-current","true"),ie.append(n("small",`${re(z.comparison)} · ${re(z.status)}${z.mute?" · muted":""}`),n("code",z.observation.variant_key)),ce.append(ie),U.append(ce)}V.next_cursor&&_.append(D("Next page",ke(R,{cursor:V.next_cursor}))),R.has("cursor")&&_.append(D("First page",ke(R,{cursor:null})));const Q=e.get("obs");if(!E&&Q){const z=new URLSearchParams({project:c.id,branch:C.name,rev:g,observation:Q});if(d&&z.set("record",d),E=(await pe("query/review-items?"+z)).items[0],!E)throw Error("The requested evidence is outside this review scope.")}const P=E==null?void 0:E.observation.id;if(!P){X.append(n("p","No exact observations match this revision and filter."));return}const K=z=>pe("observations/"+encodeURIComponent(z)+"?"+new URLSearchParams({project:c.id})),j=e.get("baseObs"),B=j==="none"?void 0:j??((f=E==null?void 0:E.baseline)==null?void 0:f.id),I=B===((y=E==null?void 0:E.baseline)==null?void 0:y.id);!Q&&E&&a.isConnected&&history.replaceState(null,"",k(E));const[J,Y]=await Promise.all([K(P),B?K(B):null]);if(!a.isConnected)return;if(J.revision!==g)throw Error("The observation belongs to another revision.");const ne=(E==null?void 0:E.subject)??J.subject,ae=new URLSearchParams(T);ae.set("subject",ne),ae.set("variant",J.variant_key),ae.set("reviewBranch",C.name),X.append(n("h2",(E==null?void 0:E.label)??ne));const me=E?F.indexOf(E):-1,ue=n("nav","","review-navigation");ue.setAttribute("aria-label","Browse evidence");const ve=F[me-1],we=F[me+1];me>0&&ve&&ue.append(D("Previous",k(ve))),me>=0&&we&&ue.append(D("Next",k(we)));const te=F.slice(me+1).find(z=>z.approval_gate==="pending");te&&te!==we&&ue.append(D("Next to review",k(te))),X.append(ue);const fe=n("div","","history-native-pair review-media");Y&&fe.append(it(c,ae,Y,"Baseline",!1)),fe.append(it(c,ae,J,"Candidate",!1)),E!=null&&E.observation.event&&X.append(n("p",`Event ${E.observation.event} · occurrence ${E.observation.occurrence??0}`,"review-revision")),X.append(fe),mt(fe,[...fe.querySelectorAll("img")]),(Y==null?void 0:Y.end_ms)!==void 0&&J.end_ms!==void 0&&Pt(X,c,Y,J);const he=n("p");if(E&&(I&&(he.textContent=`Comparison · ${re(E.comparison)}`),q.append(he),q.append(n("p",`Decision · ${re(E.status)}`),n("p",`CI when approval is required · ${re(E.approval_gate)}`))),I||q.append(n("p","This link opens the original comparison."),D("Review against current reference",ke(T,{obs:P}))),Y&&(E!=null&&E.baseline_decision)&&Y.id===((b=E.baseline)==null?void 0:b.id)?q.append(D("Why this baseline",ee(ae,{decision:E.baseline_decision}))):Y||q.append(n("p","No single approved baseline is available. Inspect the candidate and reference history.")),e.has("decision")&&q.append(D("Open saved decision",ee(ae,{decision:e.get("decision")}))),Y){const z=new URLSearchParams({project:c.id,subject:ne,head:g,base:Y.revision,mode:"pair",variant:J.variant_key,head_observation:J.id,base_observation:Y.id,regions:"true"});J.region&&z.set("crop","true"),pe("compare?"+z).then(ce=>{var je;if(!a.isConnected||(I||(he.textContent=`Pinned comparison · ${re(ce.status)}`),!ce.pixels))return;const ie=ce.pixels;q.append(n("p",ie.status==="compared"?`Pixel policy · ${ie.within_tolerance?"within tolerance":"exceeds tolerance"} · ${ie.changed_pixels} / ${ie.compared_pixels} pixels changed`:`Pixel policy · ${re(ie.status)}`));for(const[ge,Se]of Object.entries(ie.variation??{})){if(!((je=Se.observations)!=null&&je.length))continue;const Te=n("details"),S=O=>O===null?"—":(O*100).toPrecision(3)+"%";Te.append(n("summary",`${ge} repeats · ${S(Se.min_changed_ratio)}–${S(Se.max_changed_ratio)}`));for(const[O,G]of Se.observations.entries()){const Z=ge==="baseline"?Y:J;Te.append(D(`Open repeat ${O+1}`,ee(ae,{rev:Z.revision,obs:G})),n("br"))}q.append(Te)}if(ie.visuals){const ge=n("details","","review-diff");ge.append(n("summary","Pixel diff"));const Se=n("img");Se.src=ie.visuals.diff,Se.loading="lazy",Se.alt="Changed pixels after applying the saved policy";const Te=n("div","","review-diff-image"),S=n("span","","region-highlight");S.hidden=!0,Te.append(Se,S),ge.append(Te);const O=ie.regions,G=ie.region;O!=null&&O.items.length&&G&&ge.append(de("Changed region",[["","All changes"],...O.items.map((Z,se)=>[String(se),`${se+1} · ${Z.changed_pixels} pixels`])],"",Z=>{const se=Z===""?void 0:O.items[Number(Z)];if(S.hidden=!se,!se)return;const[_e,Ce,Re,Ye]=se.bounds;S.style.left=(_e-G[0])/G[2]*100+"%",S.style.top=(Ce-G[1])/G[3]*100+"%",S.style.width=Re/G[2]*100+"%",S.style.height=Ye/G[3]*100+"%"}),n("p",O.truncated?`Showing 100 of ${O.total} regions`:`${O.total} regions`)),X.append(ge)}}).catch(ce=>q.append(n("p",String(ce),"notice-box danger")))}if(Y&&(on(q,Y,J),$t(q,c.id,Y,"Baseline")),$t(q,c.id,J,"Candidate"),sn(q,ae),E!=null&&E.fingerprint&&Y&&((x=E.baseline)==null?void 0:x.id)===Y.id){const z=n("details");z.append(n("summary",E.mute?"Muted recurrence":"Mute exact recurrence")),E.mute&&z.append(n("p",`${E.mute.author} · ${E.mute.text}`));const ce=n("form","","review-note-form"),ie=n("input");ie.placeholder="Author",ie.setAttribute("aria-label","Mute author"),ie.required=!0,ie.maxLength=120;const je=n("input");je.placeholder="Reason",je.setAttribute("aria-label","Mute reason"),je.required=!0;const ge=n("button",E.mute?"Unmute":"Mute","btn btn-sm"),Se=n("output");ce.append(ie,je,ge,Se),z.append(ce),q.append(z),ce.onsubmit=async Te=>{Te.preventDefault(),ge.disabled=!0;try{await We("annotations?"+new URLSearchParams({project:c.id,request_id:crypto.randomUUID()}),{action:E.mute?"unmute":"mute",observation:J.id,baseline:Y.id,fingerprint:E.fingerprint,author:ie.value.trim(),text:je.value.trim()});const S=k(E);location.hash===S?location.reload():location.hash=S}catch(S){Se.textContent=String(S),ge.disabled=!1}}}if(!I)return;await It(q,ae,c,{id:ne,history:[J]},J,z=>{location.hash=ke(T,{text:$,variant:M,obs:J.id,baseObs:B??"none",decision:z.id})},()=>{const z=ke(R,{obs:J.id,baseObs:null,decision:null});z===location.hash?location.reload():location.hash=z},E==null?void 0:E.baseline_decision)}catch(l){a.isConnected&&a.append(n("p",String(l),"notice-box danger"),D("Refresh review",ke(e,{cursor:null}))),o.remove()}}const ln=["uncovered","observed","added","changed","unchanged","missing","never_observed","retired"];function ot(t,e){var a;return ee(t,{subject:e.id,obs:((a=e.observation)==null?void 0:a.id)??null,frame:null,pair:null,crop:null})}function Ut(t,e,a){const s=n("img");return s.loading="lazy",s.alt=a,s.src="/api/v1/history/observations/"+encodeURIComponent(e)+"/thumbnail?"+new URLSearchParams({project:t}),s}function Bt(t,e,a,s=!0){const i=new Map(e.map(d=>[d.id,d])),o=new Set(t.map(d=>d.id));function f(d){if(!d)return;const $=i.get(d);$&&(o.add(d),$.inside.forEach(f))}for(const d of t)d.inside.forEach(f),f(d.source),f(d.target);const y=e.filter(d=>o.has(d.id)&&d.kind!=="transition"),b=new Set(y.map(d=>d.id)),x=new Map;for(const d of y)for(const $ of d.inside)x.has($)||x.set($,[]),x.get($).push(d);const l=t.filter(d=>d.kind==="transition"),u=new Map;let c=16;const m=le("svg",{xmlns:"http://www.w3.org/2000/svg",role:"group","aria-label":"Screen map"}),v=le("g",{});function C(d){return le("a",{href:ot(a,d),tabindex:0,"aria-label":d.label+", "+re(d.coverage)})}const g=Math.max(320,...y.map(d=>d.label.length*9+72))+(s?84:0);function T(d,$){const M=12+Math.min($,3)*16,w=C(d);if(u.has(d.id)){w.append(le("text",{x:M+9,y:c+15,fill:"#2455a1","font-size":13},"↳ "+d.label+" (shared)")),v.append(w),c+=27;return}u.set(d.id,c+22);const r=M+(s&&d.observation?92:10);if(w.append(le("rect",{x:M,y:c,width:g-M,height:54,rx:6,fill:d.coverage==="observed"?"#f1f5f9":"#fdf8ed",stroke:"#94a3b8","stroke-dasharray":d.status==="proposed"?"4 3":""}),le("text",{x:r,y:c+22,fill:"#172338","font-size":15},d.label),le("text",{x:r,y:c+41,fill:"#475569","font-size":11},[d.kind,d.status,re(d.coverage),d.change].filter(Boolean).join(" · "))),s&&d.observation){const h=le("foreignObject",{x:M+5,y:c+4,width:80,height:46}),L=Ut(a.get("project"),d.observation.id,d.observation.revision);L.style.cssText="width:100%;height:100%;object-fit:contain",h.append(L),w.append(h)}v.append(w),c+=66;for(const h of x.get(d.id)??[])T(h,$+1)}for(const d of y.filter($=>!$.inside.some(M=>b.has(M))))T(d,0);const R=g+40+l.length*22+Math.max(160,...l.map(d=>d.label.length*9));return l.forEach((d,$)=>{const M=u.get(d.source??""),w=u.get(d.target??"");if(M===void 0||w===void 0)return;const r=g+22+$*22,h=C(d),L=w+12,H=`M${g} ${M} H${r} V${L} H${g+2} m7 -4 -7 4 7 4`,V=d.label+" · "+re(d.coverage);h.append(le("path",{d:H,fill:"none",stroke:"#4d75ad","stroke-width":2}),le("path",{d:H,fill:"none",stroke:"transparent","stroke-width":12}),le("text",{x:r+5,y:(M+L)/2,fill:"#2455a1","font-size":12,stroke:"#fff","stroke-width":3,"paint-order":"stroke"},V)),m.append(h)}),m.setAttribute("viewBox",`0 0 ${R} ${c}`),m.setAttribute("width",String(R)),m.setAttribute("height",String(c)),m.append(v),m}function cn(t,e,a,s){const i=le("svg",{xmlns:"http://www.w3.org/2000/svg","font-family":"sans-serif"}),o=["Visual map · "+s+" · "+a.get("rev"),["variant","q","status","flow"].filter(l=>a.has(l)).map(l=>l+"="+a.get(l)).join(" · "),"Coverage: observed here · missing here · never observed · retired"];let f=24,y=720;for(const l of o.filter(Boolean))i.append(le("text",{x:12,y:f},l)),y=Math.max(y,l.length*9),f+=25;for(const[l,u]of t){i.append(le("text",{x:12,y:f},l));const c=Bt(u,e,a,!1);c.querySelectorAll("a").forEach(m=>m.removeAttribute("href")),c.setAttribute("y",String(f+=8)),i.append(c),f+=Number(c.getAttribute("height"))+20,y=Math.max(y,Number(c.getAttribute("width")))}i.setAttribute("width",String(y)),i.setAttribute("height",String(f));const b=new Blob([new XMLSerializer().serializeToString(i)],{type:"image/svg+xml"}),x=D("Download diagram",URL.createObjectURL(b));x.download="visual-map.svg",x.click(),setTimeout(()=>URL.revokeObjectURL(x.href),1e3)}function St(t){const e=n("details","","history-group"),a=n("summary","Unassigned recordings");e.append(a);const s=new URLSearchParams;t.has("project")&&s.set("project",t.get("project"));const i=pe("inbox?"+s);return i.then(o=>{a.append(" ",n("span",String(o.length),"badge badge-neutral"))},o=>{e.children.length===1&&e.append(n("p",String(o),"notice-box danger"))}),e.ontoggle=async()=>{if(!e.open||e.children.length>1)return;e.ontoggle=null;const o=n("p","Loading recordings…");e.append(o);try{const f=await i;if(!f.length){o.textContent="All indexed recordings have an assignment.";return}const y=new Map;for(const u of f){const c=u.scenario||"Unspecified";y.has(c)||y.set(c,[]),y.get(c).push(u)}const b=new Map,x=[];for(const[u,c]of[...y].sort(([m],[v])=>m.localeCompare(v))){const m=n("details","","recording-group"),v=n("summary",u);v.append(" ",n("span",String(c.length),"badge badge-neutral"));const C=n("ul","","subject-list");for(const{capture_id:g}of c){const T=n("li");T.innerHTML=ye(g,"#/captures/"+encodeURIComponent(g)),x.push({row:T,id:g}),C.append(T)}m.append(v,C),e.append(m)}o.remove();const l=await ft().catch(()=>null);for(const u of Object.values((l==null?void 0:l.views)??{})){const c=u.capture_id??u.capture_link.split("?")[0].split("/").pop();c&&!b.has(c)&&b.set(c,u.link)}for(const{row:u,id:c}of x){const m=b.get(c);m&&u.append(D("Replay",m))}}catch(f){o.textContent=String(f),o.className="notice-box danger"}},e}async function dn(t,e){const a=new URLSearchParams({project:e.get("project"),head:e.get("rev")});e.has("variant")&&a.set("variant",e.get("variant"));const s=e.get("baseline");async function i(){var m,v;if(!s)return pe("query/diff?"+a);a.set("base",s);const u=await pe("query/changes?"+a),c=[];for(const C of u.items){if(C.status==="unchanged")continue;const g=(m=C.head)==null?void 0:m.exact,T=(v=C.base)==null?void 0:v.exact,R=new URL(C.address,location.href),d=new URLSearchParams(R.hash.split("?")[1]),$=C.status==="missing"&&g&&!T?"new":C.status;c.push({label:C.key,status:$,candidate:g,baseline:T,reason:$==="new"?void 0:C.reason,address:ee(d,{compare:"pair",against:s,variant:e.get("variant")})})}return{items:c,checked:u.items.length,next_cursor:u.next_cursor,missing_coverage:0}}const o=n("p");o.setAttribute("role","status");const f=n("ul","","history-items");let y=0,b=0;const x=xe("Load more comparisons",()=>{l()});t.append(o,f,x);async function l(){var u,c;x.disabled=!0,o.textContent="Checking stored observations…";try{const m=await i();for(const v of m.items){const C=n("li"),g=D("",v.address);for(const T of[v.baseline,v.candidate])T&&g.append(Ut(e.get("project"),T.id,T.revision));g.append(n("span",v.label)),C.append(g,n("small",[re(v.status),((u=v.candidate)==null?void 0:u.variant_key)??((c=v.baseline)==null?void 0:c.variant_key),v.reason].filter(Boolean).join(" · "))),f.append(C),v.status==="changed"&&(b+=1)}y+=m.checked,o.textContent=y?`${b} changed · ${y} checked`:"No recorded observations for this selection.",m.missing_coverage&&o.append(" · ",D(m.missing_coverage+" subjects without evidence",ee(e,{mode:"history",view:"list",status:"uncovered"}))),x.hidden=!m.next_cursor,m.next_cursor&&a.set("cursor",m.next_cursor)}catch(m){o.textContent=String(m),x.textContent="Retry"}finally{x.disabled=!1}}await l()}let Fe;function pn(){Fe=void 0}async function un(t,e){var a;try{const s=await pe("projects");if(!s.length){const r=n("p");r.innerHTML="No mapped subjects yet. Record a game window with "+ye("framediff record")+" or ",r.append(D("browse imported recordings","#/captures")),t.append(r,St(e));return}const i=e.get("project"),o=i?s.find(r=>r.id===i||r.name===i):s[0];if(!o)throw Error("Unknown project");const f=o.name,y=e.get("rev")||o.revisions[0],b=new URLSearchParams(e);b.set("project",o.id),b.set("rev",y);const x=o.refs.find(r=>r.name===y&&r.kind==="branch");x&&b.set("reviewBranch",x.name);const l={obs:null,frame:null,pair:null,crop:null},u=r=>{location.hash=ee(b,r)},c=n("div","","history-tools");if(c.append(de("Project",s.map(r=>[r.id,r.name]),o.id,r=>{location.hash=ee(new URLSearchParams,{project:r,mode:e.get("mode")})}),de("Revision",[...o.revisions.map(r=>[r,r]),...o.refs.map(r=>[r.name,r.kind+" · "+r.name])],y,r=>{var h;return u({...l,rev:r,reviewBranch:((h=o.refs.find(L=>L.name===r&&L.kind==="branch"))==null?void 0:h.name)??null})}),de("Variant",[["","All observed variants"],...o.variants.map(r=>[r,r])],e.get("variant")??"",r=>u({...l,variant:r}))),t.append(c),e.get("mode")==="diff"){c.append(de("Baseline",[["","Previous observation"],...o.refs.map(r=>[r.name,r.kind+" · "+r.name]),...o.revisions.map(r=>[r,r])],e.get("baseline")??"",r=>u({baseline:r}))),await dn(t,b);return}const m=new URLSearchParams({project:o.id,rev:y});e.has("variant")&&m.set("variant",e.get("variant"));const v=JSON.stringify([m.toString(),o.heads]),C=(Fe==null?void 0:Fe.key)===v?Fe.data:await pe("map?"+m);if(!t.isConnected)return;Fe={key:v,data:C},b.set("rev",C.revision),await an(t,b,o);let g;if(e.has("subject"))if(g=C.subjects.find(r=>r.id===e.get("subject")),g){m.set("subject",g.id);const r=b.get("reviewBranch")||((a=o.refs.find(L=>L.kind==="branch"&&L.rev===C.revision))==null?void 0:a.name);r&&o.refs.some(L=>L.kind==="branch"&&L.name===r&&L.rev===C.revision)&&m.set("branch",r);const h=await pe("map?"+m);await fn(t,b,h,C.subjects,o)}else t.append(n("p","This subject is absent from the selected revision."));const T=n("form","","history-tools"),R=n("input");R.type="search",R.placeholder="Search labels, keys and aliases",R.setAttribute("aria-label","Search subjects"),R.value=e.get("q")??"",T.onsubmit=r=>{r.preventDefault(),u({q:R.value.trim()})};const d=e.get("flow")??"",$=[...new Set(C.subjects.map(r=>r.flow||"Ungrouped"))].sort(),M=e.get("status")??"";T.append(R,de("Flow",[["","All flows"],...$.map(r=>[r,r])],d,r=>u({flow:r})),de("Coverage",[["","All coverage"],...ln.map(r=>[r,re(r)])],M,r=>u({status:r})),de("View",[["graph","Graph"],["list","List"]],e.get("view")||"graph",r=>u({view:r}))),t.append(T);const w=new Map;for(const r of C.subjects){const h=r.flow||"Ungrouped";d&&d!==h||(M==="uncovered"?!["missing","never_observed"].includes(r.coverage):M&&M!==r.coverage&&M!==r.change)||[r.label,r.key,...r.aliases].join(" ").toLowerCase().includes(R.value.toLowerCase())&&(w.has(h)||w.set(h,[]),w.get(h).push(r))}w.size?t.append(xe("Export diagram",()=>cn(w,C.subjects,b,f))):t.append(n("p","No mapped subjects match these filters."));for(const[r,h]of w){const L=n("details","","history-group"),H=JSON.stringify(["gobs-flow",f,r]);L.open=!0;try{L.open=sessionStorage.getItem(H)!=="closed"}catch{}L.append(n("summary",r+" · "+h.length));const V=n("div");L.append(V);let A=100;const _=()=>{V.replaceChildren();const U=h.slice(0,A);if(e.get("view")==="list"){const X=n("ul","","subject-list");for(const q of U){const p=n("li");p.append(D(q.label,ot(b,q)),n("span",[q.kind,q.status,re(q.coverage),q.change].filter(Boolean).join(" · "))),X.append(p)}V.append(X)}else V.append(Bt(U,C.subjects,b));h.length>A&&V.append(xe(`Show more subjects (${A} of ${h.length})`,()=>{A+=100,_()}))};L.ontoggle=()=>{try{sessionStorage.setItem(H,L.open?"open":"closed")}catch{}L.open&&!V.hasChildNodes()&&_()},L.open&&_(),t.append(L)}t.append(St(b))}catch(s){t.append(n("p",String(s),"notice-box danger"))}}async function fn(t,e,a,s,i){var T,R;const o=e.get("project"),f=n("article","","history-drawer"),y={subject:null,obs:null,frame:null,pair:null,crop:null},b=n("nav","","history-crumbs");b.setAttribute("aria-label","Breadcrumb"),b.append(D("Map",ee(e,y)),document.createTextNode(" / "),D(a.flow||"Ungrouped",ee(e,{...y,flow:a.flow||"Ungrouped"})));for(const d of a.inside){const $=s.find(M=>M.id===d);$&&b.append(document.createTextNode(" / "),D($.label,ot(e,$)))}b.append(document.createTextNode(" / "+a.label)),f.append(b,n("h2",a.label),n("p",[a.key,a.kind,a.status,re(a.coverage),a.change].filter(Boolean).join(" · "))),t.append(f);for(const[d,$]of[["From",a.source?[a.source]:[]],["To",a.target?[a.target]:[]],["Contained in",a.inside],["Predecessors",a.predecessors]]){if(!$.length)continue;const M=n("p",d+" ");$.forEach(w=>{const r=s.find(h=>h.id===w);r&&M.append(D(r.label,ot(e,r)),document.createTextNode(" "))}),f.append(M)}const x=e.get("obs");let l=x?a.history.find(d=>d.id===x):a.observation;if(x&&!l)try{l=await pe("observations/"+encodeURIComponent(x)+"?"+new URLSearchParams({project:o})),f.append(n("p","Bookmarked evidence with a different current assignment.","history-gap"))}catch{}if(x&&!l&&f.append(n("p","This observation is unavailable in the selected subject history.")),l){e.set("obs",l.id),t.isConnected&&history.replaceState(null,"",ee(e));const d=((T=l.frame)==null?void 0:T.identity.ordinal)??0,$=l.last_frame??0,M=Number(e.get("frame")??d);if(!Number.isInteger(M)||M<d||M>$)throw Error("Frame outside marked interval");const w=e.get("crop")==="1",r=l.revision!==e.get("rev")?"Inherited from "+l.revision:"Observed at "+l.revision,h=e.has("variant")&&l.variant_key!==e.get("variant");f.append(n("p",r+(h?" · Alternate variant "+l.variant_key:""),l.revision!==e.get("rev")||h?"history-gap":"")),l.assignment&&f.append(n("p","Assignment correction · "+l.assignment.reason));const L=n("div","","history-actions"),H=a.history.find(A=>A.id===e.get("pair"));if(e.has("pair")&&!H)throw Error("Unknown comparison observation");if(H){const A=n("div","","history-pair");for(const _ of[H,l]){const U=n("figure");U.append(Je(o,_,_===l?M:void 0,w),n("figcaption",_.revision+" · "+_.variant_key)),A.append(U)}f.append(A),L.append(D("Back to observation",ee(e,{pair:null})))}else if(l.end_ms!==void 0&&!e.has("frame")&&!w){const A=n("video");A.controls=!0,A.preload="metadata";const _=Math.max(0,(l.at_ms??0)-250)/1e3,U=Math.min(l.media.duration_ms??l.end_ms,l.end_ms+250)/1e3;A.src=Xe(o,l)+`#t=${_},${U}`,A.ontimeupdate=()=>{A.currentTime>=U&&A.pause()},A.onplay=()=>{(A.currentTime<_||A.currentTime>=U-.01)&&(A.currentTime=_)},f.append(A,n("p",`Marked interval ${l.at_ms}–${l.end_ms} ms · playback ${_*1e3}–${Math.round(U*1e3)} ms`))}else f.append(Je(o,l,M,w));l.frame&&(M>d&&L.append(D("Previous frame",ee(e,{frame:String(M-1)}))),L.append(D("Frame "+M,ee(e,{frame:String(M)}))),M<$&&L.append(D("Next frame",ee(e,{frame:String(M+1)}))),l.end_ms!==void 0&&L.append(D("Play interval",ee(e,{frame:null,crop:null,pair:null})))),l.region&&L.append(D(w?"Full frame":"Crop to region",ee(e,{crop:w?null:"1"})));const V=e.get("reviewBranch")||((R=i.refs.find(A=>A.kind==="branch"&&A.rev===l.revision))==null?void 0:R.name);if(V){const A=new URLSearchParams({project:o,branch:V,rev:l.revision,obs:l.id});L.append(D("Open in Review","#/review?"+A))}f.append(L)}if(a.history.length){f.append(n("h3","Observation history"));const d=n("ul","","history-items");for(const $ of a.history){const M=n("li"),w=D("",ee(e,{obs:$.id,frame:null,crop:null,pair:null}));w.append(Je(o,$),n("span",$.revision+" · "+$.variant_key));const r=$.captured_at||$.created_at,h=$.branch_review?`${re($.branch_review.status)} on ${$.branch_review.branch}`:void 0,L=$.review?`Earlier review · ${re($.review.decision)}`:void 0;M.append(w,n("small",[$.method,h??L??"No review in this view",($.captured_at?"captured ":"indexed ")+new Date(r).toLocaleString()].join(" · "))),l&&$.id!==l.id&&M.append(D("Compare frames",ee(e,{pair:$.id}))),d.append(M)}f.append(d)}await It(f,e,i,a,l),await tn(f,e,i,a,l);const u=n("details","","history-edit");u.append(n("summary","Correct subject or links"));const c=n("form","","history-tools"),m=n("input");m.value=a.label,m.required=!0,m.setAttribute("aria-label","Subject label"),c.append(m);const v={};if(a.kind==="transition")for(const d of["source","target"])c.append(de(d==="source"?"From":"To",s.map($=>[$.id,$.label]),a[d]??"",$=>{v[d]=$}));else{const d=n("label","Contained in"),$=n("select");$.multiple=!0;for(const M of s.filter(w=>w.id!==a.id&&w.kind!=="transition"))$.add(new Option(M.label,M.id,!1,a.inside.includes(M.id)));$.onchange=()=>{v.inside=[...$.selectedOptions].map(M=>M.value)},d.append($),c.append(d)}const C=n("button","Save correction","btn btn-sm"),g=n("output");if(c.append(C,g),c.onsubmit=async d=>{d.preventDefault(),C.disabled=!0;try{await We("subject?"+new URLSearchParams({project:o,rev:e.get("rev")}),{op:"relink",subject:a.id,label:m.value,...v}),location.reload()}catch($){g.textContent=String($),C.disabled=!1}},u.append(c),f.append(u),l&&a.history.some(d=>d.id===l.id)){const d=l,$=n("details","","history-edit"),M=n("form","","history-tools"),w=n("select");w.setAttribute("aria-label","New subject");for(const H of s.filter(V=>V.id!==a.id&&V.coverage!=="retired"))w.add(new Option(H.label,H.id));if(!w.options.length)return;$.append(n("summary","Correct evidence assignment"));const r=n("input");r.setAttribute("aria-label","Correction reason"),r.placeholder="Reason for reassignment",r.required=!0;const h=n("button","Reassign observation","btn btn-sm"),L=n("output");M.append(w,r,h,L),M.onsubmit=async H=>{H.preventDefault(),h.disabled=!0;try{await We("assignment?"+new URLSearchParams({project:o,rev:e.get("rev")}),{observation:d.id,subject:w.value,reason:r.value}),location.hash=ee(e,{subject:w.value,pair:null})}catch(V){L.textContent=String(V),h.disabled=!1}},$.append(M),f.append($)}}function mn(t){const e=[t.start],a=new Map([[t.start,0]]);for(const j of e)for(const B of t.views[j].actions)a.has(B.target)||(a.set(B.target,a.get(j)+1),e.push(B.target));const s=e.flatMap(j=>t.views[j].actions.map(B=>({source:j,action:B,forward:a.get(B.target)>a.get(j)}))),i=s.filter(j=>j.forward),o=s.filter(j=>!j.forward),f=(j,B)=>i.filter(({source:I,action:J})=>(B==="source"?I:J.target)===j).length,y=216,b=172,x=200,l=new Map,u=new Map(e.map(j=>{const B=a.get(j),I=l.get(B)??0;return l.set(B,I+1),[j,{x:24+B*(y+x),y:24+I*(b+32)}]})),c=48+l.size*y+(l.size-1)*x,m=48+Math.max(...l.values())*(b+32)-32,v=n("div","","route-view"),C=n("div","","route-toolbar"),g=n("div","","route-panel");g.setAttribute("role","region"),g.setAttribute("aria-label","Recorded route graph. Use arrow keys to pan."),g.tabIndex=0;const T=n("div","","route-graph");T.style.width=`${c}px`,T.style.height=`${m}px`;const R=le("svg",{width:c,height:m,"aria-hidden":"true"}),d=le("defs",{}),$=le("marker",{id:"route-arrow",markerWidth:8,markerHeight:8,refX:8,refY:4,orient:"auto",markerUnits:"userSpaceOnUse"});$.append(le("path",{d:"M0 0 L8 4 L0 8 Z",fill:"currentColor"})),d.append($),R.append(d),v.append(C,g),g.append(T),T.append(R);const M=[],w=new Map;let r,h,L;function H(){const j=r??h??L;for(const{source:B,target:I,nodes:J}of M){const Y=j===B||j===I;for(const ne of J)ne.classList.toggle("route-dimmed",!!j&&!Y),ne.classList.toggle("route-connected",Y)}}const V=({source:j,action:B},I)=>{const J=D(I,"#/replay?"+new URLSearchParams({view:j,input:B.input}));return J.dir="auto",J.title=`${B.label} · ${t.views[j].label} → ${t.views[B.target].label}`,J};for(const j of e){const B=t.views[j],{x:I,y:J}=u.get(j),Y=n("div","","route-node");Object.assign(Y.style,{left:`${I}px`,top:`${J}px`,width:`${y}px`,height:`${b}px`});const ne=D("",B.link);ne.className="route-card";const ae=n("img");ae.alt="",ae.src=oe.getMediaUrl(B.poster),ae.draggable=!1;const me=n("strong",B.label);me.dir="auto",me.title=B.label,ne.append(ae,me),j===t.start&&ne.append(n("span","Start","route-start")),Y.append(ne);const ue=n("div","","route-node-controls"),ve=xe("◎",()=>{L=L===j?void 0:j;for(const[te,fe]of w)fe.setAttribute("aria-pressed",String(te===L));H()});ve.title="Isolate edges for "+B.label,ve.setAttribute("aria-label",ve.title),ve.setAttribute("aria-pressed","false"),w.set(j,ve),ue.append(ve);const we=o.filter(te=>te.source===j||te.action.target===j);if(we.length){const te=n("details","","route-returns");te.append(n("summary",`↩ ${we.length} ${we.length===1?"return":"returns"}`));const fe=n("div");for(const he of we){const z=he.source===j,ce=t.views[z?he.action.target:he.source],ie=V(he,`${he.action.label} · ${z?"→":"←"} ${ce.label}`);fe.append(ie),M.push({source:he.source,target:he.action.target,nodes:[ie]})}te.append(fe),te.ontoggle=()=>Y.classList.toggle("route-menu-open",te.open),ue.append(te)}Y.append(ue),Y.onpointerenter=()=>{r=j,H()},Y.onpointerleave=()=>{r=void 0,H()},Y.addEventListener("focusin",()=>{h=j,H()}),Y.addEventListener("focusout",te=>{Y.contains(te.relatedTarget)||(h=void 0,H())}),T.append(Y)}const A=new Map,_=new Map,U=(j,B,I)=>{const J=(j.get(B)??0)+1;return j.set(B,J),(J-(I+1)/2)*Math.min(28,(b-28)/I)};for(const j of i){const{source:B,action:I}=j,J=u.get(B),Y=u.get(I.target),ne=J.x+y,ae=Y.x,me=J.y+b/2+U(A,B,f(B,"source")),ue=Y.y+b/2+U(_,I.target,f(I.target,"target")),ve=(ne+ae)/2,we=le("path",{d:`M${ne} ${me} H${ve} C${ae-20} ${me} ${ve} ${ue} ${ae} ${ue}`,"marker-end":"url(#route-arrow)",class:"route-line"});R.append(we);const te=V(j,I.label);te.className="route-action",Object.assign(te.style,{left:`${ve}px`,top:`${me}px`}),T.append(te),M.push({source:B,target:I.target,nodes:[we,te]})}let X=1,q=0,p=0;const N=n("output","100%");N.setAttribute("aria-label","Graph zoom");const F=()=>Math.min(1,g.clientWidth/c,g.clientHeight/m),E=()=>{const j=(B,I)=>I>=0?I/2:Math.max(I,Math.min(0,B));q=j(q,g.clientWidth-c*X),p=j(p,g.clientHeight-m*X),T.style.transform=`translate(${q}px, ${p}px) scale(${X})`,N.textContent=`${Math.round(X*100)}%`},k=(j,B=g.clientWidth/2,I=g.clientHeight/2)=>{const J=Math.max(Math.min(.25,F()||.25),Math.min(2,j));q=B-(B-q)*J/X,p=I-(I-p)*J/X,X=J,E()},Q=xe("−",()=>k(X/1.25));Q.setAttribute("aria-label","Zoom out");const P=xe("+",()=>k(X*1.25));P.setAttribute("aria-label","Zoom in"),C.append(xe("Fit to Screen",()=>k(F())),Q,N,P),g.addEventListener("wheel",j=>{j.preventDefault();const B=g.getBoundingClientRect();k(X*(j.deltaY<0?1.12:1/1.12),j.clientX-B.left,j.clientY-B.top)},{passive:!1}),g.onkeydown=j=>{if(j.target!==g)return;const B={ArrowLeft:[50,0],ArrowRight:[-50,0],ArrowUp:[0,50],ArrowDown:[0,-50]}[j.key];B&&(j.preventDefault(),q+=B[0],p+=B[1],E())};let K;return g.onpointerdown=j=>{!j.isPrimary||j.button!==0||j.target.closest("button, summary, .route-returns")||(K={id:j.pointerId,startX:j.clientX,startY:j.clientY,x:q,y:p,moved:!1})},g.onpointermove=j=>{if(!K||j.pointerId!==K.id)return;const B=j.clientX-K.startX,I=j.clientY-K.startY;!K.moved&&Math.hypot(B,I)<5||(K.moved||g.setPointerCapture(K.id),K.moved=!0,q=K.x+B,p=K.y+I,E())},g.onpointerup=g.onpointercancel=()=>{K=void 0},g.onpointerleave=()=>{K!=null&&K.moved||(K=void 0)},g.ondragstart=j=>j.preventDefault(),g.addEventListener("focusin",j=>{g.scrollLeft=g.scrollTop=0;const B=j.target.closest(".route-node, .route-action");if(!B)return;const I=B.getBoundingClientRect(),J=g.getBoundingClientRect();q+=I.left<J.left?J.left-I.left:Math.min(0,J.right-I.right),p+=I.top<J.top?J.top-I.top:Math.min(0,J.bottom-I.bottom),E()}),requestAnimationFrame(E),v}let Me=null,_t=!1,et=null,ze=null,Pe=null,Ne=null;function qe(t){if(!ze)return;ze.dataset.state=t;const e=ze.querySelector(".sync-pill-label");e&&(t==="synced"?(e.textContent="Synced",ze.title="Live-synced with local FrameDiff CLI and store"):t==="updating"?(e.textContent="Updating…",ze.title="Refreshing after store change"):(e.textContent="Reconnecting…",ze.title="Reconnecting to local FrameDiff server"))}function pt(t,e=!1){const a=t==null?void 0:t.state_version;if(a){if(et===null){et=a,qe("synced");return}a!==et?(et=a,qe("updating"),Pe!==null&&window.clearTimeout(Pe),window.dispatchEvent(new CustomEvent("framediff:sync",{detail:t})),Pe=window.setTimeout(()=>{Pe=null,qe("synced")},650)):e&&qe("synced")}}function ut(){if(Me&&(Me.close(),Me=null),typeof EventSource>"u"){qe("synced");return}const t=new EventSource("/api/v1/events");Me=t;let e=null;t.addEventListener("hello",async a=>{try{e=JSON.parse(a.data),await At(),Me===t&&e&&pt(e,!0)}catch{Me===t&&qe("reconnecting")}finally{e=null}}),t.addEventListener("state-changed",a=>{try{const s=JSON.parse(a.data);e?e=s:pt(s)}catch{qe("synced")}}),t.onopen=()=>{Ne!==null&&(window.clearTimeout(Ne),Ne=null)},t.onerror=()=>{Pe!==null&&window.clearTimeout(Pe),Pe=null,qe("reconnecting"),t.readyState===EventSource.CLOSED&&Ne===null&&(Ne=window.setTimeout(()=>{Ne=null,ut()},2e3))}}function vn(t){if(t&&(ze=t),_t){qe(Me&&Me.readyState===EventSource.OPEN?"synced":"reconnecting");return}_t=!0,qe("synced"),ut(),window.addEventListener("pagehide",()=>{Me==null||Me.close(),Me=null,Ne!==null&&window.clearTimeout(Ne),Pe!==null&&window.clearTimeout(Pe),Ne=Pe=null}),window.addEventListener("pageshow",e=>{e.persisted&&ut()}),document.addEventListener("visibilitychange",()=>{document.visibilityState==="visible"&&Ft().then(e=>pt(e)).catch(()=>qe("reconnecting"))})}function Dt(t){const e=a=>{t(a.detail)};return window.addEventListener("framediff:sync",e),()=>window.removeEventListener("framediff:sync",e)}const ct=[{key:"modified",label:"Modified",symbol:"M"},{key:"added",label:"Added",symbol:"A"},{key:"removed",label:"Removed",symbol:"D"},{key:"missing",label:"Missing",symbol:"?"},{key:"attention",label:"Needs attention",symbol:"!"},{key:"within_tolerance",label:"Within tolerance",symbol:"~"},{key:"unchanged",label:"Unchanged",symbol:"="}],hn=[["","All kinds"],["screen","Screens"],["state","States / Hover"],["effect","Effects"],["transition","Transitions"],["overlay","Overlays"]];function tt(t){if(!t)return"none";if(t.includes("-dirty-")){const[e,a]=t.split("-dirty-");return`${e.slice(0,8)}-dirty-${a.slice(0,6)}`}return/^[0-9a-f]{40}$/i.test(t)?t.slice(0,8):t.length>26?`${t.slice(0,23)}…`:t}function gn(t){var s;const e=t.metrics||{},a=[];if(e.changed_ratio!==void 0&&a.push(`${(e.changed_ratio*100).toFixed(1)}% changed`),e.global_luminance_ssim!==void 0&&a.push(`SSIM ${e.global_luminance_ssim.toFixed(3)}`),e.duration_ms!==void 0){const i=Math.round(e.start_ms??0),o=Math.round(e.end_ms??e.duration_ms);let f=`clip ${i}–${o} ms`;e.duration_delta_ms&&(f+=` (${e.duration_delta_ms>0?"+":""}${e.duration_delta_ms} ms)`),a.push(f)}if(e.onset_delta_ms!==void 0&&a.push(`onset ${e.onset_delta_ms>0?"+":""}${e.onset_delta_ms} ms`),!a.length&&((s=t.head)!=null&&s.is_clip)){const i=Math.round(t.head.start_ms??0),o=Math.round(t.head.end_ms??0);a.push(`clip ${i}–${o} ms`)}return!a.length&&t.reason&&a.push(t.reason),a.join(" · ")}function Ge(t,e,a){const s=n("div","","status-thumb-slot");if(!t)return s.append(n("div",a==="Before"?"No baseline":"No capture","status-thumb-placeholder")),s;const i=n("img");if(i.loading="lazy",i.alt=`${e} (${a})`,i.src=t.thumbnail_url,s.append(i),s.append(n("span",a,"status-thumb-role")),t.is_clip){const o=Math.round((t.end_ms??0)-(t.start_ms??0));s.append(n("span",`▶ ${o} ms`,"clip-badge"))}return s}function bn(t){const e=n("div","","status-empty");e.append(n("h2","No visual snapshots yet"));const a=t==null?void 0:t.mode,s=n("p",a==="web"?"Capture your configured web pages, hover states, and transitions to start tracking visual changes.":"Snapshot a folder of screenshots/clips, capture a web app, or record a desktop window to build your baseline.");e.append(s);const i=n("ul","","status-empty-commands"),o=[];if(a==="web")o.push(["framediff snapshot --web","Run Playwright steps configured in framediff.json"],["framediff status","View Added / Modified / Removed visuals in your terminal"],["framediff approve --all","Accept current visuals as your branch baseline"]);else{const f=(t==null?void 0:t.source_dir)||"visual-captures";o.push([`framediff snapshot ${f}`,"Snapshot PNG/WebP stills and MP4/WebM clips from a folder"],["framediff snapshot --web","Capture web pages, hover states, and effects with Playwright"],["framediff record","Record a desktop window interactively"])}for(const[f,y]of o){const b=n("li");b.innerHTML=`${ye(f)} <span>${y}</span>`,i.append(b)}return e.append(i),e}async function yn(t,e,a){var M;const s=n("div","","status-view");t.append(s);let i=e.get("bucket")||"actionable",o=e.get("kind")||"",f=e.get("project")||"",y=e.get("rev")||"",b=e.get("baseline")||"",x=e.get("variant")||"",l=!1,u=!1,c=null;const m=await rt().catch(()=>null);if(a.aborted)return;const v=((M=m==null?void 0:m.project)==null?void 0:M.capture)??null,C=w=>{const r=new URLSearchParams(e);r.set("mode","diff");for(const[h,L]of Object.entries(w))L===null||L===""?r.delete(h):r.set(h,L);location.hash="#/map?"+r.toString()};let g=!1,T=!1;async function R(){if(s.isConnected){if(g){T=!0;return}g=!0;try{const[w,r]=await Promise.all([pe("projects").catch(()=>[]),Vt({project:f||void 0,head:y||void 0,against:b||void 0,variant:x||void 0})]);if(!s.isConnected)return;d(w,r)}catch(w){if(!s.isConnected)return;s.replaceChildren(n("p",`Could not load visual status: ${w instanceof Error?w.message:String(w)}`,"notice-box danger"))}finally{g=!1,T&&(T=!1,R())}}}function d(w,r){s.replaceChildren();const h=w.find(k=>k.id===f||k.name===f)||w.find(k=>k.id===r.project_id||k.name===r.project)||w[0],L=n("div","","status-toolbar history-tools");if(w.length&&L.append(de("Project",w.map(k=>[k.id,k.name]),(h==null?void 0:h.id)??"",k=>{f=k,C({project:k,rev:null,baseline:null,variant:null})})),h){const k=[["",`Latest (${tt(r.revision)})`],...h.refs.map(P=>[P.name,`${P.kind} · ${P.name}`]),...h.revisions.map(P=>[P,tt(P)])];L.append(de("Revision",k,y,P=>{y=P,C({rev:P||null})}));const Q=[["",r.baseline_mode==="approved"?`Branch approved (${r.branch})`:"Previous observation"],...h.refs.map(P=>[P.name,`${P.kind} · ${P.name}`]),...h.revisions.map(P=>[P,tt(P)])];L.append(de("Baseline",Q,b,P=>{b=P,C({baseline:P||null})})),h.variants.length&&L.append(de("Variant",[["","All observed variants"],...h.variants.map(P=>[P,P])],x,P=>{x=P,C({variant:P||null})}))}L.append(de("Kind",hn,o,k=>{o=k,d(w,r)}));const H=n("div","","status-actions");if(!!(v&&(v.mode==="folder"||v.mode==="web"))){const k=xe(l?"Capturing…":"Re-capture",async()=>{if(!l){l=!0,c={text:"Running capture snapshot…",kind:"info"},d(w,r);try{const Q=await Jt({web:(v==null?void 0:v.mode)==="web"}),P=AbortSignal.timeout(300*1e3),K=AbortSignal.any([a,P]);for(;!K.aborted&&(await new Promise(B=>window.setTimeout(B,400)),!(K.aborted||!s.isConnected));){const{job:j}=await oe.getJob(Q.job_id,K);if(j.status==="succeeded"){c=null;return}if(j.status==="failed")throw new Error(j.error||"Capture failed")}if(P.aborted)throw new Error("Timed out waiting for capture.")}catch(Q){c={text:Q instanceof Error?Q.message:String(Q),kind:"danger"}}finally{l=!1,await R()}}});k.disabled=l,k.className="btn btn-sm",H.append(k)}const A=(r.counts.added||0)+(r.counts.modified||0)+(r.counts.within_tolerance||0);if(A>0){const k=xe(u?"Approving…":`Approve all (${A})`,async()=>{if(!u){u=!0,d(w,r);try{await yt({all:!0,variant:x||void 0,head:r.revision,branch:r.branch,project:(h==null?void 0:h.id)??r.project}),c=null}catch(Q){c={text:Q instanceof Error?Q.message:String(Q),kind:"danger"}}finally{u=!1,await R()}}});k.disabled=u,k.className="btn btn-sm btn-primary",H.append(k)}if(H.childElementCount&&L.append(H),s.append(L),c&&s.append(n("p",c.text,`notice-box ${c.kind==="danger"?"danger":""}`)),!r.revision||r.total===0){s.append(bn(v));return}const _=n("p","","status-summary-line");_.setAttribute("role","status");const U=r.branch||"detached",X=r.baseline||"initial";if(_.append(document.createTextNode(`On ${U} (${tt(r.revision)}) · compared against ${X} · ${r.checked} checked`)),r.counts.missing>0){const k=new URLSearchParams;h!=null&&h.id&&k.set("project",h.id),r.revision&&k.set("rev",r.revision),_.append(" · ",D(`${r.counts.missing} subject${r.counts.missing===1?"":"s"} without evidence`,ee(k,{mode:"history",view:"list",status:"uncovered"})))}s.append(_);const q=n("div","","status-strip");q.setAttribute("role","tablist");const p=n("button",`All (${r.total})`,"status-chip status-chip-all");p.type="button",p.setAttribute("aria-pressed",String(i==="all")),p.onclick=()=>{i=i==="all"?"actionable":"all",d(w,r)},q.append(p);for(const k of ct){const Q=r.counts[k.key]||0,P=n("button",`${k.label} (${Q})`,`status-chip status-chip-${k.key}`);P.type="button",P.dataset.bucket=k.key,P.setAttribute("aria-pressed",String(i===k.key)),P.onclick=()=>{i=i===k.key?"actionable":k.key,d(w,r)},q.append(P)}s.append(q);const N=k=>!o||k.kind===o,F=i==="all"?ct.map(k=>k.key):i==="actionable"?r.clean?["within_tolerance","unchanged"]:["modified","added","removed","missing","attention","within_tolerance"]:[i];if(r.clean&&i==="actionable"){const k=n("div","","status-clean-banner");k.append(n("strong","Visual workspace clean"),n("span",` · All ${r.counts.unchanged} tracked visual${r.counts.unchanged===1?"":"s"} match the baseline.`)),s.append(k)}let E=0;for(const k of F){const Q=(r.groups[k]||[]).filter(N);if(!Q.length)continue;const P=ct.find(I=>I.key===k),K=n("section","",`status-group status-group-${k}`),j=n("h2","","status-group-heading");j.append(n("span",P.symbol,`status-symbol status-symbol-${k}`),document.createTextNode(` ${P.label} `),n("span",String(Q.length),"badge badge-neutral")),K.append(j);const B=n("ul","","status-grid history-items");for(const I of Q){E+=1;const J=n("li","",`status-card status-card-${I.status}`),Y=D("",I.compare_url);Y.className="status-card-media",I.base&&I.head?Y.append(Ge(I.base,I.label,"Before"),Ge(I.head,I.label,"After")):I.head?Y.append(Ge(I.head,I.label,"Captured")):I.base?Y.append(Ge(I.base,I.label,"Removed")):Y.append(Ge(null,I.label,"After"));const ne=n("div","","status-card-body"),ae=n("div","","status-card-title"),me=D(I.label,I.compare_url);me.className="status-card-name",ae.append(me,n("span",I.kind,"kind-tag")),ne.append(ae);const ue=n("div",I.key,"status-card-key");ne.append(ue);const ve=gn(I);ve&&ne.append(n("div",ve,"status-card-metrics"));const we=n("div","","status-card-actions"),te=D("Inspect diff",I.compare_url);if(te.className="btn btn-sm",we.append(te),["added","modified","within_tolerance"].includes(I.status)&&I.head){const fe=xe("Approve",async()=>{fe.disabled=!0,fe.textContent="Approving…";try{await yt({subjects:[I.subject],variant:I.variant_key||x||void 0,head:r.revision,branch:r.branch,project:(h==null?void 0:h.id)??r.project}),await R()}catch(he){c={text:he instanceof Error?he.message:String(he),kind:"danger"},await R()}});fe.className="btn btn-sm btn-primary",we.append(fe)}ne.append(we),J.append(Y,ne),B.append(J)}K.append(B),s.append(K)}E===0&&s.append(n("p","No visuals match the selected filters.","status-empty-filter"))}const $=Dt(()=>void R());a.addEventListener("abort",$,{once:!0}),await R()}async function kt(t,e,a){const s=n("section","","container history-view"),i=n("nav","","map-modes");i.setAttribute("aria-label","Visual map views");const o=D("Recorded routes","#/map?mode=routes"),f=D("Visual history","#/map?mode=history"),y=D("Visual diff",ee(new URLSearchParams,{mode:"diff",project:e.get("project"),rev:e.get("rev"),variant:e.get("variant")}));i.append(o,D("Playable replay","#/replay"),f,y,D("Review","#/review"),D("Activity","#/activity")),s.append(n("h1",e.get("mode")==="diff"?"Overview":"Visual map"),i),t.replaceChildren(s);const b=e.get("mode");if(b==="diff")return o.removeAttribute("aria-current"),y.setAttribute("aria-current","page"),yn(s,e,a);const x=()=>(o.removeAttribute("aria-current"),f.setAttribute("aria-current","page"),un(s,e));if(b!=="routes"&&e.size)return x();o.setAttribute("aria-current","page");const l=n("section","","recorded-routes");s.append(l);const u=async()=>{const c=n("p","Loading recorded routes…");c.setAttribute("role","status"),l.replaceChildren(c);try{const m=await ft();if(!s.isConnected)return;const v=mn(m);if(l.replaceChildren(v),m.build){const C=n("p","","recorded-build");C.innerHTML="Recorded build "+ye(m.build),l.prepend(C)}}catch(m){if(!s.isConnected)return;m instanceof jt&&m.status===404?b==="routes"?c.textContent=m.message:(l.remove(),await x()):(c.className="notice-box danger",c.textContent=`Could not load recorded routes. ${m instanceof Error?m.message:m}`,l.append(xe("Retry",u)))}};await u()}const Ct=document.getElementById("app");async function wn(){let t=null;try{t=(await rt()).project}catch(i){console.warn("Could not load session project info:",i)}Ct.innerHTML=`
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
                <span>${W(t.project_id)}</span>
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
  `,zt(Ct),vn(document.getElementById("sync-pill")),Dt(()=>pn());const e=document.getElementById("copy-link-btn");e.onclick=async()=>{try{await navigator.clipboard.writeText(window.location.href)}catch{e.textContent="Copy failed";return}e.textContent="Copied!",setTimeout(()=>{e.innerHTML=`
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
        Copy Link
      `},2e3)};let a=new AbortController;function s(){a.abort(),a=new AbortController;const{signal:i}=a,o=document.createElement("div");document.getElementById("main-content").replaceChildren(o);const f=window.location.hash||(location.pathname==="/"?"#/map?mode=diff":"#"+location.pathname+location.search),[y,b]=f.slice(1).split("?"),x=new URLSearchParams(b||""),l=y.split("/")[1],u=l==="status"?"overview":l==="map"?x.get("mode")==="diff"?"overview":x.get("mode")==="routes"||!x.size?"explore":"history":{review:"overview",activity:"overview",replay:"explore"}[l]||l;if(document.querySelectorAll(".nav-link").forEach(c=>{const m=c.id==="nav-"+u;c.classList.toggle("active",m),m?c.setAttribute("aria-current","page"):c.removeAttribute("aria-current")}),y==="/status"){const c=new URLSearchParams(x);c.set("mode","diff"),kt(o,c,i)}else if(y==="/review")rn(o,x);else if(y==="/map")kt(o,x,i);else if(y==="/replay")qt(o,x);else if(y.startsWith("/captures/"))try{const c=decodeURIComponent(y.slice(10));Yt(o,c,x,i)}catch{o.textContent="Invalid capture address."}else y==="/compare"?Qt(o,x):y==="/activity"?Zt(o):Wt(o,i)}window.addEventListener("hashchange",s),s()}wn();
