import { button, element } from "./historyUi";

export function mediaViewport(root: HTMLElement, images: HTMLImageElement[]) {
  if (!images.length) return;
  const toolbar = element("div", "", "media-viewport-tools");
  const panes = images.map(image => {
    const pane = element("div", "", "media-viewport-scroll");
    image.before(pane);
    pane.append(image);
    pane.tabIndex = 0;
    pane.setAttribute("aria-label", image.alt || "Comparison image");
    return pane;
  });

  const mode = (native: boolean) => {
    root.classList.toggle("media-native", native);
    fit.setAttribute("aria-pressed", String(!native));
    pixels.setAttribute("aria-pressed", String(native));
    for (const pane of panes) pane.scrollTo(0, 0);
  };
  const fit = button("Fit", () => mode(false));
  const pixels = button("1:1", () => mode(true));
  pixels.title = "Show one source pixel per CSS pixel";
  toolbar.append(fit, pixels);
  root.before(toolbar);
  mode(false);

  for (const pane of panes) {
    pane.onscroll = () => {
      for (const other of panes) {
        if (other === pane) continue;
        const left = Math.min(pane.scrollLeft, other.scrollWidth - other.clientWidth);
        const top = Math.min(pane.scrollTop, other.scrollHeight - other.clientHeight);
        if (other.scrollLeft !== left || other.scrollTop !== top) other.scrollTo(left, top);
      }
    };
  }
}
