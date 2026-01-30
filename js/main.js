// Main entry point for the calendar app.
// This file handles routing between views and orchestrates user interactions.

// Because importing modules from file:// is blocked in some browser environments (e.g. Chrome extensions),
// we inline the helper functions and CalendarAPI implementation here instead of using ES module imports.
// If you are serving this app over HTTP(S), you can split these out into separate modules.

/* --------- Inline from calendar.js --------- */
const DEFAULT_REMINDER_MINUTES = 60;
// Predefined templates for frequent tasks such as part-time jobs.
const templates = [
  { name: 'バイトA', title: 'バイトA', location: '', description: '' },
  { name: 'バイトB', title: 'バイトB', location: '', description: '' },
  { name: 'バイトC', title: 'バイトC', location: '', description: '' }
];
function parseDatePart(part, currentYear) {
  const parts = part.split('/');
  if (parts.length < 2 || parts.length > 3) {
    throw new Error(`日付の形式が正しくありません: ${part}`);
  }
  let [monthStr, dayStr, yearStr] = parts;
  const month = parseInt(monthStr, 10);
  const day = parseInt(dayStr, 10);
  let year = yearStr ? parseInt(yearStr, 10) : currentYear;
  if (isNaN(month) || isNaN(day) || isNaN(year)) {
    throw new Error(`日付が無効です: ${part}`);
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    throw new Error(`日付が無効です: ${part}`);
  }
  const date = new Date(year, month - 1, day);
  if (date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw new Error(`日付が無効です: ${part}`);
  }
  return date;
}
function parseTimeRange(range) {
  const parts = range.split('-');
  if (parts.length !== 2) {
    throw new Error(`時刻範囲の形式が正しくありません: ${range}`);
  }
  const [startStr, endStr] = parts;
  function parseTime(t) {
    const [hStr, mStr] = t.split(':');
    const h = parseInt(hStr, 10);
    const m = parseInt(mStr, 10);
    if (isNaN(h) || isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) {
      throw new Error(`時刻が無効です: ${t}`);
    }
    return [h, m];
  }
  const [sH, sM] = parseTime(startStr);
  const [eH, eM] = parseTime(endStr);
  if (sH > eH || (sH === eH && sM >= eM)) {
    throw new Error(`開始時刻は終了時刻より前でなければなりません: ${range}`);
  }
  return [sH, sM, eH, eM];
}
function parseInputLines(lines) {
  const currentYear = new Date().getFullYear();
  const events = [];
  lines.forEach((line, idx) => {
    let tokens = line.trim().split(/\s+/);
    if (tokens.length < 2) {
      throw new Error(`行${idx + 1}: 入力が不足しています。`);
    }
    let datePart = tokens.shift();
    console.log("[debug] datePart raw:", JSON.stringify(datePart));
    let dateRange = null;

// --- date range detection (supports "-", "〜", "～") ---
const dateRangeMatch = datePart.match(
    /^(\d{1,2}\/\d{1,2}(?:\/\d{4})?)\s*([-−–—〜～])\s*(\d{1,2}\/\d{1,2}(?:\/\d{4})?)$/
);
if (dateRangeMatch) {
  const startDateStr = dateRangeMatch[1];
  const endDateStr = dateRangeMatch[3];

  const startDate = parseDatePart(startDateStr, currentYear);
  const endDate = parseDatePart(endDateStr, currentYear);

  const startHasYear = startDateStr.split('/').length === 3;
  const endHasYear = endDateStr.split('/').length === 3;

  // 年省略＆年跨ぎ疑い（end < start）は安全のためエラー
  if (!startHasYear && !endHasYear && endDate.getTime() < startDate.getTime()) {
    throw new Error(
      `行${idx + 1}: 年跨ぎの可能性があるため、年を含めて入力してください（例：12/30/2026-01/02/2027）`
    );
  }

  dateRange = { startDate, endDate };
}
    let allDay = false;
    if (datePart.endsWith('!')) {
      allDay = true;
      datePart = datePart.slice(0, -1);
    }
    let startDate, endDate;
    if (!dateRange) {
      startDate = parseDatePart(datePart, currentYear);
      endDate = startDate;
    } else {
      startDate = dateRange.startDate;
      endDate = dateRange.endDate;
    }
    let timeRange = null;

// "!" がどこにあっても終日扱いにする（例: 12/30〜01/02 旅行 !）
const bangIndex = tokens.indexOf('!');
if (bangIndex !== -1) {
  allDay = true;
  tokens.splice(bangIndex, 1); // remove "!" token
}

if (!allDay) {
  const timeToken = tokens.shift();
  if (!timeToken) {
    throw new Error(`行${idx + 1}: 時刻範囲(HH:MM-HH:MM) か '!'(終日) を指定してください`);
  }
  if (/^\d{1,2}:\d{2}-\d{1,2}:\d{2}$/.test(timeToken)) {
    timeRange = parseTimeRange(timeToken);
  } else if (timeToken.includes('!')) {
    allDay = true;
  } else {
    throw new Error(`行${idx + 1}: 時刻範囲の形式が正しくありません: ${timeToken}`);
  }
}

    let titleTokens = [];
    let location = '';
    let description = '';
    tokens.forEach(token => {
      if (token.startsWith('@')) {
        location = token.substring(1);
      } else if (token.startsWith('#')) {
        description = token.substring(1);
      } else {
        titleTokens.push(token);
      }
    });
    if (titleTokens.length === 0) {
      throw new Error(`行${idx + 1}: タイトルが必要です。`);
    }
    const title = titleTokens.join(' ');
    let startISO, endISO;
    if (allDay) {
      const s = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate(), 0, 0, 0);
      const e = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate() + 1, 0, 0, 0);
      startISO = s.toISOString();
      endISO = e.toISOString();
    } else {
      const [sH, sM, eH, eM] = timeRange;
      const s = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate(), sH, sM, 0);
      const e = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate(), eH, eM, 0);
      startISO = s.toISOString();
      endISO = e.toISOString();
    }
    events.push({ title, start: startISO, end: endISO, location, description, allDay });
  });
  return events;
}
const GOOGLE_CLIENT_ID = "834162151002-2ab6j7b92k0nevo9cvbou03pc423ld00.apps.googleusercontent.com";
const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/calendar.events"
];


// ===== Google Identity Services (GIS) Calendar API (token in memory only) =====
class CalendarAPI {
  constructor({ clientId, scopes }) {
    this.clientId = clientId;
    this.scopes = scopes;
    this.accessToken = null; // no persistence
    this.tokenClient = null;
    this._inited = false;
  }

  init() {
    if (this._inited) return;
    if (!window.google || !google.accounts || !google.accounts.oauth2) {
      throw new Error("GISの読み込みに失敗しました（gsi/clientが読み込まれているか確認してください）");
    }
    this.tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: this.clientId,
      scope: this.scopes.join(" "),
      callback: () => {}
    });
    this._inited = true;
  }

  async requestAccessToken({ prompt = "consent" } = {}) {
    this.init();
    return new Promise((resolve, reject) => {
      this.tokenClient.callback = (resp) => {
        if (resp && resp.error) return reject(resp);
        this.accessToken = resp.access_token;
        resolve(resp);
      };
      this.tokenClient.requestAccessToken({ prompt });
    });
  }

  logout() {
    this.accessToken = null;
  }

  async _fetchJson(url, { method = "GET", body = null } = {}) {
    if (!this.accessToken) throw new Error("未ログインです");
    const headers = { Authorization: `Bearer ${this.accessToken}` };
    if (body) headers["Content-Type"] = "application/json";

    const res = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : null
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`HTTP ${res.status}: ${text}`);
    }
    return await res.json();
  }

  async listCalendars() {
    const data = await this._fetchJson("https://www.googleapis.com/calendar/v3/users/me/calendarList");
    const items = Array.isArray(data.items) ? data.items : [];
    return items.map(cal => ({ id: cal.id, summary: cal.summary || cal.id }));
  }

  async createEvents(calendarId, events, defaultReminderMinutes) {
    const results = [];
    for (const ev of events) {
      try {
        const eventBody = {
          summary: ev.title,
          location: ev.location || undefined,
          description: ev.description || undefined,
          start: { dateTime: ev.start, timeZone: "Asia/Tokyo" },
          end: { dateTime: ev.end, timeZone: "Asia/Tokyo" },
          reminders: {
            useDefault: false,
            overrides: [{ method: "popup", minutes: ev.reminderMinutes ?? defaultReminderMinutes }]
          }
        };

        if (ev.allDay) {
          const startDateStr = new Date(ev.start).toISOString().slice(0, 10);
          const endDateStr = new Date(ev.end).toISOString().slice(0, 10);
          eventBody.start = { date: startDateStr };
          eventBody.end = { date: endDateStr };
        }

        const created = await this._fetchJson(
          `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
          { method: "POST", body: eventBody }
        );

        results.push({ status: "成功", eventId: created.id });
      } catch (err) {
        console.error("Event creation failed", err);
        results.push({ status: `失敗: ${ev.title}` });
      }
    }
    return results;
  }
}

const calendarApi = new CalendarAPI({ clientId: GOOGLE_CLIENT_ID, scopes: GOOGLE_SCOPES });

// Application state
const state = {
  loggedIn: false,
  calendars: [],
  selectedCalendarId: null,
  selectedInputMode: null, // 'template' or 'multiline'
  events: [], // Parsed events ready to create
  selectedTemplate: null
};

// Mount point
const appElement = document.getElementById('app');

// Render helpers
function clear() {
  while (appElement.firstChild) appElement.removeChild(appElement.firstChild);
}

function showError(msg) {
  const p = document.createElement('p');
  p.className = 'error';
  p.textContent = msg;
  return p;
}

/**
 * Renders the login screen. Provides a Google login button.
 */
function renderLogin() {
  clear();
  const container = document.createElement('div');
  container.className = 'card';
  const title = document.createElement('h1');
  title.className = 'text-2xl font-bold mb-4';
  title.textContent = 'ログイン';
  container.appendChild(title);

  const info = document.createElement('p');
  info.className = 'mb-4';
  info.textContent = 'Googleアカウントでログインしてください。';
  container.appendChild(info);

  const btn = document.createElement('button');
  btn.className = 'bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700';
  btn.textContent = 'Googleでログイン';
  btn.addEventListener('click', async () => {
  await handleGoogleLogin();
});

  container.appendChild(btn);

  appElement.appendChild(container);
}

/**
 * Renders the calendar selection screen. Called after login.
 */
function renderSelectCalendar() {
  clear();
  const container = document.createElement('div');
  container.className = 'card';
  const title = document.createElement('h1');
  title.className = 'text-xl font-bold mb-4';
  title.textContent = '作成対象カレンダーの選択';
  container.appendChild(title);

  const select = document.createElement('select');
  select.className = 'w-full mb-4 p-2 border rounded';
  state.calendars.forEach(cal => {
    const option = document.createElement('option');
    option.value = cal.id;
    option.textContent = cal.summary;
    select.appendChild(option);
  });
  select.value = state.selectedCalendarId || (state.calendars[0] && state.calendars[0].id);
  container.appendChild(select);

  const nextBtn = document.createElement('button');
  nextBtn.className = 'bg-green-600 text-white px-4 py-2 rounded hover:bg-green-700';
  nextBtn.textContent = '次へ';
  nextBtn.addEventListener('click', () => {
    state.selectedCalendarId = select.value;
    renderSelectInputMode();
  });
  container.appendChild(nextBtn);

  appElement.appendChild(container);
}

/**
 * Renders the input mode selection page: template or multiline.
 */
function renderSelectInputMode() {
  clear();
  const container = document.createElement('div');
  container.className = 'card';
  const title = document.createElement('h1');
  title.className = 'text-xl font-bold mb-4';
  title.textContent = '入力方法の選択';
  container.appendChild(title);

  const btnTemplate = document.createElement('button');
  btnTemplate.className = 'w-full mb-2 bg-indigo-600 text-white px-4 py-2 rounded hover:bg-indigo-700';
  btnTemplate.textContent = 'テンプレ型で入力';
  btnTemplate.addEventListener('click', () => {
    state.selectedInputMode = 'template';
    renderTemplateInput();
  });
  container.appendChild(btnTemplate);

  const btnMulti = document.createElement('button');
  btnMulti.className = 'w-full bg-yellow-600 text-white px-4 py-2 rounded hover:bg-yellow-700';
  btnMulti.textContent = '複数行テキストで入力';
  btnMulti.addEventListener('click', () => {
    state.selectedInputMode = 'multiline';
    renderMultilineInput();
  });
  container.appendChild(btnMulti);

  appElement.appendChild(container);
}

/**
 * Renders the template input page. Allows user to select a template and specify date/time.
 */
function renderTemplateInput() {
  clear();
  const container = document.createElement('div');
  container.className = 'card';

  const title = document.createElement('h1');
  title.className = 'text-xl font-bold mb-4';
  title.textContent = 'テンプレで予定を作成';
  container.appendChild(title);

  // Template selection
  const templateLabel = document.createElement('label');
  templateLabel.textContent = 'テンプレを選択:';
  templateLabel.className = 'block mb-2';
  container.appendChild(templateLabel);
  const templateSelect = document.createElement('select');
  templateSelect.className = 'w-full mb-4 p-2 border rounded';
  templates.forEach((tpl, index) => {
    const option = document.createElement('option');
    option.value = index;
    option.textContent = tpl.name;
    templateSelect.appendChild(option);
  });
  container.appendChild(templateSelect);

  // Date input
  const dateLabel = document.createElement('label');
  dateLabel.textContent = '日付 (MM/DD または MM/DD/YYYY):';
  dateLabel.className = 'block mb-2';
  container.appendChild(dateLabel);
  const dateInput = document.createElement('input');
  dateInput.type = 'text';
  dateInput.placeholder = '02/05 または 02/05/2026';
  dateInput.className = 'w-full mb-4 p-2 border rounded';
  container.appendChild(dateInput);

  // Start time
  const startLabel = document.createElement('label');
  startLabel.textContent = '開始時刻 (HH:MM):';
  startLabel.className = 'block mb-2';
  container.appendChild(startLabel);
  const startInput = document.createElement('input');
  // Use text instead of time input to allow manual entry in file:// context
  startInput.type = 'text';
  startInput.placeholder = 'HH:MM';
  startInput.className = 'w-full mb-4 p-2 border rounded';
  container.appendChild(startInput);

  // End time
  const endLabel = document.createElement('label');
  endLabel.textContent = '終了時刻 (HH:MM):';
  endLabel.className = 'block mb-2';
  container.appendChild(endLabel);
  const endInput = document.createElement('input');
  endInput.type = 'text';
  endInput.placeholder = 'HH:MM';
  endInput.className = 'w-full mb-4 p-2 border rounded';
  container.appendChild(endInput);

  // Optional location
  const locationLabel = document.createElement('label');
  locationLabel.textContent = '場所 (任意):';
  locationLabel.className = 'block mb-2';
  container.appendChild(locationLabel);
  const locationInput = document.createElement('input');
  locationInput.type = 'text';
  locationInput.placeholder = '場所';
  locationInput.className = 'w-full mb-4 p-2 border rounded';
  container.appendChild(locationInput);

  // Optional description
  const descLabel = document.createElement('label');
  descLabel.textContent = '説明 (任意):';
  descLabel.className = 'block mb-2';
  container.appendChild(descLabel);
  const descInput = document.createElement('textarea');
  descInput.placeholder = '説明';
  descInput.className = 'w-full mb-4 p-2 border rounded';
  container.appendChild(descInput);

  // Error display
  const errorContainer = document.createElement('div');
  container.appendChild(errorContainer);

  // Buttons
  const buttons = document.createElement('div');
  buttons.className = 'flex justify-between mt-4';
  const backBtn = document.createElement('button');
  backBtn.className = 'bg-gray-500 text-white px-4 py-2 rounded hover:bg-gray-600';
  backBtn.textContent = '戻る';
  backBtn.addEventListener('click', renderSelectInputMode);
  buttons.appendChild(backBtn);
  const nextBtn = document.createElement('button');
  nextBtn.className = 'bg-green-600 text-white px-4 py-2 rounded hover:bg-green-700';
  nextBtn.textContent = 'プレビューへ';
  nextBtn.addEventListener('click', () => {
    errorContainer.innerHTML = '';
    // Basic validation
    const dateStr = dateInput.value.trim();
    const start = startInput.value;
    const end = endInput.value;
    if (!dateStr || !start || !end) {
      errorContainer.appendChild(showError('日付と開始時刻・終了時刻は必須です。'));
      return;
    }
    // Compose single line for parser: date time-range title @location #desc
    const tplIndex = parseInt(templateSelect.value, 10);
    const tpl = templates[tplIndex];
    const line = `${dateStr} ${start}-${end} ${tpl.name}` + (locationInput.value ? ` @${locationInput.value}` : '') + (descInput.value ? ` #${descInput.value}` : '');
    // Parse line to event object array
    try {
      const events = parseInputLines([line]);
      state.events = events.map(ev => {
        // enrich event with template defaults
        return {
          ...ev,
          title: tpl.title || tpl.name,
          location: ev.location || tpl.location || '',
          description: ev.description || tpl.description || '',
          reminderMinutes: DEFAULT_REMINDER_MINUTES
        };
      });
      renderPreview();
    } catch (err) {
      errorContainer.appendChild(showError(err.message));
    }
  });
  buttons.appendChild(nextBtn);
  container.appendChild(buttons);

  appElement.appendChild(container);
}

/**
 * Renders the multiline input page. Users paste multiple events lines.
 */
function renderMultilineInput() {
  clear();
  const container = document.createElement('div');
  container.className = 'card';
  const title = document.createElement('h1');
  title.className = 'text-xl font-bold mb-4';
  title.textContent = '複数行テキストで予定を作成';
  container.appendChild(title);

  const instructions = document.createElement('p');
  instructions.className = 'mb-2 text-sm text-gray-600';
  instructions.innerHTML = `1行に1予定を記入してください。<br/>形式: <code>MM/DD HH:MM-HH:MM タイトル @場所 #説明</code><br/>終日や複数日:<br/>・全日：末尾に <code>!</code><br/>・複数日：<code>MM/DD〜MM/DD</code> (年省略は同年の扱い; 年跨ぎはエラー)`;
  container.appendChild(instructions);

  const textarea = document.createElement('textarea');
  textarea.className = 'w-full h-40 p-2 border rounded';
  textarea.placeholder = '例:\n02/05 18:00-22:00 バイトA @渋谷 #黒シャツ\n03/10〜03/12 旅行 ! @福岡';
  container.appendChild(textarea);

  const errorContainer = document.createElement('div');
  container.appendChild(errorContainer);

  const buttons = document.createElement('div');
  buttons.className = 'flex justify-between mt-4';
  const backBtn = document.createElement('button');
  backBtn.className = 'bg-gray-500 text-white px-4 py-2 rounded hover:bg-gray-600';
  backBtn.textContent = '戻る';
  backBtn.addEventListener('click', renderSelectInputMode);
  buttons.appendChild(backBtn);
  const nextBtn = document.createElement('button');
  nextBtn.className = 'bg-green-600 text-white px-4 py-2 rounded hover:bg-green-700';
  nextBtn.textContent = 'プレビューへ';
  nextBtn.addEventListener('click', () => {
    errorContainer.innerHTML = '';
    const lines = textarea.value.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) {
      errorContainer.appendChild(showError('少なくとも1行入力してください。'));
      return;
    }
    try {
      const events = parseInputLines(lines);
      // Add default reminder and store events
      state.events = events.map(ev => ({
        ...ev,
        reminderMinutes: DEFAULT_REMINDER_MINUTES
      }));
      renderPreview();
    } catch (err) {
      errorContainer.appendChild(showError(err.message));
    }
  });
  buttons.appendChild(nextBtn);
  container.appendChild(buttons);

  appElement.appendChild(container);
}

/**
 * Renders the preview page, showing parsed events and allowing the user to confirm creation.
 */
function renderPreview() {
  clear();
  const container = document.createElement('div');
  container.className = 'card';
  const title = document.createElement('h1');
  title.className = 'text-xl font-bold mb-4';
  title.textContent = '予定の確認';
  container.appendChild(title);

  const list = document.createElement('ul');
  list.className = 'mb-4';
  state.events.forEach((ev, idx) => {
    const li = document.createElement('li');
    li.className = 'mb-2';
    const startDate = new Date(ev.start);
    const endDate = new Date(ev.end);
    const dateStr = startDate.toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' });
    const endStr = endDate.toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo' });
    li.textContent = `${idx + 1}. ${ev.title} | ${dateStr} 〜 ${endStr}` + (ev.location ? ` @${ev.location}` : '') + (ev.description ? ` #${ev.description}` : '');
    list.appendChild(li);
  });
  container.appendChild(list);

  const errorContainer = document.createElement('div');
  container.appendChild(errorContainer);

  const buttons = document.createElement('div');
  buttons.className = 'flex justify-between';
  const backBtn = document.createElement('button');
  backBtn.className = 'bg-gray-500 text-white px-4 py-2 rounded hover:bg-gray-600';
  backBtn.textContent = '戻る';
  backBtn.addEventListener('click', () => {
    // go back to input page depending on mode
    if (state.selectedInputMode === 'template') {
      renderTemplateInput();
    } else {
      renderMultilineInput();
    }
  });
  buttons.appendChild(backBtn);
  const createBtn = document.createElement('button');
  createBtn.className = 'bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700';
  createBtn.textContent = '予定を作成';
  createBtn.addEventListener('click', async () => {
    createBtn.disabled = true;
    errorContainer.innerHTML = '';
    try {
      // Create events using CalendarAPI
      const results = await calendarApi.createEvents(state.selectedCalendarId, state.events, DEFAULT_REMINDER_MINUTES);

      // Show success screen
      renderResult(results);
    } catch (err) {
      errorContainer.appendChild(showError('予定の作成に失敗しました。')); 
      console.error(err);
    } finally {
      createBtn.disabled = false;
    }
  });
  buttons.appendChild(createBtn);
  container.appendChild(buttons);

  appElement.appendChild(container);
}

/**
 * Renders the result screen, showing success or errors for event creation.
 */
function renderResult(results) {
  clear();
  const container = document.createElement('div');
  container.className = 'card text-center';
  const title = document.createElement('h1');
  title.className = 'text-xl font-bold mb-4';
  title.textContent = '作成結果';
  container.appendChild(title);

  const msg = document.createElement('p');
  msg.className = 'mb-4';
  msg.textContent = '予定の作成が完了しました。';
  container.appendChild(msg);

  // Show results summary
  const list = document.createElement('ul');
  list.className = 'mb-4 text-left';
  results.forEach((res, idx) => {
    const li = document.createElement('li');
    li.className = 'mb-1';
    li.textContent = `${idx + 1}. ${res.status}`;
    list.appendChild(li);
  });
  container.appendChild(list);

  const restartBtn = document.createElement('button');
  restartBtn.className = 'bg-green-600 text-white px-4 py-2 rounded hover:bg-green-700';
  restartBtn.textContent = '続けて予定を作成';
  restartBtn.addEventListener('click', () => {
    // Reset events and start again from calendar selection
    state.events = [];
    renderSelectCalendar();
  });
  container.appendChild(restartBtn);

  appElement.appendChild(container);
}

// Initial render
console.log("[boot] initial render", { loggedIn: state.loggedIn });
if (!state.loggedIn) {
  renderLogin();
}


async function handleGoogleLogin() {
  try {
    console.log("[login] start");
    if (GOOGLE_CLIENT_ID.includes("YOUR_GOOGLE_CLIENT_ID")) {
      throw new Error("Client ID が未設定です。js/main.js の GOOGLE_CLIENT_ID を設定してください。");
    }

    await calendarApi.requestAccessToken({ prompt: "consent" });
    console.log("[login] token ok", !!calendarApi.accessToken);

    state.loggedIn = true;

    state.calendars = await calendarApi.listCalendars();
    console.log("[login] calendars ok", state.calendars?.length);

    state.selectedCalendarId = null;
    renderSelectCalendar();
    console.log("[login] navigated");
  } catch (e) {
    console.error(e);
    const msg = e?.details || e?.message || "ログインに失敗しました。";
    showToast(`ログインに失敗しました: ${msg}`);
  }
}