# Pomodoro Timer

A small static web app: `index.html`, `script.js`, `style.css`, `favicon.ico`.
On the homelab it is served from the Kubernetes ConfigMap `pomodoro-web` (namespace `pomodoro`).
The manifest lives in `homelab_backup/YAMLs/services/pomodoroTimer/deployment.yaml`.

## Deploy / update on the server

```sh
kubectl -n pomodoro create configmap pomodoro-web \
  --from-file=index.html --from-file=style.css --from-file=script.js --from-file=favicon.ico \
  --dry-run=client -o yaml | kubectl apply -f -
kubectl -n pomodoro rollout restart deploy/pomodoro
```

Run it from a checkout of this repo. The first line creates or updates the ConfigMap, and the second line reloads the site.

Settings, sessions and total time are saved in the browser (`localStorage`), one set per browser and address.
A running or paused session survives a reload of its tab.
Desktop notifications need HTTPS (or `localhost`) and your permission; Chrome on Android doesn't show them.

## Test

Needs Node and Playwright (`npm install --global playwright`, then `playwright install chromium`). If Node can't find it, run `export NODE_PATH=$(npm root -g)` first.

```sh
node --test test/*.test.cjs
```
