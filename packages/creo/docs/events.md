# Events

Creo collects event handlers under a single `on` prop on primitives.

## Declaring handlers

Define event handler functions in the view function body, before returning the ViewBody. Reference them in render:

```ts
import { view, button, input } from "creo";
import type { PointerEventData, InputEventData } from "creo";

const MyForm = view((ctx) => {
  const value = ctx.use("");

  const handleClick = (e: PointerEventData) => {
    console.log("Clicked at", e.x, e.y);
  };

  const handleInput = (e: InputEventData) => {
    value.set(e.value);
  };

  return {
    render() {
      input({
        value: value.get(),
        placeholder: "Type here...",
        on: { input: handleInput },
      });
      button({ on: { click: handleClick } }, "Submit");
    },
  };
});
```

Declaring handlers before `return` keeps them as stable references across re-renders and keeps the render function clean. Better still: if you keep the entire `on: { … }` object stable (declared once outside `render`), the renderer skips the per-event diff with a single reference check.

## The `on` prop

Event handlers live under a single `on` key. Event names are the camelCase form of the DOM event (no `on` prefix). This keeps the renderer free of per-prop event detection: it special-cases one key (`on`) instead of scanning every prop for an `on*` pattern.

| Event key | Fires on | Event data type |
|---|---|---|
| `click` | Click / tap | `PointerEventData` |
| `dblclick` | Double click | `PointerEventData` |
| `pointerDown` | Pointer button pressed | `PointerEventData` |
| `mouseDown` | Mouse button pressed — also sent after a tap | `PointerEventData` |
| `pointerUp` | Pointer button released | `PointerEventData` |
| `pointerMove` | Pointer moved | `PointerEventData` |
| `pointerCancel` | Pointer interaction cancelled | `PointerEventData` |
| `pointerEnter` / `pointerLeave` | Hover boundary (per-target, no walk) | `PointerEventData` |
| `pointerOver` / `pointerOut` | Hover boundary (bubbling) | `PointerEventData` |
| `contextmenu` | Right-click / context menu | `PointerEventData` |
| `wheel` | Mouse wheel / trackpad | `WheelEventData` |
| `keyDown` | Key pressed | `KeyEventData` |
| `keyUp` | Key released | `KeyEventData` |
| `focus` | Element focused | `FocusEventData` |
| `blur` | Element blurred | `FocusEventData` |
| `input` | Input value changed | `InputEventData` |
| `change` | Input value committed | `InputEventData` |
| `invalid` | Form control validation failed | `BaseEventData` |
| `submit` | Form submitted (on `<form>`) | `SubmitEventData` |
| `reset` | Form reset (on `<form>`) | `BaseEventData` |
| `dragStart` / `dragEnd` / `dragOver` / `dragEnter` / `dragLeave` / `drop` | Drag and drop | `DragEventData` |
| `copy` / `cut` / `paste` | Clipboard actions | `ClipboardEventData` |
| `toggle` | `<details>` / `<dialog>` / popover state changed | `ToggleEventData` |
| `beforeToggle` | About to change `<details>` / `<dialog>` / popover state | `BeforeToggleEventData` |
| `command` | Invoker Commands API receiver | `CommandEventData` |
| `scroll` | Scrolled (passive) | `ScrollEventData` |
| `load` / `error` | Resource loaded or failed | `LoadEventData` / `ErrorEventData` |
| `play` / `pause` / `ended` / `timeUpdate` / `volumeChange` / `loadedMetadata` / `loadedData` / `canPlay` / `canPlayThrough` / `durationChange` / `rateChange` / `seeking` / `seeked` / `stalled` / `waiting` | Media playback (on `<audio>` / `<video>`) | `MediaEventData` |
| any name with a `:` or a `-` | A custom event (`CustomEvent`, a web component's event) | `CustomEventData` |

### Custom events

A key with a `:` or a `-` — `"app:select"`, `"emoji-click"` — is a custom
event. It is bound by its exact name (case kept: `"row:enterCell"` is not
lowercased, as DOM event keys are), and its handler runs whether or not the
event bubbles: one dispatched with `bubbles: false` reaches the handler on its
target; one that bubbles reaches its ancestors' handlers too.

```ts
div({
  class: "table",
  on: {
    "table:enterRow": (e: CustomEventData) => enterRow(e.detail as string),
  },
});

// elsewhere
tableEl.dispatchEvent(new CustomEvent("table:enterRow", { detail: rowId }));
```

`CustomEventData` carries `detail`, `target`, `currentTarget` and `nativeEvent`.
A custom event has no `Capture` form: its name is taken as written.

### Capture phase

Every event key also has a `Capture` form — `keyDownCapture`, `inputCapture`,
`pasteCapture`, `pointerDownCapture`… — with the same event data. Handlers are
delegated from the app's root, so a plain handler runs as the event bubbles out,
after any listener on the elements in between. A capture handler runs on the way
in: outermost element first, before the target and before those listeners. Its
`stopPropagation()` keeps the event from them, and from every bubbling handler.

That is how a field inside a component that listens on its own root (a rich-text
editor, a canvas) keeps its keys for itself:

```ts
input({
  on: {
    // Runs before the editor around it sees the key
    keyDownCapture: (e) => e.stopPropagation(),
    input: (e) => draft.set(e.value),
  },
});
```

Note that `stopPropagation()` in a capture handler also stops the bubbling
handlers of the same event — the field's own `keyDown` included; handle the key
in the capture handler then.

## Event data types

All event data types extend `BaseEventData`:

```ts
type BaseEventData = {
  stopPropagation: () => void;
  preventDefault: () => void;
  defaultPrevented: boolean; // cancelled by an inner handler, a native listener, or this one
};
```

### PointerEventData

```ts
type PointerEventData = BaseEventData & {
  x: number;  // clientX
  y: number;  // clientY
  pointerId: number;
  pointerType: "mouse" | "touch" | "pen" | "";
  button: number;
  buttons: number;
  altKey: boolean;            // modifier keys held: ⌘-click, ⇧-click…
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  detail: number;             // click count; 0 when the keyboard pressed it (Enter / Space)
  target: HTMLElement;
  currentTarget: HTMLElement; // element the handler is bound to
  capture: () => void;        // setPointerCapture on currentTarget
  release: () => void;        // releasePointerCapture on currentTarget
  nativeEvent: Event;         // underlying DOM event (escape hatch)
};
```

Used by `click`, `dblclick`, `contextmenu`, and all `pointer*` events. `WheelEventData` and `DragEventData` extend it.

### KeyEventData

```ts
type KeyEventData = BaseEventData & {
  key: string;   // e.g. "Enter", "a", "Escape"
  code: string;  // e.g. "KeyA", "Enter", "Space"
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  isComposing: boolean; // inside an IME composition
};
```

Used by `keyDown`, `keyUp`. While `isComposing` is true the keys belong to an input method (Japanese, Chinese, Korean…): an Enter there picks a word, so a field that submits on Enter should skip it.

### InputEventData

```ts
type InputEventData = BaseEventData & {
  value: string;    // current input value
  checked: boolean; // checkbox / radio state
  inputType: string; // "insertText", "deleteContentBackward", "historyUndo"…; "" for change
};
```

Used by `input`, `change`.

### FocusEventData

```ts
type FocusEventData = BaseEventData & {
  relatedTarget: Element | null; // where the focus goes (blur) or comes from (focus)
};
```

Used by `focus`, `blur`. They are delegated in the capture phase, so a handler on an element also runs for its descendants — like `focusin` / `focusout`. `relatedTarget` tells whether the focus stays inside: a menu closes on `blur` only when `!menu.contains(e.relatedTarget)`.

## Event type maps

Creo defines event maps that determine which events a primitive supports:

### ContainerEvents

Applies to most HTML elements (`div`, `span`, `button`, `li`, etc.):

```ts
type ContainerEvents = {
  click: (e: PointerEventData) => void;
  dblclick: (e: PointerEventData) => void;
  pointerDown: (e: PointerEventData) => void;
  mouseDown: (e: PointerEventData) => void;
  pointerUp: (e: PointerEventData) => void;
  pointerMove: (e: PointerEventData) => void;
  pointerCancel: (e: PointerEventData) => void;
  pointerEnter: (e: PointerEventData) => void;
  pointerLeave: (e: PointerEventData) => void;
  pointerOver: (e: PointerEventData) => void;
  pointerOut: (e: PointerEventData) => void;
  wheel: (e: WheelEventData) => void;
  contextmenu: (e: PointerEventData) => void;
  keyDown: (e: KeyEventData) => void;
  keyUp: (e: KeyEventData) => void;
  focus: (e: FocusEventData) => void;
  blur: (e: FocusEventData) => void;
  scroll: (e: ScrollEventData) => void;
  load: (e: LoadEventData) => void;
  error: (e: ErrorEventData) => void;
  dragStart: (e: DragEventData) => void;
  dragEnd: (e: DragEventData) => void;
  dragOver: (e: DragEventData) => void;
  dragEnter: (e: DragEventData) => void;
  dragLeave: (e: DragEventData) => void;
  drop: (e: DragEventData) => void;
  copy: (e: ClipboardEventData) => void;
  cut: (e: ClipboardEventData) => void;
  paste: (e: ClipboardEventData) => void;
  command: (e: CommandEventData) => void;
};
```

### FormEvents

Extends `ContainerEvents` with input-specific events. Applies to `input`, `textarea`, `select`:

```ts
type FormEvents = ContainerEvents & {
  input: (e: InputEventData) => void;
  change: (e: InputEventData) => void;
  invalid: (e: BaseEventData) => void;
};
```

### Other maps

- `FormSubmitEvents` — `ContainerEvents` plus `submit` / `reset`. Applies to `form`.
- `MediaEvents` — `ContainerEvents` plus the media playback events. Applies to `audio`, `video`.
- `DisclosureEvents` — `ContainerEvents` plus `toggle` / `beforeToggle`. Applies to `details`, `dialog`.

## Examples

### Keyboard navigation

```ts
const KeyNav = view((ctx) => {
  const selected = ctx.use(0);

  const handleKeyDown = (e: KeyEventData) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      selected.update(n => n + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      selected.update(n => Math.max(0, n - 1));
    }
  };

  return {
    render() {
      div({ tabindex: 0, on: { keyDown: handleKeyDown } }, () => {
        text(`Selected: ${selected.get()}`);
      });
    },
  };
});
```

### Controlled input

```ts
const SearchBox = view((ctx) => {
  const query = ctx.use("");

  const handleInput = (e: InputEventData) => query.set(e.value);

  return {
    render() {
      input({
        value: query.get(),
        placeholder: "Search...",
        on: { input: handleInput },
      });
    },
  };
});
```

### Invoker Commands (`command` / `commandfor`)

Modern browsers let a `<button>` declaratively invoke another element via `commandfor="targetId"` and `command="..."`. The receiver fires a `command` event. Creo wires this through the standard `on:` system.

```ts
import { view, button, dialog, text } from "creo";
import type { CommandEventData } from "creo";

const InvokerExample = view(() => {
  const onCommand = (e: CommandEventData) => {
    console.log(`Invoked: ${e.command} by`, e.source);
  };

  return {
    render() {
      button(
        { commandfor: "dlg", command: "show-modal" },
        "Open dialog",
      );
      dialog({ id: "dlg", on: { command: onCommand } }, () => {
        text("Hello from a dialog");
        button({ commandfor: "dlg", command: "close" }, "Close");
      });
    },
  };
});
```

Built-in commands include `show-modal`, `close`, `request-close`, `show-popover`, `hide-popover`, `toggle-popover`. Custom commands start with `--` (e.g. `command="--my-action"`).

### Drag and drop

```ts
import { view, div } from "creo";
import type { DragEventData } from "creo";

const Draggable = view(() => {
  const onDragStart = (e: DragEventData) => {
    e.dataTransfer?.setData("text/plain", "hello");
  };
  const onDrop = (e: DragEventData) => {
    e.preventDefault();
    console.log("dropped:", e.dataTransfer?.getData("text/plain"));
  };
  const onDragOver = (e: DragEventData) => {
    e.preventDefault(); // required to allow drop
  };

  return {
    render() {
      div({ draggable: true, on: { dragStart: onDragStart } }, "drag me");
      div({ on: { dragOver: onDragOver, drop: onDrop } }, "drop here");
    },
  };
});
```

### Preventing default behavior

```ts
const NoContextMenu = view((ctx) => ({
  render() {
    div(
      {
        on: {
          contextmenu: (e: PointerEventData) => {
            e.preventDefault();
            e.stopPropagation();
          },
        },
      },
      () => {
        text("Right-click has no effect here");
      },
    );
  },
}));
```

### Keeping the focus on a press

A list under a text field — suggestions, a command menu — must not take the
focus when an item is pressed, or the field blurs and the list may close before
the click. Cancel the press's `pointerDown`:

```ts
const hold = (e: PointerEventData) => e.preventDefault();

div({ class: "item", on: { pointerDown: hold, click: () => pick(item) } }, item.label);
```

Chromium then skips the press's mouse events, and their focus change. WebKit
(Safari, every browser on iOS) still fires the press's `mousedown`; Creo cancels
that one too while any `pointerDown` handler is mounted, so the field keeps the
focus everywhere. The `click` still arrives.

## Stable `on` objects (optional optimization)

The renderer short-circuits the per-event diff when `prev.on === next.on`. Two patterns work:

```ts
// Pattern A — declare the events object once, reuse it across renders.
const Counter = view(({ use }) => {
  const count = use(0);
  const inc = () => count.update(n => n + 1);
  const events = { click: inc };

  return {
    render() {
      button({ class: "btn", on: events }, "+1");
    },
  };
});

// Pattern B — inline; the renderer diffs sub-keys, which is still cheap.
return {
  render() {
    button({ class: "btn", on: { click: inc } }, "+1");
  },
};
```

Both are correct. Pattern A skips the sub-diff entirely.
