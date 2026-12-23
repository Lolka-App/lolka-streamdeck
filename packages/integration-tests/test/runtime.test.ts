import { afterEach, describe, expect, it } from "vitest";
import { actionRig, waitFor, FakeKey, type ActionRig } from "./actions-helpers";

let rig: ActionRig;
afterEach(() => rig.cleanup());

describe("ActionRuntime", () => {
  it("неизвестное действие не заводится", async () => {
    rig = await actionRig();
    const key = new FakeKey("x");
    expect(rig.runtime.appear("x", "nope", key, { controller: "key", settings: {} })).toBe(false);
    expect(rig.runtime.size).toBe(0);
  });

  it("повторный willAppear с тем же контекстом заменяет контроллер", async () => {
    rig = await actionRig();
    const key = new FakeKey("same");
    rig.runtime.appear("same", "mute", key, { controller: "key", settings: {} });
    rig.runtime.appear("same", "deafen", key, { controller: "key", settings: {} });
    expect(rig.runtime.size).toBe(1);
    expect(rig.runtime.get("same")?.suffix).toBe("deafen");
  });

  it("исчезнувшая кнопка больше не рисуется и не слушает события", async () => {
    rig = await actionRig();
    const key = rig.add("mute");
    rig.runtime.disappear(key.context);
    const before = key.states.length + key.images.length;
    rig.mock.changeVoiceSettingsFromApp({ mute: true });
    await waitFor(() => rig.manager.store.state.voiceSettings?.mute === true);
    expect(key.states.length + key.images.length).toBe(before);
    expect(rig.runtime.size).toBe(0);
  });

  it("смена настроек перерисовывает кнопку", async () => {
    rig = await actionRig();
    const key = rig.add("text-channel", { channelId: "2001", channelName: "тест-1" });
    expect(key.image).toContain("тест-1");
    rig.runtime.settingsChanged(key.context, { channelId: "2001", channelName: "тест-3" });
    await waitFor(() => key.image?.includes("тест-3") === true);
  });

  it("подписки на события канала снимаются, когда кнопка исчезла", async () => {
    rig = await actionRig();
    rig.mock.joinFromApp("3001");
    await waitFor(() => rig.manager.store.state.channel?.id === "3001");
    const key = rig.add("mute");
    await waitFor(() => rig.mock.listConnections().some((c) => c.subscriptions.includes("SPEAKING_START:3001")));
    rig.runtime.disappear(key.context);
    await waitFor(() => !rig.mock.listConnections().some((c) => c.subscriptions.includes("SPEAKING_START:3001")));
  });

  it("лимит картинки: не больше 10 смен в секунду, последняя всегда доходит", async () => {
    rig = await actionRig();
    const key = rig.add("volume", { target: "input" });
    const before = key.images.length;
    for (let v = 10; v <= 150; v += 10) rig.mock.changeVoiceSettingsFromApp({ inputVolume: v });
    await waitFor(() => key.image?.includes("150 %") === true, 2000, "последняя картинка");
    expect(key.images.length - before).toBeLessThanOrEqual(4);
  });
});
