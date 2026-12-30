---
version: alpha
name: Hitster
description: A warm-paper and charcoal interface with indigo actions and room to play.
colors:
  primary: "#4840a9"
  on-primary: "#ffffff"
  canvas: "#f7f4ef"
  surface: "#fffdfa"
  ink: "#23212a"
  muted: "#595365"
  dark-primary: "#b7adff"
  dark-on-primary: "#241d56"
  dark-canvas: "#19181f"
  dark-surface: "#23212a"
  dark-ink: "#f5f1f8"
  dark-muted: "#c2bacd"
typography:
  body:
    fontFamily: system-ui
    fontSize: 1rem
    lineHeight: 1.5
  title:
    fontFamily: system-ui
    fontSize: 1.25rem
    fontWeight: 600
    lineHeight: 1.25
rounded:
  control: 0.75rem
  panel: 1.25rem
spacing:
  target: 44px
components:
  primary-button:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.control}"
  dark-primary-button:
    backgroundColor: "{colors.dark-primary}"
    textColor: "{colors.dark-on-primary}"
    rounded: "{rounded.control}"
  canvas:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.muted}"
  dark-canvas:
    backgroundColor: "{colors.dark-canvas}"
    textColor: "{colors.dark-muted}"
  dialog:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
  dark-dialog:
    backgroundColor: "{colors.dark-surface}"
    textColor: "{colors.dark-ink}"
    rounded: "{rounded.panel}"
---

## Overview

Hitster should be readable across a crowded table or on a phone held in one hand. Use type, spacing, and clear turn cues to establish hierarchy. Keep decoration out of the timeline and other dense areas.

## Colors

Use warm paper for the light canvas and neutral charcoal for the dark canvas. Put dialogs and ordinary cards on the surface; use the raised surface for hover and secondary grouping. Indigo denotes the main action. Reserve red for danger, not any available alternative. Use status colors with text or an icon, not alone. The runtime token export and additional hover, border, status, backdrop and focus roles live in `client/src/foundation.css`.

## Typography

Use system sans-serif; do not download fonts. Keep headings compact, labels clear, and input text at least 1rem. Let translated labels and unbroken names wrap where space allows.

## Layout

A tap target should be at least 44 by 44 CSS pixels. Prefer one consistent primary action for each task. Keep the dialog body scrollable between separately reachable header and footer actions. Verify the 320px layout with a classic scrollbar as well as a wide desktop viewport. Keep horizontal scrolling local to components such as timelines and data tables.

## Elevation & Depth

Use borders to separate adjacent surfaces, an actual contrast boundary for interactive controls, and a soft shadow only for raised overlays or navigation. Keep popovers and application notifications from covering an active overlay's controls.

## Shapes

Use a 0.75rem radius for controls and a 1.25rem radius for contained panels. Drawers can be square against the viewport edge.

## Components

Use the common `Button`, `Input`, `Field`, `Dialog` and `Drawer` primitives. Keep links as links and forms as native forms. Give controls accessible names and use a visible focus treatment in both themes.

## Do's and Don'ts

- Use semantic `tw:` token utilities so a screen does not need its own light and dark colors.
- Tailwind Preflight resets native styles. Set heading hierarchy, list markers and control appearance explicitly.
- Keep explicit user theme preferences and honor the system preference when none is set.
- Do not use muted text for disabled-state semantics; use native `disabled` where appropriate.
- Do not stack unrelated modal scopes or reintroduce Bootstrap wrappers.
