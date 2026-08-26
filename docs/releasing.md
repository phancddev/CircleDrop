# Releasing CircleDrop

Releases are built by GitHub Actions. The artifact is an unpacked Manifest V3 folder zipped for **Load unpacked** in Chrome. This is not a Chrome Web Store package.

## Version

1. Set `version` in `package.json` and `wxt.config.ts` (keep them the same).
2. Commit that version bump.
3. Tag and push:

```bash
git tag v0.1.0
git push origin v0.1.0
```

The tag **must** be `v` + `package.json` version (`v0.1.0` for `0.1.0`). The release workflow fails if they disagree.

## What the workflow does

Workflow: [`.github/workflows/release.yml`](../.github/workflows/release.yml)

On `v*.*.*` tags (and optional `workflow_dispatch`):

1. `npm ci`
2. typecheck, lint, Vitest, Playwright
3. `npm run pack` → `circledrop-chrome/` and `circledrop-chrome-vX.Y.Z.zip`
4. Create a GitHub Release and attach the zip

Pull requests and pushes to `main` run [`.github/workflows/ci.yml`](../.github/workflows/ci.yml), which also uploads the unpacked folder and zip as Actions artifacts (not a GitHub Release).

## Local pack (no tag)

```bash
npm install
npm run pack
```

Load `circledrop-chrome/` in `chrome://extensions`. The zip is gitignored; do not commit it.

## After publish

Users unzip the asset and **Load unpacked** the folder that contains `manifest.json`. See [usage.md](usage.md).
