# Hitster UI migration

The client uses Tailwind CSS and Radix dialogs throughout the shell, lobby, game room, catalog and administration screens. Bootstrap and its React wrappers are no longer runtime or build dependencies. Treat [`DESIGN.md`](../DESIGN.md) and `src/foundation.css` as the design contract.

## Styles and theme

- Tailwind and `@tailwindcss/vite` are pinned to `4.3.5` and run through Vite. The base layer includes Preflight. `src/index.css` contains application-wide defaults, reduced-motion handling and the toast stacking and inset rules; keep screen styles with their screens.
- Classes use the first-position `tw:` prefix, e.g. `tw:bg-canvas tw:text-ink tw:sm:grid-cols-2 tw:hover:bg-surface-raised`. Keep complete class names discoverable in production source. Use semantic roles rather than hard-coded light and dark colors.
- Colors are `canvas`, `surface`, `surface-raised`, `ink`, `muted`, `line` (decorative), `control` (interactive boundary), `accent`, `accent-hover`, `on-accent`, `focus`, `danger`, `danger-solid`, `danger-hover`, `on-danger`, `success`, `warning`, and `backdrop`. Use `tw:rounded-control`, `tw:rounded-panel`, `tw:shadow-panel`, `tw:ui-focus`, `tw:min-h-target`, and `tw:min-w-target`.
- `useAppTheme()` is mounted once in `Layout`. `useThemePreference()` returns `[preference, setPreference]`, with preference `"system" | "light" | "dark"`. System mode tracks native appearance changes. Explicit preferences are shared between tabs. The existing JSON `colorScheme` key still writes `"auto"` for System, preserving users' saved settings. The root `data-theme` attribute is the only theme selector.
- At 320 CSS pixels, a classic vertical scrollbar reduces the usable width. Do not force a 320px root minimum or hide root horizontal overflow. Keep intentional overflow local to timelines or data tables, and size floating surfaces against their containing block rather than the viewport width.

## Controls

Import from `src/components/ui/controls.tsx`:

| Export                        | Contract                                                                                                                                                                                                                                                            |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`                      | Native button props and ref, plus `variant?: "primary" \| "secondary" \| "ghost" \| "danger"`. Defaults to `primary` and `type="button"`. Set `type="submit"` explicitly; native `disabled`, `form` and ARIA props work.                                            |
| `IconButton`                  | Same props, requires a localized `aria-label`; defaults to `ghost`. Mark its icon decorative.                                                                                                                                                                       |
| `Input`, `Select`, `Textarea` | Corresponding native DOM props and refs. Use `Input` for text-like, date and number inputs; author specialized range, file or color inputs as needed.                                                                                                               |
| `Field`                       | `{ id?, label, hint?, error?, className?, children: (attrs) => ReactNode }`. Spread `attrs` (`id`, `aria-describedby`, `aria-invalid`) onto the control. `error` is visible and associated, not an automatic live announcement.                                     |
| `Choice`                      | Native input props and ref with required `label` and optional `type: "checkbox" \| "radio"` (checkbox default). Its `className` applies to the clickable label. Use shared `name` and `<fieldset>/<legend>` for a radio group. Do not nest controls within a label. |

`buttonClass(variant = "primary", iconOnly = false)` styles a real `<Link>` or `<a>` without changing navigation semantics. Use buttons, not disabled links, for mutations. Keep real forms, labeled inputs and semantic tables; give tables a local scrolling container when needed.

## Overlays

Import `Dialog`, `Drawer`, `DialogProps`, and `DrawerProps` from `src/components/ui/overlays.tsx`.

- Required: `open: boolean`, `onClose: () => void`, `title: ReactNode`. `open` is authoritative; `onClose` **requests** dismissal. Set `open` to false or unmount the owning component on acceptance. Use `description` for brief explanatory text, `titleHidden` for a visually hidden accessible title and `closeLabel` for a localized header close button; omit it to hide the button.
- `dismissOnEscape`, `dismissOnBackdrop`, and `restoreFocus` default to true. For required confirmations or pending work, set the relevant dismissal props to false, omit the close button and preserve an explicit cancel action when allowed. `onClose` can still guard against a pending submission.
- `onOpen(panel)` is the mount/autofocus hook; focus a descendant there. Do not use a child's React `autoFocus` (it can preempt opener capture). `onExit()` fires after the panel is gone and the focus scope has released, including conditional parent unmount. Set `restoreFocus={false}` when the caller captures the original opener or supplies a fallback. Only manually restore lost focus, never steal focus from a newly opened overlay or another active control.
- `children` is the scrolling body, and `footer` adds a separate wrapping action area. For forms spanning both, use an `id` on the form and `form={id}` on the submit button. `className` is on the panel; `bodyClassName`, `bodyRef` and `bodyTabIndex` target the scroll region, and `onFocus` observes focus within the panel.
- Dialog `size` is `"sm" | "md" | "lg" | "xl"` (default `md`). Drawer instead has `side?: "left" | "right"` (default `right`, physical edges). Radix supplies focus trapping, underlying-content isolation and scroll lock. Avoid concurrent modal scopes. Transition from a drawer to a dialog by closing the drawer first; coordinate focus across the handoff.
- `useModalShown(ignoredSelector?)` recognizes mounted `[data-ui-overlay]` panels. Put shortcut exceptions such as `.game-end-screen` and the lobby mode picker on their owning panels. Unmount closed panels rather than hiding them with CSS. Keep automatic results queued behind another overlay. The index stylesheet keeps notifications below the active panel and backdrop.

## Verification

- Run `npm ci`, `npm test -- --run --maxWorkers=2`, `npm run lint`, and `npm run build` in `client/`; from the repository root run `node --test tests/project-identity.test.mjs` and `git diff --check`. The frontend migration guard checks the manifest, lockfile, app entry and production sources while allowing app-specific overlay markers and migration history.
- Browser-check the real build at 320px with a classic scrollbar and at a wide desktop viewport in light and dark. Compare root `scrollWidth` with `clientWidth`, not just `innerWidth`. Check floating surfaces, controls and visible focus, local scrolling, overlay dismissal and focus return, and toast stacking. Use local deterministic API/SSE fixtures and no external catalog or audio.
