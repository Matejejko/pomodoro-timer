let timeLeft = 25 * 60;
let totalTime = 25 * 60;
let isRunning = false;
let endsAt; // when the running session ends (ms)
let timerInterval;
let ticker;
let autoStartAt; // when the next session starts by itself (ms)
let notificationTimeout;
let currentMode = 'focus';
let sessions = 0;
let totalMinutes = 0;
let autoStart = true;
let soundEnabled = true;
let notificationsEnabled = true;

let modes = {
    focus: { time: 25 * 60, label: 'Focus Time' },
    short: { time: 5 * 60, label: 'Short Break' },
    long: { time: 15 * 60, label: 'Long Break' }
};

const circle = document.querySelector('.progress-ring-circle');
const radius = circle.r.baseVal.value;
const circumference = radius * 2 * Math.PI;
circle.style.strokeDasharray = `${circumference} ${circumference}`;
circle.style.strokeDashoffset = 0;

const settingsInputs = [...document.querySelectorAll('.settings-panel input')];

function read(key) {
    try {
        return JSON.parse(localStorage.getItem(key)) || {};
    } catch {
        return {}; // storage blocked or damaged: use the defaults
    }
}

function store(key, data) {
    try {
        localStorage.setItem(key, JSON.stringify(data));
    } catch { /* storage blocked or full: the timer still works */ }
}

function loadStats() {
    const saved = read('pomodoro.stats');
    sessions = Number(saved.sessions) || 0;
    totalMinutes = Number(saved.totalMinutes) || 0;
    document.getElementById('sessionCount').textContent = sessions;
    updateTotalTime();
}

function loadSettings() {
    const saved = read('pomodoro.settings');
    settingsInputs.forEach(input => {
        if (input.type === 'checkbox') {
            input.checked = saved[input.id] ?? input.defaultChecked;
        } else {
            input.value = saved[input.id] ?? input.defaultValue;
            if (!input.checkValidity()) input.value = input.defaultValue;
        }
    });
    applySettings();
}

function createRipple(e, button) {
    const rect = button.getBoundingClientRect();
    const ripple = document.createElement('span');
    const size = Math.max(rect.width, rect.height);
    const x = e.clientX - rect.left - size / 2;
    const y = e.clientY - rect.top - size / 2;

    ripple.style.width = ripple.style.height = size + 'px';
    ripple.style.left = x + 'px';
    ripple.style.top = y + 'px';
    ripple.classList.add('ripple-effect');

    button.appendChild(ripple);

    setTimeout(() => ripple.remove(), 600);
}

function showNotification(message) {
    if (!notificationsEnabled) return;
    const notif = document.getElementById('notification');
    notif.textContent = message;
    notif.classList.add('show');
    clearTimeout(notificationTimeout);
    notificationTimeout = setTimeout(() => notif.classList.remove('show'), 3000);
}

function askForNotifications() {
    if (notificationsEnabled && 'Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission();
    }
}

// In the page, and on the desktop when you are elsewhere.
function announce(message) {
    showNotification(message);
    if (!notificationsEnabled || document.hasFocus() || !('Notification' in window) || Notification.permission !== 'granted') return;
    try {
        new Notification(message).onclick = () => window.focus();
    } catch { /* shortcut: Chrome on Android only allows these from a service worker, add one if phones need them */ }
}

function setProgress(percent) {
    const offset = circumference - (percent / 100) * circumference;
    circle.style.strokeDashoffset = offset;
}

function updateDisplay() {
    const minutes = Math.floor(timeLeft / 60);
    const seconds = timeLeft % 60;
    document.querySelector('.timer-display').textContent =
        `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;

    const percent = ((totalTime - timeLeft) / totalTime) * 100;
    setProgress(percent);

    document.title = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')} - Pomodoro`;
}

function updateTotalTime() {
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    document.getElementById('totalTime').textContent = `${hours}h ${mins}m`;
}

function playSound() {
    if (!soundEnabled) return;
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();

    [0, 0.15, 0.3].forEach((delay, i) => {
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();

        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);

        oscillator.frequency.value = 800 - (i * 100);
        oscillator.type = 'sine';

        gainNode.gain.setValueAtTime(0.2, audioContext.currentTime + delay);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + delay + 0.3);

        oscillator.start(audioContext.currentTime + delay);
        oscillator.stop(audioContext.currentTime + delay + 0.3);
    });
}

// Browsers slow a hidden page's timers to one a minute; a worker's keep going, so the end isn't late.
const tickerUrl = URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 1000)']));

function inProgress() {
    return isRunning || timeLeft < totalTime;
}

function startTicking() {
    timerInterval = setInterval(tick, 1000);
    ticker = new Worker(tickerUrl);
    ticker.onmessage = tick;
}

function startTimer() {
    stopTimer();
    endsAt = Date.now() + timeLeft * 1000;
    startTicking();
    isRunning = true;
    document.getElementById('startBtn').textContent = 'Pause';
}

function stopTimer() {
    clearInterval(timerInterval);
    ticker?.terminate();
    autoStartAt = null;
    isRunning = false;
    document.getElementById('startBtn').textContent = 'Start';
}

// Reads the clock instead of counting calls, so a late or repeated call does no harm.
function tick() {
    if (!isRunning) {
        if (autoStartAt && Date.now() >= autoStartAt) toggleTimer();
        return;
    }

    const left = Math.max(0, Math.round((endsAt - Date.now()) / 1000));
    if (currentMode === 'focus') {
        const minutes = Math.ceil(timeLeft / 60) - Math.ceil(left / 60);
        if (minutes) {
            totalMinutes += minutes;
            updateTotalTime();
            store('pomodoro.stats', { sessions, totalMinutes });
        }
    }
    timeLeft = left;
    updateDisplay();
    if (timeLeft === 0) finishSession();
}

function finishSession() {
    stopTimer();

    if (currentMode === 'focus') {
        sessions++;
        store('pomodoro.stats', { sessions, totalMinutes });
        document.getElementById('sessionCount').textContent = sessions;
        announce('🎉 Focus session complete! Great work!');
        setMode(sessions % 4 === 0 ? 'long' : 'short');
    } else {
        announce('✅ Break finished! Ready to focus?');
        setMode('focus');
    }

    playSound();

    if (autoStart) {
        autoStartAt = Date.now() + 2000;
        startTicking();
    }
}

function toggleTimer(e) {
    if (e) createRipple(e, e.currentTarget);

    const timerCircle = document.getElementById('timerCircle');

    if (isRunning) {
        tick();
        if (!isRunning) return; // it had already run out
        stopTimer();
        showNotification('Timer paused');
    } else {
        timerCircle.classList.add('pulse');
        setTimeout(() => timerCircle.classList.remove('pulse'), 600);
        startTimer();
        showNotification('Timer started!');
        askForNotifications();
    }
}

function resetTimer(e) {
    if (e) createRipple(e, e.currentTarget);

    stopTimer();
    totalTime = modes[currentMode].time;
    timeLeft = totalTime;
    updateDisplay();
    showNotification('Timer reset');
}

function setMode(mode, e) {
    if (e) {
        createRipple(e, e.currentTarget);
        if (mode === currentMode) return;
        if (inProgress() && !confirm(`Switch to ${modes[mode].label}? You will lose your progress in this session.`)) return;
        tick(); // counts a session that ended while the question was open
        stopTimer();
    }

    currentMode = mode;
    totalTime = modes[mode].time;
    timeLeft = totalTime;

    document.querySelector('.mode').textContent = modes[mode].label;
    document.querySelectorAll('.mode-btn').forEach(btn => {
        btn.classList.toggle('active', btn.textContent.toLowerCase().includes(mode));
    });

    updateDisplay();
}

function toggleSettings() {
    const panel = document.getElementById('settingsPanel');
    panel.classList.toggle('active');
}

function applySettings() {
    const idle = !inProgress();
    modes.focus.time = document.getElementById('focusTime').value * 60;
    modes.short.time = document.getElementById('shortBreak').value * 60;
    modes.long.time = document.getElementById('longBreak').value * 60;

    autoStart = document.getElementById('autoStart').checked;
    soundEnabled = document.getElementById('soundEnabled').checked;
    notificationsEnabled = document.getElementById('notificationsEnabled').checked;

    // a session in progress keeps its length
    if (idle) {
        totalTime = modes[currentMode].time;
        timeLeft = totalTime;
        updateDisplay();
    }
}

function saveSettings() {
    if (settingsInputs.find(input => !input.reportValidity())) return;

    applySettings();
    store('pomodoro.settings', Object.fromEntries(
        settingsInputs.map(input => [input.id, input.type === 'checkbox' ? input.checked : input.value])
    ));

    toggleSettings();
    showNotification('⚙️ Settings saved successfully!');
    askForNotifications();
}

// A clicked button would keep the focus, and Space would press it again instead of starting the timer.
document.addEventListener('click', (e) => {
    if (e.detail) e.target.closest('button')?.blur();
});

document.addEventListener('keydown', (e) => {
    if (e.target.closest('button, input')) return;
    if (e.code === 'Space' && document.getElementById('settingsPanel').classList.contains('active') === false) {
        e.preventDefault();
        toggleTimer();
    }
});

// another tab saved something (no key: it cleared everything)
window.addEventListener('storage', (e) => {
    if (e.key !== 'pomodoro.settings') loadStats();
    if (e.key !== 'pomodoro.stats') loadSettings();
});

loadStats();
loadSettings();