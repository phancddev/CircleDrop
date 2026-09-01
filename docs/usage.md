# Using CircleDrop

CircleDrop is a Chrome extension that runs on `instagram.com`. Sign in to Instagram in the same browser profile that has the extension loaded.

## Open the panel

After you load the unpacked extension, visit Instagram. A launcher button appears at the bottom-right of the page. Click it (drag it if it covers the UI). Esc closes the panel.

Tabs:

- **Scan** — save or refresh the local follower list
- **Unfollowed** — compare results
- **History** — past snapshots
- Settings (gear) — theme, notifications, retention, diagnostics

## Save a follower list (cache)

1. Stay signed in to Instagram.
2. Open CircleDrop → **Scan**.
3. Click **Scan followers** (or **Scan again**).
4. If you are not on your own profile, CircleDrop opens it and continues.

A scan is **complete** only when both followers and following finish inside a five-minute window. Incomplete scans are not used as a compare baseline unless you opt in to keep partial snapshots in Settings.

If a page request fails mid-scan (network, HTTP 5xx, rate limit, or an empty page that still has a next cursor), CircleDrop retries that **same page** instead of skipping ahead. Skipping would undercount and make later diffs wrong. After several retries it fails the scan so you can Retry; it does not save a short list as complete.

The latest complete scan is the cache shown on **Scan** (counts + timestamp).

## Compare with the previous scan

The second complete scan is compared with the previous complete scan for the same account.

**Unfollowed you** = usernames in the old follower list that are missing from the new follower list.

**You unfollowed** = usernames in the old following list that are missing from the new following list.

Those lists do **not** include people you follow who never followed you back. Those accounts belong on **Not following back** (`current following − current followers`), which is a snapshot of one-way follows, not an unfollow event.

If someone unfollowed you and you still follow them, they appear in **Unfollowed you** (they left the follower list) and can also appear in **Not following back**.

## Compare with a CSV or Excel file

Use this when you already have an older export and want to know who is gone, with or without a previous CircleDrop scan. There are two dropzones: followers and following.

1. Open **Scan**.
2. Drop or choose a file under **Compare a followers CSV or Excel** or **Compare a following CSV or Excel**.
3. If a snapshot is already saved, CircleDrop compares immediately: **file vs current cache** for that list.
4. If there is no cache yet, CircleDrop keeps the file and compares after the next complete scan: **file vs new scan**.

Accepted formats:

- CSV / TSV / TXT
- `.xlsx` / `.xlsm`
- HTML tables (some “Excel” exports)

Old binary `.xls` is not supported. Save as `.xlsx` or CSV.

How usernames are read:

- CircleDrop snapshot CSV (`username,profile_url,relation,full_name`) — only rows for the dropzone you used (`followers` or `following`).
- Followers-only CSV from **Export followers CSV** (`username,profile_url`) — every row, as old followers.
- Following-only CSV from **Export following CSV** (`username,profile_url`) — every row, as old following.
- A `username` / `handle` / `profile_url` column, or a headerless column of `@user` values.

A followers file compare treats the file as the **old follower list**. Following lists are left empty, so it never fills **Not following back**.

A following file compare treats the file as the **old following list**. Follower lists are left empty, so it never fills **Unfollowed you**. Results are **You unfollowed** and **New following**.

Use the matching dropzone. A headerless following list dropped on the followers compare is treated as old followers and will be wrong.

A later **Scan again** compares cache vs the new scan, not vs the last uploaded file. Upload the file again to re-run a file compare.

## Export

- **Export followers CSV** on Scan — re-importable follower list.
- **Export following CSV** on Scan — re-importable following list.
- History snapshot export — full snapshot (followers + following).
- CSV on a result tab — the visible category.

Keep exports outside the browser if you switch machines or clear site data.

## Diagnostics

Settings → **Copy diagnostic logs**. The buffer is local and omits usernames, Instagram IDs, cookies, tokens, request URLs, and list contents. Use it when a scan fails.
