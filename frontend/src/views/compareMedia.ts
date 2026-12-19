import { mediaViewport } from "./mediaViewport";
import { api, Artifact } from "../api";

export function comparisonMedia(
  root: HTMLElement, before: string, after: string, still?: Artifact, diff?: Artifact, clip?: Artifact,
) {
  const url = api.getMediaUrl;
  const modes = [
    { key: "swipe", label: "Swipe", enabled: Boolean(before && after) },
    { key: "still", label: "Side-by-Side", enabled: Boolean(still) },
    { key: "diff", label: "Pixel Diff", enabled: Boolean(diff) },
    { key: "video", label: "Synced Video", enabled: Boolean(clip) },
  ];
  const first = modes.find(mode => mode.enabled)?.key;
  root.innerHTML = `
    <div class="tabs-header compare-tabs" role="tablist" aria-label="Comparison mode">
      ${modes.map(({ key, label, enabled }) => `<button type="button" class="tab-btn" role="tab"
        id="cmp-tab-${key}" aria-controls="cmp-panel-${key}" aria-selected="false" tabindex="-1"
        data-mode="${key}" ${enabled ? "" : "disabled"}>${label}</button>`).join("")}
    </div>
    ${!first ? '<p class="notice-box">No comparison media available.</p>' : ""}
    <section id="cmp-panel-swipe" role="tabpanel" aria-labelledby="cmp-tab-swipe" hidden>
      <div class="compare-stage">
        <div class="swipe-images">
          ${before && after ? `<img src="${url(before)}" alt="Baseline frame">
          <img src="${url(after)}" alt="Target frame" class="swipe-after">
          <div class="swipe-line" aria-hidden="true"></div>
          <input class="swipe-handle" aria-label="Baseline and target split" type="range" min="0" max="100" value="50">` : ""}
        </div>
      </div>
      <div class="compare-controls"><span>Before</span>
        <label>Target opacity <input id="target-opacity" type="range" min="0" max="100" value="100"></label>
        <span>After</span></div>
    </section>
    <section id="cmp-panel-still" role="tabpanel" aria-labelledby="cmp-tab-still" hidden>
      <div class="compare-stage">${still ? `<img src="${url(still.id)}" alt="Aligned baseline and target frames side by side">` : ""}</div>
      ${still ? `<div class="compare-controls"><a href="${url(still.id)}" target="_blank" rel="noopener">Full size</a></div>` : ""}
    </section>
    <section id="cmp-panel-diff" role="tabpanel" aria-labelledby="cmp-tab-diff" hidden>
      <div class="compare-stage">
        <canvas role="img" aria-label="Pixel differences over the baseline frame"></canvas>
      </div>
      <div class="compare-controls">
        <output aria-live="polite"></output>
        <label>Threshold <input id="cmp-threshold" type="range" min="0" max="255" value="0"> <span>0</span></label>
        <label>Opacity <input id="cmp-opacity" type="range" min="0" max="100" value="100"></label>
        ${diff ? `<a href="${url(diff.id)}" target="_blank" rel="noopener">Raw diff</a>` : ""}
      </div>
    </section>
    <section id="cmp-panel-video" role="tabpanel" aria-labelledby="cmp-tab-video" hidden>
      <div class="compare-stage">${clip ? `<video controls playsinline preload="none" src="${url(clip.id)}"></video>`
        : "No synchronized clip available"}</div>
    </section>
  `;

  const stillStage = root.querySelector<HTMLElement>("#cmp-panel-still .compare-stage");
  if (stillStage) mediaViewport(stillStage, [...stillStage.querySelectorAll("img")]);
  const tabs = [...root.querySelectorAll<HTMLButtonElement>("[data-mode]")].filter(tab => !tab.disabled);
  let initDiff = false;
  function activate(key: string) {
    for (const tab of tabs) {
      const selected = tab.dataset.mode === key;
      tab.classList.toggle("active", selected);
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      root.querySelector<HTMLElement>("#cmp-panel-" + tab.dataset.mode)!.hidden = !selected;
    }
    if (key !== "video") root.querySelector("video")?.pause();
    if (key === "diff" && diff && !initDiff) {
      initDiff = true;
      void pixelDiff(root, url(diff.id), before ? url(before) : "");
    }
  }

  for (const [index, tab] of tabs.entries()) {
    tab.onclick = () => activate(tab.dataset.mode!);
    tab.onkeydown = event => {
      const next = { ArrowLeft: (index + tabs.length - 1) % tabs.length,
        ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      activate(tabs[next].dataset.mode!);
      tabs[next].focus();
    };
  }
  if (first) activate(first);

  const split = root.querySelector<HTMLInputElement>(".swipe-handle");
  const opacity = root.querySelector<HTMLInputElement>("#target-opacity")!;
  opacity.oninput = () => {
    if (!split) return;
    split.value = "0";
    split.parentElement!.style.setProperty("--split", "0%");
    root.querySelector<HTMLElement>(".swipe-after")!.style.opacity = String(opacity.valueAsNumber / 100);
  };
  split?.addEventListener("input", () => split.parentElement!.style.setProperty("--split", split.value + "%"));
}

async function pixelDiff(root: HTMLElement, diffUrl: string, baselineUrl: string) {
  const canvas = root.querySelector("canvas")!;
  const output = root.querySelector("output")!;
  const threshold = root.querySelector<HTMLInputElement>("#cmp-threshold")!;
  const opacity = root.querySelector<HTMLInputElement>("#cmp-opacity")!;
  const load = async (src: string) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    return image;
  };
  output.textContent = "Loading pixel differences…";
  try {
    const [diff, baseline] = await Promise.all([load(diffUrl), baselineUrl ? load(baselineUrl) : null]);
    canvas.width = diff.naturalWidth;
    canvas.height = diff.naturalHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(diff, 0, 0);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const levels = new Uint8Array(canvas.width * canvas.height);
    for (let i = 0; i < levels.length; i++) {
      levels[i] = Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    }
    const mask = document.createElement("canvas");
    mask.width = canvas.width;
    mask.height = canvas.height;
    const maskCtx = mask.getContext("2d")!;
    const pixels = maskCtx.createImageData(canvas.width, canvas.height);
    function redrawMask() {
      let changed = 0;
      for (let i = 0; i < levels.length; i++) {
        const visible = levels[i] > threshold.valueAsNumber;
        pixels.data[i * 4] = 255;
        pixels.data[i * 4 + 1] = 64;
        pixels.data[i * 4 + 3] = visible ? 255 : 0;
        if (visible) changed++;
      }
      maskCtx.putImageData(pixels, 0, 0);
      threshold.nextElementSibling!.textContent = threshold.value;
      output.textContent = `${(changed / levels.length * 100).toFixed(2)}% pixels changed · ${changed.toLocaleString()} / ${levels.length.toLocaleString()}`;
      redraw();
    }
    function redraw() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (baseline) ctx.drawImage(baseline, 0, 0);
      ctx.globalAlpha = opacity.valueAsNumber / 100;
      ctx.drawImage(mask, 0, 0);
      ctx.globalAlpha = 1;
    }
    threshold.oninput = redrawMask;
    opacity.oninput = redraw;
    redrawMask();
  } catch {
    output.textContent = "Pixel metrics unavailable. Open the raw diff to inspect the artifact.";
  }
}
