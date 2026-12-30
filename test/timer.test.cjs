// The real page in headless Chromium with a fake clock. Needs Playwright (npm i -g playwright).
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

const url = pathToFileURL(join(__dirname, '..', 'index.html')).href;
let browser;
before(async () => { browser = await chromium.launch(); });
after(() => browser.close());

async function open() {
    const page = await (await browser.newContext()).newPage();
    await page.clock.install();
    await page.goto(url);
    const text = async (selector) => (await page.textContent(selector)).trim();
    return {
        page,
        text,
        state: async () => [await text('.mode'), await text('.timer-display'), await text('#startBtn')].join(' '),
        saveFocus: async (minutes) => {
            await page.click('.settings-btn');
            await page.fill('#focusTime', minutes);
            await page.click('.save-settings-btn');
        },
    };
}

test('time asleep counts', async () => {
    const { page, state, text } = await open();
    await page.click('#startBtn');
    await page.clock.fastForward(10 * 60_000);
    assert.equal(await state(), 'Focus Time 15:00 Pause');
    assert.equal(await text('#totalTime'), '0h 10m');
    await page.clock.fastForward(60 * 60_000);
    assert.equal(await text('#totalTime'), '0h 25m');
    assert.equal(await text('#sessionCount'), '1');
});

test('pause keeps the time left', async () => {
    const { page, state } = await open();
    await page.click('#startBtn');
    await page.clock.runFor(60_000);
    await page.click('#startBtn');
    await page.clock.runFor(60_000);
    assert.equal(await state(), 'Focus Time 24:00 Start');
    await page.click('#startBtn');
    await page.clock.runFor(60_000);
    assert.equal(await state(), 'Focus Time 23:00 Pause');
});

test('saving settings keeps the session; Reset takes the new length', async () => {
    const { page, state, saveFocus } = await open();
    await page.click('#startBtn');
    await page.clock.runFor(10 * 60_000);
    await saveFocus('30');
    assert.equal(await state(), 'Focus Time 15:00 Pause');
    await page.click('#resetBtn');
    assert.equal(await state(), 'Focus Time 30:00 Start');
});

test('a bad length is refused', async () => {
    const { page, state, saveFocus } = await open();
    for (const bad of ['', '-5', '0', '121', '1.5']) {
        await saveFocus(bad);
        assert.equal(await state(), 'Focus Time 25:00 Start', `"${bad}"`);
        assert.ok(await page.isVisible('#settingsPanel'));
        await page.click('.settings-btn');
    }
});

test('Start and Reset work in the 2 seconds after a session', async () => {
    for (const [button, expected] of [['#startBtn', 'Short Break 04:57 Pause'], ['#resetBtn', 'Short Break 05:00 Start']]) {
        const { page, state, text, saveFocus } = await open();
        await saveFocus('1');
        await page.click('#startBtn');
        await page.clock.runFor(60_500);
        await page.click(button);
        await page.clock.runFor(3000);
        assert.equal(await state(), expected);
        assert.equal(await text('#sessionCount'), '1');
    }
});

test('breaks start by themselves, the 4th one is long', async () => {
    const { page, state, saveFocus } = await open();
    await saveFocus('1');
    await page.click('#startBtn');
    for (let i = 0; i < 3; i++) await page.clock.runFor((60 + 2 + 300 + 2) * 1000);
    await page.clock.runFor(63_000);
    assert.equal(await state(), 'Long Break 14:59 Pause');
});

test('Space presses the focused button, else starts the timer', async () => {
    const { page, state } = await open();
    await page.focus('.settings-btn');
    await page.keyboard.press('Space');
    assert.ok(await page.isVisible('#settingsPanel'));
    assert.equal(await state(), 'Focus Time 25:00 Start');
    await page.keyboard.press('Space');
    await page.click('text=Short Break');
    await page.keyboard.press('Space');
    assert.equal(await state(), 'Short Break 05:00 Pause');
});

test('a reload keeps settings and stats, not unsaved edits', async () => {
    const { page, state, text, saveFocus } = await open();
    await page.click('.settings-btn');
    await page.uncheck('#autoStart');
    await page.click('.settings-btn');
    await saveFocus('1');
    await page.click('.settings-btn');
    await page.fill('#focusTime', '99');
    await page.click('#startBtn');
    await page.clock.runFor(61_000);
    await page.reload();
    assert.equal(await state(), 'Short Break 05:00 Start');
    assert.equal(await page.inputValue('#focusTime'), '1');
    assert.equal(await text('#sessionCount'), '1');
    assert.equal(await text('#totalTime'), '0h 1m');
    assert.equal(await page.isChecked('#autoStart'), false);
});

test('a reload keeps the session, running, paused or just ended', async () => {
    const { page, state, text } = await open();
    await page.click('#startBtn');
    await page.clock.fastForward(10 * 60_000 + 30_000);
    await page.reload();
    assert.match(await state(), /^Focus Time 14:(30|2\d) Pause$/); // real seconds pass during the reload
    await page.click('#startBtn');
    const paused = await state();
    await page.reload();
    await page.clock.runFor(60_000);
    assert.equal(await state(), paused);
    assert.equal(await text('#totalTime'), '0h 10m');

    await page.click('#startBtn');
    await page.evaluate(() => {
        const saved = JSON.parse(sessionStorage.getItem('pomodoro.session'));
        window.addEventListener('pagehide', () => sessionStorage.setItem('pomodoro.session', JSON.stringify({ ...saved, endsAt: Date.now() - 5000 })));
    });
    await page.reload();
    assert.equal(await state(), 'Short Break 05:00 Start');
    assert.equal(await text('#sessionCount'), '1');
    assert.equal(await text('#totalTime'), '0h 25m');
    const other = await page.context().newPage();
    await other.goto(url);
    assert.equal((await other.textContent('.mode')).trim(), 'Focus Time');
});

test('saving says when desktop notifications are blocked', async () => {
    for (const [permission, blocked] of [['denied', true], ['granted', false]]) {
        const { page, text, saveFocus } = await open();
        await page.evaluate((permission) => { window.Notification = { permission }; }, permission);
        await saveFocus('30');
        assert.equal((await text('#notification')).includes('blocks'), blocked);
    }
});

test('the alarm closes its audio', async () => {
    const { page, saveFocus } = await open();
    await page.evaluate(() => {
        window.contexts = [];
        const Original = AudioContext;
        window.AudioContext = class extends Original { constructor() { super(); window.contexts.push(this); } };
    });
    await saveFocus('1');
    await page.click('#startBtn');
    await page.clock.runFor(63_000);
    await page.waitForFunction(() => contexts.length === 1 && contexts[0].state === 'closed');
});

test('screen readers get the messages, the mode and the open panel', async () => {
    const { page } = await open();
    await page.click('.mode-btn:text("Long Break")');
    await page.click('.settings-btn');
    await page.getByRole('button', { name: 'Long Break', pressed: true }).waitFor();
    assert.equal(await page.getByRole('button', { pressed: true }).count(), 1);
    await page.getByRole('button', { name: /Settings/, expanded: true }).waitFor();
    await page.click('#startBtn');
    assert.equal(await page.getByRole('status').textContent(), 'Timer started!');
    await page.clock.runFor(3500);
    assert.equal(await page.getByRole('status').textContent(), '');
});

test('the theme button switches, is remembered, and follows the system again', async () => {
    const { page } = await open();
    const paper = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const [light, dark] = ['rgb(243, 236, 226)', 'rgb(23, 22, 20)'];
    await page.emulateMedia({ colorScheme: 'light' });
    assert.equal(await paper(), light);
    await page.click('.theme-btn');
    assert.equal(await paper(), dark);
    await page.reload();
    assert.equal(await paper(), dark);
    await page.click('.theme-btn');
    assert.equal(await paper(), light);
    await page.emulateMedia({ colorScheme: 'dark' });
    assert.equal(await paper(), dark);
    await page.click('.theme-btn');
    assert.equal(await paper(), light);
});

test('the timer fits the screen without scrolling, and nothing covers the settings', async () => {
    for (const [width, height] of [[280, 600], [320, 480], [360, 560], [390, 664], [568, 320], [844, 340], [932, 430], [768, 1024], [1024, 600], [1366, 650], [1920, 950], [3840, 2160]]) {
        const { page } = await open();
        await page.setViewportSize({ width, height });
        const extra = () => page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight]);
        assert.deepEqual(await extra(), [0, 0], `${width}x${height}`);
        await page.click('.settings-btn');
        assert.equal((await extra())[0], 0, `${width}x${height} settings`);
        for (const control of await page.locator('button, input').all()) await control.click({ trial: true, timeout: 2000 });
        await page.close();
    }
});

test('on a large screen the timer grows, the buttons do not', async () => {
    const sizes = [];
    for (const viewport of [{ width: 1366, height: 650 }, { width: 2560, height: 1300 }]) {
        const { page } = await open();
        await page.setViewportSize(viewport);
        sizes.push([await page.locator('#timerCircle').boundingBox(), await page.locator('#startBtn').boundingBox()]);
    }
    const [[ring, button], [largeRing, largeButton]] = sizes;
    assert.ok(largeRing.width > ring.width * 1.5);
    assert.deepEqual([largeButton.width, largeButton.height], [button.width, button.height]);
});

test('damaged saved data falls back to the defaults', async () => {
    const { page, state, text } = await open();
    for (const [settings, stats] of [['{', '{'], ['null', '[]'], ['{"focusTime":"-5","shortBreak":"x"}', '{"sessions":"x"}']]) {
        await page.evaluate(([a, b]) => {
            localStorage.setItem('pomodoro.settings', a);
            localStorage.setItem('pomodoro.stats', b);
        }, [settings, stats]);
        await page.reload();
        assert.equal(await state(), 'Focus Time 25:00 Start');
        assert.equal(await text('#sessionCount'), '0');
    }
});

test('another tab sees new stats', async () => {
    const { page, text, saveFocus } = await open();
    const other = await page.context().newPage();
    await other.goto(url);
    await saveFocus('1');
    await page.click('#startBtn');
    await page.clock.runFor(60_500);
    assert.equal(await text('#sessionCount'), '1');
    await other.waitForFunction(() => document.getElementById('sessionCount').textContent === '1' && modes.focus.time === 60);
});

test('switching mode in a session asks first', async () => {
    const { page, state } = await open();
    let answer = 'dismiss';
    let asked = 0;
    page.on('dialog', dialog => { asked++; return dialog[answer](); });
    await page.click('.mode-btn:text("Long Break")');
    assert.equal(asked, 0);
    await page.click('.mode-btn:text("Focus")');
    await page.click('#startBtn');
    await page.clock.runFor(60_000);
    await page.click('.mode-btn:text("Focus")');
    assert.equal(asked, 0);
    await page.click('.mode-btn:text("Short Break")');
    assert.equal(await state(), 'Focus Time 24:00 Pause');
    answer = 'accept';
    await page.click('.mode-btn:text("Short Break")');
    assert.equal(await state(), 'Short Break 05:00 Start');
    assert.equal(asked, 2);
});

test('a session that ends while the question is open still counts', async () => {
    const { page, state, text } = await open();
    await page.click('#startBtn');
    await page.evaluate(() => { window.confirm = () => { endsAt = Date.now(); return true; }; });
    await page.click('.mode-btn:text("Long Break")');
    assert.equal(await text('#sessionCount'), '1');
    await page.clock.runFor(5000);
    assert.equal(await state(), 'Long Break 15:00 Start');
});

test('a desktop notification comes only when you are elsewhere, and its failure does not stop the timer', async () => {
    for (const [focused, broken, expected] of [[false, false, 1], [true, false, 0], [false, true, 0]]) {
        const { page, state, saveFocus } = await open();
        await page.evaluate(([focused, broken]) => {
            window.sent = [];
            document.hasFocus = () => focused;
            window.Notification = class {
                static permission = 'granted';
                constructor(message) {
                    if (broken) throw new TypeError('Illegal constructor');
                    window.sent.push(message);
                }
            };
        }, [focused, broken]);
        await saveFocus('1');
        await page.click('#startBtn');
        await page.clock.runFor(63_000);
        assert.equal(await page.evaluate(() => window.sent.length), expected);
        assert.equal(await state(), 'Short Break 04:59 Pause');
    }
});
