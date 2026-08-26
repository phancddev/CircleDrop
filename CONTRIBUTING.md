# Contributing

## Setup

Node.js 20 or newer.

```bash
npm install
npm run dev
```

`npm run dev` starts WXT with HMR. For a folder Chrome can load unpacked, use `npm run pack` and select `circledrop-chrome/`.

## Checks

```bash
npm run typecheck
npm run lint
npm test
npm run test:e2e
npm run verify
```

Unit tests are Vitest + jsdom. E2E is Playwright against a mocked Instagram page; it does not need a live session.

## Rules of the product

- Read-only toward Instagram. No follow, unfollow, or mass actions.
- Local-only data. No CircleDrop backend, analytics, or list upload.
- Do not commit `.env` files, logs, packed zips, or `circledrop-chrome/`.
- Do not persist cookies, passwords, or access tokens.
- GraphQL hashes stay unverified placeholders until confirmed against a real session. Fail closed to the DOM/web adapters.

## Compare logic

Unfollowed is only `oldFollowers − currentFollowers`. One-way following belongs in `nonFollowers`. File import is an old follower list; see [docs/usage.md](docs/usage.md).

## Commits

Use `[type]: [message]` with `feat`, `fix`, `docs`, `style`, `test`, or `chore`.

## Releases

[docs/releasing.md](docs/releasing.md).
