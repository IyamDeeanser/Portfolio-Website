# timothycai.com

An online record of my projects and experiences. A static site served by GitHub Pages; no build step.

## Branches

- `master`: live at timothycai.com (GitHub Pages republishes a minute or two after a push).
- `draft`: the unpublished working version. Changes land here first; publishing means moving
  `master` up to `draft`. Commit messages carry `[CF-Pages-Skip]` so Cloudflare doesn't build it.
- `redesign`: the original handwritten site, kept viewable at timothycai.pages.dev. Leave it alone.
- `old-site`: the same original site, untouched, as it was before the redesign went live.

## How edits work

Claude pushes its changes to `draft`. Timothy works on `draft` in VS Code: Sync Changes pulls
Claude's work and pushes his commits. "Publish" means Claude moves `master` up to `draft`, which
puts it live. Nothing reaches timothycai.com any other way.

## Preview locally

Double-click `preview.bat` (Windows), or run `python3 -m http.server 8000` here, then open
http://localhost:8000. All old URLs still work: `projectpages/*.html` and every file under
`assets/img/`, including the résumé and the report PDFs.

## What's where

- `index.html`, `projectpages/*.html`: the pages. The text is the same as the current site.
- `assets/hero/goblet-hero-side.webp`: your Goblet render, shadow removed and turned on its side for the hero. `goblet-vertical.webp`: the CAD cutaway (fallback for the Goblet tour).
- `assets/js/plume.js`: the exhaust plume. A WebGL shader anchored to the nozzle exit; it ignites on load, throttles down as you scroll away, and stops drawing once it is off screen. It animates for everyone; browsers without WebGL get a soft CSS glow.
- `assets/js/site.js`: scroll reveals, the experience rail, the Goblet walkthrough, the photo viewer.
- `assets/css/site.css`: all styles. Geist and Geist Mono are self-hosted in `assets/fonts` (SIL Open Font License).
- `assets/img/`: original photos, linked from the photo viewer. `assets/disp/`: smaller copies of a few very large photos, used on the pages.

## Work projects

Portfolio has two parts: Work (internship projects) and Personal (the project tiles with their own pages).
Each work project is an `<article class="wk">` in `index.html`, inside `<div class="wk-grid">`:

- The tile shows the company tag, the title, an optional short description (`wk-subt`) and one line (`wk-sum`).
- A photo goes first inside the article: `<div class="wk-img"><img src="assets/img/work/NAME.webp" alt="..." style="object-position: 50% 30%" loading="lazy"></div>`.
  `object-position` says which part of the photo stays in frame (left-right, top-bottom). The same photo heads the expanded view.
- Add `star` to the article's class for a full-row highlighted tile (photo beside the text); add `flip` too to put
  the photo on the right. Until a star has its photo, `<div class="wk-img wk-img-tbd"><span>Photo</span></div>` holds its place.
- Work and Personal both open collapsed, showing only the projects marked `data-pin` (Sharkbite, UNC Gripper, Goblet,
  Scalable TVC, RotaSat); "Show all" under each opens the rest. To change which projects show, move `data-pin` to
  another `<article class="wk ...">` or `<a class="tile ...">`. The number on the button is written in its label.
- Highlighted stats: each `<p class="wk-stat"><b>XX</b><span>Stat label</span></p>` inside `wk-stats` (stars have two).
  Replace the XX and the label, or delete a stat you don't want. They show on the tile only.
- Clicking a tile expands it into a larger card in the middle of the screen. What it shows is in the tile's hidden `<div class="wk-more">`:
  the text. Add more `<p>` paragraphs there, and photos as
  `<figure class="media"><a href="assets/img/work/NAME.webp" data-lb><img src="assets/img/work/NAME.webp" alt="..." loading="lazy"></a></figure>`
  (they open in the photo viewer, and sit two to a row in the card; a photo on its own widens to the full width).
  For a tile that covers several projects, give each project its own `<p>` with its photos right after it. A link to `index.html#work-<id>` opens that project directly.

`index.html` is wrapped to at most 225 characters a line. Some lines end in an odd place, like `</a` with the `>` on the next line:
that is deliberate, because a line break there would otherwise add a visible space between the two pieces.

## Moving the plume

If you change the engine image, update `EXIT` at the top of `assets/js/plume.js` (nozzle exit centre and radius, as fractions of the image) and the matching numbers in `.hero` and `.hero-engine` in `site.css` (`--ih`, `--ew`, and the `0.997` / `0.5017` offsets, in both `.hero-engine` and `.hero-glow`).

## Goblet tour (front page)

The Goblet tour opens from the big Goblet tile in Portfolio. The tile shows the tour's first frame (`assets/goblet/poster.webp`); clicking it grows the tile into a full-screen sheet while the engine glides into place, and closing (the X, Esc or the browser's back button) shrinks it back into the tile. A link to `index.html#goblet` opens it directly. Past the last part, the tour runs straight into the Goblet page's opening screen, built from that page and laid out exactly like it, so the bottom of the tour looks just like the top of the write-up. A last scroll or two from the very bottom meets a little resistance, then the real page takes over at the same spot. On phones, drag up (a flick works too), or tap it. Without JavaScript, or with a modifier-click, the tile is a plain link to the Goblet page. Inside the sheet the tour is a pinned scene: as you scroll, your render plays from part to part, resting on each one, while a pointer and a line connect the part to its description. It is built by `assets/js/goblet.js`, and everything it needs is in the JSON inside `<script class="gx-config">` in `index.html`. The text for each stop is the `<article class="gx-step">` list just above it.

Each stop has:
- `frame`: the frame of the render the stop rests on.
- `anchor`: where the pointer dot lands, as `[x, y]` fractions of the frame (0 to 1, from the top left), or a list of them for several pointers. `null` hides the pointer.

Other settings in the same JSON: `hold` (the share of each stop's scroll distance spent resting, 0.55), `dim` (how much the rest of the scene darkens around the pointer, 0 to turn it off). The scroll distance per stop is set by `.gx.gx-on { height: ... }` in `site.css`.

### The rendered animation

The tour plays `Goblet_Scroll_Animation_60fps_For_Website.mp4` (1080x1920, 60 fps, 660 frames). Each stop rests on one frame:
overview 0 (0 s), bulkhead 120 (2 s), MOV/MFV 240 (4 s), chamber PT 360 (6 s; the cutaway fade starts at frame 362), igniter 420 (7 s), injector 540 (9 s), chamber 659 (end).
Between stops the frames play in order as you scroll; on a stop the scene holds for a while before moving on.

The frames live in `assets/goblet/`:
- `d-*.json`: all 660 frames for desktop, 864x1080 AVIF cropped to the render band (rows 286 to 1634 of the video).
- `m-*.json`: every other frame at 518x648 AVIF for phones.
- `w-*.json`: every other frame at 518x648 WebP, for the few browsers without AVIF.
- `poster.webp`: frame 0, shown while the packs load and when JavaScript is off.

Loading is tuned for the first impression:
- AVIF is well under half the size of WebP at the same look: about 11 MB for desktop and 3 MB for phones, gzipped in transfer.
- The packs start downloading in the background about 2.5 s after the page loads (after the hero ignites), so they are usually all in before anyone opens the tour. With data saver on or on a 2G/3G connection, they start when the pointer reaches the Goblet tile or the tour opens.
- Packs are ordered coarse to fine: every 8th frame first, then the frames halfway between, and so on. Until the full 60 fps arrives the tour shows the nearest frame that has loaded.
- Unpacking (JSON and base64 to images) runs in a background worker, so it never stalls scrolling.

The video's black was lifted to the page colour (#0A0B0D) when encoding, so the frame edges vanish. The top of each frame fades into the background, as do the sides and the bottom edge, so the render window never shows.

To re-export after changing the animation, run `tools/encode_goblet_frames.py` (needs Python with Pillow and numpy, and ffmpeg) with the new video. It prints the `frames` block for the gx-config JSON; paste that in, then update each stop's `frame` and pointer `anchor` (anchors are fractions of the cropped frame; a stop can list several).

Images: WebP only, at most 2400 px on the long side and under 500 KB. Bigger photos cost memory and
scrolling smoothness for no visible gain.
