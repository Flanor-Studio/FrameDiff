export const html = (value: unknown) => String(value).replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

export function shortId(value: string, length = 8) {
  return value.replace(/[a-f0-9]{64}(?![a-f0-9])/gi, hash => hash.slice(0, length));
}

export function copyControl(value: string, label: string, icon = false) {
  return `<button type="button" class="btn btn-sm copy-control ${icon ? "copy-icon" : ""}"
    data-copy="${html(value)}" title="${html(label)}" aria-label="${html(label)}">${icon ? "⧉" : html(label)}</button>`;
}

export function identifier(value: string, href?: string, length = 8) {
  const tag = href ? "a" : "code";
  return `<span class="identifier" dir="ltr"><${tag} title="${html(value)}"${href ? ` href="${html(href)}"` : ""}>${html(shortId(value, length))}</${tag}>${copyControl(value, `Copy ${shortId(value, length)}`, true)}</span>`;
}

export function jsonDetails(label: string, value: unknown) {
  const json = JSON.stringify(value ?? null, null, 2);
  return `<details class="json-details"><summary dir="auto">${html(label)}</summary>
    ${copyControl(json, "Copy JSON")}<pre class="code-block" dir="ltr">${html(json)}</pre></details>`;
}

export function installCopyControls(root: HTMLElement) {
  const status = document.createElement("span");
  status.className = "copy-status";
  status.setAttribute("role", "status");
  root.append(status);
  root.addEventListener("click", async event => {
    const control = (event.target as Element).closest<HTMLButtonElement>("button[data-copy]");
    if (!control) return;
    const label = control.textContent;
    control.disabled = true;
    try {
      await navigator.clipboard.writeText(control.dataset.copy!);
      status.textContent = "Copied to clipboard";
      control.textContent = control.classList.contains("copy-icon") ? "✓" : "Copied";
    } catch {
      status.textContent = "Clipboard unavailable";
      control.textContent = control.classList.contains("copy-icon") ? "!" : "Copy failed";
    } finally {
      window.setTimeout(() => {
        control.textContent = label;
        control.disabled = false;
        status.textContent = "";
      }, 1400);
    }
  });
}

export const reviewLabels = {
  unreviewed: "Unreviewed", accepted: "Accepted", needs_work: "Rejected", inconclusive: "Inconclusive",
};

export function reviewBadge(decision: keyof typeof reviewLabels) {
  const style = decision === "accepted" ? "success" : decision === "needs_work" ? "danger" : "neutral";
  return `<span class="badge badge-${style}">${reviewLabels[decision]}</span>`;
}
