# Repos

Repos is a fast Git client for macOS and Windows. Its first goal is speed in very large
repositories and very large diffs.

- [Website](https://repos-app.com/): the features, the downloads, and help.
- [Mac App Store](https://apps.apple.com/app/repos-gui-for-git/id6839972705?mt=12)
- [Microsoft Store](https://apps.microsoft.com/detail/9PH4B1XQX7SM)
- [Privacy policy](https://repos-app.com/privacy): Repos collects no data.

## Help and feedback

- [Report a bug](https://github.com/ajhsu/repos/issues/new?template=bug_report.yml)
- [Suggest a feature](https://github.com/ajhsu/repos/issues/new?template=feature_request.yml)

Before you report a bug, search the [open issues](https://github.com/ajhsu/repos/issues). Issues are
public, so leave out private data, such as the names of private repositories.

## This repository

This repository holds the website and the issue tracker. The source code of Repos is not public.

## The website

Cloudflare hosts the website, https://repos-app.com/, as static files on Workers, the current form
of Cloudflare Pages.

- `public`: the site. Cloudflare serves this folder.
  - `index.html`: the home page, with the features, the downloads, and help and feedback.
  - `privacy.html`: the privacy policy, at https://repos-app.com/privacy.
  - `404.html`: the page for a missing address.
  - `site.css`: the styles of the three pages. Light and Dark follow the system's setting.
  - `assets`: the app icon, the Mac App Store and Microsoft Store badges, the screenshots, and
    `og.jpg`, the picture for link previews.
  - `track.js`: cookieless first-party script that posts anonymous page, click, scroll, and section
    counts to `/e`.
  - `_headers`: the security headers, allowing only `/track.js` and Cloudflare's Web Analytics
    beacon.
- `src/worker.js`: handles `POST /e` and writes anonymous event counts to Cloudflare Workers
  Analytics Engine (`site_events`). Static files continue to be served directly by Cloudflare
  Static Assets.
- `wrangler.jsonc`: the Worker `repos-app`. It serves `public` on repos-app.com, with no
  workers.dev address.
- `www`: the Worker `repos-app-www`. It redirects www.repos-app.com to repos-app.com, because
  static files cannot redirect by host name.
- `docs`: redirects for the old GitHub Pages addresses, https://ajhsu.github.io/repos/. Version
  1.0.0 of Repos links its privacy policy there.

Each screenshot comes in two WebP copies, 1400 and 2400 pixels wide, so that a screen loads the
size that it needs. To replace one, make both copies from a PNG of 2800 pixels:

```powershell
ffmpeg -i shot.png -vf scale=1400:-1:flags=lanczos -c:v libwebp -quality 88 -preset text shot-1400.webp
ffmpeg -i shot.png -vf scale=2400:-1:flags=lanczos -c:v libwebp -quality 88 -preset text shot-2400.webp
```

## Deploy

Wrangler, the Cloudflare command-line tool, deploys each Worker and connects its domain.
Cloudflare makes the DNS records and the certificates:

```powershell
npx wrangler login
npx wrangler deploy
cd www
npx wrangler deploy
```

On Windows on ARM64, Wrangler needs the x64 package of workerd to start, even though a deploy
does not run it. Install it with `npm install @cloudflare/workerd-windows-64 --force`, at the
version of the `workerd` package next to it.

© 2026 AJ Hsu. All rights reserved.
