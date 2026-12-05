# make-ur-whiskey

Cask & Corn — make whisky from barley to glass. A WebGPU (Three.js) single-malt making game: pick the barley, make the malt, mash, ferment, run the stills, fill a cask, let it age, bottle it, and take the first sip.

## Run it

Requires a browser with WebGPU (Chrome/Edge; on iPhone, Safari on iOS 26 or later). ES modules + import maps require an HTTP origin (not `file://`):

```bash
python3 serve.py            # defaults to http://localhost:8197/
# or:
python3 -m http.server 8197
```

Then open http://localhost:8197/ in your browser.

## Deploy

Cloudflare Pages: production branch `main`, build command `sh build.sh`, output directory `dist`. The game uses vendored ES modules and needs no server-side runtime.
