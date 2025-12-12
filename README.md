# mtt-poker-clock

Client-side only single page app: **MTT Clock** (poker MTT tournament clock + basic state tracker).

## Run locally

Because this is a dependency-free static app, you only need to serve the files over HTTP:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080/#/display`.

## Notes

- **Offline**: a service worker caches the static assets after first load.
- **Persistence**: tournament state is stored locally in the browser (IndexedDB preferred, localStorage fallback).
- **Timer correctness**: remaining time is computed from persisted timestamps + pause accumulation (no “setInterval drift” storage).