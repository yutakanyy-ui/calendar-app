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
    let dateRange = null;
    if (datePart.includes('〜') || datePart.includes('～')) {
      const sep = datePart.includes('〜') ? '〜' : '～';
      const [startDateStr, endDateStr] = datePart.split(sep);
      if (!startDateStr || !endDateStr) {
        throw new Error(`行${idx + 1}: 日付範囲の指定が無効です。`);
      }
      const startDate = parseDatePart(startDateStr, currentYear);
      const endDate = parseDatePart(endDateStr, currentYear);
      const startParts = startDateStr.split('/');
      const endParts = endDateStr.split('/');
      const startHasYear = startParts.length === 3;
      const endHasYear = endParts.length === 3;
      if (!startHasYear && !endHasYear) {
        if (endDate.getTime() < startDate.getTime()) {
          throw new Error(`行${idx + 1}: 年を跨ぐ可能性がある範囲です。年を明示してください。`);
        }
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
    if (!allDay) {
      const timeToken = tokens.shift();
      if (!timeToken) {
        throw new Error(`行${idx + 1}: 時刻が必要です。`);
      }
      if (timeToken.includes('!')) {
        allDay = true;
      } else {
        timeRange = parseTimeRange(timeToken);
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
const CalendarAPI = {
  _loaded: false,
  clientId: '834162151002-2ab6j7b92k0nevo9cvbou03pc423ld00.apps.googleusercontent.com',
  apiKey: 'AIzaSyBvWwuuG7mBAcgPGOSPVz32UZmHkwIWwco',
  discoveryDocs: ['https://www.googleapis.com/discovery/v1/apis/calendar/v3/rest'],
  scope: 'https://www.googleapis.com/auth/calendar.events',
  async initClient() {
    if (typeof gapi === 'undefined') {
      console.warn('gapi not available. Using stub mode.');
      this._loaded = false;
      return;
    }
    return new Promise((resolve, reject) => {
    });
  },
  async listCalendars() {
    if (!this._loaded || typeof gapi === 'undefined') {
      return this.listCalendarsSync();
    }
    const resp = await gapi.client.calendar.calendarList.list();
    return resp.result.items.map(cal => ({ id: cal.id, summary: cal.summary }));
  },
  listCalendarsSync() {
    return [
      { id: 'primary', summary: '個人' },
      { id: 'work', summary: '仕事' },
      { id: 'shared', summary: '共有' }
    ];
  },
  async createEvents(calendarId, events) {
    const results = [];
    if (!this._loaded || typeof gapi === 'undefined') {
      events.forEach(ev => {
        results.push({ status: `Created (スタブ): ${ev.title}` });
      });
      return results;
    }
    for (const ev of events) {
      try {
        const eventBody = {
          summary: ev.title,
          location: ev.location || undefined,
          description: ev.description || undefined,
          start: { dateTime: ev.start, timeZone: 'Asia/Tokyo' },
          end: { dateTime: ev.end, timeZone: 'Asia/Tokyo' },
          reminders: {
            useDefault: false,
            overrides: [ { method: 'popup', minutes: ev.reminderMinutes || DEFAULT_REMINDER_MINUTES } ]
          }
        };
        if (ev.allDay) {
          const startDateStr = new Date(ev.start).toISOString().slice(0, 10);
          const endDateStr = new Date(ev.end).toISOString().slice(0, 10);
          eventBody.start = { date: startDateStr };
          eventBody.end = { date: endDateStr };
        }
        const res = await gapi.client.calendar.events.insert({ calendarId, resource: eventBody });
        results.push({ status: '成功', eventId: res.result.id });
      } catch (err) {
        console.error('Event creation failed', err);
        results.push({ status: `失敗: ${ev.title}` });
      }
    }
    return results;
  }
};

/* --------- End inline code --------- */

// ===== Google Identity Services (GIS) configuration =====
// IMPORTANT: Replace with your OAuth 2.0 Client ID (Web application)
const GOOGLE_CLIENT_ID = "834162151002-2ab6j7b92k0nevo9cvbou03pc423ld00.apps.googleusercontent.com";

// Minimum scopes: list calendars + create events
const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/calendar.events"
];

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
  try {
    // Client ID未設定ガード
    if (!GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID.includes("YOUR_GOOGLE_CLIENT_ID")) {
      throw new Error("Client ID が未設定です。js/main.js の GOOGLE_CLIENT_ID を設定してください。");
    }

    // GISでアクセストークン取得（永続保存なし）
    await calendarApi.requestAccessToken({ prompt: "consent" });

    state.loggedIn = true;
    state.calendars = await calendarApi.listCalendars();
    renderSelectCalendar();
  } catch (err) {
    container.appendChild(showError('ログインに失敗しました。'));
    console.error(err);
  }
});

  container.appendChild(btn);

  // Optionally show offline mode
  const offlineBtn = document.createElement('button');
  offlineBtn.className = 'ml-2 bg-gray-600 text-white px-4 py-2 rounded hover:bg-gray-700';
  offlineBtn.textContent = 'オフラインで使用 (デモ)';
  offlineBtn.addEventListener('click', () => {
    // For environments where Google API is unavailable, allow stub mode
    state.loggedIn = true;
    state.calendars = CalendarAPI.listCalendarsSync();
    renderSelectCalendar();
  });
  container.appendChild(offlineBtn);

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
      const results = await CalendarAPI.createEvents(state.selectedCalendarId, state.events);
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
if (!state.loggedIn) {
  renderLogin();
}

async function handleGoogleLogin() {
  try {
    if (GOOGLE_CLIENT_ID.includes("YOUR_GOOGLE_CLIENT_ID")) {
      throw new Error("Client ID が未設定です。js/main.js の GOOGLE_CLIENT_ID を設定してください。");
    }
    await calendarApi.requestAccessToken({ prompt: "consent" });
    state.loggedIn = true;
    state.calendars = await calendarApi.listCalendars();
    state.selectedCalendarId = null;
    navigate('calendarSelect');
  } catch (e) {
    console.error(e);
    const msg = e?.details || e?.message || "ログインに失敗しました。";
    showToast(`ログインに失敗しました: ${msg}`);
  }
}