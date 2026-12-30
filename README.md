<div align="center">

<img src="docs/icon.svg" width="88" alt="">

# Pomodoro Timer

**Focus, take a break, repeat: a calm timer that runs in one browser tab.**

Three files, no account, no server code. It keeps the right time in the background,<br>
remembers your sessions, and looks at home on anything from a small phone to a 4K screen.

![Chromium 123+](https://img.shields.io/badge/Chromium-123%2B-c2410c)
![No dependencies](https://img.shields.io/badge/dependencies-none-c2410c)
![No build step](https://img.shields.io/badge/build%20step-none-c2410c)
![No tracking](https://img.shields.io/badge/tracking-none-c2410c)

[What it does](#what-it-does) · [Using it](#using-it) · [Deploy](#deploy) · [Privacy](#your-data) · [Test](#test)

<br>

<img src="docs/screenshots/hero.webp" alt="The timer in dark and light: 14:27 left of a focus session, 3 sessions done, 1h 25m in total">

<sub>Left dark, right light: it follows your system, until you press 🌓.</sub>

</div>

## What it does

- ⏱️ **Keeps the right time.** It reads the clock instead of counting seconds, so a tab in the background or a
  computer that slept doesn't slow it down.
- 🔁 **Runs the whole cycle.** Focus, short break, focus… and a long break after every 4th session. Each one starts
  by itself, or waits for you if you turn that off.
- 🔔 **Tells you when time is up.** With a sound, a message on the page, and a desktop notification when you are in
  another window.
- 💾 **Remembers.** Your settings, sessions and total time stay in the browser, and a running or paused session
  survives a reload.
- 📱 **Fits every screen.** The timer grows with the window, the buttons keep a handy size. On a phone held sideways the controls move next to
  the timer, and on a wide screen the settings open beside it.
- 🌓 **Light or dark.** It follows your system, and one button switches it.
- 🎨 **Warm paper, one orange.** The colours and dots come from [Shiori](https://github.com/Matejejko/shiori).

<table>
<tr>
<th width="34%">On a phone</th>
<th>Held sideways</th>
</tr>
<tr>
<td valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/phone-dark.webp">
  <img src="docs/screenshots/phone-light.webp" alt="The timer on a phone: the ring on top, the buttons below it">
</picture>
</td>
<td valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/sideways-dark.webp">
  <img src="docs/screenshots/sideways-light.webp" alt="The timer on a phone held sideways: the ring on the left, the buttons on the right">
</picture>
<br><sub>The timer on the left, everything else on the right.</sub>
</td>
</tr>
</table>

## Using it

Open `index.html` in a browser, or [put it on a server](#deploy). Then press **Start**, or the space bar.

| Button | What it does |
|---|---|
| ▶️ **Start / Pause** | The button, or <kbd>Space</kbd> while the settings are closed |
| ↩️ **Reset** | Puts the current session back to its full length |
| 🎯 **Focus / Short Break / Long Break** | Switches mode. In the middle of a session it asks first |
| 🌓 **Light / dark** | Switches the theme, and remembers it. Switch back and it follows your system again |
| ⚙️ **Settings** | The three lengths, auto-start, sound and notifications |

A new length applies to the next session: one that is in progress keeps its own, unless you press **Reset**.

<details>
<summary><b>What the settings look like</b></summary>
<br>
<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/settings-dark.webp">
  <img src="docs/screenshots/settings-light.webp" width="760" alt="Settings: focus time 25, short break 5 and long break 15 minutes, and checkboxes for auto-start, sound and notifications">
</picture>
</p>
</details>

> [!NOTE]
> **Desktop notifications** need HTTPS (or `localhost`) and your permission, which the browser asks for at the
> first **Start**. Chrome on Android doesn't show them.

## Deploy

On the homelab the app is served from the Kubernetes ConfigMap `pomodoro-web` (namespace `pomodoro`).
The manifest lives in `homelab_backup/YAMLs/services/pomodoroTimer/deployment.yaml`.

Run this from a checkout of this repo, for the first time and for every update:

```sh
kubectl -n pomodoro create configmap pomodoro-web \
  --from-file=index.html --from-file=style.css --from-file=script.js --from-file=favicon.ico \
  --dry-run=client -o yaml | kubectl apply -f -
kubectl -n pomodoro rollout restart deploy/pomodoro
```

The first command creates or updates the ConfigMap, and the second one reloads the site.

> [!TIP]
> Looks half-updated? Do a hard refresh: the browser may still have the old files. The tab icon can
> take longest: raise the number in `favicon.ico?v=2` in `index.html` when you change it.

## Your data

Everything stays in your browser, and the app sends nothing anywhere.

| What | Where | How long |
|---|---|---|
| ⚙️ Settings, 🌓 theme, 🎯 sessions, ⏱️ total time | `localStorage` | Until you clear the site's data |
| ⏳ The current session | `sessionStorage` | As long as its tab |

They are kept per browser and per address, so your phone and your computer count separately.

## Test

The tests open the real page in headless Chromium with a fake clock. They need Node and Playwright:

```sh
npm install --global playwright
playwright install chromium
export NODE_PATH=$(npm root -g)
node --test test/*.test.cjs
```

| File | What it is |
|---|---|
| `index.html` | The page, and the default settings |
| `style.css` | The colours and the layout |
| `script.js` | The timer |
| `test/timer.test.cjs` | The tests |
