import { anchor, element, mediaUrl, read, write } from "./historyUi";
import type { Observation } from "./historyUi";

interface Note {
  id: string; action: "note" | "reply" | "resolve"; thread: string | null; author: string;
  text: string; created_at: string; region: number[] | null; frame: number | null;
}

export function reviewNotes(parent: HTMLElement, project: string, observation: Observation, side: string) {
  const panel = element("details", "", "review-notes");
  panel.append(element("summary", side + " notes"));
  parent.append(panel);
  const body = element("div");
  panel.append(body);
  const query = new URLSearchParams({project, observation:observation.id});

  async function load() {
    try {
      const all = await read<Note[]>("annotations?" + query);
      if (!panel.isConnected) return;
      body.replaceChildren();
      for (const note of all.filter(n => n.action === "note")) {
        const thread = element("section", "", "review-thread");
        thread.append(element("strong", note.author), element("p", note.text));
        if (note.region) thread.append(element("code", "Native region " + note.region.join(", ")));
        if (note.frame !== null) thread.append(anchor(`Frame ${note.frame}`, mediaUrl(project, observation, note.frame)));
        const replies = all.filter(n => n.thread === note.id);
        for (const reply of replies) {
          thread.append(element("p", reply.action === "resolve" ? "Resolved by " + reply.author : `${reply.author} · ${reply.text}`));
        }
        if (!replies.some(n => n.action === "resolve")) thread.append(noteForm(note.id));
        body.append(thread);
      }
      body.append(noteForm(null));
    } catch (error) { body.replaceChildren(element("p", String(error), "notice-box danger")); }
  }

  function noteForm(thread: string | null) {
    const form = element("form", "", "review-note-form");
    const author = element("input");
    author.required = true;
    author.placeholder = "Author";
    author.maxLength = 120;
    author.setAttribute("aria-label", "Note author");
    const content = element("textarea");
    content.placeholder = thread ? "Reply" : "Note";
    content.maxLength = 8000;
    content.setAttribute("aria-label", content.placeholder);
    const detail = element("details");
    detail.append(element("summary", "Anchor to a frame or region"));
    const fields = ["Frame ordinal", "X", "Y", "Width", "Height"].map(name => {
      const field = element("input");
      field.type = "number";
      field.min = ["Width", "Height"].includes(name) ? "1" : "0";
      const label = element("label", name);
      label.append(field);
      detail.append(label);
      return field;
    });
    const submit = element("button", thread ? "Reply" : "Save note", "btn btn-sm");
    submit.value = thread ? "reply" : "note";
    const result = element("output");
    form.append(author, content);
    if (!thread) form.append(detail);
    form.append(submit);
    if (thread) {
      const resolve = element("button", "Resolve thread", "btn btn-sm");
      resolve.value = "resolve";
      form.append(resolve);
    }
    form.append(result);
    let requestId = crypto.randomUUID();
    let lastPayload = "";
    form.onsubmit = async event => {
      event.preventDefault();
      const action = (event.submitter as HTMLButtonElement | null)?.value || submit.value;
      const [frame, ...region] = fields.map(field => field.value);
      if (region.some(Boolean) && !region.every(Boolean)) {
        result.textContent = "Enter all four native region values.";
        return;
      }
      const payload = {observation:observation.id, action, thread, author:author.value.trim(), text:content.value.trim(),
        frame:frame === "" ? null : Number(frame), region:region.every(Boolean) ? region.map(Number) : null};
      const signature = JSON.stringify(payload);
      if (signature !== lastPayload) requestId = crypto.randomUUID();
      lastPayload = signature;
      const buttons = [...form.querySelectorAll("button")];
      buttons.forEach(control => { control.disabled = true; });
      try {
        await write("annotations?" + new URLSearchParams({project, request_id:requestId}), payload);
        await load();
      } catch (error) { result.textContent = String(error); }
      finally { buttons.forEach(control => { control.disabled = false; }); }
    };
    return form;
  }

  panel.ontoggle = () => {
    if (panel.open && !body.childElementCount) void load();
  };
}
