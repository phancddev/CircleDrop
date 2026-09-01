# Changelog

## 0.1.0

- Local followers/following scan on Instagram Web (Chrome MV3).
- Cache the latest complete snapshot in IndexedDB.
- Diff against the previous complete scan: unfollowed, new followers, following changes, not-following-back.
- Upload CSV/Excel as an older follower or following list and compare with the saved snapshot.
- Export followers CSV, following CSV, and snapshot CSV.
- Retry the same scan page on transient failures so users are not skipped (counts stay accurate).
- Panel UI with Scan / Unfollowed / History.
- GitHub Actions CI and tagged GitHub Releases with an unpacked zip.
