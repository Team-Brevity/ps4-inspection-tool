---
name: Inspection tool
description: A quiet desk for checking a site video against the drawings.
colors:
  site-dust: "#f4f1ec"
  card-white: "#fffcf8"
  charcoal: "#1c1917"
  stone-note: "#44403c"
  hairline: "#cfc8be"
  forest: "#065f46"
  mint-wash: "#e5f4ed"
  pine: "#064e3b"
  signal-red: "#b91c1c"
  rest-dust: "#efece7"
  faded-note: "#57534e"
  select-wash: "#c6e6d8"
  white: "#ffffff"
  editor-link: "#1d4ed8"
typography:
  headline:
    fontFamily: "Geist, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: "calc(2 / 1.5)"
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Geist, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: "calc(1.75 / 1.125)"
    letterSpacing: "-0.025em"
  body:
    fontFamily: "Geist, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: "1.5"
    letterSpacing: "0em"
  label:
    fontFamily: "Geist, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: "calc(1.25 / 0.875)"
    letterSpacing: "0em"
rounded:
  md: "6px"
spacing:
  xs: "8px"
  sm: "12px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.forest}"
    textColor: "{colors.white}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "40px"
  button-primary-disabled:
    backgroundColor: "{colors.rest-dust}"
    textColor: "{colors.faded-note}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "40px"
  button-outline:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.charcoal}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "40px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.stone-note}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "4px 8px"
  card-task:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.charcoal}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "16px"
  drop-zone:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.charcoal}"
    typography: "{typography.body}"
    rounded: "{rounded.md}"
    padding: "32px 24px"
    height: "160px"
  file-row:
    backgroundColor: "{colors.card-white}"
    textColor: "{colors.charcoal}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "8px 12px"
  playback-well:
    backgroundColor: "{colors.charcoal}"
    rounded: "{rounded.md}"
    height: "240px"
    width: "384px"
---

# Design System: Inspection tool

## Overview

**Creative North Star: "The Evidence Desk"**

The Evidence Desk is a quiet place to look. Site dust is the page. A task sits on card white and lifts off it. Forest green appears only when the reviewer can act. The video and the drawings take the room, and the controls stay small.

The mood is documentary and precise. Density is comfortable. Motion is a press and a short arrival, not a show. Indigo dashboards, glass, and decoration are out.

**Key Characteristics:**

- Site dust page, card-white tasks, one lift
- Forest green is the only action color
- Corners stay at 6px
- A press scales to 0.97
- The picture and the drawing come first

## Colors

Warm dust under a white card, with one deep green for the action and one red for failure.

### Primary

- **Forest** (`{colors.forest}`): The only action fill. Primary buttons use it with white label text.
- **Mint Wash** (`{colors.mint-wash}`): The filled and dragged drop zone, and the body of the progress fill.
- **Pine** (`{colors.pine}`): Text on Mint Wash and on the progress fill. Also the focus outline.
- **Signal Red** (`{colors.signal-red}`): Error text only. It is not a second brand color.

### Neutral

- **Site Dust** (`{colors.site-dust}`): The page. New screens start here, not on pure white.
- **Card White** (`{colors.card-white}`): Task cards, drop zones at rest, file rows, outline buttons.
- **Charcoal** (`{colors.charcoal}`): Headings, body, and the playback well.
- **Stone Note** (`{colors.stone-note}`): Secondary copy and ghost actions.
- **Hairline** (`{colors.hairline}`): Borders and the resting dashed drop zone.
- **Rest Dust** (`{colors.rest-dust}`): Disabled primary fill.
- **Faded Note** (`{colors.faded-note}`): Disabled primary label.
- **Select Wash** (`{colors.select-wash}`): Text selection, with Pine as the selected text color.
- **White** (`{colors.white}`): Label text on Forest.
- **Editor Link** (`{colors.editor-link}`): Links inside the rich-text field only.

**The One Green Rule.** Forest is the only action color, and it stays scarce. Signal Red is an error, never a second brand. Mint Wash and Pine belong to the drop zone and to text on green, not to new accents.

## Typography

**Display Font:** none. This system has no display size.
**Body Font:** Geist (with sans-serif)
**Label Font:** Geist (with sans-serif), at the label size

**Character:** One sans, tight titles, plain body. The type stays quiet so the evidence can be loud. Geist Mono is loaded and unused. Do not spend it on labels.

### Hierarchy

- **Headline** (600, 1.5rem, line-height calc(2 / 1.5), tracking -0.025em): The page title. One per screen.
- **Title** (600, 1.125rem, line-height calc(1.75 / 1.125), tracking -0.025em): A panel or section title.
- **Body** (400, 1rem, line-height 1.5): Reading copy. Keep a measure that is easy to scan. Do not set body wider than about 75 characters.
- **Label** (500, 0.875rem, line-height calc(1.25 / 0.875)): Buttons, file names, hints, and status.

**The Quiet Scale Rule.** There is no display size. The page title is a headline. A section title is a title. Controls are labels.

## Layout

The page is full width. The inset is 8px, and 12px from 640px. The first screen is one column, then two equal columns from 768px. Stacks inside a panel use 16px. A panel pads 16px, and 24px from 640px. The drop zone pads 32px vertically and 24px on the sides, and it is at least 160px tall.

**The Desk Gap Rule.** The two intake panels sit 16px apart, side by side from 768px and stacked below that. Don't glue them into one shared border.

## Elevation & Depth

Depth is a lift. Card white already sits lighter than site dust, and that tone is not enough on its own. A task surface carries one soft shadow. Today the two intake cards use it. New task cards use the same shadow. Hover does not add a second one.

### Shadow Vocabulary

- **Task lift** (`box-shadow: 0 1px 2px rgb(28 25 23 / 0.06), 0 14px 32px -20px rgb(28 25 23 / 0.28)`): A card that holds a task. The color is Charcoal at low opacity. The offset is down, and the blur is soft.

**The One Lift Rule.** One shadow marks a surface that holds a task. Do not invent a second shadow, and do not use a hard offset.

## Shapes

Corners are short and consistent. Cards, buttons, drop zones, file rows, and the playback well share one radius. Borders are a full Hairline. A resting drop zone is dashed. A filled or dragged drop zone is a solid Forest border. The progress fill clips to the zone and ends in a 16px radius on the leading edge.

**The Short Corner Rule.** Task surfaces, buttons, drop zones, and the playback well use a 6px corner. Do not use pills. Do not use sharp corners on those surfaces.

## Components

Controls feel tactile and confident. They answer the press, and they stay smaller than the evidence.

### Buttons

- **Shape:** a short corner (6px), 40px tall for a primary or outline action.
- **Primary:** Forest fill, white label, 16px of side padding. Fine-pointer hover brightens by 5%. Press scales to 0.97 in 160ms on the ease-out curve `cubic-bezier(0.23, 1, 0.32, 1)`. Focus is a 2px Forest outline, 2px outside the control.
- **Disabled:** Rest Dust fill, Faded Note label, no scale and no brighten.
- **Outline:** Card White, Charcoal label, Hairline border, same height and press as the primary. Later review screens still use a cooler gray border and pure white. That is drift. New outline buttons follow Hairline and Card White.
- **Ghost:** no fill, Stone Note label, 4px by 8px padding. Used for a row action such as Remove.

### Cards / Containers

- **Corner Style:** short (6px).
- **Background:** Card White on Site Dust.
- **Shadow Strategy:** the task lift. See Elevation & Depth.
- **Border:** Hairline, all sides.
- **Internal Padding:** 16px, and 24px from 640px.

### Inputs / Fields

The file control is the drop zone, not a text field.

- **Style:** at least 160px tall, Card White, dashed Hairline, label in Charcoal, hint in Stone Note.
- **Filled or dragged:** solid Forest border and Mint Wash. The label and hint switch to Pine.
- **Progress:** the zone fills from the left. The wash runs from a pale green to a deeper green, with a 16px cap and a white sheen on the leading edge. Width eases over 320ms. The zone is a progress bar while that fill is up.
- **Press:** the zone scales to 0.985 in 150ms. A fine pointer also turns the border Forest on hover.
- **Error:** Signal Red, under the zone.
- **Focus:** 2px Forest outline, 2px outside.

### Playback

- **Style:** a well 240px tall and at most 384px wide, centered, Charcoal ground, 6px corners. The video fits inside with its native controls. It does not play at the file's full pixel size.

### Screen arrival

A screen arrives over 220ms on the same ease-out curve: 8px up, from a 2px blur, into place. One arrival for the screen. Do not stagger every card inside it. `prefers-reduced-motion` removes the movement, the press scale, and the fill ease. Color and focus stay.

## Do's and Don'ts

### Do:

- **Do** set the page to Site Dust and a task surface to Card White.
- **Do** use Forest for the one primary action, with white label text.
- **Do** lift a task card with the one task-lift shadow.
- **Do** answer a press with scale 0.97 in 160ms on `cubic-bezier(0.23, 1, 0.32, 1)`.
- **Do** keep focus as a 2px Forest outline, 2px outside the control.
- **Do** keep the video and the drawings larger than the controls.

### Don't:

- **Don't** use indigo, glass, or decoration.
- **Don't** start a new screen on pure white with the default stone border. That pairing is drift.
- **Don't** add a second accent, a second shadow, or a display headline.
- **Don't** let a control grow to compete with the video or the drawing.
- **Don't** use Editor Link outside the rich-text field.
