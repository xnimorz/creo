import { describe, it, expect, beforeEach } from "bun:test";
import { Window } from "happy-dom";
import type { ViewFn } from "@/public/view";
import { view } from "@/public/view";
import { div, span, text, button, input, svg, html, video, audio, details, summary, form, dialog, ul, li } from "@/public/primitives/primitives";
import type { Reactive } from "@/public/state";
import { store } from "@/public/store";
import { Engine } from "@/internal/engine";
import type { ViewRecord } from "@/internal/internal_view";
import { orchestrator } from "@/internal/orchestrator";
import { _ } from "@/functional/maybe";
import { HtmlRender } from "./html_render";
import { JsonRender, type JsonNode } from "./json_render";
import { HtmlStringRender } from "./string_render";

import type { IRender } from "./render_interface";
import type { Wildcard } from "@/internal/wildcard";

// ---------------------------------------------------------------------------
// Happy-dom setup
// ---------------------------------------------------------------------------

const win = new Window({ url: "http://localhost" });
// happy-dom 20.x leaves window.SyntaxError undefined, breaking querySelectorAll
(win as Wildcard).SyntaxError = SyntaxError;
Object.assign(globalThis, {
  document: win.document,
  HTMLElement: win.HTMLElement,
  Text: win.Text,
  HTMLImageElement: win.HTMLImageElement,
  HTMLInputElement: win.HTMLInputElement,
  DocumentFragment: win.DocumentFragment,
  Comment: win.Comment,
  Node: win.Node,
  Event: win.Event,
});

// ---------------------------------------------------------------------------
// Todo app views
// ---------------------------------------------------------------------------

type TodoItem = { id: string; text: string; done: boolean; key?: string };

const TodoItemCall = view<TodoItem>((ctx) => ({
  render() {
    div({ class: ctx.props().done ? "todo done" : "todo" }, () => {
      span({ class: "text" }, () => {
        text(ctx.props().text);
      });
      button({ class: "delete" });
    });
  },
}));

// ---------------------------------------------------------------------------
// DOM helpers (happy-dom's getElementsByClassName is broken in this setup)
// ---------------------------------------------------------------------------

function findByClass(root: Node, cls: string): HTMLElement[] {
  const results: HTMLElement[] = [];
  function walk(node: Node) {
    if (
      node instanceof HTMLElement &&
      node.className.split(" ").includes(cls)
    ) {
      results.push(node);
    }
    for (const child of Array.from(node.childNodes)) {
      walk(child);
    }
  }
  walk(root);
  return results;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function initialItems(): TodoItem[] {
  return [
    { id: "1", text: "Buy milk", done: false },
    { id: "2", text: "Walk dog", done: true },
  ];
}

function createTodoApp(renderer: IRender<Wildcard>) {
  let itemsState: Reactive<TodoItem[]>;

  const TodoApp = view<void>(({ use }) => {
    const items = use<TodoItem[]>(initialItems());
    itemsState = items;
    return {
      render() {
        div({ class: "app" }, () => {
          for (const item of items.get()) {
            TodoItemCall({ ...item, key: item.id });
          }
        });
      },
    };
  });

  const engine = new Engine(renderer);
  orchestrator.setCurrentEngine(engine);
  const root = engine.createRoot(() => { TodoApp(); }, {});
  engine.render();

  return {
    engine,
    root,
    rerender(newItems: TodoItem[]) {
      itemsState!.set(newItems);
      engine.render();
    },
  };
}

// ---------------------------------------------------------------------------
// String Renderer
// ---------------------------------------------------------------------------

describe("HtmlStringRender", () => {
  let renderer: HtmlStringRender;
  let app: ReturnType<typeof createTodoApp>;

  beforeEach(() => {
    renderer = new HtmlStringRender();
    app = createTodoApp(renderer);
  });

  it("should render initial todo app", () => {
    const html = renderer.renderToString();
    expect(html).toContain("Buy milk");
    expect(html).toContain("Walk dog");
    expect(html).toContain("<div");
    expect(html).toContain("<span");
    expect(html).toContain("<button");
    expect(html).toContain('class="app"');
    expect(html).toContain('class="text"');
  });

  it("should re-render with updated items", () => {
    app.rerender([
      { id: "1", text: "Buy cheese", done: false },
      { id: "2", text: "Walk dog", done: true },
    ]);

    const html = renderer.renderToString();
    expect(html).toContain("Buy cheese");
    expect(html).not.toContain("Buy milk");
    expect(html).toContain("Walk dog");
  });

  it("should re-render after adding an item", () => {
    app.rerender([
      ...initialItems(),
      { id: "3", text: "Read book", done: false },
    ]);

    const html = renderer.renderToString();
    expect(html).toContain("Buy milk");
    expect(html).toContain("Walk dog");
    expect(html).toContain("Read book");
  });

  it("should re-render after removing an item", () => {
    app.rerender([initialItems()[0]!]);

    const html = renderer.renderToString();
    expect(html).toContain("Buy milk");
    expect(html).not.toContain("Walk dog");
  });
});

// ---------------------------------------------------------------------------
// JSON Renderer
// ---------------------------------------------------------------------------

describe("JsonRender", () => {
  let renderer: JsonRender;
  let app: ReturnType<typeof createTodoApp>;

  beforeEach(() => {
    renderer = new JsonRender();
    app = createTodoApp(renderer);
  });

  function findNodes(node: JsonNode, type: string): JsonNode[] {
    const results: JsonNode[] = [];
    if (node.type === type) results.push(node);
    for (const child of node.children) {
      results.push(...findNodes(child, type));
    }
    return results;
  }

  it("should render initial todo app", () => {
    const json = renderer.root!;
    expect(json).toBeDefined();

    const divs = findNodes(json, "div");
    expect(divs.length).toBeGreaterThan(0);

    const texts = findNodes(json, "text");
    const contents = texts.map((t) => t.props.content);
    expect(contents).toContain("Buy milk");
    expect(contents).toContain("Walk dog");
  });

  it("should have correct tree structure", () => {
    const json = renderer.root!;

    const appDivs = findNodes(json, "div").filter(
      (d) => d.props.class === "app",
    );
    expect(appDivs.length).toBe(1);
    const appDiv = appDivs[0]!;

    const composites = appDiv.children.filter((c) => c.type === "composite");
    expect(composites.length).toBe(2);

    expect(composites[0]!.key).toBe("1");
    expect(composites[1]!.key).toBe("2");
  });

  it("should update props via apply after re-render", () => {
    app.rerender([
      { id: "1", text: "Buy cheese", done: true },
      { id: "2", text: "Walk dog", done: true },
    ]);

    const json = renderer.root!;
    const texts = findNodes(json, "text");
    const contents = texts.map((t) => t.props.content);
    expect(contents).toContain("Buy cheese");
    expect(contents).not.toContain("Buy milk");
  });

  it("should handle adding items", () => {
    app.rerender([
      ...initialItems(),
      { id: "3", text: "Read book", done: false },
    ]);

    const json = renderer.root!;
    const texts = findNodes(json, "text");
    expect(texts.length).toBe(3);
    const contents = texts.map((t) => t.props.content);
    expect(contents).toContain("Read book");
  });

  it("should handle removing items", () => {
    app.rerender([initialItems()[0]!]);

    const json = renderer.root!;
    const texts = findNodes(json, "text");
    expect(texts.length).toBe(1);
    expect(texts[0]!.props.content).toBe("Buy milk");
  });
});

// ---------------------------------------------------------------------------
// HTML Renderer
// ---------------------------------------------------------------------------

describe("HtmlRender", () => {
  let container: HTMLElement;
  let app: ReturnType<typeof createTodoApp>;

  beforeEach(() => {
    container = document.createElement("div");
    const renderer = new HtmlRender(container);
    app = createTodoApp(renderer);
  });

  it("should render initial todo app to DOM", () => {
    expect(container.textContent).toContain("Buy milk");
    expect(container.textContent).toContain("Walk dog");

    const appDiv = findByClass(container, "app")[0];
    expect(appDiv).toBeDefined();
    expect(appDiv!.tagName).toBe("DIV");
  });

  it("should render correct HTML structure", () => {
    const buttons = container.getElementsByTagName("button");
    expect(buttons.length).toBe(2);

    const spans = container.getElementsByTagName("span");
    expect(spans.length).toBe(2);

    expect(spans[0]!.className).toBe("text");
    expect(spans[1]!.className).toBe("text");
  });

  it("should apply correct CSS classes", () => {
    const todoDivs = findByClass(container, "todo");
    const doneDivs = findByClass(container, "done");

    expect(todoDivs.length).toBe(2);
    expect(doneDivs.length).toBe(1);
  });

  it("should apply HTML attributes", () => {
    const deleteButtons = findByClass(container, "delete");
    expect(deleteButtons.length).toBe(2);

    const textSpans = findByClass(container, "text");
    expect(textSpans.length).toBe(2);
  });

  it("should update text content on re-render", () => {
    app.rerender([
      { id: "1", text: "Buy cheese", done: false },
      { id: "2", text: "Walk dog", done: true },
    ]);

    expect(container.textContent).toContain("Buy cheese");
    expect(container.textContent).not.toContain("Buy milk");
    expect(container.textContent).toContain("Walk dog");
  });

  it("should update class on toggle done", () => {
    app.rerender([
      { id: "1", text: "Buy milk", done: true },
      { id: "2", text: "Walk dog", done: false },
    ]);

    const doneDivs = findByClass(container, "done");
    expect(doneDivs.length).toBe(1);
    expect(doneDivs[0]!.textContent).toContain("Buy milk");
  });

  it("should add a new item to the DOM", () => {
    app.rerender([
      ...initialItems(),
      { id: "3", text: "Read book", done: false },
    ]);

    const todoDivs = findByClass(container, "todo");
    expect(todoDivs.length).toBe(3);
    expect(container.textContent).toContain("Read book");
  });

  it("should remove an item from the DOM", () => {
    app.rerender([initialItems()[0]!]);

    const todoDivs = findByClass(container, "todo");
    expect(todoDivs.length).toBe(1);
    expect(container.textContent).toContain("Buy milk");
    expect(container.textContent).not.toContain("Walk dog");
  });

  it("should handle replacing all items", () => {
    app.rerender([
      { id: "10", text: "New item A", done: false },
      { id: "20", text: "New item B", done: true },
    ]);

    expect(container.textContent).not.toContain("Buy milk");
    expect(container.textContent).not.toContain("Walk dog");
    expect(container.textContent).toContain("New item A");
    expect(container.textContent).toContain("New item B");
  });

  it("should handle empty list", () => {
    app.rerender([]);

    const todoDivs = findByClass(container, "todo");
    expect(todoDivs.length).toBe(0);

    const appDiv = findByClass(container, "app")[0];
    expect(appDiv).toBeDefined();
  });

  it("should fire click events via onClick prop", () => {
    let clicked = false;

    const ClickApp = view<void>(() => ({
      render() {
        button({
          class: "click-me",
          on: {
            click: () => {
              clicked = true;
            },
          },
        });
      },
    }));

    const c = document.createElement("div");
    const r = new HtmlRender(c);
    const e = new Engine(r);
    orchestrator.setCurrentEngine(e);
    e.createRoot(() => { ClickApp(); }, {});
    e.render();

    const btn = c.getElementsByTagName("button")[0]!;
    expect(btn).toBeDefined();
    btn.click();
    expect(clicked).toBe(true);
  });

  it("checkbox onChange payload exposes the live `checked` state", () => {
    let lastChecked: boolean | undefined;
    let lastValue: string | undefined;

    const Form = view<void>(() => ({
      render() {
        input({
          type: "checkbox",
          value: "yes",
          on: {
            change: (e) => {
              lastChecked = e.checked;
              lastValue = e.value;
            },
          },
        });
      },
    }));

    const c = document.createElement("div");
    const r = new HtmlRender(c);
    const e = new Engine(r);
    orchestrator.setCurrentEngine(e);
    e.createRoot(() => { Form(); }, {});
    e.render();

    const box = c.getElementsByTagName("input")[0]! as HTMLInputElement;
    box.checked = true;
    box.dispatchEvent(new Event("change", { bubbles: true }));
    expect(lastChecked).toBe(true);
    expect(lastValue).toBe("yes");

    box.checked = false;
    box.dispatchEvent(new Event("change", { bubbles: true }));
    expect(lastChecked).toBe(false);
  });

  it("checkbox `checked` prop writes the live property, not just the attribute", () => {
    let checkedState: Reactive<boolean>;

    const Box = view<void>(({ use }) => {
      const checked = use(true);
      checkedState = checked;
      return {
        render() {
          input({ type: "checkbox", checked: checked.get() });
        },
      };
    });

    const c = document.createElement("div");
    const r = new HtmlRender(c);
    const e = new Engine(r);
    orchestrator.setCurrentEngine(e);
    e.createRoot(() => { Box(); }, {});
    e.render();

    const box = c.getElementsByTagName("input")[0]! as HTMLInputElement;
    expect(box.checked).toBe(true);

    box.checked = false;
    expect(box.checked).toBe(false);

    checkedState!.set(true);
    e.render();
    expect(box.checked).toBe(true);
  });

  it("radio group: state-driven `checked` clears the previously selected option", () => {
    let planState: Reactive<string>;

    const Group = view<void>(({ use }) => {
      const plan = use("a");
      planState = plan;
      return {
        render() {
          for (const id of ["a", "b", "c"]) {
            input({
              key: id,
              type: "radio",
              name: "plan",
              checked: plan.get() === id,
            });
          }
        },
      };
    });

    const c = document.createElement("div");
    document.body.appendChild(c);
    try {
      const r = new HtmlRender(c);
      const e = new Engine(r);
      orchestrator.setCurrentEngine(e);
      e.createRoot(() => { Group(); }, {});
      e.render();

      const radios = Array.from(c.getElementsByTagName("input")) as HTMLInputElement[];
      expect(radios.map((r) => r.checked)).toEqual([true, false, false]);

      planState!.set("c");
      e.render();
      expect(radios.map((r) => r.checked)).toEqual([false, false, true]);

      planState!.set("b");
      e.render();
      expect(radios.map((r) => r.checked)).toEqual([false, true, false]);
    } finally {
      document.body.removeChild(c);
    }
  });

  it("radio onChange payload reports `checked: true` for the newly selected option", () => {
    const events: { id: string; checked: boolean }[] = [];

    const Group = view<void>(() => ({
      render() {
        for (const id of ["a", "b"]) {
          input({
            key: id,
            type: "radio",
            name: "plan2",
            on: { change: (ev) => events.push({ id, checked: ev.checked }) },
          });
        }
      },
    }));

    const c = document.createElement("div");
    document.body.appendChild(c);
    try {
      const r = new HtmlRender(c);
      const e = new Engine(r);
      orchestrator.setCurrentEngine(e);
      e.createRoot(() => { Group(); }, {});
      e.render();

      const [a, b] = Array.from(c.getElementsByTagName("input")) as HTMLInputElement[];
      b!.checked = true;
      b!.dispatchEvent(new Event("change", { bubbles: true }));
      expect(events).toEqual([{ id: "b", checked: true }]);
    } finally {
      document.body.removeChild(c);
    }
  });

  it("controlled input restores DOM value when state stays equal across renders", () => {
    let valueState: Reactive<string>;

    const Field = view<void>(({ use }) => {
      const value = use("hello");
      valueState = value;
      return {
        render() {
          input({ type: "text", value: value.get() });
        },
      };
    });

    const c = document.createElement("div");
    const r = new HtmlRender(c);
    const e = new Engine(r);
    orchestrator.setCurrentEngine(e);
    e.createRoot(() => { Field(); }, {});
    e.render();

    const el = c.getElementsByTagName("input")[0]! as HTMLInputElement;
    expect(el.value).toBe("hello");

    el.value = "helloworld";
    valueState!.set("hello"); // same value — must still re-assert DOM
    e.render();
    expect(el.value).toBe("hello");
  });

  it("undrifted inputs are not re-rendered when an unrelated parent state changes", () => {
    let counterState!: Reactive<number>;

    const Form = view<void>(({ use }) => {
      const counter = use(0);
      counterState = counter;
      return {
        render() {
          div(_, () => {
            input({ type: "text", value: "alpha", id: "a" });
            input({ type: "text", value: "beta", id: "b" });
            span(_, String(counter.get()));
          });
        },
      };
    });

    const c = document.createElement("div");
    const renderer = new HtmlRender(c);

    const renderCallsByEl = new Map<Element, number>();
    const orig = renderer.render.bind(renderer);
    renderer.render = (v: ViewRecord) => {
      orig(v);
      const ref = v.renderRef as { element?: Element } | null | undefined;
      if (ref && ref.element instanceof HTMLElement) {
        renderCallsByEl.set(
          ref.element,
          (renderCallsByEl.get(ref.element) ?? 0) + 1,
        );
      }
    };

    const e = new Engine(renderer);
    orchestrator.setCurrentEngine(e);
    e.createRoot(() => { Form(); }, {});
    e.render();

    const a = c.querySelector("#a") as HTMLInputElement;
    const b = c.querySelector("#b") as HTMLInputElement;
    expect(a.value).toBe("alpha");
    expect(b.value).toBe("beta");

    const aBefore = renderCallsByEl.get(a) ?? 0;
    const bBefore = renderCallsByEl.get(b) ?? 0;

    // Unrelated re-render, no drift → no input renders
    counterState.update((n) => n + 1);
    e.render();

    expect(renderCallsByEl.get(a) ?? 0).toBe(aBefore);
    expect(renderCallsByEl.get(b) ?? 0).toBe(bBefore);
  });

  it("inline `on: { ... }` with stable handler refs does not re-render the primitive", () => {
    // Regression: fresh `on` literal with stable handlers must not mark dirty
    let counterState!: Reactive<number>;
    let clicks = 0;
    const handler = () => { clicks++; };

    const Form = view<void>(({ use }) => {
      const counter = use(0);
      counterState = counter;
      return {
        render() {
          div(_, () => {
            button({ class: "btn", on: { click: handler } }, "Click");
            span(_, String(counter.get()));
          });
        },
      };
    });

    const c = document.createElement("div");
    const renderer = new HtmlRender(c);

    const renderCallsByEl = new Map<Element, number>();
    const orig = renderer.render.bind(renderer);
    renderer.render = (v: ViewRecord) => {
      orig(v);
      const ref = v.renderRef as { element?: Element } | null | undefined;
      if (ref && ref.element instanceof HTMLElement) {
        renderCallsByEl.set(
          ref.element,
          (renderCallsByEl.get(ref.element) ?? 0) + 1,
        );
      }
    };

    const e = new Engine(renderer);
    orchestrator.setCurrentEngine(e);
    e.createRoot(() => { Form(); }, {});
    e.render();

    const btn = c.querySelector(".btn") as HTMLButtonElement;
    const btnBefore = renderCallsByEl.get(btn) ?? 0;

    counterState.update((n) => n + 1);
    e.render();

    expect(renderCallsByEl.get(btn) ?? 0).toBe(btnBefore);

    btn.click();
    expect(clicks).toBe(1);
  });

  it("only the drifted input is re-rendered, undrifted siblings are skipped", () => {
    let counterState!: Reactive<number>;

    const Form = view<void>(({ use }) => {
      const counter = use(0);
      counterState = counter;
      return {
        render() {
          div(_, () => {
            input({ type: "text", value: "alpha", id: "a" });
            input({ type: "text", value: "beta", id: "b" });
            span(_, String(counter.get()));
          });
        },
      };
    });

    const c = document.createElement("div");
    const renderer = new HtmlRender(c);

    const renderCallsByEl = new Map<Element, number>();
    const orig = renderer.render.bind(renderer);
    renderer.render = (v: ViewRecord) => {
      orig(v);
      const ref = v.renderRef as { element?: Element } | null | undefined;
      if (ref && ref.element instanceof HTMLElement) {
        renderCallsByEl.set(
          ref.element,
          (renderCallsByEl.get(ref.element) ?? 0) + 1,
        );
      }
    };

    const e = new Engine(renderer);
    orchestrator.setCurrentEngine(e);
    e.createRoot(() => { Form(); }, {});
    e.render();

    const a = c.querySelector("#a") as HTMLInputElement;
    const b = c.querySelector("#b") as HTMLInputElement;

    a.value = "ALPHA-typed";

    const aBefore = renderCallsByEl.get(a) ?? 0;
    const bBefore = renderCallsByEl.get(b) ?? 0;

    // Only the drifted input re-renders
    counterState.update((n) => n + 1);
    e.render();

    expect(a.value).toBe("alpha"); // drift corrected
    expect(b.value).toBe("beta");
    expect(renderCallsByEl.get(a) ?? 0).toBe(aBefore + 1);
    expect(renderCallsByEl.get(b) ?? 0).toBe(bBefore);
  });

  it("video `muted` prop writes the live property", () => {
    let mutedState: Reactive<boolean>;

    const Player = view<void>(({ use }) => {
      const muted = use(true);
      mutedState = muted;
      return {
        render() {
          video({ src: "x.mp4", muted: muted.get() });
        },
      };
    });

    const c = document.createElement("div");
    const r = new HtmlRender(c);
    const e = new Engine(r);
    orchestrator.setCurrentEngine(e);
    e.createRoot(() => { Player(); }, {});
    e.render();

    const v = c.getElementsByTagName("video")[0]! as HTMLVideoElement;
    expect(v.muted).toBe(true);

    mutedState!.set(false);
    e.render();
    expect(v.muted).toBe(false);
  });

  it("audio `muted` prop writes the live property", () => {
    let mutedState: Reactive<boolean>;

    const Player = view<void>(({ use }) => {
      const muted = use(false);
      mutedState = muted;
      return {
        render() {
          audio({ src: "x.mp3", muted: muted.get() });
        },
      };
    });

    const c = document.createElement("div");
    const r = new HtmlRender(c);
    const e = new Engine(r);
    orchestrator.setCurrentEngine(e);
    e.createRoot(() => { Player(); }, {});
    e.render();

    const a = c.getElementsByTagName("audio")[0]! as HTMLAudioElement;
    expect(a.muted).toBe(false);

    mutedState!.set(true);
    e.render();
    expect(a.muted).toBe(true);
  });

  it("video onVolumeChange fires via capture-phase delegation with muted/paused/volume payload", () => {
    const events: { muted: boolean; paused: boolean; volume: number }[] = [];

    const Player = view<void>(() => ({
      render() {
        video({
          src: "x.mp4",
          muted: true,
          on: {
            volumeChange: (e) => {
              events.push({
                muted: e.muted,
                paused: e.paused,
                volume: e.volume,
              });
            },
          },
        });
      },
    }));

    const c = document.createElement("div");
    document.body.appendChild(c);
    try {
      const r = new HtmlRender(c);
      const e = new Engine(r);
      orchestrator.setCurrentEngine(e);
      e.createRoot(() => { Player(); }, {});
      e.render();

      const v = c.getElementsByTagName("video")[0]! as HTMLVideoElement;
      v.muted = false;
      v.dispatchEvent(new Event("volumechange"));
      expect(events.length).toBe(1);
      expect(events[0]!.muted).toBe(false);
      expect(typeof events[0]!.paused).toBe("boolean");
      expect(typeof events[0]!.volume).toBe("number");
    } finally {
      document.body.removeChild(c);
    }
  });

  it("pointerEnter / pointerLeave fire only on the actual target (no ancestor double-fire)", () => {
    const calls: string[] = [];

    const Inner = view<void>(() => ({
      render() {
        div({
          class: "inner",
          on: { pointerEnter: () => calls.push("inner-enter") },
        });
      },
    }));

    const Outer = view<void>(() => ({
      render() {
        div(
          {
            class: "outer",
            on: { pointerEnter: () => calls.push("outer-enter") },
          },
          () => {
            Inner();
          },
        );
      },
    }));

    const c = document.createElement("div");
    document.body.appendChild(c);
    try {
      const r = new HtmlRender(c);
      const e = new Engine(r);
      orchestrator.setCurrentEngine(e);
      e.createRoot(() => { Outer(); }, {});
      e.render();

      const outer = c.querySelector(".outer") as HTMLElement;
      const inner = c.querySelector(".inner") as HTMLElement;

      // Browsers dispatch pointerenter per entered element
      outer.dispatchEvent(new Event("pointerenter"));
      inner.dispatchEvent(new Event("pointerenter"));

      // Outer fires once, not again via inner's walk-up
      expect(calls).toEqual(["outer-enter", "inner-enter"]);
    } finally {
      document.body.removeChild(c);
    }
  });

  it("scroll event delivers scrollTop/scrollLeft and is registered passively", () => {
    const events: { scrollTop: number; scrollLeft: number }[] = [];

    const Box = view<void>(() => ({
      render() {
        div({
          class: "scroller",
          style: "height:50px;overflow:auto;",
          on: {
            scroll: (e) =>
              events.push({ scrollTop: e.scrollTop, scrollLeft: e.scrollLeft }),
          },
        });
      },
    }));

    const c = document.createElement("div");
    document.body.appendChild(c);
    try {
      const r = new HtmlRender(c);
      const e = new Engine(r);
      orchestrator.setCurrentEngine(e);
      e.createRoot(() => { Box(); }, {});
      e.render();

      const box = c.querySelector(".scroller") as HTMLElement;
      // happy-dom has no scroll geometry; this covers delegation only
      Object.defineProperty(box, "scrollTop", { value: 42, configurable: true });
      Object.defineProperty(box, "scrollLeft", { value: 7, configurable: true });
      box.dispatchEvent(new Event("scroll"));

      expect(events).toEqual([{ scrollTop: 42, scrollLeft: 7 }]);
    } finally {
      document.body.removeChild(c);
    }
  });

  it("img onLoad and onError fire via capture-phase delegation", () => {
    const log: string[] = [];

    const Pic = view<void>(() => ({
      render() {
        html("img")({
          class: "pic",
          on: {
            load: () => log.push("loaded"),
            error: (e) => log.push(`error:${e.message}`),
          },
        });
      },
    }));

    const c = document.createElement("div");
    document.body.appendChild(c);
    try {
      const r = new HtmlRender(c);
      const e = new Engine(r);
      orchestrator.setCurrentEngine(e);
      e.createRoot(() => { Pic(); }, {});
      e.render();

      const img = c.querySelector(".pic")!;
      img.dispatchEvent(new Event("load"));
      // ErrorEvent provides .message; happy-dom may use plain Event though.
      const err = new Event("error") as ErrorEvent & { message?: string };
      (err as { message?: string }).message = "boom";
      img.dispatchEvent(err);

      expect(log).toEqual(["loaded", "error:boom"]);
    } finally {
      document.body.removeChild(c);
    }
  });

  it("video onTimeUpdate exposes currentTime and duration", () => {
    const ticks: { currentTime: number; duration: number }[] = [];

    const Player = view<void>(() => ({
      render() {
        video({
          src: "x.mp4",
          on: {
            timeUpdate: (e) =>
              ticks.push({ currentTime: e.currentTime, duration: e.duration }),
          },
        });
      },
    }));

    const c = document.createElement("div");
    document.body.appendChild(c);
    try {
      const r = new HtmlRender(c);
      const e = new Engine(r);
      orchestrator.setCurrentEngine(e);
      e.createRoot(() => { Player(); }, {});
      e.render();

      const v = c.getElementsByTagName("video")[0]! as HTMLVideoElement;
      Object.defineProperty(v, "currentTime", { value: 1.25, configurable: true });
      Object.defineProperty(v, "duration", { value: 10, configurable: true });
      v.dispatchEvent(new Event("timeupdate"));

      expect(ticks).toEqual([{ currentTime: 1.25, duration: 10 }]);
    } finally {
      document.body.removeChild(c);
    }
  });

  it("details onToggle reports the new `open` state", () => {
    const states: boolean[] = [];

    const Disclosure = view<void>(() => ({
      render() {
        details(
          {
            class: "d",
            on: { toggle: (e) => states.push(e.open) },
          },
          () => {
            summary(_, "more");
          },
        );
      },
    }));

    const c = document.createElement("div");
    document.body.appendChild(c);
    try {
      const r = new HtmlRender(c);
      const e = new Engine(r);
      orchestrator.setCurrentEngine(e);
      e.createRoot(() => { Disclosure(); }, {});
      e.render();

      const d = c.querySelector(".d") as HTMLDetailsElement;
      // happy-dom fires toggle when `open` is set
      d.open = true;
      d.open = false;

      expect(states).toEqual([true, false]);
    } finally {
      document.body.removeChild(c);
    }
  });

  it("autofocus on dynamically mounted input actually focuses the element", () => {
    let toggle: Reactive<boolean>;

    const Form = view<void>(({ use }) => {
      const editing = use(false);
      toggle = editing;
      return {
        render() {
          if (editing.get()) {
            input({ class: "edit", autofocus: true });
          } else {
            div({ class: "view" });
          }
        },
      };
    });

    const c = document.createElement("div");
    document.body.appendChild(c);
    try {
      const r = new HtmlRender(c);
      const e = new Engine(r);
      orchestrator.setCurrentEngine(e);
      e.createRoot(() => { Form(); }, {});
      e.render();

      expect(c.querySelector(".edit")).toBeNull();

      toggle!.set(true);
      e.render();

      const inputEl = c.querySelector(".edit") as HTMLInputElement;
      expect(inputEl).not.toBeNull();
      expect(document.activeElement).toBe(inputEl);
    } finally {
      document.body.removeChild(c);
    }
  });

  it("delegates focus and blur via capture phase", () => {
    let focused = 0;
    let blurred = 0;

    const Field = view<void>(() => ({
      render() {
        input({
          type: "text",
          on: {
            focus: () => { focused++; },
            blur: () => { blurred++; },
          },
        });
      },
    }));

    const c = document.createElement("div");
    document.body.appendChild(c);
    try {
      const r = new HtmlRender(c);
      const e = new Engine(r);
      orchestrator.setCurrentEngine(e);
      e.createRoot(() => { Field(); }, {});
      e.render();

      const el = c.getElementsByTagName("input")[0]! as HTMLInputElement;
      el.dispatchEvent(new Event("focus"));
      expect(focused).toBe(1);
      el.dispatchEvent(new Event("blur"));
      expect(blurred).toBe(1);
    } finally {
      document.body.removeChild(c);
    }
  });

  // -------------------------------------------------------------------------
  // -------------------------------------------------------------------------

  function mount(viewFn: () => void): { container: HTMLElement; cleanup: () => void } {
    const c = document.createElement("div");
    document.body.appendChild(c);
    const r = new HtmlRender(c);
    const e = new Engine(r);
    orchestrator.setCurrentEngine(e);
    e.createRoot(viewFn, {});
    e.render();
    return { container: c, cleanup: () => document.body.removeChild(c) };
  }

  it("wheel delivers deltaX/deltaY/deltaMode and pointer payload", () => {
    const events: { deltaX: number; deltaY: number; deltaMode: number; x: number }[] = [];

    const Box = view<void>(() => ({
      render() {
        div({
          class: "wheel",
          on: {
            wheel: (e) =>
              events.push({ deltaX: e.deltaX, deltaY: e.deltaY, deltaMode: e.deltaMode, x: e.x }),
          },
        });
      },
    }));

    const { container, cleanup } = mount(() => { Box(); });
    try {
      const el = container.querySelector(".wheel") as HTMLElement;
      const wheel = new Event("wheel", { bubbles: true }) as Event & {
        deltaX?: number;
        deltaY?: number;
        deltaZ?: number;
        deltaMode?: number;
        clientX?: number;
        clientY?: number;
      };
      wheel.deltaX = 10;
      wheel.deltaY = -25;
      wheel.deltaMode = 0;
      wheel.clientX = 5;
      wheel.clientY = 7;
      el.dispatchEvent(wheel);
      expect(events.length).toBe(1);
      expect(events[0]!.deltaY).toBe(-25);
      expect(events[0]!.deltaMode).toBe(0);
      expect(events[0]!.x).toBe(5);
    } finally {
      cleanup();
    }
  });

  it("contextmenu fires with pointer payload and supports preventDefault", () => {
    const calls: { x: number; prevented: boolean }[] = [];

    const Box = view<void>(() => ({
      render() {
        div({
          class: "ctx",
          on: {
            contextmenu: (e) => {
              e.preventDefault();
              calls.push({ x: e.x, prevented: true });
            },
          },
        });
      },
    }));

    const { container, cleanup } = mount(() => { Box(); });
    try {
      const el = container.querySelector(".ctx") as HTMLElement;
      const ev = new Event("contextmenu", { bubbles: true, cancelable: true }) as Event & { clientX?: number };
      ev.clientX = 42;
      el.dispatchEvent(ev);
      expect(calls).toEqual([{ x: 42, prevented: true }]);
    } finally {
      cleanup();
    }
  });

  it("pointerOver / pointerOut bubble up the tree (unlike enter/leave)", () => {
    const calls: string[] = [];

    const Inner = view<void>(() => ({
      render() {
        div({ class: "inner", on: { pointerOver: () => calls.push("inner-over") } });
      },
    }));

    const Outer = view<void>(() => ({
      render() {
        div(
          { class: "outer", on: { pointerOver: () => calls.push("outer-over") } },
          () => { Inner(); },
        );
      },
    }));

    const { container, cleanup } = mount(() => { Outer(); });
    try {
      const inner = container.querySelector(".inner") as HTMLElement;
      inner.dispatchEvent(new Event("pointerover", { bubbles: true }));
      expect(calls).toEqual(["inner-over", "outer-over"]);
    } finally {
      cleanup();
    }
  });

  it("stopPropagation() halts the delegation walk up the tree", () => {
    const calls: string[] = [];

    const Inner = view<void>(() => ({
      render() {
        div({
          class: "inner",
          on: {
            pointerOver: (e) => {
              calls.push("inner-over");
              e.stopPropagation();
            },
          },
        });
      },
    }));

    const Outer = view<void>(() => ({
      render() {
        div(
          { class: "outer", on: { pointerOver: () => calls.push("outer-over") } },
          () => { Inner(); },
        );
      },
    }));

    const { container, cleanup } = mount(() => { Outer(); });
    try {
      const inner = container.querySelector(".inner") as HTMLElement;
      inner.dispatchEvent(new Event("pointerover", { bubbles: true }));
      expect(calls).toEqual(["inner-over"]);
    } finally {
      cleanup();
    }
  });

  it("drag/drop events expose dataTransfer", () => {
    const events: { type: string; hasDataTransfer: boolean }[] = [];

    const Box = view<void>(() => ({
      render() {
        div({
          class: "drag",
          draggable: true,
          on: {
            dragStart: (e) => events.push({ type: "start", hasDataTransfer: e.dataTransfer !== null }),
            drop: (e) => events.push({ type: "drop", hasDataTransfer: e.dataTransfer !== null }),
          },
        });
      },
    }));

    const { container, cleanup } = mount(() => { Box(); });
    try {
      const el = container.querySelector(".drag") as HTMLElement;
      const dt = { types: [], items: [], files: [] } as unknown as DataTransfer;
      const dragStart = new Event("dragstart", { bubbles: true }) as Event & { dataTransfer?: DataTransfer };
      dragStart.dataTransfer = dt;
      el.dispatchEvent(dragStart);
      const drop = new Event("drop", { bubbles: true }) as Event & { dataTransfer?: DataTransfer };
      drop.dataTransfer = dt;
      el.dispatchEvent(drop);
      expect(events).toEqual([
        { type: "start", hasDataTransfer: true },
        { type: "drop", hasDataTransfer: true },
      ]);
    } finally {
      cleanup();
    }
  });

  it("copy / cut / paste expose clipboardData", () => {
    const events: { type: string; hasClipboard: boolean }[] = [];

    const Box = view<void>(() => ({
      render() {
        div({
          class: "clip",
          on: {
            copy: (e) => events.push({ type: "copy", hasClipboard: e.clipboardData !== null }),
            cut: (e) => events.push({ type: "cut", hasClipboard: e.clipboardData !== null }),
            paste: (e) => events.push({ type: "paste", hasClipboard: e.clipboardData !== null }),
          },
        });
      },
    }));

    const { container, cleanup } = mount(() => { Box(); });
    try {
      const el = container.querySelector(".clip") as HTMLElement;
      const fake = {} as DataTransfer;
      const make = (type: string) => {
        const ev = new Event(type, { bubbles: true }) as Event & { clipboardData?: DataTransfer };
        ev.clipboardData = fake;
        return ev;
      };
      el.dispatchEvent(make("copy"));
      el.dispatchEvent(make("cut"));
      el.dispatchEvent(make("paste"));
      expect(events.map((e) => e.type)).toEqual(["copy", "cut", "paste"]);
      expect(events.every((e) => e.hasClipboard)).toBe(true);
    } finally {
      cleanup();
    }
  });

  it("form submit / reset / invalid fire via delegation", () => {
    const log: string[] = [];

    const F = view<void>(() => ({
      render() {
        form(
          {
            class: "f",
            on: {
              submit: (e) => {
                e.preventDefault();
                log.push("submit");
              },
              reset: () => log.push("reset"),
            },
          },
          () => {
            input({ class: "in", required: true, on: { invalid: () => log.push("invalid") } });
          },
        );
      },
    }));

    const { container, cleanup } = mount(() => { F(); });
    try {
      const f = container.querySelector(".f") as HTMLFormElement;
      const i = container.querySelector(".in") as HTMLInputElement;
      f.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      f.dispatchEvent(new Event("reset", { bubbles: true }));
      // invalid doesn't bubble — capture phase
      i.dispatchEvent(new Event("invalid"));
      expect(log).toEqual(["submit", "reset", "invalid"]);
    } finally {
      cleanup();
    }
  });

  it("beforeToggle on dialog exposes oldState / newState", () => {
    const states: { oldState: string; newState: string }[] = [];

    const D = view<void>(() => ({
      render() {
        dialog(
          {
            class: "dlg",
            on: {
              beforeToggle: (e) =>
                states.push({ oldState: e.oldState, newState: e.newState }),
            },
          },
          () => { text("hi"); },
        );
      },
    }));

    const { container, cleanup } = mount(() => { D(); });
    try {
      const d = container.querySelector(".dlg") as HTMLElement;
      // happy-dom may lack ToggleEvent
      const ev = new Event("beforetoggle") as Event & { oldState?: string; newState?: string };
      ev.oldState = "closed";
      ev.newState = "open";
      d.dispatchEvent(ev);
      expect(states).toEqual([{ oldState: "closed", newState: "open" }]);
    } finally {
      cleanup();
    }
  });

  it("command event exposes command name and source", () => {
    const events: { command: string; sourceTag: string }[] = [];

    const App = view<void>(() => ({
      render() {
        div({ class: "wrap" }, () => {
          button({ class: "invoker", commandfor: "dlg", command: "show-modal" }, "Open");
          dialog(
            {
              id: "dlg",
              class: "target",
              on: {
                command: (e) =>
                  events.push({ command: e.command, sourceTag: e.source?.tagName ?? "" }),
              },
            },
            () => { text("hello"); },
          );
        });
      },
    }));

    const { container, cleanup } = mount(() => { App(); });
    try {
      const target = container.querySelector(".target") as HTMLElement;
      const invoker = container.querySelector(".invoker") as HTMLElement;
      expect(invoker.getAttribute("commandfor")).toBe("dlg");
      expect(invoker.getAttribute("command")).toBe("show-modal");

      // happy-dom may lack CommandEvent
      const ev = new Event("command", { bubbles: true }) as Event & {
        command?: string;
        source?: Element;
      };
      ev.command = "show-modal";
      ev.source = invoker;
      target.dispatchEvent(ev);
      expect(events).toEqual([{ command: "show-modal", sourceTag: "BUTTON" }]);
    } finally {
      cleanup();
    }
  });

  it("popover / popovertarget / popovertargetaction attrs round-trip to the DOM", () => {
    const App = view<void>(() => ({
      render() {
        button(
          { class: "trigger", popovertarget: "p1", popovertargetaction: "toggle" },
          "Toggle",
        );
        div({ id: "p1", class: "pop", popover: "auto" }, () => { text("pop"); });
      },
    }));

    const { container, cleanup } = mount(() => { App(); });
    try {
      const trigger = container.querySelector(".trigger") as HTMLElement;
      const pop = container.querySelector(".pop") as HTMLElement;
      expect(trigger.getAttribute("popovertarget")).toBe("p1");
      expect(trigger.getAttribute("popovertargetaction")).toBe("toggle");
      expect(pop.getAttribute("popover")).toBe("auto");
    } finally {
      cleanup();
    }
  });

  it("re-bound event handler still fires after being temporarily removed", () => {
    // Bind → unbind (refcount 0 removes container listener) → rebind must re-register it
    let clickCount = 0;
    let toggle!: Reactive<boolean>;

    const Btn = view<void>(({ use }) => {
      const show = use(true);
      toggle = show;
      return {
        render() {
          button(
            show.get()
              ? { class: "btn", on: { click: () => { clickCount++; } } }
              : { class: "btn" },
            "click me",
          );
        },
      };
    });

    const c = document.createElement("div");
    const r = new HtmlRender(c);
    const e = new Engine(r);
    orchestrator.setCurrentEngine(e);
    e.createRoot(() => { Btn(); }, {});
    e.render();

    const btn = c.getElementsByTagName("button")[0]!;

    btn.click();
    expect(clickCount).toBe(1);

    toggle.set(false);
    e.render();
    btn.click();
    expect(clickCount).toBe(1);

    toggle.set(true);
    e.render();
    btn.click();
    expect(clickCount).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// String slots
// ---------------------------------------------------------------------------

describe("String slots", () => {
  function mountStateful(viewFn: (props?: any, slot?: any) => void) {
    const container = document.createElement("div");
    const renderer = new HtmlRender(container);
    const engine = new Engine(renderer);
    orchestrator.setCurrentEngine(engine);
    engine.createRoot(() => { viewFn(); }, {});
    engine.render();
    return { container, engine };
  }

  it("should render a string slot on a primitive", () => {
    const App = view<void>(() => ({
      render() {
        span({ class: "label" }, "hello");
      },
    }));

    const { container } = mountStateful(App);
    expect(container.textContent).toBe("hello");
  });

  it("should render a string slot on a composite view", () => {
    const Card = view<{ title: string }>(({ props, slot }) => ({
      render() {
        div({ class: "card" }, () => {
          div({ class: "title" }, () => { text(props().title); });
          div({ class: "body" }, slot);
        });
      },
    }));

    const App = view<void>(() => ({
      render() {
        Card({ title: "Header" }, "body content");
      },
    }));

    const { container } = mountStateful(App);
    expect(container.textContent).toContain("Header");
    expect(container.textContent).toContain("body content");
  });

  it("should update string slot on re-render", () => {
    let labelState: Reactive<string>;

    const App = view<void>(({ use }) => {
      const label = use("initial");
      labelState = label;
      return {
        render() {
          span({ class: "label" }, label.get());
        },
      };
    });

    const { container, engine } = mountStateful(App);
    expect(container.textContent).toBe("initial");

    labelState!.set("updated");
    engine.render();
    expect(container.textContent).toBe("updated");
  });

  it("should produce same output as function slot with text()", () => {
    const AppString = view<void>(() => ({
      render() {
        div({ class: "a" }, "hello");
        span({ class: "b" }, "world");
      },
    }));

    const AppFunc = view<void>(() => ({
      render() {
        div({ class: "a" }, () => { text("hello"); });
        span({ class: "b" }, () => { text("world"); });
      },
    }));

    const c1 = document.createElement("div");
    const r1 = new HtmlRender(c1);
    const e1 = new Engine(r1);
    orchestrator.setCurrentEngine(e1);
    e1.createRoot(() => { AppString(); }, {});
    e1.render();

    const c2 = document.createElement("div");
    const r2 = new HtmlRender(c2);
    const e2 = new Engine(r2);
    orchestrator.setCurrentEngine(e2);
    e2.createRoot(() => { AppFunc(); }, {});
    e2.render();

    expect(c1.innerHTML).toBe(c2.innerHTML);
  });
});

// ---------------------------------------------------------------------------
// State-driven rendering
// ---------------------------------------------------------------------------

describe("State", () => {
  function mountStateful(viewFn: (props?: any, slot?: any) => void) {
    const container = document.createElement("div");
    const renderer = new HtmlRender(container);
    const engine = new Engine(renderer);
    orchestrator.setCurrentEngine(engine);
    engine.createRoot(() => { viewFn(); }, {});
    engine.render();
    return { container, engine };
  }

  it("should render initial state", () => {
    const Counter = view<void>(({ use }) => {
      const count = use(0);
      return {
        render() {
          div({ class: "counter" }, () => {
            text(count.get());
          });
        },
      };
    });

    const { container } = mountStateful(Counter);
    expect(container.textContent).toBe("0");
  });

  it("should update DOM after state.set + renderCycle", () => {
    let countState: Reactive<number>;

    const Counter = view<void>(({ use }) => {
      const count = use(0);
      countState = count;
      return {
        render() {
          text(count.get());
        },
      };
    });

    const { engine, container } = mountStateful(Counter);
    expect(container.textContent).toBe("0");

    countState!.set(42);
    engine.render();
    expect(container.textContent).toBe("42");
  });

  it("should apply state immediately on set", () => {
    let countState: Reactive<number>;

    const Counter = view<void>(({ use }) => {
      const count = use(10);
      countState = count;
      return {
        render() {
          text(count.get());
        },
      };
    });

    mountStateful(Counter);

    countState!.set(99);
    expect(countState!.get()).toBe(99);
  });

  it("should batch multiple sets into one render", () => {
    let countState: Reactive<number>;
    let renderCount = 0;

    const Counter = view<void>(({ use }) => {
      const count = use(0);
      countState = count;
      return {
        render() {
          renderCount++;
          text(count.get());
        },
      };
    });

    const { engine } = mountStateful(Counter);
    renderCount = 0;

    countState!.set(1);
    countState!.set(2);
    countState!.set(3);
    engine.render();

    expect(countState!.get()).toBe(3);
    expect(renderCount).toBe(1);
  });

  it("should chain updates through pending", () => {
    let countState: Reactive<number>;

    const Counter = view<void>(({ use }) => {
      const count = use(0);
      countState = count;
      return {
        render() {
          text(count.get());
        },
      };
    });

    const { engine, container } = mountStateful(Counter);

    countState!.update((n) => n + 1);
    countState!.update((n) => n + 1);
    countState!.update((n) => n + 1);
    engine.render();

    expect(container.textContent).toBe("3");
  });

  it("should chain async updates so each runs against the previous result", async () => {
    let countState: Reactive<number>;

    const Counter = view<void>(({ use }) => {
      const count = use(0);
      countState = count;
      return {
        render() {
          text(count.get());
        },
      };
    });

    const { engine, container } = mountStateful(Counter);

    // Without chaining both would read 0 and commit 1
    let resolveFirst!: () => void;
    let resolveSecond!: () => void;
    const firstGate = new Promise<void>((r) => { resolveFirst = r; });
    const secondGate = new Promise<void>((r) => { resolveSecond = r; });

    countState!.update(async (n) => {
      await firstGate;
      return n + 1;
    });
    countState!.update(async (n) => {
      await secondGate;
      return n + 1;
    });

    // Out-of-order resolution: second must still wait for first
    resolveSecond();
    resolveFirst();

    for (let i = 0; i < 16; i++) await Promise.resolve();

    engine.render();
    expect(countState!.get()).toBe(2);
    expect(container.textContent).toBe("2");
  });

  it("set cancels in-flight async updates", async () => {
    let countState: Reactive<number>;

    const Counter = view<void>(({ use }) => {
      const count = use(0);
      countState = count;
      return {
        render() {
          text(count.get());
        },
      };
    });

    const { engine, container } = mountStateful(Counter);

    let resolve!: () => void;
    const gate = new Promise<void>((r) => { resolve = r; });

    countState!.update(async (n) => {
      await gate;
      return n + 100; // would commit 100 if not canceled
    });

    countState!.set(7);
    expect(countState!.get()).toBe(7);

    resolve();
    await Promise.resolve();
    await Promise.resolve();

    engine.render();
    expect(countState!.get()).toBe(7);
    expect(container.textContent).toBe("7");
  });

  it("should re-render a list managed by state", () => {
    let itemsState: Reactive<string[]>;

    const Item = view<{ label: string }>((ctx) => ({
      render() {
        div({ class: "item" }, () => {
          text(ctx.props().label);
        });
      },
    }));

    const ListApp = view<void>(({ use }) => {
      const items = use<string[]>(["one", "two"]);
      itemsState = items;
      return {
        render() {
          div({ class: "list" }, () => {
            for (const item of items.get()) {
              Item({ label: item, key: item });
            }
          });
        },
      };
    });

    const { engine, container } = mountStateful(ListApp);
    expect(findByClass(container, "item").length).toBe(2);
    expect(container.textContent).toContain("one");
    expect(container.textContent).toContain("two");

    itemsState!.update((items) => [...items, "three"]);
    engine.render();
    expect(findByClass(container, "item").length).toBe(3);
    expect(container.textContent).toContain("three");

    itemsState!.update((items) => items.filter((i) => i !== "two"));
    engine.render();
    expect(findByClass(container, "item").length).toBe(2);
    expect(container.textContent).not.toContain("two");
  });

  it("should handle state-driven conditional rendering", () => {
    let editingState: Reactive<boolean>;

    const CondApp = view<void>(({ use }) => {
      const editing = use(false);
      editingState = editing;
      return {
        render() {
          if (editing.get()) {
            input({ class: "editor", value: "hello" });
          } else {
            div(
              { class: "display", on: { click: () => editing.set(true) } },
              "click to edit",
            );
          }
        },
      };
    });

    const { engine, container } = mountStateful(CondApp);
    expect(findByClass(container, "display").length).toBe(1);
    expect(container.getElementsByTagName("input").length).toBe(0);

    editingState!.set(true);
    engine.render();
    expect(findByClass(container, "display").length).toBe(0);
    expect(container.getElementsByTagName("input").length).toBe(1);

    editingState!.set(false);
    engine.render();
    expect(findByClass(container, "display").length).toBe(1);
    expect(container.getElementsByTagName("input").length).toBe(0);
  });

  it("should not re-insert a disposed branch on unrelated parent re-render", () => {
    const auth = store.new<{ user: number | null }>({ user: null });
    const route = store.new("/");
    const submitting = store.new(false);

    const Login = view<void>(({ use }) => {
      const s = use(submitting);
      return {
        render() {
          div({ class: "login" }, s.get() ? "submitting" : "idle");
        },
      };
    });
    const Hub = view<void>(() => ({
      render() { div({ class: "hub" }, "hub"); },
    }));

    const App = view<void>(({ use }) => {
      const a = use(auth);
      const r = use(route);
      return {
        render() {
          div({ id: "router" }, () => {
            void r.get();
            if (!a.get().user) Login();
            else Hub();
          });
        },
      };
    });

    const { engine, container } = mountStateful(App);
    expect(findByClass(container, "login").length).toBe(1);

    // Submit flow in one batch
    submitting.set(true);
    auth.set({ user: 1 });
    submitting.set(false);
    engine.render();
    expect(findByClass(container, "login").length).toBe(0);
    expect(findByClass(container, "hub").length).toBe(1);

    route.set("/");
    engine.render();
    expect(findByClass(container, "login").length).toBe(0);
    expect(findByClass(container, "hub").length).toBe(1);
  });

  it("should create SVG elements in the SVG namespace", () => {
    const path = html("path");
    const circle = html("circle");

    const App = view<void>(() => ({
      render() {
        div({ class: "wrap" }, () => {
          svg({ viewBox: "0 0 24 24", width: 24, height: 24 }, () => {
            path({ d: "M1 1 L10 10" });
            circle({ cx: 5, cy: 5, r: 3 });
          });
        });
      },
    }));

    const { container } = mountStateful(App);
    const SVG_NS = "http://www.w3.org/2000/svg";
    const wrap = findByClass(container, "wrap")[0]!;
    const svgEl = wrap.children[0]!;
    expect(svgEl.namespaceURI).toBe(SVG_NS);
    expect(svgEl.tagName.toLowerCase()).toBe("svg");
    expect(svgEl.getAttribute("viewBox")).toBe("0 0 24 24");

    expect(svgEl.children.length).toBe(2);
    const pathEl = svgEl.children[0]!;
    const circleEl = svgEl.children[1]!;
    expect(pathEl.namespaceURI).toBe(SVG_NS);
    expect(pathEl.tagName.toLowerCase()).toBe("path");
    expect(pathEl.getAttribute("d")).toBe("M1 1 L10 10");
    expect(circleEl.namespaceURI).toBe(SVG_NS);
    expect(circleEl.getAttribute("r")).toBe("3");

    // The surrounding div stays in HTML namespace.
    expect(wrap.namespaceURI).toBe("http://www.w3.org/1999/xhtml");
  });

  it("should not remove parent DOM when disposing an F_TEXT_CONTENT text child", () => {
    const phase = store.new<"loading" | "loaded">("loading");

    const Panel = view<void>(({ use }) => {
      const p = use(phase);
      return {
        render() {
          // A: text child (F_TEXT_CONTENT). B: nested div — disposing the text must not remove .slot
          div({ class: "page" }, () => {
            if (p.get() === "loading") {
              div({ class: "slot" }, () => { text("Loading"); });
            } else {
              div({ class: "slot" }, () => {
                div({ class: "inner" }, () => { text("HERO"); });
              });
            }
            div({ class: "after" }, () => { text("AFTER"); });
          });
        },
      };
    });

    const { engine, container } = mountStateful(Panel);
    const page = findByClass(container, "page")[0]!;
    expect(page.children.length).toBe(2);
    expect((page.children[0] as HTMLElement).className).toBe("slot");
    expect((page.children[1] as HTMLElement).className).toBe("after");

    phase.set("loaded");
    engine.render();

    expect(page.children.length).toBe(2);
    const slot = page.children[0] as HTMLElement;
    const after = page.children[1] as HTMLElement;
    expect(slot.className).toBe("slot");
    expect(after.className).toBe("after");
    expect(slot.children.length).toBe(1);
    expect((slot.children[0] as HTMLElement).className).toBe("inner");
    expect((slot.children[0] as HTMLElement).textContent).toBe("HERO");
  });

  it("growing children inside a view mounted by a parent switch, with onMount-driven state", async () => {
    const authed = store.new(false);

    const Hub = view<void>(({ use }) => {
      const loading = use(true);
      const items = use<string[]>([]);
      return {
        onMount() {
          queueMicrotask(() => {
            items.set(["a", "b", "c"]);
            loading.set(false);
          });
        },
        render() {
          div({ class: "page" }, () => {
            div({ class: "header" }, () => { text("HEADER"); });
            if (loading.get()) {
              div({ class: "spinner" }, () => { text("Loading"); });
              return;
            }
            div({ class: "hero" }, () => { text("HERO"); });
            div({ class: "eyebrow" }, () => { text("EYEBROW"); });
            for (const it of items.get()) {
              div({ class: "item" }, () => { text(it); });
            }
          });
        },
      };
    });

    const Login = view<void>(() => ({
      render() { div({ class: "login" }, () => { text("LOGIN"); }); },
    }));

    const App = view<void>(({ use }) => {
      const a = use(authed);
      return {
        render() {
          div({ id: "router" }, () => {
            if (!a.get()) Login();
            else Hub();
          });
        },
      };
    });

    const { engine, container } = mountStateful(App);
    expect(findByClass(container, "login").length).toBe(1);
    expect(findByClass(container, "page").length).toBe(0);

    authed.set(true);
    engine.render();
    const page1 = findByClass(container, "page")[0]!;
    expect(page1.children.length).toBe(2);

    await Promise.resolve();
    engine.render();

    const page = findByClass(container, "page")[0]!;
    expect(page.children.length).toBe(6);
    expect((page.children[0] as HTMLElement).className).toBe("header");
    expect((page.children[1] as HTMLElement).className).toBe("hero");
    expect((page.children[2] as HTMLElement).className).toBe("eyebrow");
    expect((page.children[3] as HTMLElement).className).toBe("item");
    expect((page.children[4] as HTMLElement).className).toBe("item");
    expect((page.children[5] as HTMLElement).className).toBe("item");
  });

  it("should grow non-keyed child list with in-place patch at middle index", () => {
    const phase = store.new<"loading" | "loaded">("loading");

    const App = view<void>(({ use }) => {
      const p = use(phase);
      return {
        render() {
          div({ class: "page" }, () => {
            div({ class: "header" }, () => { text("HEADER"); });
            if (p.get() === "loading") {
              div({ class: "spinner" }, () => { text("Loading"); });
              return;
            }
            div({ class: "hero" }, () => { text("HERO"); });
            div({ class: "eyebrow" }, () => { text("EYEBROW"); });
            div({ class: "empty" }, () => { text("EMPTY"); });
          });
        },
      };
    });

    const { engine, container } = mountStateful(App);
    const page = findByClass(container, "page")[0]!;
    expect(page.children.length).toBe(2);
    expect((page.children[0] as HTMLElement).className).toBe("header");
    expect((page.children[1] as HTMLElement).className).toBe("spinner");

    phase.set("loaded");
    engine.render();

    expect(page.children.length).toBe(4);
    const c0 = page.children[0] as HTMLElement;
    const c1 = page.children[1] as HTMLElement;
    const c2 = page.children[2] as HTMLElement;
    const c3 = page.children[3] as HTMLElement;
    expect(c0.className).toBe("header");
    expect(c1.className).toBe("hero");
    expect(c1.textContent).toBe("HERO");
    expect(c2.className).toBe("eyebrow");
    expect(c2.textContent).toBe("EYEBROW");
    expect(c3.className).toBe("empty");
    expect(c3.textContent).toBe("EMPTY");
  });

  it("should work with JSON renderer", () => {
    let countState: Reactive<number>;

    const Counter = view<void>(({ use }) => {
      const count = use(0);
      countState = count;
      return {
        render() {
          text(count.get());
        },
      };
    });

    const renderer = new JsonRender();
    const engine = new Engine(renderer);
    orchestrator.setCurrentEngine(engine);
    engine.createRoot(() => { Counter(); }, {});
    engine.render();

    const texts = findJsonNodes(renderer.root!, "text");
    expect(texts[0]!.props.content).toBe(0);

    countState!.set(7);
    engine.render();
    const texts2 = findJsonNodes(renderer.root!, "text");
    expect(texts2[0]!.props.content).toBe(7);
  });

  it("should work with String renderer", () => {
    let countState: Reactive<number>;

    const Counter = view<void>(({ use }) => {
      const count = use(0);
      countState = count;
      return {
        render() {
          text(count.get());
        },
      };
    });

    const renderer = new HtmlStringRender();
    const engine = new Engine(renderer);
    orchestrator.setCurrentEngine(engine);
    engine.createRoot(() => { Counter(); }, {});
    engine.render();

    expect(renderer.renderToString()).toBe("0");

    countState!.set(99);
    engine.render();
    expect(renderer.renderToString()).toBe("99");
  });

  it("should render children through composite view slot", () => {
    const Card = view<{ title: string }>(({ props, slot }) => ({
      render() {
        div({ class: "card" }, () => {
          div({ class: "card-title" }, () => {
            text(props().title);
          });
          div({ class: "card-body" }, slot);
        });
      },
    }));

    const SlotApp = view<void>(() => ({
      render() {
        Card({ title: "Hello" }, () => {
          span({ class: "child" }, "child content");
        });
      },
    }));

    const { container } = mountStateful(SlotApp);

    expect(findByClass(container, "card").length).toBe(1);
    expect(findByClass(container, "card-title").length).toBe(1);
    expect(findByClass(container, "card-body").length).toBe(1);
    expect(findByClass(container, "child").length).toBe(1);
    expect(container.textContent).toContain("Hello");
    expect(container.textContent).toContain("child content");
  });

  it("should propagate child prop changes through composite slot", () => {
    let activeState: Reactive<string | null>;

    const Wrapper = view<{ label: string }>(({ props, slot }) => ({
      render() {
        div({ class: "wrapper" }, () => {
          text(props().label);
          div({ class: "body" }, slot);
        });
      },
    }));

    const Item = view<{ id: string; highlight: boolean }>(({ props }) => ({
      render() {
        div({ class: props().highlight ? "item active" : "item" }, () => {
          text(props().id);
        });
      },
    }));

    const PropApp = view<void>(({ use }) => {
      const active = use<string | null>(null);
      activeState = active;
      return {
        render() {
          const a = active.get();
          Wrapper({ label: "list" }, () => {
            for (const id of ["X", "Y", "Z"]) {
              Item({ key: id, id, highlight: a === id });
            }
          });
        },
      };
    });

    const { container, engine } = mountStateful(PropApp);
    expect(findByClass(container, "active").length).toBe(0);
    expect(findByClass(container, "item").length).toBe(3);

    activeState!.set("Y");
    engine.render();
    expect(findByClass(container, "active").length).toBe(1);
    expect(findByClass(container, "active")[0]!.textContent).toBe("Y");

    activeState!.set("Z");
    engine.render();
    expect(findByClass(container, "active").length).toBe(1);
    expect(findByClass(container, "active")[0]!.textContent).toBe("Z");

    activeState!.set(null);
    engine.render();
    expect(findByClass(container, "active").length).toBe(0);
  });

  it("should update children through composite view slot on re-render", () => {
    let itemsState: Reactive<string[]>;

    const Card = view<{ title: string }>(({ props, slot }) => ({
      render() {
        div({ class: "card" }, () => {
          div({ class: "card-title" }, () => {
            text(props().title);
          });
          div({ class: "card-body" }, slot);
        });
      },
    }));

    const CardApp = view<void>(({ use }) => {
      const items = use<string[]>(["one", "two"]);
      itemsState = items;
      return {
        render() {
          Card({ title: "List" }, () => {
            for (const item of items.get()) {
              div({ class: "item", key: item }, () => {
                text(item);
              });
            }
          });
        },
      };
    });

    const { container, engine } = mountStateful(CardApp);

    expect(findByClass(container, "item").length).toBe(2);
    expect(container.textContent).toContain("one");
    expect(container.textContent).toContain("two");

    itemsState!.update((items) => [...items, "three"]);
    engine.render();

    expect(findByClass(container, "item").length).toBe(3);
    expect(container.textContent).toContain("three");

    itemsState!.set(["only"]);
    engine.render();

    expect(findByClass(container, "item").length).toBe(1);
    expect(container.textContent).toContain("only");
    expect(container.textContent).not.toContain("one");
  });

  it("should preserve DOM order when switching viewFn on keyed children", () => {
    let editingState: Reactive<string | null>;

    const Display = view<{ label: string }>(({ props }) => ({
      render() {
        div({ class: "display" }, () => {
          text(props().label);
        });
      },
    }));

    const Editor = view<{ label: string }>(({ props }) => ({
      render() {
        input({ class: "editor", value: props().label });
      },
    }));

    const SwitchApp = view<void>(({ use }) => {
      const editing = use<string | null>(null);
      editingState = editing;
      return {
        render() {
          div({ class: "list" }, () => {
            for (const id of ["A", "B", "C"]) {
              if (editing.get() === id) {
                Editor({ key: id, label: id });
              } else {
                Display({ key: id, label: id });
              }
            }
          });
        },
      };
    });

    const { container, engine } = mountStateful(SwitchApp);
    const list = findByClass(container, "list")[0]!;

    expect(list.textContent).toBe("ABC");

    editingState!.set("B");
    engine.render();
    const displays = findByClass(list, "display");
    const editors = list.getElementsByTagName("input");
    expect(displays.length).toBe(2);
    expect(editors.length).toBe(1);
    expect(displays[0]!.textContent).toBe("A");
    expect(displays[1]!.textContent).toBe("C");
    expect(
      displays[0]!.compareDocumentPosition(editors[0]!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      editors[0]!.compareDocumentPosition(displays[1]!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    editingState!.set(null);
    engine.render();
    expect(list.textContent).toBe("ABC");

    editingState!.set("A");
    engine.render();
    {
      const d = findByClass(list, "display");
      expect(d.length).toBe(2);
      expect(d[0]!.textContent).toBe("B");
      expect(d[1]!.textContent).toBe("C");
    }

    editingState!.set("C");
    engine.render();
    {
      const d = findByClass(list, "display");
      expect(d.length).toBe(2);
      expect(d[0]!.textContent).toBe("A");
      expect(d[1]!.textContent).toBe("B");
      const e = list.getElementsByTagName("input");
      expect(e.length).toBe(1);
    }
    const aDiv = findByClass(list, "display")[0]!;
    const bDiv = findByClass(list, "display")[1]!;
    expect(
      aDiv.compareDocumentPosition(bDiv) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("should preserve DOM order after reorder then viewFn switch", () => {
    let listState: Reactive<string[]>;
    let editingState: Reactive<string | null>;

    const Display = view<{ label: string }>(({ props }) => ({
      render() {
        div({ class: "display" }, () => {
          text(props().label);
        });
      },
    }));
    const Editor = view<{ label: string }>(({ props }) => ({
      render() {
        input({ class: "editor", value: props().label });
      },
    }));

    const ReorderApp = view<void>(({ use }) => {
      const items = use(["A", "B", "C"]);
      const editing = use<string | null>(null);
      listState = items;
      editingState = editing;
      return {
        render() {
          div({ class: "list" }, () => {
            for (const id of items.get()) {
              if (editing.get() === id) {
                Editor({ key: id, label: id });
              } else {
                Display({ key: id, label: id });
              }
            }
          });
        },
      };
    });

    const { container, engine } = mountStateful(ReorderApp);
    const list = findByClass(container, "list")[0]!;
    expect(list.textContent).toBe("ABC");

    listState!.set(["B", "C", "A"]);
    engine.render();
    expect(list.textContent).toBe("BCA");

    editingState!.set("B");
    engine.render();
    {
      const d = findByClass(list, "display");
      expect(d.length).toBe(2);
      expect(d[0]!.textContent).toBe("C");
      expect(d[1]!.textContent).toBe("A");
      const e = list.getElementsByTagName("input");
      expect(e.length).toBe(1);
      expect(
        e[0]!.compareDocumentPosition(d[0]!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }

    editingState!.set(null);
    engine.render();
    expect(list.textContent).toBe("BCA");
  });

  it("should reorder DOM when keyed children swap positions", () => {
    type RowData = { id: number; label: string };
    let listState: Reactive<RowData[]>;

    const Row = view<{ item: RowData }>((ctx) => ({
      shouldUpdate(next: { item: RowData }) {
        return next.item.label !== ctx.props().item.label;
      },
      render() {
        div({ class: "row" }, () => {
          text(ctx.props().item.label);
        });
      },
    }));

    const SwapApp = view<void>(({ use }) => {
      const items = use<RowData[]>([
        { id: 1, label: "A" },
        { id: 2, label: "B" },
        { id: 3, label: "C" },
        { id: 4, label: "D" },
        { id: 5, label: "E" },
      ]);
      listState = items;
      return {
        render() {
          div({ class: "list" }, () => {
            for (const item of items.get()) {
              Row({ key: item.id, item });
            }
          });
        },
      };
    });

    const { container, engine } = mountStateful(SwapApp);
    expect(container.textContent).toBe("ABCDE");

    const data = listState!.get();
    const next = [...data];
    const tmp = next[1]!;
    next[1] = next[3]!;
    next[3] = tmp;
    listState!.set(next);
    engine.render();

    expect(container.textContent).toBe("ADCBE");
  });
});

// ---------------------------------------------------------------------------
// Drag/swipe API surface — pointer fields, ref, dispose, pointerCancel
// ---------------------------------------------------------------------------

describe("Drag/swipe API surface", () => {
  it("exposes pointerId, pointerType, button, currentTarget on PointerEventData", () => {
    let received: any = null;
    const App = view<void>(() => ({
      render() {
        div({
          class: "card",
          on: {
            pointerDown: (e) => {
              received = e;
            },
          },
        });
      },
    }));

    const c = document.createElement("div");
    const r = new HtmlRender(c);
    const e = new Engine(r);
    orchestrator.setCurrentEngine(e);
    e.createRoot(() => { App(); }, {});
    e.render();

    const card = c.querySelector(".card")! as HTMLElement;
    const evt = new (win as Wildcard).PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 7,
      pointerType: "touch",
      button: 0,
      buttons: 1,
      clientX: 100,
      clientY: 200,
    });
    card.dispatchEvent(evt);

    expect(received).not.toBeNull();
    expect(received.x).toBe(100);
    expect(received.y).toBe(200);
    expect(received.pointerId).toBe(7);
    expect(received.pointerType).toBe("touch");
    expect(received.button).toBe(0);
    expect(received.buttons).toBe(1);
    expect(received.currentTarget).toBe(card);
    expect(typeof received.capture).toBe("function");
    expect(typeof received.release).toBe("function");
    expect(received.nativeEvent).toBe(evt);
  });

  it("binds mouseDown with a PointerEventData whose preventDefault cancels the mousedown", () => {
    let received: any = null;
    const App = view<void>(() => ({
      render() {
        div({
          class: "item",
          on: {
            mouseDown: (e) => {
              received = e;
              e.preventDefault();
            },
          },
        });
      },
    }));

    const c = document.createElement("div");
    const r = new HtmlRender(c);
    const e = new Engine(r);
    orchestrator.setCurrentEngine(e);
    e.createRoot(() => { App(); }, {});
    e.render();

    const item = c.querySelector(".item")! as HTMLElement;
    const evt = new (win as Wildcard).MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
      button: 0,
      buttons: 1,
      clientX: 10,
      clientY: 20,
    });
    item.dispatchEvent(evt);

    expect(received).not.toBeNull();
    expect(received.x).toBe(10);
    expect(received.y).toBe(20);
    expect(received.button).toBe(0);
    // A mouse event has no pointer: no id to capture.
    expect(received.pointerId).toBe(-1);
    expect(received.pointerType).toBe("");
    expect(received.currentTarget).toBe(item);
    expect(received.nativeEvent).toBe(evt);
    expect(evt.defaultPrevented).toBe(true);
  });

  it("e.capture() calls setPointerCapture on currentTarget with the pointerId", () => {
    const captured: number[] = [];
    const App = view<void>(() => ({
      render() {
        div({
          class: "card",
          on: {
            pointerDown: (e) => {
              e.capture();
            },
          },
        });
      },
    }));

    const c = document.createElement("div");
    const r = new HtmlRender(c);
    const e = new Engine(r);
    orchestrator.setCurrentEngine(e);
    e.createRoot(() => { App(); }, {});
    e.render();

    const card = c.querySelector(".card")! as HTMLElement;
    // happy-dom may or may not implement setPointerCapture; stub it to observe.
    (card as Wildcard).setPointerCapture = (id: number) => {
      captured.push(id);
    };

    const evt = new (win as Wildcard).PointerEvent("pointerdown", {
      bubbles: true,
      pointerId: 42,
      pointerType: "touch",
    });
    card.dispatchEvent(evt);

    expect(captured).toEqual([42]);
  });

  it("fires onPointerCancel handlers", () => {
    let cancelled = false;
    const App = view<void>(() => ({
      render() {
        div({
          class: "card",
          on: {
            pointerCancel: () => {
              cancelled = true;
            },
          },
        });
      },
    }));

    const c = document.createElement("div");
    const r = new HtmlRender(c);
    const eng = new Engine(r);
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(() => { App(); }, {});
    eng.render();

    const card = c.querySelector(".card")! as HTMLElement;
    const evt = new (win as Wildcard).PointerEvent("pointercancel", {
      bubbles: true,
      pointerId: 1,
    });
    card.dispatchEvent(evt);

    expect(cancelled).toBe(true);
  });

  it("ref callback fires with element after mount and null on unmount", () => {
    const calls: Array<Element | null> = [];
    const refCb = (el: Element | null) => {
      calls.push(el);
    };

    const show = store.new(true);
    const App = view<void>(({ use }) => {
      const visible = use(show);
      return {
        render() {
          if (visible.get()) {
            div({ class: "tracked", ref: refCb });
          }
        },
      };
    });

    const c = document.createElement("div");
    const r = new HtmlRender(c);
    const eng = new Engine(r);
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(() => { App(); }, {});
    eng.render();

    expect(calls.length).toBe(1);
    expect(calls[0]).toBe(c.querySelector(".tracked"));

    show.set(false);
    eng.render();

    expect(calls.length).toBe(2);
    expect(calls[1]).toBeNull();
  });

  it("ref reassignment detaches old and attaches new", () => {
    const oldCalls: Array<Element | null> = [];
    const newCalls: Array<Element | null> = [];
    const oldRef = (el: Element | null) => oldCalls.push(el);
    const newRef = (el: Element | null) => newCalls.push(el);

    const useNew = store.new(false);
    const App = view<void>(({ use }) => {
      const flip = use(useNew);
      return {
        render() {
          div({ class: "tracked", ref: flip.get() ? newRef : oldRef });
        },
      };
    });

    const c = document.createElement("div");
    const r = new HtmlRender(c);
    const eng = new Engine(r);
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(() => { App(); }, {});
    eng.render();

    expect(oldCalls.length).toBe(1);
    expect(newCalls.length).toBe(0);

    useNew.set(true);
    eng.render();

    expect(oldCalls.length).toBe(2);
    expect(oldCalls[1]).toBeNull();
    expect(newCalls.length).toBe(1);
    expect(newCalls[0]).toBe(c.querySelector(".tracked"));
  });

  it("ref is not written to the DOM as an attribute", () => {
    const App = view<void>(() => ({
      render() {
        div({ class: "tracked", ref: () => {} });
      },
    }));

    const c = document.createElement("div");
    const r = new HtmlRender(c);
    const eng = new Engine(r);
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(() => { App(); }, {});
    eng.render();

    const el = c.querySelector(".tracked")!;
    expect(el.getAttribute("ref")).toBeNull();
  });

  it("dispose() runs once when a view leaves the tree", () => {
    let disposed = 0;

    const Inner = view<void>(() => ({
      render() {
        span(_, "inner");
      },
      dispose() {
        disposed++;
      },
    }));

    const visible = store.new(true);
    const App = view<void>(({ use }) => {
      const v = use(visible);
      return {
        render() {
          if (v.get()) Inner();
        },
      };
    });

    const c = document.createElement("div");
    const r = new HtmlRender(c);
    const eng = new Engine(r);
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(() => { App(); }, {});
    eng.render();

    expect(disposed).toBe(0);

    visible.set(false);
    eng.render();

    expect(disposed).toBe(1);
  });

  it("primitive accepts a { current } ref object", () => {
    const elRef: { current: Element | null } = { current: null };

    const App = view<void>(() => ({
      render() {
        div({ class: "tracked", ref: elRef });
      },
    }));

    const c = document.createElement("div");
    const r = new HtmlRender(c);
    const eng = new Engine(r);
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(() => { App(); }, {});
    eng.render();

    expect(elRef.current).toBe(c.querySelector(".tracked"));
  });

  it("primitive ref object is nulled on unmount", () => {
    const elRef: { current: Element | null } = { current: null };

    const visible = store.new(true);
    const App = view<void>(({ use }) => {
      const v = use(visible);
      return {
        render() {
          if (v.get()) div({ class: "tracked", ref: elRef });
        },
      };
    });

    const c = document.createElement("div");
    const r = new HtmlRender(c);
    const eng = new Engine(r);
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(() => { App(); }, {});
    eng.render();
    expect(elRef.current).not.toBeNull();

    visible.set(false);
    eng.render();
    expect(elRef.current).toBeNull();
  });

  it("composite view exposes api through a consumer-supplied ref object", () => {
    type CounterApi = { increment: () => number; current: () => number };

    const Counter = view<void, CounterApi>(({ use, ref }) => {
      const count = use(0);
      ref({
        increment: () => {
          count.update((n) => n + 1);
          return count.get();
        },
        current: () => count.get(),
      });
      return {
        render() {
          span(_, String(count.get()));
        },
      };
    });

    const api: { current: CounterApi | null } = { current: null };
    const App = view<void>(() => ({
      render() {
        Counter({ ref: api });
      },
    }));

    const c = document.createElement("div");
    const r = new HtmlRender(c);
    const eng = new Engine(r);
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(() => { App(); }, {});
    eng.render();

    expect(api.current).not.toBeNull();
    expect(api.current!.current()).toBe(0);
    expect(api.current!.increment()).toBe(1);
    expect(api.current!.current()).toBe(1);
  });

  it("composite view exposes api through a callback ref", () => {
    type Api = { ping: () => string };
    const seen: Array<Api | null> = [];

    const Pong = view<void, Api>(({ ref }) => {
      ref({ ping: () => "pong" });
      return {
        render() { span(_, "p"); },
      };
    });

    const App = view<void>(() => ({
      render() {
        Pong({ ref: (api) => { seen.push(api); } });
      },
    }));

    const c = document.createElement("div");
    const r = new HtmlRender(c);
    const eng = new Engine(r);
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(() => { App(); }, {});
    eng.render();

    expect(seen.length).toBe(1);
    expect(seen[0]!.ping()).toBe("pong");
  });

  it("composite consumer-ref migrates when the parent swaps refs between renders", () => {
    type Api = { hello: () => string };

    const Greeter = view<void, Api>(({ ref }) => {
      ref({ hello: () => "hi" });
      return { render() { span(_, "g"); } };
    });

    const refA: { current: Api | null } = { current: null };
    const refB: { current: Api | null } = { current: null };
    const useB = store.new(false);

    const App = view<void>(({ use }) => {
      const flip = use(useB);
      return {
        render() {
          Greeter({ ref: flip.get() ? refB : refA });
        },
      };
    });

    const c = document.createElement("div");
    const r = new HtmlRender(c);
    const eng = new Engine(r);
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(() => { App(); }, {});
    eng.render();

    expect(refA.current?.hello()).toBe("hi");
    expect(refB.current).toBeNull();

    useB.set(true);
    eng.render();

    expect(refA.current).toBeNull();
    expect(refB.current?.hello()).toBe("hi");
  });

  it("composite consumer-ref is nulled on unmount", () => {
    type Api = { hi: () => string };
    const ref: { current: Api | null } = { current: null };

    const Inner = view<void, Api>(({ ref }) => {
      ref({ hi: () => "ok" });
      return { render() { span(_, "i"); } };
    });

    const visible = store.new(true);
    const App = view<void>(({ use }) => {
      const v = use(visible);
      return {
        render() {
          if (v.get()) Inner({ ref });
        },
      };
    });

    const c = document.createElement("div");
    const r = new HtmlRender(c);
    const eng = new Engine(r);
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(() => { App(); }, {});
    eng.render();

    expect(ref.current?.hi()).toBe("ok");

    visible.set(false);
    eng.render();

    expect(ref.current).toBeNull();
  });

  it("ctx.ref() called from onMount is propagated to the consumer's ref", () => {
    type Api = { ready: boolean };
    const ref: { current: Api | null } = { current: null };

    const Late = view<void, Api>(({ ref: setRef }) => ({
      onMount() {
        setRef({ ready: true });
      },
      render() {
        span(_, "late");
      },
    }));

    const App = view<void>(() => ({
      render() { Late({ ref }); },
    }));

    const c = document.createElement("div");
    const r = new HtmlRender(c);
    const eng = new Engine(r);
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(() => { App(); }, {});
    eng.render();

    expect(ref.current?.ready).toBe(true);
  });

});

// ---------------------------------------------------------------------------
// Fresh subtree mounting
// ---------------------------------------------------------------------------

describe("Fresh subtree mounting", () => {
  function mount(app: () => void, c = document.createElement("div")) {
    const eng = new Engine(new HtmlRender(c), () => {});
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(app, {});
    eng.render();
    return { c, eng };
  }

  // Two top-level primitives per composite
  const Pair = view<{ id: string }>(({ props }) => ({
    render() {
      span(_, `${props().id}1`);
      span(_, `${props().id}2`);
    },
  }));

  it("inserts a keyed run in the middle before the tail", () => {
    let ids: Reactive<string[]>;
    const App = view(({ use }) => {
      ids = use(["a", "b", "e"]);
      return {
        render() {
          div(_, () => {
            for (const id of ids.get()) Pair({ key: id, id });
          });
        },
      };
    });
    const { c, eng } = mount(() => App());
    ids!.set(["a", "b", "c", "d", "e"]);
    eng.render();
    expect(c.textContent).toBe("a1a2b1b2c1c2d1d2e1e2");
  });

  it("appends a non-keyed run before a following sibling element", () => {
    let n: Reactive<number>;
    const List = view<{ n: number }>(({ props }) => ({
      render() {
        for (let i = 0; i < props().n; i++) Pair({ id: String(i) });
      },
    }));
    const App = view(({ use }) => {
      n = use(1);
      return {
        render() {
          div(_, () => {
            List({ n: n.get() });
            span(_, "end");
          });
        },
      };
    });
    const { c, eng } = mount(() => App());
    n!.set(3);
    eng.render();
    expect(c.textContent).toBe("010211122122end");
  });

  it("builds each new subtree detached and inserts it into the live parent once", () => {
    let rows: Reactive<number[]>;
    const App = view(({ use }) => {
      rows = use<number[]>([]);
      return {
        render() {
          div({ class: "list" }, () => {
            for (const r of rows.get()) {
              div({ key: r, class: "row" }, () => {
                span(_, String(r));
                span(_, "x");
              });
            }
          });
        },
      };
    });
    const { c, eng } = mount(() => App());
    const list = findByClass(c, "list")[0]!;
    const inserted: number[] = [];
    const origInsert = list.insertBefore.bind(list);
    const origAppend = list.appendChild.bind(list);
    list.insertBefore = ((node: Node, ref: Node | null) => {
      inserted.push(node.childNodes.length);
      return origInsert(node, ref);
    }) as typeof list.insertBefore;
    list.appendChild = ((node: Node) => {
      inserted.push(node.childNodes.length);
      return origAppend(node);
    }) as typeof list.appendChild;

    rows!.set([1, 2, 3]);
    eng.render();
    expect(inserted).toEqual([2, 2, 2]);
    expect(list.textContent).toBe("1x2x3x");
  });

  it("fires element refs only after the whole subtree is attached", () => {
    const seen: boolean[] = [];
    const c = document.createElement("div");
    const App = view(() => ({
      render() {
        div(_, () => {
          div(_, () => {
            span({ ref: (el: Element | null) => { if (el) seen.push(c.contains(el)); } }, "deep");
          });
        });
      },
    }));
    mount(() => App(), c);
    expect(seen).toEqual([true]);
  });

  it("re-renders an ancestor whose store a descendant sets during init", () => {
    const s = store.new("initial");
    const Child = view(() => {
      s.set("from-child");
      return { render() {} };
    });
    const Parent = view(({ use }) => {
      const v = use(s);
      return {
        render() {
          div({ class: "p" }, v.get());
          Child();
        },
      };
    });
    const { c, eng } = mount(() => Parent());
    eng.render();
    expect(findByClass(c, "p")[0]!.textContent).toBe("from-child");
  });

  it("fires onMount parent-first, children in document order", () => {
    const order: string[] = [];
    const Leaf = view<{ id: string }>(({ props }) => ({
      onMount() { order.push(props().id); },
      render() { span(_, props().id); },
    }));
    const Branch = view<{ id: string }>(({ props }) => ({
      onMount() { order.push(props().id); },
      render() {
        Leaf({ id: `${props().id}.1` });
        Leaf({ id: `${props().id}.2` });
      },
    }));
    mount(() => {
      Branch({ id: "a" });
      Branch({ id: "b" });
    });
    expect(order).toEqual(["a", "a.1", "a.2", "b", "b.1", "b.2"]);
  });
});

// ---------------------------------------------------------------------------
// Helper for JSON tests
// ---------------------------------------------------------------------------

function findJsonNodes(node: JsonNode, type: string): JsonNode[] {
  const results: JsonNode[] = [];
  if (node.type === type) results.push(node);
  for (const child of node.children) {
    results.push(...findJsonNodes(child, type));
  }
  return results;
}

// ---------------------------------------------------------------------------
// Children going to none and back
// ---------------------------------------------------------------------------

describe("Children that go to none and back", () => {
  function mount(app: () => void, c = document.createElement("div")) {
    const eng = new Engine(new HtmlRender(c), () => {});
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(app, {});
    eng.render();
    return { c, eng };
  }

  it("mounts an element's new children after it had none", () => {
    let items: Reactive<string[]>;
    const App = view(({ use }) => {
      items = use(["a", "b"]);
      return {
        render() {
          div({ class: "list" }, () => {
            for (const id of items.get()) span({ key: id }, id);
          });
        },
      };
    });
    const { c, eng } = mount(() => App());
    expect(c.textContent).toBe("ab");
    items!.set([]);
    eng.render();
    expect(c.textContent).toBe("");
    items!.set(["c"]);
    eng.render();
    expect(c.querySelector(".list")!.textContent).toBe("c");
  });

  it("mounts an element's new unkeyed child after it had none", () => {
    let on: Reactive<boolean>;
    const App = view(({ use }) => {
      on = use(true);
      return {
        render() {
          div({ class: "host" }, () => {
            if (on.get()) input({ class: "field" });
          });
        },
      };
    });
    const { c, eng } = mount(() => App());
    on!.set(false);
    eng.render();
    expect(c.querySelector(".field")).toBeNull();
    on!.set(true);
    eng.render();
    expect(c.querySelector(".field")).not.toBeNull();
  });

  it("mounts a composite's new children after it rendered nothing", () => {
    let on: Reactive<boolean>;
    const Maybe = view(({ use }) => {
      on = use(true);
      return {
        render() {
          if (on.get()) span(_, "here");
        },
      };
    });
    const { c, eng } = mount(() => div(_, () => Maybe()));
    expect(c.textContent).toBe("here");
    on!.set(false);
    eng.render();
    expect(c.textContent).toBe("");
    on!.set(true);
    eng.render();
    expect(c.textContent).toBe("here");
  });
});

// ---------------------------------------------------------------------------
// Key event payload
// ---------------------------------------------------------------------------

describe("Key events", () => {
  it("carry the modifier keys", () => {
    const got: any[] = [];
    const App = view<void>(() => ({
      render() {
        input({ class: "field", on: { keyDown: (e) => got.push(e) } });
      },
    }));
    const c = document.createElement("div");
    const eng = new Engine(new HtmlRender(c), () => {});
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(() => { App(); }, {});
    eng.render();

    const field = c.querySelector(".field")!;
    const KeyboardEvent = (win as Wildcard).KeyboardEvent;
    field.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "ArrowUp", code: "ArrowUp", altKey: true }));
    field.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "k", code: "KeyK", ctrlKey: true, metaKey: true, shiftKey: true }));

    expect(got.map((e) => [e.key, e.altKey, e.ctrlKey, e.metaKey, e.shiftKey])).toEqual([
      ["ArrowUp", true, false, false, false],
      ["k", false, true, true, true],
    ]);
  });
});

// ---------------------------------------------------------------------------
// Key events during an IME composition
// ---------------------------------------------------------------------------

describe("Key events", () => {
  it("say whether they are part of an IME composition", () => {
    const got: boolean[] = [];
    const App = view<void>(() => ({
      render() {
        input({ class: "field", on: { keyDown: (e) => got.push(e.isComposing) } });
      },
    }));
    const c = document.createElement("div");
    const eng = new Engine(new HtmlRender(c), () => {});
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(() => { App(); }, {});
    eng.render();

    const field = c.querySelector(".field")!;
    const KeyboardEvent = (win as Wildcard).KeyboardEvent;
    field.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Enter", isComposing: true }));
    field.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Enter" }));
    expect(got).toEqual([true, false]);
  });
});

// ---------------------------------------------------------------------------
// Input event payload
// ---------------------------------------------------------------------------

describe("Input events", () => {
  it("say what kind of edit made them", () => {
    const got: string[] = [];
    const App = view<void>(() => ({
      render() {
        input({ class: "field", on: { input: (e) => got.push(e.inputType), change: (e) => got.push(`change:${e.inputType}`) } });
      },
    }));
    const c = document.createElement("div");
    const eng = new Engine(new HtmlRender(c), () => {});
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(() => { App(); }, {});
    eng.render();

    const field = c.querySelector(".field")!;
    const InputEvent = (win as Wildcard).InputEvent;
    field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: "a" }));
    field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "historyUndo" }));
    field.dispatchEvent(new (win as Wildcard).Event("change", { bubbles: true }));
    expect(got).toEqual(["insertText", "historyUndo", "change:"]);
  });
});

// ---------------------------------------------------------------------------
// Modifier keys on pointer events
// ---------------------------------------------------------------------------

describe("Pointer events", () => {
  it("carry the modifier keys held", () => {
    const got: any[] = [];
    const App = view<void>(() => ({
      render() {
        div({ class: "row", on: { click: (e) => got.push(e), pointerDown: (e) => got.push(e) } });
      },
    }));
    const c = document.createElement("div");
    const eng = new Engine(new HtmlRender(c), () => {});
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(() => { App(); }, {});
    eng.render();

    const row = c.querySelector(".row")!;
    row.dispatchEvent(new (win as Wildcard).MouseEvent("click", { bubbles: true, metaKey: true, shiftKey: true }));
    row.dispatchEvent(new (win as Wildcard).PointerEvent("pointerdown", { bubbles: true, altKey: true, ctrlKey: true }));
    expect(got.map((e) => [e.altKey, e.ctrlKey, e.metaKey, e.shiftKey])).toEqual([
      [false, false, true, true],
      [true, true, false, false],
    ]);
  });
});

// ---------------------------------------------------------------------------
// A click's detail
// ---------------------------------------------------------------------------

describe("Pointer events", () => {
  it("carry detail: the click count, 0 for a keyboard press", () => {
    const got: number[] = [];
    const App = view<void>(() => ({
      render() {
        button({ class: "go", on: { click: (e) => got.push(e.detail) } }, "Go");
      },
    }));
    const c = document.createElement("div");
    const eng = new Engine(new HtmlRender(c), () => {});
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(() => { App(); }, {});
    eng.render();

    const go = c.querySelector(".go")!;
    const MouseEvent = (win as Wildcard).MouseEvent;
    go.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    go.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 2 }));
    go.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 0 }));
    expect(got).toEqual([1, 2, 0]);
  });
});

// ---------------------------------------------------------------------------
// defaultPrevented
// ---------------------------------------------------------------------------

describe("Event payloads", () => {
  function mount(app: () => void) {
    const c = document.createElement("div");
    const eng = new Engine(new HtmlRender(c), () => {});
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(app, {});
    eng.render();
    return c;
  }

  it("say whether an inner handler cancelled the event", () => {
    const seen: boolean[] = [];
    const c = mount(() =>
      div({ class: "page", on: { contextmenu: (e) => seen.push(e.defaultPrevented) } }, () => {
        div({ class: "inner", on: { contextmenu: (e) => { seen.push(e.defaultPrevented); e.preventDefault(); seen.push(e.defaultPrevented); } } });
      }),
    );
    c.querySelector(".inner")!.dispatchEvent(new (win as Wildcard).MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    expect(seen).toEqual([false, true, true]);
  });

  it("say whether a native listener cancelled it first", () => {
    const seen: boolean[] = [];
    const c = mount(() => div({ class: "page", on: { contextmenu: (e) => seen.push(e.defaultPrevented) } }, () => div({ class: "held" })));
    const held = c.querySelector(".held")!;
    held.addEventListener("contextmenu", (e) => e.preventDefault());
    held.dispatchEvent(new (win as Wildcard).MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
    expect(seen).toEqual([true]);
  });
});

// ---------------------------------------------------------------------------
// Focus events' relatedTarget
// ---------------------------------------------------------------------------

describe("Focus events", () => {
  it("say where the focus goes and where it came from", () => {
    const got: string[] = [];
    const name = (el: Element | null) => (el ? el.className : "null");
    const App = view<void>(() => ({
      render() {
        div({ class: "menu", on: { blur: (e) => got.push(`blur→${name(e.relatedTarget)}`), focus: (e) => got.push(`focus←${name(e.relatedTarget)}`) } }, () => {
          input({ class: "a" });
          input({ class: "b" });
        });
      },
    }));
    const c = document.createElement("div");
    const eng = new Engine(new HtmlRender(c), () => {});
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(() => { App(); }, {});
    eng.render();

    const a = c.querySelector(".a")!;
    const b = c.querySelector(".b")!;
    const FocusEvent = (win as Wildcard).FocusEvent;
    a.dispatchEvent(new FocusEvent("blur", { relatedTarget: b }));
    b.dispatchEvent(new FocusEvent("focus", { relatedTarget: a }));
    b.dispatchEvent(new FocusEvent("blur", { relatedTarget: null }));
    expect(got).toEqual(["blur→b", "focus←a", "blur→null"]);
  });
});

// ---------------------------------------------------------------------------
// A cancelled pointerdown keeps the focus in WebKit too
// ---------------------------------------------------------------------------

describe("A press whose pointerdown was cancelled", () => {
  function mount(cancel: boolean) {
    const c = document.createElement("div");
    const eng = new Engine(new HtmlRender(c), () => {});
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(() => div({ class: "item", on: { pointerDown: (e) => cancel && e.preventDefault() } }), {});
    eng.render();
    const item = c.querySelector(".item")!;
    const fire = (type: string, Kind = type.startsWith("pointer") ? "PointerEvent" : "MouseEvent") => {
      const e = new (win as Wildcard)[Kind](type, { bubbles: true, cancelable: true });
      item.dispatchEvent(e);
      return e as Event;
    };
    return { fire, eng };
  }

  it("has its mousedown cancelled too (WebKit fires it), not its click", () => {
    const { fire } = mount(true);
    expect(fire("pointerdown").defaultPrevented).toBe(true);
    fire("pointerup");
    expect(fire("mousedown").defaultPrevented).toBe(true);
    expect(fire("click").defaultPrevented).toBe(false);
  });

  it("is that press alone: one left alone, or the next mousedown, keeps its default", () => {
    const { fire } = mount(true);
    fire("pointerdown");
    fire("click");
    expect(fire("mousedown").defaultPrevented).toBe(false);
    const free = mount(false);
    free.fire("pointerdown");
    expect(free.fire("mousedown").defaultPrevented).toBe(false);
  });

  it("holds nothing once it became a scroll", () => {
    const { fire } = mount(true);
    fire("pointerdown");
    fire("pointercancel");
    expect(fire("mousedown").defaultPrevented).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Capture-phase handlers
// ---------------------------------------------------------------------------

describe("Capture handlers", () => {
  function mount(app: () => void) {
    const c = document.createElement("div");
    const eng = new Engine(new HtmlRender(c), () => {});
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(app, {});
    eng.render();
    return { c, eng };
  }
  const key = (el: Element, k = "a") => el.dispatchEvent(new (win as Wildcard).KeyboardEvent("keydown", { bubbles: true, key: k }));

  it("run outermost first, before listeners in between and before bubbling handlers", () => {
    const order: string[] = [];
    const { c } = mount(() =>
      div({ class: "outer", on: { keyDownCapture: () => order.push("outer capture"), keyDown: () => order.push("outer bubble") } }, () => {
        div({ class: "editor" }, () => {
          input({ class: "field", on: { keyDownCapture: () => order.push("field capture"), keyDown: () => order.push("field bubble") } });
        });
      }),
    );
    c.querySelector(".editor")!.addEventListener("keydown", () => order.push("editor listener"));
    key(c.querySelector(".field")!);
    expect(order).toEqual(["outer capture", "field capture", "editor listener", "field bubble", "outer bubble"]);
  });

  it("keep the event from the elements in between when they stop it", () => {
    const order: string[] = [];
    const { c } = mount(() =>
      div({ class: "editor" }, () => {
        input({ class: "field", on: { keyDownCapture: (e) => { order.push("field"); e.stopPropagation(); } } });
      }),
    );
    c.querySelector(".editor")!.addEventListener("keydown", () => order.push("editor listener"));
    key(c.querySelector(".field")!);
    expect(order).toEqual(["field"]);
  });

  it("get the same event data, with currentTarget the element they are on", () => {
    let got: any = null;
    const { c } = mount(() =>
      div({ class: "outer", on: { pointerDownCapture: (e) => (got = e) } }, () => span({ class: "in" }, "x")),
    );
    const inner = c.querySelector(".in")!;
    inner.dispatchEvent(new (win as Wildcard).PointerEvent("pointerdown", { bubbles: true, clientX: 5, pointerId: 3 }));
    expect(got.x).toBe(5);
    expect(got.pointerId).toBe(3);
    expect(got.currentTarget).toBe(c.querySelector(".outer"));
    expect(got.target).toBe(inner);
  });

  it("are unbound with their element, and swap without double-binding", () => {
    let on: Reactive<boolean>;
    let calls = 0;
    const A = () => calls++;
    const B = () => (calls += 10);
    let which: Reactive<"a" | "b">;
    const App = view(({ use }) => {
      on = use(true);
      which = use<"a" | "b">("a");
      return {
        render() {
          div({ class: "host" }, () => {
            span(_, "label");
            if (on.get()) input({ class: "field", on: { keyDownCapture: which.get() === "a" ? A : B } });
          });
        },
      };
    });
    const { c, eng } = mount(() => App());
    key(c.querySelector(".field")!);
    which!.set("b");
    eng.render();
    key(c.querySelector(".field")!);
    expect(calls).toBe(11);
    on!.set(false);
    eng.render();
    on!.set(true);
    eng.render();
    key(c.querySelector(".field")!);
    expect(calls).toBe(21);
  });

  it("are let go with their element: the container stops listening", () => {
    let shown: Reactive<boolean>;
    const App = view(({ use }) => {
      shown = use(true);
      return {
        render() {
          div({ class: "page" }, () => {
            span({ class: "plain" }, "x");
            if (shown.get()) div({ class: "held", on: { pointerDownCapture: (e) => e.preventDefault(), keyDown: () => {} } });
          });
        },
      };
    });
    const { c, eng } = mount(() => App());
    shown!.set(false);
    eng.render();
    // A native listener cancels a press: with no Creo pointerdown handler left,
    // nothing cancels its mousedown
    const plain = c.querySelector(".plain")!;
    plain.addEventListener("pointerdown", (e) => e.preventDefault());
    plain.dispatchEvent(new (win as Wildcard).PointerEvent("pointerdown", { bubbles: true, cancelable: true }));
    const down = new (win as Wildcard).MouseEvent("mousedown", { bubbles: true, cancelable: true });
    plain.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(false);
  });

  it("cancel a press's mousedown in WebKit too, with a plain handler added later", () => {
    let late: Reactive<boolean>;
    const App = view(({ use }) => {
      late = use(false);
      return {
        render() {
          div({ class: "list", on: { pointerDownCapture: () => {} } }, () => {
            span(_, "label");
            if (late.get()) div({ class: "item", on: { pointerDown: (e) => e.preventDefault() } });
            div({ class: "held", on: { pointerDownCapture: (e) => e.preventDefault() } });
          });
        },
      };
    });
    const { c, eng } = mount(() => App());
    const press = (el: Element) => {
      el.dispatchEvent(new (win as Wildcard).PointerEvent("pointerdown", { bubbles: true, cancelable: true }));
      const down = new (win as Wildcard).MouseEvent("mousedown", { bubbles: true, cancelable: true });
      el.dispatchEvent(down);
      el.dispatchEvent(new (win as Wildcard).MouseEvent("click", { bubbles: true, cancelable: true }));
      return down.defaultPrevented;
    };
    expect(press(c.querySelector(".held")!)).toBe(true);
    late!.set(true);
    eng.render();
    expect(press(c.querySelector(".item")!)).toBe(true);
    late!.set(false);
    eng.render();
    expect(press(c.querySelector(".held")!)).toBe(true);
    expect(press(c.querySelector(".list")!)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Custom events
// ---------------------------------------------------------------------------

describe("Custom events", () => {
  function mount(app: () => void) {
    const c = document.createElement("div");
    const eng = new Engine(new HtmlRender(c), () => {});
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(app, {});
    eng.render();
    return c;
  }
  const CustomEvent = (win as Wildcard).CustomEvent;

  it("are bound by their exact name and reach their target even when they don't bubble", () => {
    const got: unknown[] = [];
    const c = mount(() => div({ class: "table", on: { "table:enterRow": (e) => got.push(e.detail) } }));
    const table = c.querySelector(".table")!;
    table.dispatchEvent(new CustomEvent("table:enterRow", { detail: "row-1" }));
    table.dispatchEvent(new CustomEvent("table:enterrow", { detail: "lowercased" }));
    expect(got).toEqual(["row-1"]);
  });

  it("reach the ancestors' handlers only when they bubble", () => {
    const got: string[] = [];
    const c = mount(() =>
      div({ class: "outer", on: { "emoji-click": (e) => got.push(`outer:${(e.detail as any).unicode}`) } }, () => {
        div({ class: "picker", on: { "emoji-click": (e) => got.push(`picker:${(e.detail as any).unicode}`) } }, () => span({ class: "face" }, "x"));
      }),
    );
    const face = c.querySelector(".face")!;
    face.dispatchEvent(new CustomEvent("emoji-click", { detail: { unicode: "a" }, bubbles: true }));
    face.dispatchEvent(new CustomEvent("emoji-click", { detail: { unicode: "b" } }));
    c.querySelector(".picker")!.dispatchEvent(new CustomEvent("emoji-click", { detail: { unicode: "c" } }));
    expect(got).toEqual(["picker:a", "outer:a", "picker:c"]);
  });

  it("give target, currentTarget and the native event", () => {
    let got: any = null;
    const c = mount(() => div({ class: "host", on: { "app:ping": (e) => (got = e) } }, () => span({ class: "in" })));
    const ev = new CustomEvent("app:ping", { bubbles: true });
    const inner = c.querySelector(".in")!;
    inner.dispatchEvent(ev);
    expect(got.target).toBe(inner);
    expect(got.currentTarget).toBe(c.querySelector(".host"));
    expect(got.nativeEvent).toBe(ev);
    expect(got.detail).toBeNull();
  });

  it("take a name ending in Capture as written, with no capture form", () => {
    const got: string[] = [];
    const c = mount(() => div({ class: "host", on: { "app:screenCapture": () => got.push("screenCapture") } }));
    const host = c.querySelector(".host")!;
    host.dispatchEvent(new CustomEvent("app:screen"));
    host.dispatchEvent(new CustomEvent("app:screenCapture"));
    expect(got).toEqual(["screenCapture"]);
  });
});

// ---------------------------------------------------------------------------
// A set made while the view itself renders
// ---------------------------------------------------------------------------

describe("A set during the view's own render", () => {
  function mount(app: () => void) {
    const c = document.createElement("div");
    const eng = new Engine(new HtmlRender(c), () => {});
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(app, {});
    eng.render();
    return { c, eng };
  }

  it("renders the view again in the same pass (a guard redirecting)", () => {
    const route = store.new("/locked");
    const App = view(({ use }) => {
      const r = use(route);
      return {
        render() {
          if (r.get() === "/locked") r.set("/login");
          div({ class: "page" }, r.get());
        },
      };
    });
    const { c, eng } = mount(() => App());
    expect(c.querySelector(".page")!.textContent).toBe("/login");
    route.set("/locked");
    eng.render();
    expect(c.querySelector(".page")!.textContent).toBe("/login");
  });

  it("applies a state set during the first render, read before it was set", () => {
    let renders = 0;
    const App = view(({ use }) => {
      const n = use(0);
      return {
        render() {
          renders++;
          const shown = n.get();
          if (shown < 3) n.set(shown + 1);
          span({ class: "n" }, String(shown));
        },
      };
    });
    const { c } = mount(() => App());
    expect(c.querySelector(".n")!.textContent).toBe("3");
    expect(renders).toBe(4);
  });

  it("still ignores a set in the view function's body, before the first render", () => {
    let renders = 0;
    const App = view(({ use }) => {
      const n = use(0);
      n.set(5);
      return {
        render() {
          renders++;
          span({ class: "n" }, String(n.get()));
        },
      };
    });
    const { c } = mount(() => App());
    expect(c.querySelector(".n")!.textContent).toBe("5");
    expect(renders).toBe(1);
  });

  it("throws on a set that never settles, and the engine renders on after it", () => {
    let loop: Reactive<boolean>;
    const App = view(({ use }) => {
      loop = use(false);
      const tick = use({});
      return {
        render() {
          if (loop.get()) tick.set({});
          span({ class: "ok" }, "ok");
        },
      };
    });
    const { c, eng } = mount(() => App());
    loop!.set(true);
    expect(() => eng.render()).toThrow(/never settles/);
    loop!.set(false);
    eng.render();
    expect(c.querySelector(".ok")!.textContent).toBe("ok");
  });
});

// ---------------------------------------------------------------------------
// ctx.flush
// ---------------------------------------------------------------------------

describe("ctx.flush", () => {
  it("renders a set at once, so a handler can focus what it showed", () => {
    let focusedInHandler = false;
    const App = view(({ use, flush }) => {
      const editing = use(false);
      let field: HTMLInputElement | null = null;
      return {
        render() {
          if (editing.get()) input({ class: "field", ref: (el) => { field = el as HTMLInputElement | null; } });
          else span({ class: "label", on: { click: () => { editing.set(true); flush(); field?.focus(); focusedInHandler = document.activeElement === field && field !== null; } } }, "Title");
        },
      };
    });
    const c = document.createElement("div");
    document.body.append(c);
    let scheduled = 0;
    const eng = new Engine(new HtmlRender(c), () => { scheduled++; });
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(() => App(), {});
    eng.render();
    (c.querySelector(".label") as HTMLElement).click();
    expect(c.querySelector(".field")).not.toBeNull();
    expect(focusedInHandler).toBe(true);
    c.remove();
  });

  it("does nothing when called during a render", () => {
    let renders = 0;
    const App = view(({ flush }) => ({
      render() {
        renders++;
        flush();
        span(_, "x");
      },
    }));
    const c = document.createElement("div");
    const eng = new Engine(new HtmlRender(c), () => {});
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(() => App(), {});
    eng.render();
    expect(renders).toBe(1);
    expect(c.textContent).toBe("x");
  });
});

// ---------------------------------------------------------------------------
// Exit transitions
// ---------------------------------------------------------------------------

describe("Exit transitions", () => {
  function mount(app: () => void) {
    const c = document.createElement("div");
    const eng = new Engine(new HtmlRender(c), () => {});
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(app, {});
    eng.render();
    return { c, eng };
  }

  it("keep a removed element in place, inert, until done", () => {
    let shown: Reactive<boolean>;
    let finish: (() => void) | null = null;
    let refEl: Element | null | undefined;
    const App = view(({ use }) => {
      shown = use(true);
      return {
        render() {
          div({ class: "page" }, () => {
            if (shown.get()) div({ class: "drawer", ref: (el) => { refEl = el; }, exit: (_el, done) => { finish = done; } }, "Menu");
            span({ class: "after" }, "after");
          });
        },
      };
    });
    const { c, eng } = mount(() => App());
    expect(c.querySelector(".drawer")!.hasAttribute("exit")).toBe(false);
    shown!.set(false);
    eng.render();
    const drawer = c.querySelector(".drawer")!;
    expect(drawer).not.toBeNull();
    expect(drawer.hasAttribute("inert")).toBe(true);
    expect(refEl).toBeNull();
    finish!();
    expect(c.querySelector(".drawer")).toBeNull();
    finish!();
    expect(c.querySelector(".page")!.textContent).toBe("after");
  });

  it("place the views rendered after it around it", () => {
    let ids: Reactive<string[]>;
    const finish: Record<string, () => void> = {};
    const App = view(({ use }) => {
      ids = use(["a", "b", "c"]);
      return {
        render() {
          ul({ class: "list" }, () => {
            for (const id of ids.get()) li({ key: id, class: id, exit: (_el, done) => { finish[id] = done; } }, id);
          });
        },
      };
    });
    const { c, eng } = mount(() => App());
    const text = () => Array.from(c.querySelectorAll("li")).map((el) => el.textContent).join("");
    ids!.set(["a", "c", "d"]);
    eng.render();
    expect(text()).toBe("abcd");
    finish.b!();
    expect(text()).toBe("acd");
    ids!.set(["x", "a", "c", "d"]);
    eng.render();
    expect(text()).toBe("xacd");
  });

  it("are not run when an ancestor element is removed", () => {
    let shown: Reactive<boolean>;
    let ran = false;
    const App = view(({ use }) => {
      shown = use(true);
      return {
        render() {
          div({ class: "page" }, () => {
            span(_, "x");
            if (shown.get()) div({ class: "outer" }, () => div({ class: "inner", exit: () => { ran = true; } }));
          });
        },
      };
    });
    const { c, eng } = mount(() => App());
    shown!.set(false);
    eng.render();
    expect(c.querySelector(".outer")).toBeNull();
    expect(ran).toBe(false);
  });

  it("are left out of server-rendered HTML", () => {
    const r = new HtmlStringRender();
    const eng = new Engine(r, () => {});
    orchestrator.setCurrentEngine(eng);
    eng.createRoot(() => div({ class: "card", exit: (_el, done) => done() }, "x"), {});
    eng.render();
    expect(r.renderToString()).toBe('<div class="card">x</div>');
  });
});

// ---------------------------------------------------------------------------
// HtmlAttrs typing: no flat onClick
// ---------------------------------------------------------------------------

describe("Primitive props' types", () => {
  it("reject a flat onClick and keep on, data-, aria- and lowercase attributes", () => {
    // Checked by the typecheck, never called
    const typed = () => {
      // @ts-expect-error a flat handler is no handler: it goes under `on`
      div({ onClick: () => {} });
      // @ts-expect-error any `on` and a capital
      input({ onKeyDown: () => {} });
      button({ on: { click: () => {} }, "data-x": "1", "aria-label": "x", onclick: "legacy", online: true });
    };
    expect(typeof typed).toBe("function");
  });
});
