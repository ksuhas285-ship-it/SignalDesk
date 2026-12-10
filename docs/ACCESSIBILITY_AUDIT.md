# Accessibility audit status

This document records the state of accessibility verification for the packaged source.

## Implemented/source-level checks

- Semantic headings and labels are used across primary dashboard views.
- The interface includes accessible labels and status text for several asynchronous operations.
- Responsive layout utilities are present.
- The new market pulse strip has a labelled section, labelled refresh control, descriptive per-instrument article names and explicit text labels for data freshness/source semantics.
- SVG/chart interactions expose focus/labeling affordances in selected components.

## Not verified

No real browser/Playwright session, screen-reader test, color-contrast measurement or keyboard-only journey could be executed in the current environment. Therefore this project must **not** claim WCAG 2.1 AA conformance at this stage.

Before final judging, test at 360, 390, 768, 1024 and 1440 CSS pixels and complete keyboard-only flows for every chart, command palette, citation drawer, feed form, language/voice control and scenario button. Confirm Enter/Space activation for custom interactive SVG elements, visible focus, skip navigation, accessible names, live announcements, reduced-motion support, contrast and zoom to 200%.
