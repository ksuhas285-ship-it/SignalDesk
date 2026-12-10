# Asset and dependency inventory

- UI iconography: `lucide-react` package.
- Fonts: JetBrains Mono, Manrope and Space Grotesk via `@fontsource` packages.
- UI primitives: Base UI React and local components in `components/ui`.
- Charts: project components and SVG/available chart dependencies as imported in the source; do not claim zero-dependency if the imported package is present.
- Market data: `yfinance` optional preprocessing dependency; Yahoo Finance service terms apply.

All third-party packages and their licenses are defined by `package.json` and `package-lock.json`. Run an SBOM/license review before any production/commercial redistribution.
