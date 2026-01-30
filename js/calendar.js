/*
 * Calendar API helper and input parser.
 *
 * This module provides functions to authenticate with Google using OAuth 2.0 PKCE,
 * list calendars, create events, and parse user input into event objects.
 */

export const DEFAULT_REMINDER_MINUTES = 60; // default reminder lead time

// Predefined templates for frequent tasks such as part-time jobs.
// Each template includes a name used for selection, the actual title, and optional
// default location/description. Names are numbered generically (A, B, ...)
export const templates = [
  {
    name: 'バイトA',
    title: 'バイトA',
    location: '',
    description: ''
  },
  {
    name: 'バイトB',
    title: 'バイトB',
    location: '',
    description: ''
  },
  {
    name: 'バイトC',
    title: 'バイトC',
    location: '',
    description: ''
  }
];

// Helper to pad month/day to two digits
function pad2(n) {
  return n.toString().padStart(2, '0');
}

// Parses a date string of the form MM/DD or MM/DD/YYYY into a Date object.
// If year is omitted, currentYear is used.
// Throws on invalid date.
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
  // Basic range check
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    throw new Error(`日付が無効です: ${part}`);
  }
  const date = new Date(year, month - 1, day);
  // Check if resulting date matches input day
  if (date.getMonth() !== month - 1 || date.getDate() !== day) {
    throw new Error(`日付が無効です: ${part}`);
  }
  return date;
}

// Parses time range like HH:MM-HH:MM into [startHours, startMinutes, endHours, endMinutes]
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
  // Ensure start < end
  if (sH > eH || (sH === eH && sM >= eM)) {
    throw new Error(`開始時刻は終了時刻より前でなければなりません: ${range}`);
  }
  return [sH, sM, eH, eM];
}

// Parses user input lines into event objects.
// Accepts an array of strings. Each line can be one of:
// - MM/DD HH:MM-HH:MM タイトル [@場所] [#説明]
// - MM/DD〜MM/DD HH:MM-HH:MM タイトル ... (not implemented; multi-day time-range)
// - MM/DD!  or MM/DD～MM/DD! (all-day or multi-day all-day events)
// '!' indicates all-day; '〜' indicates date range.
// Throws on invalid input or ambiguous year-crossing without explicit years.
export function parseInputLines(lines) {
  const currentYear = new Date().getFullYear();
  const events = [];
  lines.forEach((line, idx) => {
    // Split into tokens around spaces while preserving @# values
    let tokens = line.trim().split(/\s+/);
    if (tokens.length < 2) {
      throw new Error(`行${idx + 1}: 入力が不足しています。`);
    }
    let datePart = tokens.shift();
    let dateRange = null;
    // Check for date range (〜 or ～). Some keyboards use different characters; unify them.
    if (datePart.includes('〜') || datePart.includes('～')) {
      const sep = datePart.includes('〜') ? '〜' : '～';
      const [startDateStr, endDateStr] = datePart.split(sep);
      if (!startDateStr || !endDateStr) {
        throw new Error(`行${idx + 1}: 日付範囲の指定が無効です。`);
      }
      const startDate = parseDatePart(startDateStr, currentYear);
      const endDate = parseDatePart(endDateStr, currentYear);
      // If year not specified in either part and month/day cross over a year boundary, error.
      const startParts = startDateStr.split('/');
      const endParts = endDateStr.split('/');
      const startHasYear = startParts.length === 3;
      const endHasYear = endParts.length === 3;
      if (!startHasYear && !endHasYear) {
        // both omitted year; check crossing
        if (endDate.getTime() < startDate.getTime()) {
          throw new Error(`行${idx + 1}: 年を跨ぐ可能性がある範囲です。年を明示してください。`);
        }
      }
      dateRange = { startDate, endDate };
    }
    // Determine if all-day
    let allDay = false;
    // Check for '!' token at end of datePart or elsewhere
    if (datePart.endsWith('!')) {
      allDay = true;
      datePart = datePart.slice(0, -1);
    }

    // If dateRange not set, parse single date
    let startDate, endDate;
    if (!dateRange) {
      startDate = parseDatePart(datePart, currentYear);
      endDate = startDate;
    } else {
      startDate = dateRange.startDate;
      endDate = dateRange.endDate;
    }

    // Next token may be time range or part of title if allDay
    let timeRange = null;
    if (!allDay) {
      const timeToken = tokens.shift();
      if (!timeToken) {
        throw new Error(`行${idx + 1}: 時刻が必要です。`);
      }
      if (timeToken.includes('!')) {
        // explicit all-day flag after time; treat as all-day and ignore time token
        allDay = true;
      } else {
        timeRange = parseTimeRange(timeToken);
      }
    }

    // Remaining tokens form title and optional location/description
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

    // Compose start and end Date objects with timezone Asia/Tokyo
    // For all-day single-day: start at 00:00, end at 24:00 on same day
    // For multi-day all-day: start at 00:00 of startDate, end at 00:00 of day after endDate
    // For time-specified within a single date or across same date-range?; if dateRange given, event spans multiple days with same daily time. Here we apply time range only to startDate ignoring endDate because Google Calendar doesn't support repeating daily events across range via events.insert; Instead we treat multi-day all-day as described above.
    let startISO, endISO;
    if (allDay) {
      // Start at 00:00 JST; End at next day 00:00 JST of endDate+1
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
    events.push({
      title,
      start: startISO,
      end: endISO,
      location,
      description,
      allDay
    });
  });
  return events;
}

// Calendar API helper. Handles initialization and event creation.
export const CalendarAPI = {
  // Indicate whether API is loaded
  _loaded: false,
  // clientId, scope etc; these should be replaced with real values during deployment
  clientId: 'YOUR_GOOGLE_CLIENT_ID',
  apiKey: 'YOUR_GOOGLE_API_KEY',
  discoveryDocs: ['https://www.googleapis.com/discovery/v1/apis/calendar/v3/rest'],
  scope: 'https://www.googleapis.com/auth/calendar.events',

  async initClient() {
    // Attempt to load gapi if available; else throw
    if (typeof gapi === 'undefined') {
      // Running offline; we still mark loaded but cannot sign in
      console.warn('gapi not available. Using stub mode.');
      this._loaded = false;
      return;
    }
    return new Promise((resolve, reject) => {
      gapi.load('client:auth2', async () => {
        try {
          await gapi.client.init({
            apiKey: this.apiKey,
            clientId: this.clientId,
            discoveryDocs: this.discoveryDocs,
            scope: this.scope
          });
          // Attempt to sign in
          if (!gapi.auth2.getAuthInstance().isSignedIn.get()) {
            await gapi.auth2.getAuthInstance().signIn();
          }
          this._loaded = true;
          resolve();
        } catch (err) {
          reject(err);
        }
      });
    });
  },

  /**
   * Returns a promise that resolves with an array of calendars.
   * In stub mode, returns dummy calendars.
   */
  async listCalendars() {
    if (!this._loaded || typeof gapi === 'undefined') {
      // stub
      return this.listCalendarsSync();
    }
    const resp = await gapi.client.calendar.calendarList.list();
    return resp.result.items.map(cal => ({ id: cal.id, summary: cal.summary }));
  },

  /**
   * Synchronous stub for calendars when offline.
   */
  listCalendarsSync() {
    return [
      { id: 'primary', summary: '個人' },
      { id: 'work', summary: '仕事' },
      { id: 'shared', summary: '共有' }
    ];
  },

  /**
   * Creates events on the specified calendar.
   * Accepts an array of event objects with fields (title, start, end, location, description, reminderMinutes).
   * Returns an array of result objects with status and optionally eventId.
   */
  async createEvents(calendarId, events) {
    const results = [];
    if (!this._loaded || typeof gapi === 'undefined') {
      // Stub: simply simulate creation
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
          start: {
            dateTime: ev.start,
            timeZone: 'Asia/Tokyo'
          },
          end: {
            dateTime: ev.end,
            timeZone: 'Asia/Tokyo'
          },
          reminders: {
            useDefault: false,
            overrides: [
              { method: 'popup', minutes: ev.reminderMinutes || DEFAULT_REMINDER_MINUTES }
            ]
          }
        };
        // If allDay, use date instead of dateTime
        if (ev.allDay) {
          // ISO string to YYYY-MM-DD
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