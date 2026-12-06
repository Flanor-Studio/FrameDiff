import { html, identifier, jsonDetails, shortId } from "../ui";
import { api, OperationRecord } from "../api";

export function renderActivityView(container: HTMLElement) {
  let operations: OperationRecord[] = [];
  let expandedOpId: string | null = null;
  let filterCaller: string = "";
  let filterStatus: string = "";

  container.innerHTML = `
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
  `;

  const refreshBtn = container.querySelector("#refresh-ops-btn") as HTMLButtonElement;
  const callerFilter = container.querySelector("#caller-filter") as HTMLSelectElement;
  const statusFilter = container.querySelector("#status-filter") as HTMLSelectElement;
  const contentDiv = container.querySelector("#ops-content") as HTMLElement;

  async function loadOperations() {
    try {
      const res = await api.listOperations({ limit: 100 });
      operations = res.operations || [];
      render();
    } catch (err: any) {
      contentDiv.innerHTML = `<div class="notice-box danger">Failed loading operations: ${html(err.message)}</div>`;
    }
  }

  function render() {
    const filtered = operations.filter((op) => {
      if (filterCaller && op.caller !== filterCaller) return false;
      if (filterStatus && op.status !== filterStatus) return false;
      return true;
    });

    if (filtered.length === 0) {
      contentDiv.innerHTML = `
        <div class="card" style="text-align: center; padding: 40px 20px; color: var(--text-muted);">
          No operations recorded matching filters.
        </div>
      `;
      return;
    }

    const rowsHtml = filtered
      .map((op) => {
        const isExpanded = expandedOpId === op.id;
        let statusBadge = `<span class="badge badge-neutral">${op.status}</span>`;
        if (op.status === "succeeded") statusBadge = `<span class="badge badge-success">SUCCEEDED</span>`;
        else if (op.status === "failed") statusBadge = `<span class="badge badge-danger">FAILED</span>`;
        else if (op.status === "running") statusBadge = `<span class="badge badge-warning">RUNNING</span>`;
        else if (op.status === "interrupted") statusBadge = `<span class="badge badge-danger">INTERRUPTED</span>`;

        const callerBadge =
          op.caller === "cli"
            ? '<span class="badge badge-neutral" style="font-weight: 600;">CLI</span>'
            : '<span class="badge badge-info" style="font-weight: 600;">UI</span>';

        const durStr = op.duration_ms !== null && op.duration_ms !== undefined ? `${op.duration_ms}ms` : "-";

        return `
          <tr data-op-row-id="${html(op.id)}">
            <td>${identifier(op.id)}</td>
            <td dir="auto">
              <button type="button" class="btn btn-sm" data-expand-op aria-expanded="${isExpanded}">${html(op.name)}</button>
              <span class="activity-summary" dir="auto" title="${html(parameterSummary(op))}">${html(parameterSummary(op))}</span>
            </td>
            <td>${callerBadge}</td>
            <td>
              ${
                op.capture_id
                  ? identifier(op.capture_id, "#/captures/" + encodeURIComponent(op.capture_id))
                  : '<span style="color: var(--text-muted);">-</span>'
              }
            </td>
            <td>${statusBadge}</td>
            <td style="font-size: 11px; color: var(--text-muted);">${html(op.stage || "-")}</td>
            <td style="font-family: var(--font-mono); font-size: 11px;">${durStr}</td>
            <td style="font-size: 11px; color: var(--text-muted); white-space: nowrap;">
              ${new Date(op.started_at).toLocaleTimeString()}
            </td>
          </tr>
          ${
            isExpanded
              ? `
            <tr style="background-color: var(--bg-surface-alt);">
              <td colspan="8" style="padding: 14px;">
                <div style="display: flex; flex-direction: column; gap: 8px;">
                  <div class="activity-payloads">
                    ${jsonDetails("Input parameters", op.inputs)}
                    ${jsonDetails("Output results", op.outputs)}
                  </div>
                  ${
                    op.error
                      ? `
                    <div class="notice-box danger" style="margin-bottom: 0;">
                      <strong>Error:</strong> ${html(op.error)}
                    </div>
                  `
                      : ""
                  }
                  ${
                    op.artifact_ids && op.artifact_ids.length > 0
                      ? `
                    <div style="font-size: 12px;">
                      <strong>Generated Artifacts:</strong>
                      <div class="activity-artifacts">${op.artifact_ids.map(id => identifier(id, api.getMediaUrl(id))).join("")}</div>
                    </div>
                  `
                      : ""
                  }
                </div>
              </td>
            </tr>
          `
              : ""
          }
        `;
      })
      .join("");

    contentDiv.innerHTML = `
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
            ${rowsHtml}
          </tbody>
        </table>
      </div>
    `;

    contentDiv.querySelectorAll<HTMLElement>("[data-op-row-id]").forEach(row => {
      row.addEventListener("click", event => {
        const interactive = (event.target as HTMLElement).closest("button, a");
        if (interactive && !interactive.hasAttribute("data-expand-op")) return;
        const id = row.dataset.opRowId!;
        expandedOpId = expandedOpId === id ? null : id;
        render();
        if (interactive) {
          [...contentDiv.querySelectorAll<HTMLElement>("[data-op-row-id]")]
            .find(next => next.dataset.opRowId === id)?.querySelector<HTMLButtonElement>("[data-expand-op]")?.focus();
        }
      });
    });
  }

  refreshBtn.onclick = () => loadOperations();
  callerFilter.onchange = () => {
    filterCaller = callerFilter.value;
    render();
  };
  statusFilter.onchange = () => {
    filterStatus = statusFilter.value;
    render();
  };

  loadOperations();
}


function parameterSummary(op: OperationRecord) {
  const input = op.inputs;
  if (op.name === "compare_captures") {
    const before = input.before_ms ?? input.at_ms ?? 0;
    const after = input.after_ms ?? input.at_ms ?? before;
    const occurrence = input.event_occurrence ?? 0;
    const alignment = input.event_name
      ? `${input.event_name} · occurrence ${input.before_occurrence ?? occurrence} vs ${input.after_occurrence ?? occurrence}`
      : input.sim_tick != null ? `Tick ${input.sim_tick}` : `${before}ms vs ${after}ms`;
    const outputs = [input.generate_clip && "clip", input.generate_diff && "diff"].filter(Boolean).join(" + ");
    return [alignment, outputs].filter(Boolean).join(" · ");
  }
  if (input.at_ms != null) return `${input.at_ms}ms`;
  if (input.from_ms != null && input.to_ms != null) return `${input.from_ms}–${input.to_ms}ms`;
  return Object.entries(input)
    .filter(([key, value]) => key !== "capture_id" && (typeof value === "string" || typeof value === "number"))
    .slice(0, 2)
    .map(([key, value]) => `${key.replaceAll("_", " ")} ${typeof value === "string" ? shortId(value) : value}`).join(" · ");
}
