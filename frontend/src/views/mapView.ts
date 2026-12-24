import { identifier } from "../ui";
import { ApiError, getReplay } from "../api";
import { renderHistoryView } from "./historyView";
import { anchor, button, element, url } from "./historyUi";
import { recordedRoutes } from "./recordedRoutes";
import { renderDiffInspector, renderStatusView } from "./statusView";

export async function renderMapView(parent: HTMLElement, params: URLSearchParams, signal: AbortSignal) {
  if (params.get("mode") === "diff" && params.has("inspect")) {
    return renderDiffInspector(parent, params, signal);
  }
  const root = element("section", "", "container history-view");
  const nav = element("nav", "", "map-modes");
  nav.setAttribute("aria-label", "Visual map views");
  const routes = anchor("Recorded routes", "#/map?mode=routes");
  const history = anchor("Visual history", "#/map?mode=history");
  const diff = anchor("Visual diff", url(new URLSearchParams(), {mode:"diff", project:params.get("project"),
    rev:params.get("rev"), variant:params.get("variant")}));
  nav.append(routes, anchor("Playable replay", "#/replay"), history, diff,
    anchor("Review", "#/review"), anchor("Activity", "#/activity"));
  root.append(element("h1", params.get("mode") === "diff" ? "Overview" : "Visual map"), nav);
  parent.replaceChildren(root);

  const mode = params.get("mode");
  if (mode === "diff") {
    routes.removeAttribute("aria-current");
    diff.setAttribute("aria-current", "page");
    return renderStatusView(root, params, signal);
  }
  const showHistory = () => {
    routes.removeAttribute("aria-current");
    history.setAttribute("aria-current", "page");
    return renderHistoryView(root, params);
  };
  if (mode !== "routes" && params.size) return showHistory();

  routes.setAttribute("aria-current", "page");
  const content = element("section", "", "recorded-routes");
  root.append(content);
  const load = async () => {
    const status = element("p", "Loading recorded routes…");
    status.setAttribute("role", "status");
    content.replaceChildren(status);
    try {
      const replay = await getReplay();
      if (!root.isConnected) return;
      const graph = recordedRoutes(replay);
      content.replaceChildren(graph);
      if (replay.build) {
        const build = element("p", "", "recorded-build");
        build.innerHTML = "Recorded build " + identifier(replay.build);
        content.prepend(build);
      }
    } catch (error) {
      if (!root.isConnected) return;
      if (error instanceof ApiError && error.status === 404) {
        if (mode === "routes") status.textContent = error.message;
        else {
          content.remove();
          await showHistory();
        }
      } else {
        status.className = "notice-box danger";
        status.textContent = `Could not load recorded routes. ${error instanceof Error ? error.message : error}`;
        content.append(button("Retry", load));
      }
    }
  };
  await load();
}
