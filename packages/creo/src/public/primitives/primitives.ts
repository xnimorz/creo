import type { Wildcard } from "@/internal/wildcard";
import { $primitive } from "../primitive";
import {
  view,
  type PublicView,
  type Ref,
  type Slot,
  type ViewBody,
  type ViewFn,
} from "../view";
import { orchestrator } from "@/internal/orchestrator";

// ---------------------------------------------------------------------------
// Engine-agnostic event data types
// ---------------------------------------------------------------------------

export type BaseEventData = {
  stopPropagation: () => void;
  preventDefault: () => void;
  /** Whether the event was cancelled — by an inner handler, a native listener, or this one. */
  defaultPrevented: boolean;
};

export type PointerEventData = BaseEventData & {
  x: number;
  y: number;
  /** Pointer ID — pass to setPointerCapture. */
  pointerId: number;
  pointerType: "mouse" | "touch" | "pen" | "";
  button: number;
  buttons: number;
  /** Modifier keys held: ⌘-click, ⇧-click, ⌥-drag. */
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  /** A click's count (2 for the second of a double click); 0 when the keyboard pressed the element. */
  detail: number;
  target: HTMLElement;
  /** Element the handler is bound to. */
  currentTarget: HTMLElement;
  /** setPointerCapture on currentTarget. */
  capture: () => void;
  release: () => void;
  /** Underlying DOM event (escape hatch). */
  nativeEvent: Event;
};

export type KeyEventData = BaseEventData & {
  key: string;
  code: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  /** Part of an IME composition (Japanese, Chinese…): its Enter picks a word, it doesn't submit. */
  isComposing: boolean;
};

export type InputEventData = BaseEventData & {
  value: string;
  checked: boolean;
  /** What the edit was — "insertText", "deleteContentBackward", "historyUndo"…; "" for `change`. */
  inputType: string;
};

export type FocusEventData = BaseEventData & {
  /** Where the focus goes (`blur`) or comes from (`focus`); null outside the page or nowhere. */
  relatedTarget: Element | null;
};

export type ScrollEventData = BaseEventData & {
  scrollTop: number;
  scrollLeft: number;
};

export type LoadEventData = BaseEventData;

export type ErrorEventData = BaseEventData & {
  message: string;
};

export type ToggleEventData = BaseEventData & {
  open: boolean;
};

export type MediaEventData = BaseEventData & {
  muted: boolean;
  paused: boolean;
  volume: number;
  currentTime: number;
  duration: number;
};

export type WheelEventData = PointerEventData & {
  deltaX: number;
  deltaY: number;
  deltaZ: number;
  /** 0 = pixel, 1 = line, 2 = page */
  deltaMode: number;
};

export type DragEventData = PointerEventData & {
  dataTransfer: DataTransfer | null;
};

export type ClipboardEventData = BaseEventData & {
  clipboardData: DataTransfer | null;
};

export type SubmitEventData = BaseEventData & {
  submitter: HTMLElement | null;
};

export type BeforeToggleEventData = BaseEventData & {
  oldState: string;
  newState: string;
};

/** A custom event's (`CustomEvent`), bound by its exact name. */
export type CustomEventData = BaseEventData & {
  /** `CustomEvent.detail` (undefined for a plain Event). */
  detail: unknown;
  target: HTMLElement;
  /** Element the handler is bound to. */
  currentTarget: HTMLElement;
  nativeEvent: Event;
};

/**
 * Custom events: a name with a `:` or a `-` (`"app:select"`, `"emoji-click"`)
 * is bound as written — case kept — and reaches its handler whether or not it
 * bubbles.
 */
export type CustomEvents = {
  [name: `${string}:${string}` | `${string}-${string}`]: (e: CustomEventData) => void;
};

/** Receiver of `<button commandfor command>`; custom commands start with `--`. */
export type CommandEventData = BaseEventData & {
  command: string;
  source: HTMLElement;
};

// ---------------------------------------------------------------------------
// Event maps
// ---------------------------------------------------------------------------

export type ContainerEvents = {
  click: (e: PointerEventData) => void;
  dblclick: (e: PointerEventData) => void;
  pointerDown: (e: PointerEventData) => void;
  // The press's compatibility mouse event. WebKit fires it even after a
  // cancelled pointerdown (Chromium does not), and its default moves the
  // focus: cancel both to keep the focus where it is.
  mouseDown: (e: PointerEventData) => void;
  pointerUp: (e: PointerEventData) => void;
  pointerMove: (e: PointerEventData) => void;
  pointerCancel: (e: PointerEventData) => void;
  // Per-target, not walked up the tree
  pointerEnter: (e: PointerEventData) => void;
  pointerLeave: (e: PointerEventData) => void;
  // Bubbling enter/leave
  pointerOver: (e: PointerEventData) => void;
  pointerOut: (e: PointerEventData) => void;
  wheel: (e: WheelEventData) => void;
  contextmenu: (e: PointerEventData) => void;
  keyDown: (e: KeyEventData) => void;
  keyUp: (e: KeyEventData) => void;
  focus: (e: FocusEventData) => void;
  blur: (e: FocusEventData) => void;
  // Passive: preventDefault is a no-op
  scroll: (e: ScrollEventData) => void;
  load: (e: LoadEventData) => void;
  error: (e: ErrorEventData) => void;
  // Only drop can read dataTransfer data
  dragStart: (e: DragEventData) => void;
  dragEnd: (e: DragEventData) => void;
  dragOver: (e: DragEventData) => void;
  dragEnter: (e: DragEventData) => void;
  dragLeave: (e: DragEventData) => void;
  drop: (e: DragEventData) => void;
  copy: (e: ClipboardEventData) => void;
  cut: (e: ClipboardEventData) => void;
  paste: (e: ClipboardEventData) => void;
  // Invoker Commands API
  command: (e: CommandEventData) => void;
};

export type FormEvents = ContainerEvents & {
  input: (e: InputEventData) => void;
  change: (e: InputEventData) => void;
  keyDown: (e: KeyEventData) => void;
  keyUp: (e: KeyEventData) => void;
  invalid: (e: BaseEventData) => void;
};

export type FormSubmitEvents = ContainerEvents & {
  submit: (e: SubmitEventData) => void;
  reset: (e: BaseEventData) => void;
};

export type MediaEvents = ContainerEvents & {
  volumeChange: (e: MediaEventData) => void;
  play: (e: MediaEventData) => void;
  pause: (e: MediaEventData) => void;
  ended: (e: MediaEventData) => void;
  timeUpdate: (e: MediaEventData) => void;
  loadedMetadata: (e: MediaEventData) => void;
  loadedData: (e: MediaEventData) => void;
  canPlay: (e: MediaEventData) => void;
  canPlayThrough: (e: MediaEventData) => void;
  durationChange: (e: MediaEventData) => void;
  rateChange: (e: MediaEventData) => void;
  seeking: (e: MediaEventData) => void;
  seeked: (e: MediaEventData) => void;
  stalled: (e: MediaEventData) => void;
  waiting: (e: MediaEventData) => void;
};

export type DisclosureEvents = ContainerEvents & {
  toggle: (e: ToggleEventData) => void;
  beforeToggle: (e: BeforeToggleEventData) => void;
};

// ---------------------------------------------------------------------------
// Common HTML attributes
// ---------------------------------------------------------------------------

export type HtmlAttrs = {
  class?: string;
  id?: string;
  style?: string;
  title?: string;
  tabindex?: number;
  hidden?: boolean;
  role?: string;
  draggable?: boolean;
  /** Popover API — typically "auto", "manual", or "hint". */
  popover?: string;
  /** DOM element after mount, `null` after unmount. */
  ref?: Ref<Element>;
  /**
   * Called when the element is removed: it stays where it is, inert, until
   * `done()` — to animate out. Not called when an ancestor element is removed.
   */
  exit?: (el: Element, done: () => void) => void;
  [attr: string]: unknown;
  /**
   * A flat `onClick` is no handler — it would become a dead string attribute.
   * Handlers go under `on: { click }`.
   */
  [handler: `on${UpperLetter}${string}`]: never;
};

/**
 * Each event again as `<name>Capture` (`keyDownCapture`, `inputCapture`…):
 * run in the capture phase — outermost element first, before the target and
 * before any listener on the elements in between.
 */
export type WithCapture<Events> = Events & {
  [K in keyof Events & string as `${K}Capture`]: Events[K];
};

type UpperLetter =
  | "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "I" | "J" | "K" | "L" | "M"
  | "N" | "O" | "P" | "Q" | "R" | "S" | "T" | "U" | "V" | "W" | "X" | "Y" | "Z";

export function html<
  Attrs extends HtmlAttrs = HtmlAttrs,
  Events = ContainerEvents,
>(tag: string): PublicView<Attrs & { on?: Partial<WithCapture<Events>> & CustomEvents }, Element> {
  const fn: ViewFn<Attrs & { on?: Partial<WithCapture<Events>> & CustomEvents }, Element> = <Props>({
    slot,
  }: {
    slot: Slot;
  }): ViewBody<Props> => ({
    render() {
      slot();
    },
  });
  fn[$primitive] = tag;
  return view(fn);
}

// ---------------------------------------------------------------------------
// Text node — typed as (content: string | number) => void
// ---------------------------------------------------------------------------

export const textViewFn: ViewFn<string | number, void> = Object.assign(
  (() => ({ render() {} })) as ViewFn<string | number, void>,
  { [$primitive]: "text" as string },
);

export function text(content: string | number): void {
  orchestrator.currentEngine()!.view(textViewFn, content, null, null);
}

// ---------------------------------------------------------------------------
// Layout / structural
// ---------------------------------------------------------------------------

export const div = html("div");
export const span = html("span");
export const section = html("section");
export const article = html("article");
export const aside = html("aside");
export const nav = html("nav");
export const header = html("header");
export const footer = html("footer");
export const main = html("main");

// ---------------------------------------------------------------------------
// Text / inline
// ---------------------------------------------------------------------------

export const p = html("p");
export const h1 = html("h1");
export const h2 = html("h2");
export const h3 = html("h3");
export const h4 = html("h4");
export const h5 = html("h5");
export const h6 = html("h6");
export const pre = html("pre");
export const code = html("code");
export const em = html("em");
export const strong = html("strong");
export const small = html("small");
export const br = html("br");
export const hr = html("hr");
export const a = html<
  HtmlAttrs & { href?: string; target?: string },
  ContainerEvents
>("a");
export const blockquote = html("blockquote");
export const label = html<HtmlAttrs & { for?: string }, ContainerEvents>(
  "label",
);

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

export const ul = html("ul");
export const ol = html("ol");
export const li = html("li");

// ---------------------------------------------------------------------------
// Table
// ---------------------------------------------------------------------------

export const table = html("table");
export const thead = html("thead");
export const tbody = html("tbody");
export const tfoot = html("tfoot");
export const tr = html("tr");
export const th = html<
  HtmlAttrs & { colspan?: number; rowspan?: number; scope?: string },
  ContainerEvents
>("th");
export const td = html<
  HtmlAttrs & { colspan?: number; rowspan?: number },
  ContainerEvents
>("td");

// ---------------------------------------------------------------------------
// Form
// ---------------------------------------------------------------------------

export const form = html<
  HtmlAttrs & { action?: string; method?: string },
  FormSubmitEvents
>("form");

export const button = html<
  HtmlAttrs & {
    disabled?: boolean;
    type?: string;
    /** Invoker Commands — id of the element to invoke. */
    commandfor?: string;
    /** Invoker Commands — built-in (e.g. "show-modal", "close") or custom ("--foo"). */
    command?: string;
    /** Popover API — id of the popover element to invoke. */
    popovertarget?: string;
    /** Popover API — "show", "hide", or "toggle". */
    popovertargetaction?: string;
  },
  ContainerEvents
>("button");

export const input = html<
  HtmlAttrs & {
    type?: string;
    value?: string;
    placeholder?: string;
    disabled?: boolean;
    checked?: boolean;
    readOnly?: boolean;
    name?: string;
    min?: string;
    max?: string;
    step?: string;
    pattern?: string;
    required?: boolean;
    autofocus?: boolean;
  },
  FormEvents
>("input");

export const textarea = html<
  HtmlAttrs & {
    value?: string;
    placeholder?: string;
    disabled?: boolean;
    readOnly?: boolean;
    rows?: number;
    cols?: number;
    name?: string;
    required?: boolean;
  },
  FormEvents
>("textarea");

export const select = html<
  HtmlAttrs & {
    value?: string;
    disabled?: boolean;
    name?: string;
    multiple?: boolean;
    required?: boolean;
  },
  FormEvents
>("select");

export const option = html<
  HtmlAttrs & { value?: string; selected?: boolean; disabled?: boolean },
  ContainerEvents
>("option");

export const fieldset = html<
  HtmlAttrs & { disabled?: boolean },
  ContainerEvents
>("fieldset");
export const legend = html("legend");

// ---------------------------------------------------------------------------
// Media
// ---------------------------------------------------------------------------

export const img = html<
  HtmlAttrs & { src: string; alt?: string; width?: number; height?: number },
  ContainerEvents
>("img");

export const video = html<
  HtmlAttrs & {
    src?: string;
    controls?: boolean;
    autoplay?: boolean;
    loop?: boolean;
    muted?: boolean;
    width?: number;
    height?: number;
  },
  MediaEvents
>("video");

export const audio = html<
  HtmlAttrs & {
    src?: string;
    controls?: boolean;
    autoplay?: boolean;
    loop?: boolean;
    muted?: boolean;
  },
  MediaEvents
>("audio");

export const canvas = html<
  HtmlAttrs & { width?: number; height?: number },
  ContainerEvents
>("canvas");

export const source = html<
  HtmlAttrs & { src?: string; type?: string },
  ContainerEvents
>("source");

// ---------------------------------------------------------------------------
// Interactive
// ---------------------------------------------------------------------------

export const details = html<HtmlAttrs & { open?: boolean }, DisclosureEvents>(
  "details",
);
export const summary = html("summary");
export const dialog = html<HtmlAttrs & { open?: boolean }, DisclosureEvents>(
  "dialog",
);
export const menu = html("menu");

// ---------------------------------------------------------------------------
// Embedded content
// ---------------------------------------------------------------------------

export const iframe = html<
  HtmlAttrs & {
    src?: string;
    width?: number;
    height?: number;
    sandbox?: string;
    allow?: string;
    loading?: string;
    referrerpolicy?: string;
  },
  ContainerEvents
>("iframe");
export const embed = html<
  HtmlAttrs & { src?: string; type?: string; width?: number; height?: number },
  ContainerEvents
>("embed");
export const object = html<
  HtmlAttrs & {
    data?: string;
    type?: string;
    width?: number;
    height?: number;
    name?: string;
  },
  ContainerEvents
>("object");
export const picture = html("picture");
export const portal = html<HtmlAttrs & { src?: string }, ContainerEvents>(
  "portal",
);

// ---------------------------------------------------------------------------
// SVG (container only — inner SVG elements use html() ad-hoc)
// ---------------------------------------------------------------------------

export const svg = html<
  HtmlAttrs & {
    viewBox?: string;
    xmlns?: string;
    width?: number | string;
    height?: number | string;
    fill?: string;
  },
  ContainerEvents
>("svg");

// ---------------------------------------------------------------------------
// Scripting / metadata
// ---------------------------------------------------------------------------

export const script = html<
  HtmlAttrs & { src?: string; type?: string; async?: boolean; defer?: boolean },
  ContainerEvents
>("script");
export const noscript = html("noscript");
export const template = html("template");
export const slot = html<HtmlAttrs & { name?: string }, ContainerEvents>(
  "slot",
);

// ---------------------------------------------------------------------------
// Sectioning
// ---------------------------------------------------------------------------

export const address = html("address");
export const hgroup = html("hgroup");
export const search = html("search");

// ---------------------------------------------------------------------------
// Text semantics
// ---------------------------------------------------------------------------

export const abbr = html("abbr");
export const b = html("b");
export const bdi = html("bdi");
export const bdo = html<HtmlAttrs & { dir?: string }, ContainerEvents>("bdo");
export const cite = html("cite");
export const data = html<HtmlAttrs & { value?: string }, ContainerEvents>(
  "data",
);
export const dfn = html("dfn");
export const i = html("i");
export const kbd = html("kbd");
export const mark = html("mark");
export const q = html<HtmlAttrs & { cite?: string }, ContainerEvents>("q");
export const rp = html("rp");
export const rt = html("rt");
export const ruby = html("ruby");
export const s = html("s");
export const samp = html("samp");
export const sub = html("sub");
export const sup = html("sup");
export const time = html<HtmlAttrs & { datetime?: string }, ContainerEvents>(
  "time",
);
export const u = html("u");
export const varEl = html("var");
export const wbr = html("wbr");

// ---------------------------------------------------------------------------
// Demarcating edits
// ---------------------------------------------------------------------------

export const del = html<
  HtmlAttrs & { cite?: string; datetime?: string },
  ContainerEvents
>("del");
export const ins = html<
  HtmlAttrs & { cite?: string; datetime?: string },
  ContainerEvents
>("ins");

// ---------------------------------------------------------------------------
// Table (additional)
// ---------------------------------------------------------------------------

export const caption = html("caption");
export const colgroup = html<HtmlAttrs & { span?: number }, ContainerEvents>(
  "colgroup",
);
export const col = html<HtmlAttrs & { span?: number }, ContainerEvents>("col");

// ---------------------------------------------------------------------------
// Form (additional)
// ---------------------------------------------------------------------------

export const datalist = html("datalist");
export const optgroup = html<
  HtmlAttrs & { label?: string; disabled?: boolean },
  ContainerEvents
>("optgroup");
export const output = html<
  HtmlAttrs & { for?: string; name?: string },
  ContainerEvents
>("output");
export const progress = html<
  HtmlAttrs & { value?: number; max?: number },
  ContainerEvents
>("progress");
export const meter = html<
  HtmlAttrs & {
    value?: number;
    min?: number;
    max?: number;
    low?: number;
    high?: number;
    optimum?: number;
  },
  ContainerEvents
>("meter");

// ---------------------------------------------------------------------------
// Figure
// ---------------------------------------------------------------------------

export const figure = html("figure");
export const figcaption = html("figcaption");

// ---------------------------------------------------------------------------
// Line break opportunity / content
// ---------------------------------------------------------------------------

export const dd = html("dd");
export const dl = html("dl");
export const dt = html("dt");

// ---------------------------------------------------------------------------
// Media (additional)
// ---------------------------------------------------------------------------

export const track = html<
  HtmlAttrs & {
    src?: string;
    kind?: string;
    srclang?: string;
    label?: string;
    default?: boolean;
  },
  ContainerEvents
>("track");
export const map = html<HtmlAttrs & { name?: string }, ContainerEvents>("map");
export const area = html<
  HtmlAttrs & {
    alt?: string;
    coords?: string;
    href?: string;
    shape?: string;
    target?: string;
  },
  ContainerEvents
>("area");
