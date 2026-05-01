/**
 * Captchala Electron Demo — Main Process
 *
 * Demonstrates the full verification flow:
 *   1. Fetch server_token from demo backend
 *   2. Call CaptchalaClient.verify() (opens the captcha UI)
 *   3. Receive pass_token on success
 *   4. Validate pass_token with backend
 */

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const https = require('https');
const { CaptchalaClient } = require('@captcha-la/electron');

const DEMO_APP_KEY = 'demo_app';
const DEMO_API_SERVER = 'demo-v1.captcha.la';
const DEMO_UID = 'demo-user-12345';

// ── Helper: HTTPS GET ─────────────────────────────────────────────────

function httpsGet(url) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch { resolve(data); }
      });
    }).on('error', reject);
  });
}

function httpsPost(url, body) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const postData = typeof body === 'string' ? body : JSON.stringify(body);
    const req = https.request({
      hostname: u.hostname,
      path: u.pathname + u.search,
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(postData) },
    }, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch { resolve(data); }
      });
    });
    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

// ── Fetch server_token from demo backend ──────────────────────────────

async function fetchServerToken(action) {
  try {
    const url = `https://${DEMO_API_SERVER}/demo/issue-captcha-token?app_key=${DEMO_APP_KEY}&action=${action}&uid=${DEMO_UID}`;
    const res = await httpsGet(url);
    return res?.data?.server_token || null;
  } catch {
    return null;
  }
}

// ── Validate pass_token with demo backend ─────────────────────────────

async function validatePassToken(passToken) {
  try {
    const url = `https://${DEMO_API_SERVER}/demo/validate-pass-token`;
    const body = `app_key=${DEMO_APP_KEY}&pass_token=${encodeURIComponent(passToken)}&expected_uid=${DEMO_UID}`;
    const res = await httpsPost(url, body);
    return res?.data || null;
  } catch (e) {
    return { error: e.message };
  }
}

// ── IPC handlers ──────────────────────────────────────────────────────

let currentClient = null;

ipcMain.handle('get-sdk-info', () => {
  return {
    version: CaptchalaClient.version(),
  };
});

ipcMain.handle('verify', async (event, options) => {
  const { action, lang, theme } = options;

  // 1. Fetch server_token
  const serverToken = await fetchServerToken(action);

  // 2. Create client & verify
  if (currentClient) {
    currentClient.destroy();
    currentClient = null;
  }

  currentClient = new CaptchalaClient({
    appKey: DEMO_APP_KEY,
    serverToken,
    action,
    lang,
    theme,
    timeoutMs: 15000,
    retryCount: 3,
    onReady: () => {
      event.sender.send('captcha-status', 'Captcha window ready');
    },
    onFail: (err) => {
      event.sender.send('captcha-status', `Fail (recoverable): ${err.code}`);
    },
  });

  try {
    const result = await currentClient.verify();

    // 3. Validate
    event.sender.send('captcha-status', 'Validating pass_token...');
    const validation = await validatePassToken(result.passToken);

    return {
      success: true,
      result,
      validation,
    };
  } catch (err) {
    return {
      success: false,
      error: err.message,
    };
  } finally {
    if (currentClient) {
      currentClient.destroy();
      currentClient = null;
    }
  }
});

// ── Window ────────────────────────────────────────────────────────────

function createWindow() {
  const win = new BrowserWindow({
    width: 520,
    height: 640,
    resizable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.loadFile('index.html');
  win.setTitle('Captchala Electron Demo');
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
