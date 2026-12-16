---
name: AI Butler
description: A light, photo-first wardrobe app. Clothes laid out on pale Mist Blue.
colors:
  bg: "#F4F8FC"
  surface: "#FFFFFF"
  soft: "#EAF2FA"
  board: "#DFEAF6"
  selected: "#CCDCEF"
  ink: "#222526"
  muted: "#4C5963"
  line: "#DBE5EE"
  control: "#73818E"
  primary: "#CCDCEF"
  primary-edge: "#9DB7D3"
  primary-hover: "#B8CDE6"
  danger: "#A1202E"
typography:
  page-title: { fontFamily: "Inter Variable", fontSize: "28px", fontWeight: 600, lineHeight: "36px", letterSpacing: "-0.02em" }
  section: { fontFamily: "Inter Variable", fontSize: "22px", fontWeight: 600, lineHeight: "28px", letterSpacing: "-0.015em" }
  body: { fontFamily: "Inter Variable", fontSize: "15px", fontWeight: 400 }
  label: { fontFamily: "Inter Variable", fontSize: "14px", fontWeight: 500 }
rounded:
  piece: "8px"
  field: "12px"
  card: "16px"
  sheet: "20px"
  action: "999px"
---

# AI Butler design system

The live tokens are in `src/styles/theme.css` (including Dark) and shared components in `src/components/ui.tsx`.

## Overview

A bright room with your clothes laid out in it. The garments are the color and the interface stays quiet.
It is a tool used daily on a phone, so the task comes first: Dress me is on the first screen.

The signature is the **flat lay** (`OutfitBoard`): outfits sit on a Mist Blue board, two main pieces large
and the rest beneath. Use it wherever an outfit appears. Don't list outfits as rows of thumbnails.

## Colors

- `bg` is the page. `surface` is anything you read or type in. `board` is where clothes and weather sit.
- `soft` is for hover, quiet notices and switch rows. `selected` is for a chosen chip and always has a `selected-line` edge.
- `primary` (Mist Blue) is the main action, Add, and small "on" states. It always has an edge and Graphite text.
- The current screen is marked with a line and bold text, never a blue fill, so it can't be mistaken for an action.
- `line` only separates. Field edges use `control`, which keeps 3:1 contrast.
- Light is the default on every device. Dark and Match device are in Settings.

## Typography

One family, Inter, with optical sizing. Titles grow to 36px from 768px wide and drop to 26px below 360px.
Inputs stay at 16px so iOS doesn't zoom. Counts use tabular numerals. No all-caps labels above headings.

## Layout

- Phone: bottom tabs, screen title at the top, Settings in the top right corner. No extra title bar.
- From 768px: a top bar. Content shares the bar's left and right edges, up to 1200px.
- Today from 1024px: planner on the left, outfits or the closet on the right.
- Targets are at least 44px.

## Elevation and depth

Pages are flat: a white card on the tinted page needs no shadow or border. Shadows are only for things that
float (sheets, popovers, toasts). Don't nest cards.

## Shapes

Pieces 8px, fields and boards 12px, cards 16px, sheets 20px. Buttons and chips are pills.

## Components

- One filled Mist Blue action per view or dialog, besides Add in the navigation.
- A dropdown for choosing attributes (`ChoiceField`, `OptionalField`, `MultiField`), not rows of buttons.
- A segmented control (`<Choice segmented>`) only for two or three short options.
- Chips only for the Closet category rail and short pickers inside sheets.

## Motion

- Press: 0.98 scale in 140ms. Popovers: 150ms from their trigger. Dialogs: 200ms. Phone sheets: 300ms.
- Exits are faster than entrances. Animate only transform, scale, rotate, translate and opacity.
- A new outfit is laid out piece by piece. This is the only decorative motion.
- Keyboard actions don't animate. Reduced motion keeps fades and drops movement.

## Do and don't

- Do let photos keep their 3:4 shape on white.
- Don't put white text on Mist Blue, or put a Mist Blue button on a `board`. Neither can be seen.
- Don't fill a disabled button. It gets a dashed edge, so it can't pass for a main action.
- Don't add gradients, glass, violet, decorative icons in circles, or entrance animations on page load.
