# Unreleased

1. Add `mouseDown` to the `on` map (`PointerEventData`). WebKit fires a press's compatibility `mousedown` even after its `pointerdown` was cancelled, and that moves the focus — so `pointerDown: preventDefault` alone does not keep a text field focused on iOS. Cancel both (Events → "Keeping the focus on a press").

# 0.2.9

1. Fix a view freezing forever when it was re-marked dirty mid-pass — the render loop's trailing `clear()` dropped the re-queued entry while `F_DIRTY` stayed set, so every later `markDirty` early-returned and only a remount revived the view. Views are now removed from the queue as they're processed, so a re-add lands where the live iterator still reaches it.

# 0.2.8

1. Reconciler teardown is now iterative instead of recursive — disposing a view subtree can no longer overflow the call stack on pathologically deep trees. The two near-duplicate cleanup paths (full dispose / virtual dispose) are unified into a single per-node routine that carries a "virtual" flag, so descendants of a removed DOM primitive skip redundant `unmount` calls (the browser already removes them in one cascade).
2. Text-node updates short-circuit on referential prop equality — an unchanged `text()` skips the `String()` conversion and `textContent` read entirely.
3. Stateful-DOM re-assertion now runs only for tags whose live value can drift from props (`input`, `select`, `textarea`, `option`, `audio`, `video`); a plain `div` / `span` no longer re-checks DOM properties on every parent re-render.
4. `stopPropagation()` no longer relies on the deprecated `Event.cancelBubble` to halt the event-delegation walk — it flags the dispatched payload directly instead.
5. `State.update()` and `Store.update()` share a single async-chaining implementation (`chainUpdate`) rather than duplicating the pending-promise queue logic; behaviour is unchanged.
6. `JsonRender.unmount` locates the child via the reconciler-maintained `view.pos` (O(1)), falling back to `indexOf` only when that position is stale.
7. `shallowEqual` now does a one-level-deeper compare when it encounters the `on` key, so callers writing `button({ on: { click: handler } })` inline don't pay for redundant primitive re-renders when handler references are stable.
8. Distribute guidance docs in the npm tarball — `CHANGELOG.md`, `AGENTS.md`, and the `docs/` folder are now copied into the `creo` package on build and shipped with publish.

# 0.2.7

1. Add support for new api `dispose`
2. Add `ref` to primitives (DOM element) and composite views (exposed API)
3. Provider-side rename: `ctx.expose(...)` is now `ctx.ref(...)`, matching the consumer-side `ref` prop. `Expose<Api>` is now `RefSetter<Api>`.
4. Event handlers move from flat `on*` props to a nested `on: { ... }` object — e.g. `button({ on: { click: handler } })`. Removes the per-prop `isEventProp` charCode scan from the renderer's hot path; the `on` object's reference identity short-circuits the event diff. `EventHandlerProps<>` is removed.
5. Drop `mouseEnter` / `mouseLeave` — use `pointerEnter` / `pointerLeave`. PointerEvents already cover mouse, touch, and pen via the `pointerType` field, so the duplicate mouse-only events were dead weight.

## Migration from 0.2.6

### Event handlers: flat `on*` props → nested `on: { ... }` object

Event names lose the `on` prefix and the leading-capital — they become the camelCase form already used in `ContainerEvents` / `FormEvents` / `MediaEvents` (`click`, `pointerDown`, `keyDown`, `volumeChange`, …).

```ts
// Before
button({ class: "btn", onClick: handleClick }, "Save");
input({
  value: v.get(),
  onInput: handleInput,
  onKeyDown: handleKey,
  onBlur: handleBlur,
});
details({ onToggle: (e) => log(e.open) }, () => summary(_, "more"));

// After
button({ class: "btn", on: { click: handleClick } }, "Save");
input({
  value: v.get(),
  on: { input: handleInput, keyDown: handleKey, blur: handleBlur },
});
details({ on: { toggle: (e) => log(e.open) } }, () => summary(_, "more"));
```

Mapping table for every prop the framework defines:

| Before                           | After (key inside `on: { ... }`) |
| -------------------------------- | -------------------------------- |
| `onClick`                        | `click`                          |
| `onDblclick`                     | `dblclick`                       |
| `onPointerDown`                  | `pointerDown`                    |
| `onPointerUp`                    | `pointerUp`                      |
| `onPointerMove`                  | `pointerMove`                    |
| `onPointerCancel`                | `pointerCancel`                  |
| `onPointerEnter`                 | `pointerEnter`                   |
| `onPointerLeave`                 | `pointerLeave`                   |
| `onMouseEnter`                   | use `pointerEnter`               |
| `onMouseLeave`                   | use `pointerLeave`               |
| `onKeyDown`                      | `keyDown`                        |
| `onKeyUp`                        | `keyUp`                          |
| `onFocus`                        | `focus`                          |
| `onBlur`                         | `blur`                           |
| `onInput`                        | `input`                          |
| `onChange`                       | `change`                         |
| `onScroll`                       | `scroll`                         |
| `onLoad`                         | `load`                           |
| `onError`                        | `error`                          |
| `onToggle`                       | `toggle`                         |
| `onVolumeChange`                 | `volumeChange`                   |
| `onPlay` / `onPause` / `onEnded` | `play` / `pause` / `ended`       |
| `onTimeUpdate`                   | `timeUpdate`                     |
| `onLoadedMetadata`               | `loadedMetadata`                 |
| `onLoadedData`                   | `loadedData`                     |
| `onCanPlay`                      | `canPlay`                        |
| `onCanPlayThrough`               | `canPlayThrough`                 |
| `onDurationChange`               | `durationChange`                 |
| `onRateChange`                   | `rateChange`                     |
| `onSeeking` / `onSeeked`         | `seeking` / `seeked`             |
| `onStalled` / `onWaiting`        | `stalled` / `waiting`            |

Only primitive event props move. Custom `on*` props you define on your own views (`TodoItem({ onEdit, onSave })`, etc.) are plain props — leave them as-is.

**Optional perf tip.** If you hoist the events object once, the renderer skips the per-event diff via `prev.on === next.on`:

```ts
const events = { click: handleClick, pointerDown: handleDown };
// inside render():
button({ class: "btn", on: events }, "Save");
```

Inline `on: { ... }` still works; the renderer falls back to a sub-key diff, which is still cheap.

### Exposing an API: `ctx.expose(api)` → `ctx.ref(api)`

Pure rename — same semantics, same `applyRef` wiring. The provider verb now uses the same word as the consumer noun.

```ts
// Before
const TextInput = view<{ placeholder: string }, { focus: () => void }>(
  ({ props, expose }) => {
    let el: HTMLInputElement | null = null;
    expose({ focus: () => el?.focus() });
    return {
      render() {
        input({
          placeholder: props().placeholder,
          ref: (e) => {
            el = e as HTMLInputElement;
          },
        });
      },
    };
  },
);

// After
const TextInput = view<{ placeholder: string }, { focus: () => void }>(
  ({ props, ref }) => {
    let el: HTMLInputElement | null = null;
    ref({ focus: () => el?.focus() });
    return {
      render() {
        input({
          placeholder: props().placeholder,
          ref: (e) => {
            el = e as HTMLInputElement;
          },
        });
      },
    };
  },
);
```

The `Expose<Api>` type export is now `RefSetter<Api>`.

The consumer side is unchanged: `TextInput({ placeholder: "Email", ref: myRef })`.

### Removed type exports

- `Expose<Api>` → renamed to `RefSetter<Api>`
- `EventHandlerProps<Events>` → removed. The replacement shape is just `{ on?: Partial<Events> }`, applied automatically by `PrimitiveProps<Attrs, Events>`.

# 0.2.6

1. Cache first mount render props for primitives
2. Fix re-bounding event to primitives
3. Fix old children slice handling to avoid incorrect data duplicity
4. Support chainable state & store
5. Improve child placement lookup performance from O(N) to O(1)
6. Improve "live-DOM" value handling: value, mute, checked
7. Make stores to use publicly visible symbol Symbol.for("creo.store")
8.
