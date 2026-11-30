# Compass concept demo

A static, clickable walkthrough of the Compass front end: the media planning
tool proposed by The Hybrid House (THH) for life sciences marketers.

This is a concept demo only. Every figure, publisher name and rationale on
screen is illustrative, adapted from the example scenario in the Compass
brief. There is no server-side planning engine or real rate or audience data.
This branch uses Supabase Auth for Google sign-in and email/password
accounts, including verification and password recovery. Name and optional
company are stored as account profile metadata. Saved plans remain in this
browser's localStorage, not in a server-side plans database. Pending briefs
are snapshotted around authentication transitions, not continuously as you
type. These snapshots expire after one hour. Reloading before an authentication
snapshot is created can lose an ordinary unsaved brief.
Signing in does not sync plans across browsers or devices.

This is an unmerged authentication branch. Its capabilities and preview
configuration must not be read as the state of the production site.

## Run locally

```
npm install
npm run dev
```

## Build

```
npm run build
```

Outputs static files to `dist/`, deployable to any static host.

## Tests

```
npm test
```

Builds the app, then runs the browser-level regression tests (node:test +
puppeteer against a local preview of the build). CI runs lint, build and
these tests on every pull request and push to main.

## Deploy

Deploys as a Render static site: build command `npm run build`, publish
directory `dist`. The production demo serves the main branch at
https://compass-demo.websitesbynick.co.uk/ behind Cloudflare.

Pull request previews on Cloudflare Pages are opt in and only built when Nick
asks for one. To build one, add the `preview` label and put a line in the PR
description in the form given in `scripts/preview-word.mjs`: the words "Preview
requested by Nick:", his quoted words, then the date and time. The workflow
fails without that line. It then mirrors the PR head to a `preview/pr-<number>`
branch, which Cloudflare builds. The preview URL is
`https://preview-pr-<number>.compass-5ic.pages.dev` and the build appears as a
check on the PR. Removing the label or closing the PR deletes the preview
branch. Pushes to ordinary branches do not build previews.

## Layout

- `src/App.tsx` - planner, browser-local saved plans, account/profile gate
  and refresh-safe navigation
- `src/EmailAuth.tsx` - email/password sign-in, signup and recovery
- `src/supabase.ts` - Supabase Auth client with a publishable browser key
- `src/data.ts` - taxonomy from the brief and the illustrative plan content
- `src/styles.css` - the approved dark premium design in THH's brand
- `docs/project-brief.md` - what this demo is and is not
- `docs/decisions.md` - design and technical decisions with reasons


## Authentication scope

Supabase holds accounts and profile metadata, not saved campaign plans.
The sign-in gate is a product UI gate, not protection for private plan data
on a server. A future server-side plan store would need its own access
controls. Authentication redirects and email delivery also depend on the
provider's settings for each deployed origin; a working local build alone
does not establish public sign-up readiness.
