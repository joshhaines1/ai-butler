---
name: AI Butler
description: A light, photo-first wardrobe app. Clothes laid out on bone-cream paper, set in warm ink.
colors:
  bg: "#F4EFE6"
  surface: "#FBF8F2"
  soft: "#EDE6D9"
  board: "#E7DFCF"
  ink: "#27241F"
  muted: "#625B50"
  line: "#E1D8C8"
  control: "#8C8476"
  primary: "#27241F"
  on-primary: "#FBF8F2"
  primary-hover: "#3D3830"
  danger: "#9E3426"
typography:
  page-title: { fontFamily: "Fraunces Variable", fontSize: "34px", fontWeight: 450, lineHeight: "40px", letterSpacing: "-0.01em" }
  section: { fontFamily: "Fraunces Variable", fontSize: "26px", fontWeight: 450, lineHeight: "32px" }
  body: { fontFamily: "Inter Variable", fontSize: "15px", fontWeight: 400 }
  label: { fontFamily: "Inter Variable", fontSize: "13px", fontWeight: 500 }
rounded:
  piece: "8px"
  action: "10px"
  board: "14px"
  card: "14px"
  sheet: "18px"
  chip: "999px"
---

# AI Butler design system

The live tokens are in `apps/web/src/styles/theme.css` (including Dark) and shared components in `apps/web/src/components/ui.tsx`.

## Overview

Bone. A cream page with paper cards on it, like a well-kept dressing room. There is no accent colour:
the clothes bring the colour and the interface is cream and warm ink. Dress me is on the first screen.

The signature is the **flat lay** (`OutfitBoard`): outfits sit on a linen `board`, two main pieces large
and the rest beneath. Use it wherever an outfit appears. Don't list outfits as rows of thumbnails.

## Colors

- `bg` is the bone-cream page. `surface` is paper: anything you read or type in. `board` is linen, where clothes and weather sit.
- `soft` is for hover. `ink` is text, and also the main action.
- `primary` (ink) with `on-primary` (paper) text is the main action, Add, chosen chips and "on" states.
- The current screen is marked with a `board` fill and bold text, never ink, so it can't be mistaken for an action.
- `line` only separates. Field edges use `control`, which keeps 3:1 contrast.
- Dark flips it: a warm charcoal page, and cream becomes the action colour.
- Light is the default on every device. Dark and Match device are in Settings.

## Typography

Titles are Fraunces, a soft serif, with optical sizing (`display` utility). Everything else is Inter.
Page titles are 34px on phones and 46px from 768px. Field labels are 13px muted. Inputs stay at 16px so iOS
doesn't zoom. Counts use tabular numerals. No all-caps labels.

## Layout

- Phone: bottom tabs with Add as an ink tile in the middle, screen title at the top, Settings in the top right.
- From 768px: a left rail of icons with names beneath. From 1280px it opens into a sidebar with the wordmark.
- Page titles sit above a hairline on larger screens. Content is up to 1120px wide.
- Today from 1024px: planner on the left, outfits or the closet on the right.
- Targets are at least 44px.

## Elevation and depth

Pages are flat: a paper card on the cream page needs no shadow. Shadows (`shadow-float`) are only for things
that float (sheets, popovers, toasts). Don't nest cards.

## Shapes

Pieces 8px, buttons and fields 10px, cards and boards 14px, sheets 18px. Only chips are pills.

## Components

- One ink action per view or dialog, besides Add in the navigation. Secondary buttons are outlined and see-through.
- Toasts are ink with paper text, so they read as a message rather than part of the page.
- A dropdown for choosing attributes (`ChoiceField`, `OptionalField`, `MultiField`), not rows of buttons.
- A segmented control (`<Choice segmented>`) only for two or three short options.
- Chips only for the Closet category rail and short pickers inside sheets.
- Empty states are a dashed outline, not a filled card.

## Motion

- Press: 0.98 scale in 140ms. Popovers: 150ms from their trigger. Dialogs: 200ms. Phone sheets: 300ms.
- Exits are faster than entrances. Animate only transform, scale, rotate, translate and opacity.
- A new outfit is laid out piece by piece. This is the only decorative motion.
- Keyboard actions don't animate. Reduced motion keeps fades and drops movement.

## Do and don't

- Do let photos keep their 3:4 shape on white.
- Don't add a second brand colour. If something needs emphasis, use ink, weight or size.
- Don't fill a disabled button. It gets a dashed edge, so it can't pass for a main action.
- Don't add gradients, glass, cool greys, decorative icons in circles, or entrance animations on page load.
