# GitHub Pages deployment

This deployment publishes the existing working prototype—not the proposed brainstorming features.

## Build and verify

```sh
npm ci
npm run lint
npm test
npm run test:pages
```

`build:pages` builds for the repository subpath `/elf-os/`. Public artwork uses Vite’s `BASE_URL`, and the HTML favicon/social image follow the same base. The normal `npm run dev` and `npm run build` commands still use `/` for local or root-domain hosting.

The Pages-specific smoke check serves the real build under `/elf-os/`, then verifies all five pages, accessibility, batch creation/advancement, persistence, global search, fonts, and missing-asset errors.

## Publication method

Publish the contents of `dist/` plus an empty `.nojekyll` file to a separate `gh-pages` branch. Set **Settings → Pages → Deploy from a branch → gh-pages → / (root)**. This preserves the decision to remove repository workflows; no custom Actions workflow is restored.

For future releases, rebuild, verify, and commit the generated output on `gh-pages` without rewriting its history. Do not publish `node_modules`, source secrets, or local recording artifacts. The pitch video remains a separate publication task.

## Acceptance before calling it deployed

- GitHub reports a successful Pages build.
- The HTTPS site opens in a fresh browser without authentication.
- Logos, illustrations, fonts, and all navigation work under `/elf-os/`.
- A reviewer can create a batch, advance it, and reload without losing it.

The real public URL and verification result will be recorded here only after publication succeeds.
