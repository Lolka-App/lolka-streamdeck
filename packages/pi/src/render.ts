import type { PiItem, PiReply } from "@lolka-streamdeck/core/pi-protocol";
import { piTexts } from "@lolka-streamdeck/core/strings";
import { commonTexts, coerce, listRequest, selectionSettings, toControl, type Field, type Page } from "./pages";
import type { PiClient } from "./pi-client";

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function row(label: string | null): { root: HTMLElement; control: HTMLElement } {
  const root = el("div", "row");
  root.append(el("div", "label", label ?? ""));
  const control = el("div", "control");
  root.append(control);
  return { root, control };
}

interface RemoteView {
  field: Extract<Field, { kind: "remote" }>;
  select: HTMLSelectElement;
  note: HTMLElement;
  items: PiItem[];
}

export function renderPage(root: HTMLElement, client: PiClient, page: Page, devPort: number | null): void {
  root.textContent = "";
  const status = el("div", "status");
  const statusText = el("span", "statusText");
  const statusButton = el("button", "statusButton");
  statusButton.type = "button";
  statusButton.hidden = true;
  status.append(statusText, statusButton);
  root.append(status);

  const remotes: RemoteView[] = [];

  const loadRemote = (view: RemoteView): void => {
    view.note.textContent = piTexts.loading;
    client.sendToPlugin(listRequest(view.field, client.settings));
  };

  const fillRemote = (view: RemoteView, reply: Extract<PiReply, { t: "list" }>): void => {
    view.items = reply.items;
    view.select.textContent = "";
    view.note.textContent = reply.error ?? (reply.items.length === 0 ? view.field.emptyText : "");
    const current = client.settings[view.field.idSetting];
    const placeholder = el("option", undefined, piTexts.pickPlaceholder);
    placeholder.value = "";
    view.select.append(placeholder);
    const groups = new Map<string, HTMLElement>();
    for (const item of reply.items) {
      const option = el("option", undefined, item.name);
      option.value = item.id;
      let parent: HTMLElement = view.select;
      if (item.group !== undefined) {
        let group = groups.get(item.group);
        if (!group) {
          const created = document.createElement("optgroup");
          created.label = item.group;
          view.select.append(created);
          groups.set(item.group, created);
          group = created;
        }
        parent = group;
      }
      parent.append(option);
    }
    if (typeof current === "string" && current !== "" && !reply.items.some((i) => i.id === current)) {
      const cached = view.field.nameSetting === undefined ? undefined : client.settings[view.field.nameSetting];
      const option = el("option", undefined, typeof cached === "string" && cached !== "" ? cached : current);
      option.value = current;
      view.select.append(option);
    }
    view.select.value = typeof current === "string" ? current : "";
  };

  for (const field of page.fields) {
    if (field.kind === "hint") {
      root.append(el("div", "hint", field.text));
    } else if (field.kind === "dev") {
      const r = row(field.label);
      r.control.append(el("span", "devValue", devPort === null ? "" : String(devPort)));
      root.append(r.root);
    } else if (field.kind === "checkbox") {
      const r = row(null);
      const label = el("label", "check");
      const input = el("input");
      input.type = "checkbox";
      input.checked = client.settings[field.setting] === true;
      input.onchange = () => client.save({ [field.setting]: input.checked });
      label.append(input, el("span", undefined, field.label));
      r.control.append(label);
      root.append(r.root);
    } else if (field.kind === "number") {
      const r = row(field.label);
      const input = el("input");
      input.type = "number";
      input.min = String(field.min);
      input.max = String(field.max);
      const stored = client.settings[field.setting];
      input.value = String(typeof stored === "number" ? stored : field.fallback);
      input.onchange = () => {
        const value = Math.min(field.max, Math.max(field.min, Math.round(Number(input.value) || 0)));
        input.value = String(value);
        client.save({ [field.setting]: value });
      };
      r.control.append(input);
      root.append(r.root);
    } else if (field.kind === "choice") {
      const r = row(field.label);
      const select = el("select");
      for (const o of field.options) {
        const option = el("option", undefined, o.label);
        option.value = o.value;
        select.append(option);
      }
      select.value = toControl(field.valueType, client.settings[field.setting], field.fallback);
      select.onchange = () => {
        client.save({ [field.setting]: coerce(field.valueType, select.value) });
        for (const view of remotes) if (view.field.dependsOn?.includes(field.setting)) loadRemote(view);
      };
      r.control.append(select);
      root.append(r.root);
    } else {
      const r = row(field.label);
      const select = el("select");
      const note = el("div", "note");
      const view: RemoteView = { field, select, note, items: [] };
      select.onchange = () => {
        const item = view.items.find((i) => i.id === select.value);
        client.replaceSettings(selectionSettings(field, item, client.settings));
        for (const other of remotes) if (other.field.dependsOn?.includes(field.idSetting)) loadRemote(other);
      };
      r.control.append(select);
      if (field.refresh) {
        const refresh = el("button", "refresh", commonTexts.refresh);
        refresh.type = "button";
        refresh.onclick = () => {
          loadRemote(view);
          for (const other of remotes) if (other !== view && other.field.dependsOn?.includes(field.idSetting)) loadRemote(other);
        };
        r.control.append(refresh);
      }
      r.control.append(note);
      remotes.push(view);
      root.append(r.root);
    }
  }

  statusButton.onclick = () => {
    if (statusButton.dataset.action === "launch") client.sendToPlugin({ t: "launch" });
    else client.sendToPlugin({ t: "retryAuth" });
  };

  client.onPluginMessage((message: unknown) => {
    const reply = message as PiReply;
    if (reply.t === "status") {
      statusText.textContent = reply.text;
      status.dataset.state = reply.state;
      const action = reply.state === "disconnected" ? "launch" : reply.state === "denied" ? "retry" : null;
      statusButton.hidden = action === null;
      statusButton.dataset.action = action ?? "";
      statusButton.textContent = action === "launch" ? commonTexts.launch : commonTexts.retry;
      if (reply.state === "connected") for (const view of remotes) loadRemote(view);
    } else if (reply.t === "list") {
      for (const view of remotes) if (view.field.list === reply.list) fillRemote(view, reply);
    }
  });

  client.sendToPlugin({ t: "status" });
  for (const view of remotes) loadRemote(view);
}
