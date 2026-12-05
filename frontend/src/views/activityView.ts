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
      contentDiv.innerHTML = `<div class="notice-box danger">Failed loading operations: ${err.message}</div>`;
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
          <tr style="cursor: pointer;" data-op-row-id="${op.id}">
            <td style="font-family: var(--font-mono); font-size: 11px; color: var(--primary); font-weight: 600;">
              ${op.id}
            </td>
            <td>
              <span style="font-weight: 600; font-size: 12px;">${op.name}</span>
            </td>
            <td>${callerBadge}</td>
            <td>
              ${
                op.capture_id
                  ? `<a href="#/captures/${encodeURIComponent(op.capture_id)}" style="font-family: var(--font-mono); font-size: 11px; color: var(--primary);">
                      ${op.capture_id}
                    </a>`
                  : '<span style="color: var(--text-muted);">-</span>'
              }
            </td>
            <td>${statusBadge}</td>
            <td style="font-size: 11px; color: var(--text-muted);">${op.stage || "-"}</td>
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
                  <div style="display: flex; gap: 16px; flex-wrap: wrap;">
                    <div style="flex: 1 1 300px;">
                      <div style="font-weight: 600; font-size: 11px; margin-bottom: 4px; color: var(--text-muted);">INPUT PARAMETERS:</div>
                      <pre class="code-block">${JSON.stringify(op.inputs, null, 2)}</pre>
                    </div>
                    <div style="flex: 1 1 300px;">
                      <div style="font-weight: 600; font-size: 11px; margin-bottom: 4px; color: var(--text-muted);">OUTPUT RESULTS:</div>
                      <pre class="code-block">${JSON.stringify(op.outputs, null, 2)}</pre>
                    </div>
                  </div>
                  ${
                    op.error
                      ? `
                    <div class="notice-box danger" style="margin-bottom: 0;">
                      <strong>Error:</strong> ${op.error}
                    </div>
                  `
                      : ""
                  }
                  ${
                    op.artifact_ids && op.artifact_ids.length > 0
                      ? `
                    <div style="font-size: 12px;">
                      <strong>Generated Artifacts:</strong>
                      ${op.artifact_ids
                        .map(
                          (aid) =>
                            `<a href="${api.getMediaUrl(aid)}" target="_blank" class="code-pill" style="margin-right: 6px; text-decoration: none; color: var(--primary);">${aid}</a>`
                        )
                        .join("")}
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

    // Row expansion click
    contentDiv.querySelectorAll("[data-op-row-id]").forEach((row) => {
      row.addEventListener("click", () => {
        const opId = (row as HTMLElement).dataset.opRowId;
        expandedOpId = expandedOpId === opId ? null : (opId || null);
        render();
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
