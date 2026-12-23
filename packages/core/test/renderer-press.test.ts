import { describe, expect, it } from "vitest";
import {
  KeyRenderer,
  MIN_IMAGE_INTERVAL_MS,
  Press,
  REVERT_TTL_MS,
  RevertQueue,
  type DialView,
  type HostKey,
  type KeyDisplay,
  type StateIndex,
  type Timers,
} from "../src/index";

class ManualTimers implements Timers {
  time = 1000;
  private nextId = 1;
  private readonly scheduled = new Map<number, { at: number; fn: () => void }>();
  setTimeout(fn: () => void, ms: number): unknown {
    const id = this.nextId++;
    this.scheduled.set(id, { at: this.time + ms, fn });
    return id;
  }
  clearTimeout(handle: unknown): void {
    this.scheduled.delete(handle as number);
  }
  now(): number {
    return this.time;
  }
  advance(ms: number): void {
    const target = this.time + ms;
    for (;;) {
      const due = [...this.scheduled.entries()].filter(([, t]) => t.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      this.scheduled.delete(due[0]);
      this.time = due[1].at;
      due[1].fn();
    }
    this.time = target;
  }
}

class RecordingKey implements HostKey {
  context = "k";
  images: Array<string | null> = [];
  dials: DialView[] = [];
  setState(_state: StateIndex): void {}
  setImage(svg: string | null): void {
    this.images.push(svg);
  }
  setDialView(view: DialView): void {
    this.dials.push(view);
  }
  showAlert(): void {}
  showOk(): void {}
  setSettings(): void {}
}

const display = (background: string): KeyDisplay => ({
  state: 0,
  special: true,
  view: { icon: "mic", background, color: "#ffffff" },
});

describe("KeyRenderer", () => {
  it("отложенная картинка отбрасывается, если кнопка вернулась к уже показанной", () => {
    const timers = new ManualTimers();
    const key = new RecordingKey();
    const renderer = new KeyRenderer(key, timers, { explicitImages: false });
    renderer.apply(display("#111111"));
    expect(key.images).toHaveLength(1);
    renderer.apply(display("#222222"));
    renderer.apply(display("#111111"));
    timers.advance(MIN_IMAGE_INTERVAL_MS * 3);
    expect(key.images).toHaveLength(1);
  });

  it("быстрые смены: показывается первая и, после паузы, последняя", () => {
    const timers = new ManualTimers();
    const key = new RecordingKey();
    const renderer = new KeyRenderer(key, timers, { explicitImages: false });
    renderer.apply(display("#111111"));
    renderer.apply(display("#222222"));
    renderer.apply(display("#333333"));
    expect(key.images).toHaveLength(1);
    timers.advance(MIN_IMAGE_INTERVAL_MS);
    expect(key.images).toHaveLength(2);
    expect(key.images[1]).toContain("#333333");
  });

  it("экран регулятора: то же правило, последний вид всегда доходит", () => {
    const timers = new ManualTimers();
    const key = new RecordingKey();
    const renderer = new KeyRenderer(key, timers, { explicitImages: false });
    const view = (value: string): DialView => ({ icon: "mic", title: "М", value, ratio: 0.5, color: "#ffffff" });
    for (let i = 0; i < 60; i++) {
      renderer.applyDial(view(`${i} %`));
      timers.advance(5);
    }
    timers.advance(MIN_IMAGE_INTERVAL_MS);
    expect(key.dials.length).toBeLessThanOrEqual(5);
    expect(key.dials[key.dials.length - 1]?.value).toBe("59 %");
  });
});

describe("Press", () => {
  it("с обработчиком удержания долгим считается только сработавшее удержание", () => {
    const timers = new ManualTimers();
    const press = new Press(timers, 500);
    let fired = 0;
    press.start(() => fired++);
    timers.advance(300);
    expect(press.end()).toEqual({ held: false, hadStart: true });
    press.start(() => fired++);
    timers.advance(600);
    expect(press.end()).toEqual({ held: true, hadStart: true });
    expect(fired).toBe(1);
  });

  it("с обработчиком, но без сработавшего таймера, время само долгим нажатие не делает", () => {
    const timers = new ManualTimers();
    const press = new Press(timers, 500);
    press.start(() => undefined);
    timers.time += 600;
    expect(press.end().held).toBe(false);
  });

  it("без обработчика долгое нажатие определяется по времени", () => {
    const timers = new ManualTimers();
    const press = new Press(timers, 500);
    press.start();
    timers.advance(600);
    expect(press.end().held).toBe(true);
  });
});

describe("RevertQueue", () => {
  function fakeManager() {
    let listener: (s: { connection: string }) => void = () => undefined;
    const manager = {
      isConnected: false,
      store: {
        subscribe(cb: (s: { connection: string }) => void) {
          listener = cb;
          return () => undefined;
        },
      },
    };
    return { manager, connect: () => { manager.isConnected = true; listener({ connection: "connected" }); } };
  }

  it("без связи возврат ждёт и уходит сразу после подключения", () => {
    const timers = new ManualTimers();
    const { manager, connect } = fakeManager();
    const queue = new RevertQueue(manager as never, timers);
    const sent: string[] = [];
    queue.schedule("mute:a", () => sent.push("a"), true);
    expect(sent).toEqual([]);
    connect();
    expect(sent).toEqual(["a"]);
    expect(queue.size).toBe(0);
  });

  it("возврат, который ВКЛЮЧАЕТ микрофон, через 30 секунд отбрасывается", () => {
    const timers = new ManualTimers();
    const { manager, connect } = fakeManager();
    const queue = new RevertQueue(manager as never, timers);
    const sent: string[] = [];
    queue.schedule("mute:a", () => sent.push("unmute"), true);
    timers.advance(REVERT_TTL_MS + 1000);
    connect();
    expect(sent).toEqual([]);
  });

  it("возврат, который ВЫКЛЮЧАЕТ микрофон, ждёт переподключения сколько нужно", () => {
    const timers = new ManualTimers();
    const { manager, connect } = fakeManager();
    const queue = new RevertQueue(manager as never, timers);
    const sent: string[] = [];
    queue.schedule("mute:a", () => sent.push("mute"), false);
    timers.advance(REVERT_TTL_MS * 20);
    connect();
    expect(sent).toEqual(["mute"]);
  });

  it("clear убирает все ожидающие возвраты", () => {
    const timers = new ManualTimers();
    const { manager, connect } = fakeManager();
    const queue = new RevertQueue(manager as never, timers);
    const sent: string[] = [];
    queue.schedule("a", () => sent.push("a"), false);
    queue.schedule("b", () => sent.push("b"), true);
    queue.clear();
    connect();
    expect(sent).toEqual([]);
  });

  it("новое нажатие отменяет прежний возврат, новый возврат заменяет старый, при связи идёт сразу", () => {
    const timers = new ManualTimers();
    const { manager, connect } = fakeManager();
    const queue = new RevertQueue(manager as never, timers);
    const sent: string[] = [];
    queue.schedule("k", () => sent.push("old"), true);
    queue.schedule("k", () => sent.push("new"), true);
    queue.schedule("c", () => sent.push("cancelled"), true);
    queue.cancel("c");
    connect();
    expect(sent).toEqual(["new"]);
    queue.schedule("k", () => sent.push("now"), true);
    expect(sent).toEqual(["new", "now"]);
  });
});
