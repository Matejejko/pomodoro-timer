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
