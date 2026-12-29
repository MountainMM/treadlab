# Developing and publishing TreadLab

Everything you need to change, test, publish or host TreadLab. To just use it,
see the [README](README.md).

- [Publishing an update](#publishing-an-update)
- [Where the code lives](#where-the-code-lives)
- [Tests](#tests)
- [Hosting](#hosting)
- [Engine notes](#engine-notes)
- [Limits and ideas](#limits-and-ideas)

## Publishing an update

Before you publish:

1. Edit files in `treadlab/` and `treadlab/static/` only. `docs/` and `web/` are
   build output: they are deleted and rebuilt, so edits made there are lost.
2. If the app changed, bump the version in all three places listed in
   [VERSIONS.md](VERSIONS.md). One of them is `CACHE` in
   `treadlab/static/sw.js`. If you miss it, installed phones keep showing the old
   version for an extra launch, so a fix can look like it did not work.
3. Run the [tests](#tests). Publish.bat does not.

Then double-click **Publish.bat** and type `PUBLISH`. It checks that this copy is
undamaged, rebuilds `docs/` and the single-file copy, shows what changed, asks for
a one-line description, then commits and pushes. The live site updates a minute
or so later.

- **Opened it by mistake?** Press Enter or close the window. Nothing has changed
  until the word is typed.
- **The upload failed?** Your change is saved on this PC. Run Publish.bat again
  and it sends what is waiting.
- **Private files:** this repository is public. Activity files (`.fit`, `.gpx`,
  `.tcx`, `.csv`) are ignored. Any other file that has never been uploaded is
  listed and needs its own yes, so read that list.
- **`Publish.bat --dry-run`** does everything except the commit and upload. It
  still rebuilds `docs/`.

By hand, from the project folder (this skips the checks above):

    python-embed\python.exe tools\make_web_build.py docs
    python-embed\python.exe tools\make_single_file.py
    python-embed\python.exe tools\verify.py --write
    git add -A && git commit -m "what changed"
    git push

## Where the code lives

| Path | What it is |
| --- | --- |
| `treadlab/static/` | **The app.** The only copy to edit |
| `treadlab/static/engine/` | The FIT engine in JavaScript, which is what actually runs |
| `treadlab/*.py` | The original Python engine, kept as the reference, plus the local server |
| `docs/` | Built from `treadlab/static/`, served by GitHub Pages |
| `web/` | The same build for any other host (not in the repository) |
| `TreadLab-any-computer.html` | Built from `treadlab/static/`, everything in one file |
| `python-embed/` | Bundled Python for Windows (not in the repository) |
| `tools/`, `tests/` | Build, publish and check scripts, and the test suites |

The app makes no network requests: no CDN scripts, fonts or map tiles. When
started with `TreadLab.bat` (or `py run.py`), Python only serves the files at
`http://127.0.0.1:8766`. The launcher uses `python-embed\` if it is there, then a
sibling `..\FitLab\python-embed`, then any installed Python 3.8+.

`checksums.sha256` lists every file in a full copy. `Verify.bat` checks it on Windows.
On a Mac or Linux, `shasum -a 256 -c checksums.sha256` does the same without Python.

## Tests

| Suite | How to run it | What it covers |
| --- | --- | --- |
| Python engine, 114 checks | `python-embed\python.exe tests\selfcheck.py` | The reference engine, including strict checks with fitdecode (skipped if it is not installed) |
| Tools, 21 checks | `python-embed\python.exe tests\test_tools.py` | Publish, verify and build scripts, in a throwaway copy with a pretend GitHub. Needs git |
| Browser, 87 checks | Start TreadLab and open `/_test/` | The JavaScript engine and the app itself, in a sandboxed frame that leaves your saved plan alone |

All three should pass before you publish.

`tests/make_golden.py` writes FIT files with the Python engine into
`treadlab/static/_test/golden/`. The browser suite rebuilds each one in JavaScript
and compares them byte for byte. Run it again whenever the Python engine changes,
and once after a fresh download, because that folder is not in the repository.

## Hosting

The app is a folder of static files (about 100 KB, plus the single-file copy). Any
HTTPS host works, and HTTPS is required for installing it on a phone: a plain
`http://192.168.x.x` address runs the app but cannot install it.

### GitHub Pages

Pages serves the `docs/` folder directly. To set up a new repository, create it
empty on GitHub, then:

    git init
    git add .
    git commit -m "TreadLab"
    git branch -M main
    git remote add origin https://github.com/<you>/treadlab.git
    git push -u origin main

Then in **Settings → Pages**, choose **Deploy from a branch**, `main` and `/docs`.
Free Pages hosting needs a public repository.

- The build writes `.nojekyll`. Without it, GitHub drops any file whose name
  starts with an underscore.
- `.htaccess` does nothing on Pages, and does no harm.

### WordPress or another web host

    python-embed\python.exe tools\make_web_build.py

This writes `web\`. Upload its **contents** by FTP or your host's File Manager to a
subfolder such as `public_html/treadlab/`, next to `wp-content`. Don't use the
WordPress Media Library: it rejects `.js` and `.json` files.

- **Apache:** the included `.htaccess` stops WordPress rewriting the URLs, sets the
  right content types and keeps `sw.js` from being cached, so updates reach
  installed phones.
- **nginx** ignores `.htaccess`. Ask your host to serve `/treadlab/` as plain
  static files with correct MIME types.
- **Caching or optimisation plugins** (WP Rocket, LiteSpeed Cache, Autoptimize,
  Cloudflare APO): exclude `/treadlab/` from minifying, combining and CDN
  rewriting, or they break the app.

Everything resolves inside the subfolder, so it cannot interfere with the rest of
the site.

## Engine notes

Distance and climb are added up second by second:

    distance = Σ speed · dt        climb = Σ speed · dt · incline%

The engine exists twice, in JavaScript and Python, and both must produce identical
bytes. Python rounds halves to even and JavaScript rounds them up, so the
JavaScript side uses `pyRound` in `engine/fitbase.js`. A change to one engine needs
the same change in the other.

- **`fit_writer`** - the FIT encoder: several laps, and named sub-sports
  (`virtual_activity` = 58, `treadmill` = 1). Running cadence is typed in steps per
  minute and stored as strides, half that, as FIT expects. For how local time is
  stored, see [TIMEZONE-FIX.md](TIMEZONE-FIX.md).
- **`fit_reader`** (`fit_reader_lite.py`) - a FIT parser with no dependencies:
  normal and compressed timestamps, both byte orders, developer fields and chained
  files. It tolerates cut-off files and bad checksums.
- **`merge`** - copies heart rate, cadence and temperature from the watch file. It
  takes the nearest sample within 5 s and carries the last one forward for up to
  10 s. A heart rate of 0, or 255 and above, counts as a dropout. It assumes both
  recordings ran at the same clock rate.
- **`gps_loop`** - the optional map loop: a closed curve whose length equals the
  activity's distance, with each second at its true position along it. It sits in
  open ocean, either near Watopia (12°S 166°E, 80+ km from land or any Zwift
  island) or at Point Nemo (49°S 123°W, about 2,700 km from land).
- **`terrain`** - FIT stores altitude in 0.2 m steps, which makes Strava's grade and
  GAP charts zig-zag on a constant incline. This adds a tiny undulation (0.3 m at
  most, none on the flat) that smooths them. Climbs never dip, so ascent totals
  stay exact.
- **`server.py`** - the local server, with `/api/health`, `/api/parse-fit` and
  `/api/export`. The app itself does not use the last two.
- **`tools/make_icons.py`** - redraws the app icons.

## Limits and ideas

- Live mode does not record paused time, so timestamps stay continuous. A speed
  change lands on the next whole second.
- Live Bluetooth heart rate needs a Chromium browser and is not available on iOS.
- Ideas: mph units, dragging laps on the chart, GPX export, a light theme. Live
  heart rate or Apple Health on an iPhone would need a native wrapper, such as
  Capacitor with a paid Apple developer account.
