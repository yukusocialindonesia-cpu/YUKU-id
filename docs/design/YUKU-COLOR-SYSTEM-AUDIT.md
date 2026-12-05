# YUKU Color System Audit

Audit snapshot: `main` at `2590850e7af67210b9a4a40ac56a5d41182c2599` (2026-12-06).

## Purpose and SPA impact

This is a visual design-system consolidation. It does not change the SPA architecture, React routing, route transitions, component state, authentication/session handling, Supabase calls, payment flows, service-worker behavior, or API contracts. The merged changes replace literal color values only.

Expected user-visible effects:
- Brand buttons, links, selected states, pictograms, focus rings, and translucent brand accents use a more consistent YUKU purple.
- Layout, navigation behavior, business logic, and data remain unchanged.
- There is no expected measurable performance improvement: the changes are CSS/color values, not runtime or bundle-architecture optimization.

## Canonical palette roles

| Role | Value | Usage |
|---|---|---|
| Primary brand | `#6819C8` | Main CTA, selected state, primary icon and focus accent |
| Bright brand accent | `#842FE0` / `#8B5CF6` | Highlight and gradient stops; not interchangeable with status colors |
| Deep brand | `#53169D` / `#391071` | Dark text on light brand surfaces, gradient depth |
| Additional gradient stops | `#3D1174`, `#260D3D`, `#7C3AED`, `#7C35D6`, `#A77BFF`, `#C5A8FF` | Decorative brand gradients where a gradient is intentionally used |
| App canvas | `#F7F7F8` | Main neutral app background and native launch/window background |
| Surface | `#FFFFFF` | Cards, panels and input surfaces |
| Neutral border | `#E7E7EB` | Dividers, outlines and component borders |
| Neutral text | `#24212A` / `#24133D` | Main text roles; legacy usages remain to be reviewed for contrast consistency |

Semantic colors (success, warning, danger, information) are separate from the brand palette and must retain their meaning. Do not replace semantic status colors with purple.

## Tailwind compatibility aliases

`src/styles/foundation.css` maps the Tailwind color namespaces `purple`, `blue`, `indigo`, `violet`, `fuchsia`, and `pink` to the same YUKU scale. These are compatibility aliases for existing utility classes, not six separate brand palettes. Keep them until class usage is migrated and audited; deleting them prematurely can break styling.

## Changes merged

The following merged PRs align exact legacy brand-color literals without changing behavior:

| PR | Scope | Actual changed files | Actual additions/deletions |
|---|---|---:|---:|
| [#738](https://github.com/yukusocialindonesia-cpu/YUKU-id/pull/738) | Legacy primary purple `#6C1DC9` to `#6819C8` | 38 | 272 / 272 |
| [#739](https://github.com/yukusocialindonesia-cpu/YUKU-id/pull/739) | Pictogram purple `#6C1CC9` and translucent RGB brand accents | 7 | 24 / 24 |
| [#740](https://github.com/yukusocialindonesia-cpu/YUKU-id/pull/740) | Secondary UI/pictogram accent `#7024C9` to `#6819C8` | 22 | 61 / 61 |
| [#742](https://github.com/yukusocialindonesia-cpu/YUKU-id/pull/742) | Final 16 remaining primary purple references | 2 | 16 / 16 |
| **Total** | | **69 file changes across PRs** | **373 / 373** |

A file may appear in more than one PR, so 67 is the sum of per-PR changed-file counts, not a count of unique files.

## Native app canvas

- Android `styles.xml` and Capacitor's `backgroundColor` use `#F7F7F8` for the neutral window/canvas.
- Native Android theme/splash resource changes require a new native Android build to reach installed APKs; an OTA web bundle cannot change native resource XML.
- The color-only PRs do not prove that any device-specific Android flash artifact is fixed. That requires testing on the affected device after installing a build containing the native resource changes.

## Legacy visual assets

The repository contains SVGs under `public/yuku-*-background.svg` and `public/activity-icons/` with their own decorative gradients. Code search did not find references to the three named YUKU background SVGs or the activity icon filenames in the current source paths checked; the activity-category component resolves icons through the shared `YukuIcon` component instead. These files are retained rather than deleted because they are public assets and may be referenced outside the source tree or by older clients.

## Guardrails for future work

1. Use `--yuku-primary` / the canonical primary utility for primary brand UI instead of introducing another near-identical hex.
2. Use explicit secondary/deep/gradient roles only when the component genuinely needs tonal depth.
3. Preserve semantic status colors and validate text/background contrast before changing them.
4. Do not use page-wide lavender background washes as a default canvas.
5. When changing native launch/window colors, validate with a newly installed native build; OTA testing alone is insufficient.
6. This audit is a source-code color-system inventory and consolidation record, not a claim that every image pixel, user-uploaded image, remotely configured asset, or historical public asset has been recolored.
