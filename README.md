# CircleDrop

Local-first Chrome extension that snapshots your Instagram **followers** and **following**, then shows who unfollowed since the last saved list.

No password. No backend. No upload. Read-only.

## What it does

- Scans the Instagram account you are already signed into.
- Saves the full follower (and following) list in this browser’s IndexedDB.
- On the next scan, compares against that cache and lists who left your follower list.
- Lets you upload an older CSV or Excel follower or following list and compare it with the saved snapshot.
- Exports followers CSV and following CSV you can re-import later.

It never follows, unfollows, likes, or otherwise writes to Instagram. Cookies and tokens are never stored or sent to a CircleDrop server — there is no CircleDrop server.

## Install from a release

1. Open the latest [GitHub Release](../../releases) and download `circledrop-chrome-vX.Y.Z.zip`.
2. Unzip it. You should see a folder that contains `manifest.json`.
3. In Chrome, open `chrome://extensions`.
4. Enable **Developer mode**.
5. Click **Load unpacked** and select that unzipped folder.
6. Sign in at [instagram.com](https://www.instagram.com/) and stay on Instagram. The CircleDrop launcher is the button at the bottom-right of the page.

To pack the same folder locally:

```bash
npm install
npm run pack
```

That writes `circledrop-chrome/` (load this in Chrome) and `circledrop-chrome-v<version>.zip`.

## How to use

Full walkthrough: [docs/usage.md](docs/usage.md).

1. Open Instagram while signed in, then click the CircleDrop launcher.
2. On **Scan**, run **Scan followers**. The first complete scan is the baseline (cache).
3. Scan again later. **Unfollowed** is `previous followers − current followers`.
4. Optional: **Export followers CSV** / **Export following CSV**, then later compare that file against the current cache.

### Unfollowed vs not following back

These are different lists. Do not mix them.

| Result | Formula | Meaning |
| --- | --- | --- |
| **Unfollowed you** | old followers − current followers | Were in your follower list last time; missing now |
| **You unfollowed** | old following − current following | Were in your following list last time; missing now |
| **Not following back** | current following − current followers | You follow them; they do not follow you. Snapshot only, not an event |

Someone you follow who never followed you (a celebrity, for example) is **not** unfollowed.

CSV/Excel compare diffs the list you chose (followers or following). It does not mix those lists into **Unfollowed you**.

## Permissions

```json
{
  "permissions": ["storage", "notifications"],
  "host_permissions": ["https://*.instagram.com/*"]
}
```

The extension does not request `cookies`, `tabs`, or `scripting`. Settings may be mirrored in `chrome.storage.local`. Snapshot member lists stay in IndexedDB.

## Develop

Requires **Node.js 20+**.

```bash
npm install
npm run dev          # WXT + HMR
npm run typecheck
npm run lint
npm test             # Vitest
npm run test:e2e     # Playwright smoke test (no live Instagram)
npm run verify       # typecheck + lint + unit + build + e2e
```

Load the unpacked build from `circledrop-chrome/` after `npm run pack`, or from `.output/chrome-mv3` after `npm run build`. Prefer `npm run pack` on macOS — the script strips quarantine attributes Chrome sometimes rejects.

See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/releasing.md](docs/releasing.md).

## Project layout

```
entrypoints/     Chrome content script + service worker
src/components/  Shadow DOM panel (scan, unfollowed, history, settings)
src/scanner/     Followers/following readers (web API, GraphQL, DOM fallback)
src/storage/     IndexedDB snapshots, CSV export, CSV/Excel import
src/diff/        Set-difference between two complete snapshots
docs/            Usage and release notes
```

## Honesty

- Instagram has no official personal follower-list API. Transports can break when Instagram changes the web app.
- “Unfollowed” means the username is absent from a later follower snapshot. The person may have unfollowed, deactivated, been removed, or changed username.
- Data lives in the browser profile that loaded the extension. Clearing site data deletes history. Export CSV if you need a backup.

Internal design notes (Vietnamese): [`IMPLEMENTATION_PLAN.md`](./IMPLEMENTATION_PLAN.md).
