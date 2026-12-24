// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: deep-brown; icon-glyph: book;

// THE CREATOR'S GRIMOIRE — журнал статистики TikTok для Scriptable (iOS).
//
// Источники данных: официальный TikTok API v2 (Login Kit + Display API) или ручной ввод.
// Журнал хранится локально в JSON, ключи и токены — только в Keychain.
// Инструкция по установке и подключению — в README.md рядом с этим файлом.

"use strict";

// ───────────────────────────── Настройки ─────────────────────────────

const SCHEMA = 1;
const ART_VERSION = 1;

// Redirect URI для платформы Desktop. Должен посимвольно совпадать
// с адресом, указанным в TikTok for Developers.
const REDIRECT_URI = "http://localhost:3455/callback/";
const SCOPES = ["user.info.basic", "user.info.stats", "video.list"];

const APP_PAGES = 3; // страниц по 20 видео при обновлении в приложении
const WIDGET_PAGES = 1; // страниц по 20 видео при обновлении из виджета
const AUTO_REFRESH_MIN = 45; // не чаще этого интервала обновляемся автоматически
const PAGE_SIZE = 15; // видео на экране до кнопки «Показать ещё»
const KEEP_RECENT = 48; // последних записей истории храним все
const KEEP_DAYS = 120; // более старые — по одной за день
const KEEP_DAILY_BACKUPS = 7;

const KEY_AUTH = "creators-grimoire.auth";
const KEY_PENDING = "creators-grimoire.pending";

const ACCOUNT_FIELDS = [
  ["followers", "Followers"],
  ["following", "Following"],
  ["likes", "Total Likes"],
  ["videos", "Total Videos"],
];
const VIDEO_FIELDS = [
  ["views", "Views"],
  ["likes", "Likes"],
  ["comments", "Comments"],
  ["shares", "Shares"],
];

const C = {
  ink: "#0b090c",
  night: "#141017",
  stoneDark: "#1c181e",
  stone: "#2b262c",
  stoneLight: "#443c42",
  grey: "#8b827f",
  ash: "#b3a99f",
  bone: "#e0d6c3",
  bloodDark: "#2e1013",
  blood: "#6e1f1f",
  ember: "#c9553f",
  gold: "#c9a050",
  goldDark: "#6d5428",
};

// ───────────────────────────── Утилиты ─────────────────────────────

class GrimoireError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}

/** Целое неотрицательное число или null. Ничего не додумываем. */
function count(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : null;
}

/**
 * Разбор числа из ручного ввода: 1234, 1 234, 1,234, 12.3K, 1,2M, 5 тыс.
 * Возвращает число, null (пусто или N/A) либо undefined (не удалось понять).
 */
function parseCount(input) {
  const text = String(input === null || input === undefined ? "" : input)
    .replace(/[\s\u00a0\u202f\u2009]+/g, " ")
    .trim()
    .toLowerCase();
  if (text === "" || text === "n/a" || text === "-" || text === "—") return null;
  const match = text.match(/^(\d[\d., ']*?) ?(k|m|b|к|м|тыс\.?|млн\.?|млрд\.?)?$/);
  if (!match) return undefined;
  const digits = match[1];
  let result;
  if (match[2]) {
    const normalized = digits.replace(",", ".");
    if (!/^\d+(\.\d+)?$/.test(normalized)) return undefined;
    const unit = match[2].replace(".", "");
    const factor =
      unit === "k" || unit === "к" || unit === "тыс" ? 1e3 : unit === "b" || unit === "млрд" ? 1e9 : 1e6;
    result = Math.round(parseFloat(normalized) * factor);
  } else if (/^\d+$/.test(digits)) {
    result = parseInt(digits, 10);
  } else if (/^\d{1,3}([., '])\d{3}(\1\d{3})*$/.test(digits)) {
    result = parseInt(digits.replace(/\D/g, ""), 10);
  } else {
    return undefined;
  }
  return Number.isSafeInteger(result) ? result : undefined;
}

function formatFull(n) {
  if (n === null || n === undefined) return "N/A";
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

/** Компактная запись; округляем вниз, чтобы не завышать значения. */
function formatCompact(n) {
  if (n === null || n === undefined) return "N/A";
  if (n < 10000) return formatFull(n);
  const units = [
    { size: 1e9, suffix: "B" },
    { size: 1e6, suffix: "M" },
    { size: 1e3, suffix: "K" },
  ];
  for (const { size, suffix } of units) {
    if (n >= size) {
      const tenths = Math.floor(n / (size / 10));
      const text = tenths < 1000 && tenths % 10 ? (tenths / 10).toFixed(1) : String(Math.floor(tenths / 10));
      return text + suffix;
    }
  }
  return String(n);
}

function formatDelta(diff, compact) {
  if (diff === null || diff === undefined) return "";
  if (diff === 0) return "±0";
  const size = Math.abs(diff);
  return (diff > 0 ? "+" : "−") + (compact ? formatCompact(size) : formatFull(size));
}

function two(n) {
  return String(n).padStart(2, "0");
}

function toDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value) {
  const d = toDate(value);
  return d ? `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}` : "N/A";
}

function formatDateTime(value) {
  const d = toDate(value);
  return d ? `${formatDate(d)} ${two(d.getHours())}:${two(d.getMinutes())}` : "N/A";
}

function formatShortDateTime(value) {
  const d = toDate(value);
  return d
    ? `${two(d.getDate())}.${two(d.getMonth() + 1)} ${two(d.getHours())}:${two(d.getMinutes())}`
    : "N/A";
}

function dayKey(value) {
  const d = toDate(value);
  return d ? `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` : "";
}

function minutesSince(value) {
  const d = toDate(value);
  return d ? (Date.now() - d.getTime()) / 60000 : Infinity;
}

/** Обрезка по символам, не разрывая эмодзи. */
function clip(text, max) {
  const chars = Array.from(String(text));
  return chars.length <= max ? chars.join("") : chars.slice(0, Math.max(1, max - 1)).join("").trimEnd() + "…";
}

function cleanText(value, max) {
  if (typeof value !== "string") return "";
  return clip(value.replace(/\s+/g, " ").trim(), max);
}

function tiktokURL(value) {
  if (typeof value !== "string") return null;
  const url = value.trim();
  return /^https:\/\/([a-z0-9-]+\.)*tiktok\.com\/\S*$/i.test(url) ? url : null;
}

function videoIdFromURL(url) {
  const match = url ? url.match(/\/video\/(\d{6,})/) : null;
  return match ? match[1] : null;
}

// ───────────────────────────── Модель журнала ─────────────────────────────

function emptyData() {
  return { schema: SCHEMA, openId: null, displayName: null, account: [], videos: [], lastUpdate: null, lastError: null };
}

function normalizeHistory(list, fields) {
  if (!Array.isArray(list)) return [];
  const result = [];
  for (const item of list) {
    const at = item && toDate(item.t);
    if (!at) continue;
    const entry = { t: at.toISOString(), source: item.source === "api" ? "api" : "manual" };
    for (const [key] of fields) entry[key] = count(item[key]);
    result.push(entry);
  }
  return result.sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
}

/** Проверяет прочитанный JSON и приводит его к известной структуре. */
function normalizeData(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new GrimoireError("format", "Файл не похож на журнал гримуара.");
  }
  if (typeof raw.schema !== "number" || !Array.isArray(raw.account) || !Array.isArray(raw.videos)) {
    throw new GrimoireError("format", "В файле нет обязательных разделов журнала.");
  }
  if (raw.schema > SCHEMA) {
    throw new GrimoireError("format", "Журнал создан более новой версией скрипта. Обновите скрипт.");
  }
  const data = emptyData();
  data.openId = typeof raw.openId === "string" ? raw.openId : null;
  data.displayName = cleanText(raw.displayName, 60) || null;
  data.account = normalizeHistory(raw.account, ACCOUNT_FIELDS);
  const seen = new Set();
  for (const item of raw.videos) {
    if (!item || typeof item !== "object" || typeof item.id !== "string" || !item.id || seen.has(item.id)) continue;
    seen.add(item.id);
    const published = toDate(item.publishedAt);
    data.videos.push({
      id: item.id,
      title: cleanText(item.title, 300),
      url: tiktokURL(item.url),
      publishedAt: published ? published.toISOString() : null,
      source: item.source === "api" ? "api" : "manual",
      missing: item.missing === true,
      history: normalizeHistory(item.history, VIDEO_FIELDS),
    });
  }
  const updated = raw.lastUpdate && toDate(raw.lastUpdate.at);
  if (updated) {
    data.lastUpdate = { at: updated.toISOString(), source: raw.lastUpdate.source === "api" ? "api" : "manual" };
  }
  const failed = raw.lastError && toDate(raw.lastError.at);
  if (failed) data.lastError = { at: failed.toISOString(), message: cleanText(raw.lastError.message, 400) };
  return data;
}

/** Свежие записи остаются целиком, старые прореживаются до одной в день. */
function thinHistory(history) {
  if (history.length <= KEEP_RECENT) return history;
  const recent = history.slice(-KEEP_RECENT);
  const byDay = new Map();
  for (const entry of history.slice(0, -KEEP_RECENT)) byDay.set(dayKey(entry.t), entry);
  return Array.from(byDay.values()).slice(-KEEP_DAYS).concat(recent);
}

function pushEntry(history, entry) {
  history.push(entry);
  return thinHistory(history);
}

function latest(history) {
  return history.length ? history[history.length - 1] : null;
}

/** Текущее значение и разница с предыдущим обновлением. */
function reading(history, key) {
  const now = latest(history);
  const value = now ? now[key] : null;
  const before = history.length > 1 ? history[history.length - 2] : null;
  const diff = value !== null && before && before[key] !== null ? value - before[key] : null;
  return { value, diff, since: before ? before.t : null };
}

function videoTime(video) {
  const d = toDate(video.publishedAt);
  return d ? d.getTime() : 0;
}

function sortedVideos(data) {
  return data.videos.slice().sort((a, b) => videoTime(b) - videoTime(a));
}

/** Видео для виджетов: без тех, что исчезли из публичного списка. */
function publicVideos(data) {
  return sortedVideos(data).filter((v) => !v.missing);
}

function videoTitle(video) {
  return video.title || "Без описания";
}

function applyUser(data, user, at) {
  data.openId = typeof user.open_id === "string" ? user.open_id : data.openId;
  data.displayName = cleanText(user.display_name, 60) || data.displayName;
  data.account = pushEntry(data.account, {
    t: at,
    source: "api",
    followers: count(user.follower_count),
    following: count(user.following_count),
    likes: count(user.likes_count),
    videos: count(user.video_count),
  });
}

function applyVideos(data, list, complete, at) {
  const returned = new Set();
  let oldest = Infinity;
  for (const item of list) {
    if (!item || !item.id) continue;
    const id = String(item.id);
    returned.add(id);
    const created = count(item.create_time);
    if (created) oldest = Math.min(oldest, created * 1000);
    let video = data.videos.find((v) => v.id === id);
    if (!video) {
      video = { id, title: "", url: null, publishedAt: null, source: "api", missing: false, history: [] };
      data.videos.push(video);
    }
    video.source = "api";
    video.missing = false;
    video.title = cleanText(item.title, 300) || cleanText(item.video_description, 300) || video.title;
    video.url = tiktokURL(item.share_url) || video.url;
    if (created) video.publishedAt = new Date(created * 1000).toISOString();
    video.history = pushEntry(video.history, {
      t: at,
      source: "api",
      views: count(item.view_count),
      likes: count(item.like_count),
      comments: count(item.comment_count),
      shares: count(item.share_count),
    });
  }
  // Видео из охваченного периода, которых больше нет в ответе, удалены или скрыты.
  // Пустой ответ целиком не трактуем как удаление всех видео.
  if (!returned.size) return;
  for (const video of data.videos) {
    if (video.source !== "api" || returned.has(video.id)) continue;
    if (complete || videoTime(video) > oldest) video.missing = true;
  }
}

// ───────────────────────────── Хранилище ─────────────────────────────

const fm = FileManager.local();
const ROOT = fm.joinPath(fm.documentsDirectory(), "creators-grimoire");
const BACKUPS = fm.joinPath(ROOT, "backups");
const CACHE = fm.joinPath(ROOT, "cache");
const DATA_FILE = fm.joinPath(ROOT, "grimoire.json");
const TEMP_FILE = fm.joinPath(ROOT, "grimoire.tmp.json");
const LAST_FILE = fm.joinPath(ROOT, "grimoire.bak.json");

function ensureFolders() {
  for (const path of [ROOT, BACKUPS, CACHE]) {
    if (!fm.fileExists(path)) fm.createDirectory(path, true);
  }
}

function readJournal(path) {
  const text = fm.readString(path);
  if (typeof text !== "string" || !text) throw new GrimoireError("format", "Файл пуст или недоступен.");
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    throw new GrimoireError("format", "Файл повреждён: это не JSON.");
  }
  return normalizeData(raw);
}

function tryReadJournal(path) {
  try {
    return fm.fileExists(path) ? readJournal(path) : null;
  } catch (e) {
    return null;
  }
}

function dailyBackups() {
  return fm
    .listContents(BACKUPS)
    .filter((name) => /^grimoire-\d{4}-\d{2}-\d{2}\.json$/.test(name))
    .sort()
    .reverse();
}

/**
 * Читает журнал; при повреждении берёт самую свежую исправную копию.
 * origin: "main" | "new" | "backup" | "lost" (файлы есть, но ни один не читается).
 */
function loadJournal() {
  ensureFolders();
  const mainExists = fm.fileExists(DATA_FILE);
  if (mainExists) {
    const data = tryReadJournal(DATA_FILE);
    if (data) return { data, origin: "main" };
  }
  const copies = [TEMP_FILE, LAST_FILE].concat(dailyBackups().map((name) => fm.joinPath(BACKUPS, name)));
  let anyCopy = false;
  for (const path of copies) {
    if (!fm.fileExists(path)) continue;
    anyCopy = true;
    const data = tryReadJournal(path);
    if (data) return { data, origin: "backup" };
  }
  return { data: emptyData(), origin: mainExists || anyCopy ? "lost" : "new" };
}

function replaceFile(from, to) {
  if (fm.fileExists(to)) fm.remove(to);
  fm.copy(from, to);
}

function saveJournal(data) {
  ensureFolders();
  const text = JSON.stringify(data);
  fm.writeString(TEMP_FILE, text);
  if (fm.readString(TEMP_FILE) !== text) {
    throw new GrimoireError("storage", "Не удалось записать журнал. Проверьте свободное место на iPhone.");
  }
  if (fm.fileExists(DATA_FILE)) {
    if (tryReadJournal(DATA_FILE)) {
      replaceFile(DATA_FILE, LAST_FILE);
      const daily = fm.joinPath(BACKUPS, `grimoire-${dayKey(new Date())}.json`);
      if (!fm.fileExists(daily)) fm.copy(DATA_FILE, daily);
      for (const name of dailyBackups().slice(KEEP_DAILY_BACKUPS)) fm.remove(fm.joinPath(BACKUPS, name));
    } else {
      // Повреждённый файл не удаляем, а откладываем в сторону.
      replaceFile(DATA_FILE, fm.joinPath(BACKUPS, "corrupted.json"));
    }
    fm.remove(DATA_FILE);
  }
  fm.move(TEMP_FILE, DATA_FILE);
}

/** Перечитать журнал с диска, изменить и сохранить (виджет мог обновить его параллельно). */
function mutate(change) {
  const { data, origin } = loadJournal();
  if (origin === "lost" && config.runsInWidget) {
    throw new GrimoireError("storage", "Журнал не читается. Откройте скрипт в Scriptable.");
  }
  change(data);
  saveJournal(data);
  return data;
}

// ───────────────────────────── Keychain ─────────────────────────────

function readSecret(key) {
  try {
    if (!Keychain.contains(key)) return null;
    const value = JSON.parse(Keychain.get(key));
    return value && typeof value === "object" ? value : null;
  } catch (e) {
    return null;
  }
}

function writeSecret(key, value) {
  Keychain.set(key, JSON.stringify(value));
}

function removeSecret(key) {
  if (Keychain.contains(key)) Keychain.remove(key);
}

function loadAuth() {
  return readSecret(KEY_AUTH) || {};
}

function isConnected() {
  return Boolean(loadAuth().refreshToken);
}

// ───────────────────────────── SHA-256 (для PKCE) ─────────────────────────────

/** SHA-256 ASCII-строки в hex. TikTok ждёт code_challenge именно в hex. */
function sha256Hex(ascii) {
  const primes = [];
  for (let n = 2; primes.length < 64; n++) {
    if (primes.every((p) => n % p !== 0)) primes.push(n);
  }
  const frac = (x) => Math.floor((x - Math.floor(x)) * 4294967296) | 0;
  const k = primes.map((p) => frac(Math.cbrt(p)));
  const hash = primes.slice(0, 8).map((p) => frac(Math.sqrt(p)));
  const bytes = Array.from(ascii, (ch) => ch.charCodeAt(0));
  const bitLength = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(Math.floor(bitLength / Math.pow(256, i)) & 255);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let offset = 0; offset < bytes.length; offset += 64) {
    const w = [];
    for (let i = 0; i < 64; i++) {
      if (i < 16) {
        const j = offset + i * 4;
        w[i] = (bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3];
      } else {
        const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
    }
    let [a, b, c, d, e, f, g, h] = hash;
    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const t1 = (h + s1 + ((e & f) ^ (~e & g)) + k[i] + w[i]) | 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const t2 = (s0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, h].forEach((value, i) => {
      hash[i] = (hash[i] + value) | 0;
    });
  }
  return hash.map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
}

// ───────────────────────────── TikTok API v2 ─────────────────────────────
// Документация: https://developers.tiktok.com/doc/tiktok-api-v2-get-user-info
//               https://developers.tiktok.com/doc/tiktok-api-v2-video-list
//               https://developers.tiktok.com/doc/login-kit-desktop

const AUTHORIZE_URL = "https://www.tiktok.com/v2/auth/authorize/";
const API_URL = "https://open.tiktokapis.com/v2";
const USER_API_FIELDS = "open_id,display_name,follower_count,following_count,likes_count,video_count";
const VIDEO_API_FIELDS =
  "id,title,video_description,create_time,share_url,view_count,like_count,comment_count,share_count";

function encodeForm(params) {
  return Object.keys(params)
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(params[key])}`)
    .join("&");
}

async function sendRequest(url, method, headers, body, timeout) {
  const request = new Request(url);
  request.method = method;
  request.headers = headers;
  request.timeoutInterval = timeout;
  if (body !== null) request.body = body;
  let text;
  try {
    text = await request.loadString();
  } catch (e) {
    throw new GrimoireError("network", "Нет связи с TikTok. Проверьте интернет и попробуйте ещё раз.");
  }
  const status = request.response ? request.response.statusCode : 0;
  let json = null;
  try {
    json = text ? JSON.parse(text) : {};
  } catch (e) {
    throw new GrimoireError("server", `TikTok вернул непонятный ответ (HTTP ${status}). Попробуйте позже.`);
  }
  return { status, json: json && typeof json === "object" ? json : {} };
}

async function oauthRequest(path, params, timeout) {
  const { status, json } = await sendRequest(
    `${API_URL}/oauth/${path}/`,
    "POST",
    { "Content-Type": "application/x-www-form-urlencoded", "Cache-Control": "no-cache" },
    encodeForm(params),
    timeout
  );
  if (json.error || status >= 400) {
    const code = typeof json.error === "string" ? json.error : "unknown";
    throw new GrimoireError(
      status >= 500 ? "server" : "oauth",
      `TikTok отклонил запрос авторизации: ${cleanText(json.error_description, 200) || code} (HTTP ${status}).`
    );
  }
  return json;
}

function storeTokens(json) {
  if (typeof json.access_token !== "string" || typeof json.refresh_token !== "string") {
    throw new GrimoireError("oauth", "TikTok не вернул токен доступа.");
  }
  const now = Date.now();
  const auth = loadAuth();
  auth.accessToken = json.access_token;
  auth.refreshToken = json.refresh_token;
  auth.accessExpires = now + (Number(json.expires_in) || 0) * 1000;
  auth.refreshExpires = now + (Number(json.refresh_expires_in) || 0) * 1000;
  auth.openId = typeof json.open_id === "string" ? json.open_id : auth.openId;
  auth.scope = typeof json.scope === "string" ? json.scope : auth.scope;
  writeSecret(KEY_AUTH, auth);
  return auth;
}

async function accessToken(force, timeout) {
  const auth = loadAuth();
  if (!auth.refreshToken) throw new GrimoireError("auth", "TikTok не подключён.");
  if (!force && auth.accessToken && auth.accessExpires - Date.now() > 120000) return auth.accessToken;
  try {
    const json = await oauthRequest(
      "token",
      {
        client_key: auth.clientKey,
        client_secret: auth.clientSecret,
        grant_type: "refresh_token",
        refresh_token: auth.refreshToken,
      },
      timeout
    );
    return storeTokens(json).accessToken;
  } catch (e) {
    if (e.kind !== "oauth") throw e;
    // Refresh-токен одноразовый: его мог уже обновить виджет.
    const fresh = loadAuth();
    if (fresh.refreshToken && fresh.refreshToken !== auth.refreshToken) return fresh.accessToken;
    throw new GrimoireError("auth", `Доступ к TikTok истёк или отозван. Подключите аккаунт заново.\n\n${e.message}`);
  }
}

function apiError(code, message, status) {
  const detail = `${code || "unknown"}${message ? ": " + cleanText(message, 200) : ""} (HTTP ${status})`;
  if (code === "scope_not_authorized" || code === "scope_permission_missed") {
    return new GrimoireError(
      "scope",
      `Нет разрешения на эти данные. Проверьте scopes ${SCOPES.join(", ")} и подключите аккаунт заново.\n\n${detail}`
    );
  }
  if (code === "rate_limit_exceeded" || status === 429) {
    return new GrimoireError("limit", `Превышен лимит запросов TikTok. Подождите минуту.\n\n${detail}`);
  }
  if (code === "access_token_invalid") return new GrimoireError("token", `TikTok не принял токен.\n\n${detail}`);
  return new GrimoireError("server", `TikTok вернул ошибку: ${detail}`);
}

async function apiRequest(path, fields, method, body, timeout) {
  const url = `${API_URL}/${path}/?fields=${encodeURIComponent(fields)}`;
  for (let attempt = 0; ; attempt++) {
    const token = await accessToken(attempt > 0, timeout);
    const headers = { Authorization: `Bearer ${token}` };
    if (body !== null) headers["Content-Type"] = "application/json";
    const { status, json } = await sendRequest(url, method, headers, body, timeout);
    const code = json.error && json.error.code;
    if (code === "ok" && status < 400) return json.data || {};
    const error = apiError(code, json.error && json.error.message, status);
    if (error.kind !== "token" || attempt > 0) throw error;
  }
}

async function fetchVideos(maxPages, timeout) {
  const list = [];
  let cursor = null;
  for (let page = 0; page < maxPages; page++) {
    const body = { max_count: 20 };
    if (cursor !== null) body.cursor = cursor;
    const data = await apiRequest("video/list", VIDEO_API_FIELDS, "POST", JSON.stringify(body), timeout);
    if (Array.isArray(data.videos)) list.push(...data.videos);
    if (!data.has_more) return { list, complete: true };
    if (typeof data.cursor !== "number" || data.cursor === cursor) break;
    cursor = data.cursor;
  }
  return { list, complete: false };
}

/** Полное обновление через API. Частичный успех сохраняется, ошибки возвращаются списком. */
async function syncFromTikTok(maxPages, timeout) {
  const errors = [];
  let user = null;
  let videos = null;
  try {
    const data = await apiRequest("user/info", USER_API_FIELDS, "GET", null, timeout);
    if (!data.user || typeof data.user !== "object") {
      throw new GrimoireError("server", "TikTok не вернул данные профиля.");
    }
    user = data.user;
  } catch (e) {
    errors.push(e);
  }
  const fatal = errors.some((e) => e.kind === "network" || e.kind === "auth");
  if (!fatal) {
    try {
      videos = await fetchVideos(maxPages, timeout);
    } catch (e) {
      errors.push(e);
    }
  }
  const at = new Date().toISOString();
  const data = mutate((journal) => {
    if (user) applyUser(journal, user, at);
    if (videos) applyVideos(journal, videos.list, videos.complete, at);
    if (user || videos) journal.lastUpdate = { at, source: "api" };
    journal.lastError = errors.length ? { at, message: errors.map((e) => e.message).join("\n\n") } : null;
  });
  return { data, errors, updated: Boolean(user || videos) };
}

function buildAuthorizeURL(clientKey, pending) {
  return `${AUTHORIZE_URL}?${encodeForm({
    client_key: clientKey,
    response_type: "code",
    scope: SCOPES.join(","),
    redirect_uri: REDIRECT_URI,
    state: pending.state,
    code_challenge: sha256Hex(pending.verifier),
    code_challenge_method: "S256",
  })}`;
}

function newPending() {
  const random = () => UUID.string().replace(/-/g, "").toLowerCase();
  return { state: random(), verifier: random() + random() };
}

/** Достаёт code из адреса, на который TikTok перенаправил браузер. */
function parseCallback(text, state) {
  const params = {};
  const query = String(text || "").trim().replace(/^[^?]*\?/, "").replace(/#.*$/, "");
  for (const part of query.split("&")) {
    const at = part.indexOf("=");
    if (at < 1) continue;
    try {
      params[part.slice(0, at)] = decodeURIComponent(part.slice(at + 1).replace(/\+/g, " "));
    } catch (e) {
      // Некорректно закодированный параметр пропускаем.
    }
  }
  if (params.error) {
    throw new GrimoireError("oauth", `TikTok не выдал доступ: ${params.error_description || params.error}`);
  }
  if (!params.code) {
    throw new GrimoireError("oauth", "В скопированном тексте нет кода. Нужен полный адрес, начинающийся с " + REDIRECT_URI);
  }
  if (params.state !== state) {
    throw new GrimoireError("oauth", "Адрес относится к другой попытке входа. Откройте страницу входа ещё раз.");
  }
  return params.code;
}

async function exchangeCode(code, pending) {
  const auth = loadAuth();
  const json = await oauthRequest(
    "token",
    {
      client_key: auth.clientKey,
      client_secret: auth.clientSecret,
      code,
      grant_type: "authorization_code",
      redirect_uri: REDIRECT_URI,
      code_verifier: pending.verifier,
    },
    30
  );
  return storeTokens(json);
}

// ───────────────────────────── Пиксельная графика ─────────────────────────────

// Шрифт 5×7: каждый символ строки — ряд пикселей в base-32.
const GLYPHS = {
  A: "ehhvhhh", B: "uhhuhhu", C: "ehggghe", D: "uhhhhhu", E: "vgguggv", F: "vgguggg", G: "ehgnhhe",
  H: "hhhvhhh", I: "e44444e", J: "72222ic", K: "hikokih", L: "ggggggv", M: "hrllhhh", N: "hhpljhh",
  O: "ehhhhhe", P: "uhhuggg", Q: "ehhhlid", R: "uhhukih", S: "fgge11u", T: "v444444", U: "hhhhhhe",
  V: "hhhhha4", W: "hhhllla", X: "hha4ahh", Y: "hha4444", Z: "v1248gv",
  0: "ejlllpe", 1: "4c4444e", 2: "eh168gv", 3: "u11e11u", 4: "26aiv22", 5: "vgu11he", 6: "68guhhe",
  7: "v124888", 8: "ehhehhe", 9: "ehhf12c",
  ".": "00000cc", ",": "0000c48", "/": "11248gg", "+": "044v440", "-": "000e000", "'": "c480000", ":": "0cc0cc0",
};

const colorCache = {};
function color(hex) {
  if (!colorCache[hex]) colorCache[hex] = new Color(hex);
  return colorCache[hex];
}

function glyph(ch) {
  const rows = Array.from(GLYPHS[ch] || GLYPHS["-"], (r) => parseInt(r, 32));
  const mask = rows.reduce((a, b) => a | b, 0);
  let left = 0;
  while (!(mask & (16 >> left))) left++;
  let right = 4;
  while (!(mask & (16 >> right))) right--;
  return { rows, left, width: right - left + 1 };
}

function pixelTextWidth(text) {
  let width = 0;
  for (const ch of text) width += ch === " " ? 3 : glyph(ch).width + 1;
  return Math.max(0, width - 1);
}

/** Холст низкого разрешения; каждый пиксель становится квадратом размера cell. */
class PixelCanvas {
  constructor(width, height, fill) {
    this.width = Math.max(1, Math.round(width));
    this.height = Math.max(1, Math.round(height));
    this.cells = new Array(this.width * this.height).fill(fill || null);
  }

  set(x, y, hex) {
    if (x >= 0 && y >= 0 && x < this.width && y < this.height) this.cells[y * this.width + x] = hex;
  }

  rect(x, y, w, h, hex) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, hex);
  }

  text(text, x, y, hex, lowerHex) {
    let cursor = x;
    for (const ch of text) {
      if (ch === " ") {
        cursor += 3;
        continue;
      }
      const { rows, left, width } = glyph(ch);
      rows.forEach((row, j) => {
        for (let i = 0; i < width; i++) {
          if (row & (16 >> (i + left))) this.set(cursor + i, y + j, lowerHex && j > 3 ? lowerHex : hex);
        }
      });
      cursor += width + 1;
    }
  }

  /** Рисует холст, склеивая одинаковые соседние пиксели в полосы. */
  blit(ctx, ox, oy, cell) {
    const runs = new Map();
    for (let y = 0; y < this.height; y++) {
      let x = 0;
      while (x < this.width) {
        const hex = this.cells[y * this.width + x];
        let end = x + 1;
        while (end < this.width && this.cells[y * this.width + end] === hex) end++;
        if (hex) {
          if (!runs.has(hex)) runs.set(hex, []);
          runs.get(hex).push([x, y, end - x]);
        }
        x = end;
      }
    }
    for (const [hex, list] of runs) {
      ctx.setFillColor(color(hex));
      for (const [x, y, w] of list) ctx.fillRect(new Rect(ox + x * cell, oy + y * cell, w * cell, cell));
    }
  }
}

function newContext(width, height, opaque) {
  const ctx = new DrawContext();
  ctx.size = new Size(width, height);
  ctx.respectScreenScale = true;
  ctx.opaque = opaque;
  return ctx;
}

function drawPixelText(ctx, text, x, y, cell, hex, lowerHex) {
  const canvas = new PixelCanvas(pixelTextWidth(text), 7, null);
  canvas.text(text, 0, 0, hex, lowerHex);
  canvas.blit(ctx, x, y, cell);
}

/** Число пиксельным шрифтом: полная запись, а если не помещается — компактная. */
function fitNumber(value, maxWidth, cells) {
  const full = formatFull(value);
  for (const cell of cells) if (pixelTextWidth(full) * cell <= maxWidth) return { text: full, cell };
  const compact = formatCompact(value);
  for (const cell of cells) if (pixelTextWidth(compact) * cell <= maxWidth) return { text: compact, cell };
  return { text: compact, cell: maxWidth / pixelTextWidth(compact) };
}

function randomizer(seed) {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Руины собора под багровой луной. Рисунок строится кодом, без внешних картинок. */
function paintRuins(canvas, dim, titleRows) {
  const { width: w, height: h } = canvas;
  const random = randomizer(1347);
  const tone = dim
    ? { sky: ["#0b090c", "#100c11", "#1a0e12", "#241014"], moon: "#271317", moonLit: "#30181a", far: "#130f14", wall: "#191519", lit: "#231d21", dark: "#0e0b0f", ground: "#0b090c", glow: "#36201b" }
    : { sky: ["#0b090c", "#160f16", "#2a1218", "#431a1c"], moon: "#8a3a2c", moonLit: "#b5583c", far: "#1c1319", wall: "#2b262c", lit: "#443c42", dark: "#161217", ground: "#0b090c", glow: "#d99a4a" };
  const ground = h - Math.max(3, Math.round(h * 0.07));
  const scale = Math.min(1.25, Math.max(0.6, Math.min(h * 0.55, 42) / 34));
  const s = (n) => Math.max(1, Math.round(n * scale));

  for (let y = 0; y < h; y++) {
    const level = Math.pow(Math.min(1, y / ground), 1.5) * (tone.sky.length - 1);
    for (let x = 0; x < w; x++) {
      const step = level - Math.floor(level) > (BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16 ? 1 : 0;
      canvas.set(x, y, tone.sky[Math.min(tone.sky.length - 1, Math.floor(level) + step)]);
    }
  }
  for (let i = 0; i < (w * h) / 220; i++) {
    const sx = Math.floor(random() * w);
    const sy = Math.floor(random() * ground * 0.6);
    if (!titleRows || sy < 3 || sy > titleRows) canvas.set(sx, sy, dim ? "#1f1a20" : "#6b6468");
  }

  const radius = s(10);
  const mx = Math.round(w * 0.74);
  const my = ground - s(dim ? 25 : 18);
  for (let y = -radius; y <= radius; y++) {
    for (let x = -radius; x <= radius; x++) {
      const d = x * x + y * y;
      if (d > radius * radius) continue;
      const lit = (x + y) / radius + ((BAYER[((y & 3) * 4) + (x & 3)] / 16) * 0.9 - 0.45) < 0;
      canvas.set(mx + x, my + y, lit ? tone.moonLit : tone.moon);
    }
  }

  let ridge = s(9);
  for (let x = 0; x < w; x++) {
    if (random() < 0.45) ridge += random() < 0.5 ? -1 : 1;
    ridge = Math.max(s(5), Math.min(s(13), ridge));
    canvas.rect(x, ground - ridge, 1, ridge, tone.far);
  }

  const block = (x, top, bw) => {
    for (let i = 0; i < bw; i++) {
      const chip = random() < 0.35 ? 1 : 0;
      canvas.rect(x + i, top + chip, 1, ground - top - chip, i < 1 ? tone.lit : i >= bw - 1 ? tone.dark : tone.wall);
    }
    for (let y = top + 3; y < ground; y += 3) {
      for (let i = 1; i < bw - 1; i++) if (random() < 0.22) canvas.set(x + i, y, tone.dark);
    }
  };
  const arch = (x, base, aw, ah, hex) => {
    const half = aw / 2;
    for (let j = 0; j < ah; j++) {
      const fromTop = j + 1;
      const inset = fromTop < half + 1 ? Math.round(half - half * Math.sqrt(fromTop / (half + 1))) : 0;
      canvas.rect(x + inset, base - ah + j, aw - inset * 2, 1, hex);
    }
  };
  const spire = (x, top, bw, height) => {
    for (let j = 0; j < height; j++) {
      const inset = Math.floor(((height - j) / height) * (bw / 2));
      canvas.rect(x + inset, top - height + j, bw - inset * 2, 1, j % 3 === 2 ? tone.dark : tone.wall);
      canvas.set(x + inset, top - height + j, tone.lit);
    }
    canvas.rect(x + Math.floor(bw / 2), top - height - 3, 1, 4, tone.lit);
    canvas.rect(x + Math.floor(bw / 2) - 1, top - height - 2, 3, 1, tone.lit);
  };

  // Западный фасад: башня со шпилем, стена с арками, обломанная башня.
  const x0 = Math.round(w * 0.07);
  block(x0, ground - s(20), s(8));
  spire(x0, ground - s(20), s(8), s(10));
  arch(x0 + s(3), ground - s(12), Math.max(2, s(2)), s(5), tone.glow);
  let x = x0 + s(8);
  [15, 13, 10].forEach((height) => {
    block(x, ground - s(height), s(9));
    arch(x + s(2), ground, s(5), s(height - 4), tone.sky[2]);
    x += s(9);
  });
  block(x, ground - s(17), s(6));
  arch(x + s(2), ground - s(9), Math.max(2, s(2)), s(4), tone.ground);

  // Восточные колонны и одинокая арка.
  let cx = Math.round(w * 0.62);
  [9, 5, 12].forEach((height) => {
    canvas.rect(cx, ground - s(height), s(3), s(height), tone.wall);
    canvas.rect(cx, ground - s(height), 1, s(height), tone.lit);
    canvas.rect(cx - 1, ground - 1, s(3) + 2, 1, tone.lit);
    cx += s(8);
  });
  const ax = Math.round(w * 0.86);
  block(ax, ground - s(15), s(11));
  arch(ax + s(3), ground, s(6), s(11), tone.sky[2]);

  canvas.rect(0, ground, w, h - ground, tone.ground);
  for (let i = 0; i < w; i++) {
    if (random() < 0.4) canvas.set(i, ground - 1, tone.ground);
    if (random() < 0.12) canvas.rect(i, ground - 3, 1, 3, tone.ground);
  }
}

/** Рамка страницы гримуара: камень, тусклое золото, рубиновые углы. */
function drawFrame(ctx, x, y, w, h, seed) {
  const p = 2;
  const fill = (hex, a, b, c, d) => {
    ctx.setFillColor(color(hex));
    ctx.fillRect(new Rect(a, b, c, d));
  };
  fill(C.stoneDark, x, y, w, h);
  const random = randomizer(seed * 7919 + 13);
  ctx.setFillColor(color("#231e25"));
  for (let i = 0; i < (w * h) / 420; i++) {
    const nx = x + p * 3 + Math.floor((random() * (w - p * 8)) / p) * p;
    const ny = y + p * 3 + Math.floor((random() * (h - p * 7)) / p) * p;
    ctx.fillRect(new Rect(nx, ny, random() < 0.3 ? p * 2 : p, p));
  }
  fill(C.goldDark, x + p, y, w - p * 2, p);
  fill(C.goldDark, x + p, y + h - p, w - p * 2, p);
  fill(C.goldDark, x, y + p, p, h - p * 2);
  fill(C.goldDark, x + w - p, y + p, p, h - p * 2);
  for (const cx of [x + p, x + w - p * 3]) {
    for (const cy of [y + p, y + h - p * 3]) {
      fill(C.blood, cx, cy, p * 2, p * 2);
      fill(C.gold, cx, cy, p, p);
    }
  }
}

function drawLabel(ctx, text, x, y, w, h, font, hex, align) {
  ctx.setFont(font);
  ctx.setTextColor(color(hex));
  if (align === "center") ctx.setTextAlignedCenter();
  else if (align === "right") ctx.setTextAlignedRight();
  else ctx.setTextAlignedLeft();
  ctx.drawTextInRect(text, new Rect(x, y, w, h));
}

const serif = (size) => new Font("Georgia-Bold", size);
const mono = (size) => new Font("Menlo-Regular", size);
const monoBold = (size) => new Font("Menlo-Bold", size);

function deltaColor(diff) {
  return diff > 0 ? C.gold : diff < 0 ? C.ember : C.grey;
}

// ───────────────────────────── Экраны приложения ─────────────────────────────

function contentWidth() {
  const size = Device.screenSize();
  return Math.min(480, Math.min(size.width, size.height) - 32);
}

function bannerImage() {
  const cell = 3;
  const cols = Math.floor(contentWidth() / cell);
  const rows = 74;
  const canvas = new PixelCanvas(cols, rows, C.ink);
  paintRuins(canvas, false, 32);
  const small = "THE CREATOR'S";
  const sx = Math.round((cols - pixelTextWidth(small)) / 2);
  canvas.text(small, sx + 1, 6, C.ink);
  canvas.text(small, sx, 5, C.bone, C.ash);
  const ctx = newContext(cols * cell, rows * cell, true);
  canvas.blit(ctx, 0, 0, cell);
  const big = "GRIMOIRE";
  const bigCell = Math.min(6, Math.floor((cols * cell - 24) / pixelTextWidth(big)));
  const bx = Math.round((cols * cell - pixelTextWidth(big) * bigCell) / 2);
  drawPixelText(ctx, big, bx + 3, 15 * cell + 3, bigCell, C.ink);
  drawPixelText(ctx, big, bx, 15 * cell, bigCell, C.gold, "#9a7436");
  return { image: ctx.getImage(), height: rows * cell };
}

function statsImage(data) {
  const width = contentWidth();
  const gap = 8;
  const tileW = (width - gap) / 2;
  const tileH = 82;
  const ctx = newContext(width, tileH * 2 + gap, true);
  ctx.setFillColor(color(C.ink));
  ctx.fillRect(new Rect(0, 0, width, tileH * 2 + gap));
  ACCOUNT_FIELDS.forEach(([key, label], i) => {
    const x = (i % 2) * (tileW + gap);
    const y = Math.floor(i / 2) * (tileH + gap);
    const { value, diff } = reading(data.account, key);
    drawFrame(ctx, x, y, tileW, tileH, i + 1);
    const inner = tileW - 24;
    const caption = label.toUpperCase();
    const captionCell = Math.min(1.7, inner / pixelTextWidth(caption));
    drawPixelText(ctx, caption, x + 12, y + 12, captionCell, C.ash);
    const number = fitNumber(value, inner, [3, 2.5, 2]);
    drawPixelText(ctx, number.text, x + 12, y + 32, number.cell, value === null ? C.grey : C.bone);
    const change = diff !== null ? formatDelta(diff) : value !== null ? "пока не с чем сравнить" : "";
    drawLabel(ctx, change, x + 12, y + 59, inner, 15, mono(11), diff === null ? C.grey : deltaColor(diff));
  });
  return { image: ctx.getImage(), height: tileH * 2 + gap };
}

function videoImage(video, number) {
  const width = contentWidth();
  const height = 124;
  const ctx = newContext(width, height, true);
  drawFrame(ctx, 0, 0, width, height, number + 11);
  const inner = width - 28;
  const title = clip(videoTitle(video), Math.floor(inner / 9) * 2 - 6);
  drawLabel(ctx, title, 14, 10, inner, 38, serif(14), video.missing ? C.grey : C.bone);
  const status = video.missing ? " · нет в публичном списке" : "";
  drawLabel(ctx, formatDate(video.publishedAt) + status, 14, 50, inner, 15, mono(11), video.missing ? C.ember : C.grey);
  const column = inner / 4;
  VIDEO_FIELDS.forEach(([key, label], i) => {
    const { value, diff } = reading(video.history, key);
    const x = 14 + column * i;
    drawLabel(ctx, label, x, 70, column - 4, 13, mono(10), C.ash);
    const fitted = fitNumber(value, column - 12, i === 0 ? [2.2, 2] : [2, 1.7]);
    drawPixelText(ctx, fitted.text, x, 86, fitted.cell, value === null ? C.grey : i === 0 ? C.gold : C.bone);
    if (diff !== null) drawLabel(ctx, formatDelta(diff, true), x, 104, column - 4, 13, mono(10), deltaColor(diff));
  });
  return { image: ctx.getImage(), height };
}

function buttonImage(title, primary) {
  const width = contentWidth();
  const height = 44;
  const ctx = newContext(width, height, true);
  drawFrame(ctx, 0, 0, width, height, primary ? 3 : 5);
  if (primary) {
    ctx.setFillColor(color(C.blood));
    ctx.fillRect(new Rect(6, 6, width - 12, height - 12));
  }
  drawLabel(ctx, title, 8, 12, width - 16, 22, serif(15), primary ? C.bone : C.gold, "center");
  return { image: ctx.getImage(), height };
}

/** picture: { image, height }. Высота в точках: Image.size в Scriptable измеряется в пикселях. */
function addImageRow(table, picture, onSelect) {
  const row = new UITableRow();
  row.height = picture.height + 8;
  row.backgroundColor = color(C.ink);
  row.dismissOnSelect = false;
  row.addImage(picture.image).centerAligned();
  if (onSelect) row.onSelect = onSelect;
  table.addRow(row);
}

function addTextRow(table, title, subtitle, options) {
  const o = options || {};
  const row = new UITableRow();
  row.height = o.height || (subtitle ? 52 : 34);
  row.backgroundColor = color(C.ink);
  row.dismissOnSelect = false;
  const cell = row.addText(title, subtitle || undefined);
  cell.titleFont = o.font || mono(12);
  cell.titleColor = color(o.color || C.ash);
  cell.subtitleFont = mono(11);
  cell.subtitleColor = color(o.subColor || C.grey);
  if (o.center) cell.centerAligned();
  if (o.onSelect) row.onSelect = o.onSelect;
  table.addRow(row);
}

function addFiller(table, rows) {
  for (let i = 0; i < rows; i++) addTextRow(table, " ", null, { height: 90 });
}

// ───────────────────────────── Диалоги ─────────────────────────────

async function notify(title, message) {
  const alert = new Alert();
  alert.title = title;
  alert.message = message;
  alert.addCancelAction("Понятно");
  await alert.presentAlert();
}

async function confirm(title, message, action, destructive) {
  const alert = new Alert();
  alert.title = title;
  alert.message = message;
  if (destructive) alert.addDestructiveAction(action);
  else alert.addAction(action);
  alert.addCancelAction("Отмена");
  return (await alert.presentAlert()) === 0;
}

/** Меню действий. items: [название, обработчик, опасное?]. */
async function choose(title, message, items) {
  const alert = new Alert();
  alert.title = title;
  if (message) alert.message = message;
  for (const [label, , danger] of items) {
    if (danger) alert.addDestructiveAction(label);
    else alert.addAction(label);
  }
  alert.addCancelAction("Закрыть");
  const index = await alert.presentSheet();
  if (index >= 0 && index < items.length) await items[index][1]();
}

/**
 * Форма с числами. Повторяется, пока все значения не распознаны.
 * Возвращает { action, values, texts }; action = -1 при отмене.
 */
async function askNumbers(title, message, textFields, numberFields, current, actions, cancelLabel) {
  let typed = null;
  let problem = "";
  for (;;) {
    const alert = new Alert();
    alert.title = title;
    alert.message = (problem ? `⚠︎ ${problem}\n\n` : "") + message;
    textFields.forEach(([label, value], i) => {
      alert.addTextField(label, typed ? typed[i] : value);
    });
    numberFields.forEach(([key, label], i) => {
      const value = current ? current[key] : null;
      const text = typed ? typed[textFields.length + i] : value === null ? "" : String(value);
      alert.addTextField(label, text).setNumbersAndPunctuationKeyboard();
    });
    for (const action of actions) alert.addAction(action);
    alert.addCancelAction(cancelLabel || "Отмена");
    const action = await alert.presentAlert();
    if (action !== 0) return { action, values: null, texts: null };
    typed = textFields.concat(numberFields).map((_, i) => alert.textFieldValue(i) || "");
    const values = {};
    const wrong = [];
    numberFields.forEach(([key, label], i) => {
      values[key] = parseCount(typed[textFields.length + i]);
      if (values[key] === undefined) wrong.push(label);
    });
    if (!wrong.length) return { action, values, texts: typed.slice(0, textFields.length) };
    problem = `Не удалось прочитать: ${wrong.join(", ")}. Примеры: 1234, 1 234, 12.3K, 1.2M.`;
  }
}

const NUMBERS_HINT = "Можно вводить 1234, 12.3K или 1.2M. Пустое поле означает N/A.";

async function editAccount() {
  const current = latest(loadJournal().data.account);
  const answer = await askNumbers(
    "Статистика аккаунта",
    `Порядок полей: Followers, Following, Total Likes, Total Videos.\n${NUMBERS_HINT}`,
    [],
    ACCOUNT_FIELDS,
    current,
    ["Сохранить"]
  );
  if (answer.action !== 0) return;
  saveManualAccount(answer.values, new Date().toISOString());
}

function saveManualAccount(values, at) {
  mutate((data) => {
    data.account = pushEntry(data.account, Object.assign({ t: at, source: "manual" }, values));
    data.lastUpdate = { at, source: "manual" };
  });
}

function saveManualVideo(id, values, at) {
  mutate((data) => {
    const video = data.videos.find((v) => v.id === id);
    if (!video) throw new GrimoireError("data", "Это видео уже удалено из журнала.");
    video.history = pushEntry(video.history, Object.assign({ t: at, source: "manual" }, values));
    data.lastUpdate = { at, source: "manual" };
  });
}

async function askPublishDate(current) {
  const alert = new Alert();
  alert.title = "Дата публикации";
  alert.message = `Сейчас: ${formatDateTime(current)}`;
  alert.addAction("Выбрать дату");
  alert.addCancelAction("Оставить как есть");
  if ((await alert.presentAlert()) !== 0) return current;
  try {
    const picker = new DatePicker();
    picker.initialDate = toDate(current) || new Date();
    const picked = await picker.pickDateAndTime();
    return toDate(picked) ? picked.toISOString() : current;
  } catch (e) {
    return current; // Выбор даты отменён.
  }
}

const VIDEO_TEXT_HINT = "Порядок полей: описание, ссылка TikTok, Views, Likes, Comments, Shares.";

/** Проверка ссылки: пустая допустима, чужой сайт — нет. */
async function checkedURL(text) {
  const trimmed = text.trim();
  if (!trimmed) return { ok: true, url: null };
  const url = tiktokURL(trimmed);
  if (url) return { ok: true, url };
  await notify("Ссылка не подходит", "Нужен адрес вида https://www.tiktok.com/@имя/video/123… Остальные данные не сохранены.");
  return { ok: false, url: null };
}

async function addVideo() {
  const answer = await askNumbers(
    "Новое видео",
    `${VIDEO_TEXT_HINT}\n${NUMBERS_HINT}`,
    [["Название или описание", ""], ["Ссылка https://www.tiktok.com/…", ""]],
    VIDEO_FIELDS,
    null,
    ["Далее"]
  );
  if (answer.action !== 0) return;
  const link = await checkedURL(answer.texts[1]);
  if (!link.ok) return;
  const at = new Date().toISOString();
  const id = videoIdFromURL(link.url) || `manual-${Date.now()}`;
  if (loadJournal().data.videos.some((v) => v.id === id)) {
    if (!(await confirm("Видео уже в журнале", "Записать введённые числа как новое обновление?", "Записать"))) return;
    saveManualVideo(id, answer.values, at);
    return;
  }
  const publishedAt = await askPublishDate(null);
  mutate((data) => {
    data.videos.push({
      id,
      title: cleanText(answer.texts[0], 300),
      url: link.url,
      publishedAt,
      source: "manual",
      missing: false,
      history: [Object.assign({ t: at, source: "manual" }, answer.values)],
    });
    data.lastUpdate = { at, source: "manual" };
  });
}

async function updateVideo(video) {
  const answer = await askNumbers(
    clip(videoTitle(video), 60),
    `Порядок полей: Views, Likes, Comments, Shares.\n${NUMBERS_HINT}`,
    [],
    VIDEO_FIELDS,
    latest(video.history),
    ["Сохранить"]
  );
  if (answer.action === 0) saveManualVideo(video.id, answer.values, new Date().toISOString());
}

async function editVideoInfo(video) {
  const alert = new Alert();
  alert.title = "Описание и ссылка";
  alert.addTextField("Название или описание", video.title);
  alert.addTextField("Ссылка https://www.tiktok.com/…", video.url || "").setURLKeyboard();
  alert.addAction("Далее");
  alert.addCancelAction("Отмена");
  if ((await alert.presentAlert()) !== 0) return;
  const title = cleanText(alert.textFieldValue(0) || "", 300);
  const link = await checkedURL(alert.textFieldValue(1) || "");
  if (!link.ok) return;
  const publishedAt = await askPublishDate(video.publishedAt);
  mutate((data) => {
    const target = data.videos.find((v) => v.id === video.id);
    if (target) Object.assign(target, { title, url: link.url, publishedAt });
  });
}

/** Быстрый ручной обход: аккаунт и пять последних видео подряд. */
async function manualRound() {
  const { data } = loadJournal();
  const at = new Date().toISOString();
  const videos = publicVideos(data).slice(0, 5);
  const total = videos.length + 1;
  const actions = ["Сохранить и дальше", "Пропустить"];
  const first = await askNumbers(
    `Аккаунт (1 из ${total})`,
    `Порядок полей: Followers, Following, Total Likes, Total Videos.\n${NUMBERS_HINT}`,
    [],
    ACCOUNT_FIELDS,
    latest(data.account),
    actions,
    "Закончить"
  );
  if (first.action === 0) saveManualAccount(first.values, at);
  else if (first.action !== 1) return;
  for (let i = 0; i < videos.length; i++) {
    const answer = await askNumbers(
      `${clip(videoTitle(videos[i]), 50)} (${i + 2} из ${total})`,
      `Порядок полей: Views, Likes, Comments, Shares.\n${NUMBERS_HINT}`,
      [],
      VIDEO_FIELDS,
      latest(videos[i].history),
      actions,
      "Закончить"
    );
    if (answer.action === 0) saveManualVideo(videos[i].id, answer.values, at);
    else if (answer.action !== 1) return;
  }
}

// ───────────────────────────── Подключение TikTok ─────────────────────────────

async function askCredentials() {
  const auth = loadAuth();
  const alert = new Alert();
  alert.title = "Ключи приложения TikTok";
  alert.message =
    "Client key и Client secret из раздела Sandbox вашего приложения на developers.tiktok.com. " +
    "Это не пароль от TikTok. Ключи хранятся в Keychain этого iPhone и передаются только TikTok.";
  alert.addTextField("Client key", auth.clientKey || "");
  alert.addSecureTextField("Client secret", "");
  alert.addAction("Сохранить");
  alert.addCancelAction("Отмена");
  if ((await alert.presentAlert()) !== 0) return false;
  const clientKey = (alert.textFieldValue(0) || "").trim();
  const typedSecret = (alert.textFieldValue(1) || "").trim();
  const clientSecret = typedSecret || (clientKey === auth.clientKey ? auth.clientSecret : "");
  if (!clientKey || !clientSecret) {
    await notify("Не сохранено", "Нужны оба значения: Client key и Client secret.");
    return false;
  }
  // Токены привязаны к приложению, поэтому с новыми ключами старые не годятся.
  if (clientKey === auth.clientKey) writeSecret(KEY_AUTH, Object.assign(auth, { clientSecret }));
  else writeSecret(KEY_AUTH, { clientKey, clientSecret });
  return true;
}

async function startLogin(copyOnly) {
  if (!loadAuth().clientSecret && !(await askCredentials())) return false;
  const pending = newPending();
  writeSecret(KEY_PENDING, pending);
  const url = buildAuthorizeURL(loadAuth().clientKey, pending);
  if (copyOnly) Pasteboard.copyString(url);
  else Safari.open(url);
  return finishLogin(
    copyOnly
      ? "Ссылка входа скопирована. Вставьте её в адресную строку браузера на iPhone или компьютере.\n\n"
      : ""
  );
}

async function finishLogin(intro) {
  const pending = readSecret(KEY_PENDING);
  if (!pending || !pending.verifier) {
    await notify("Вход не начат", "Сначала откройте страницу входа TikTok.");
    return false;
  }
  const alert = new Alert();
  alert.title = "Завершение входа";
  alert.message =
    `${intro || ""}После разрешения доступа браузер откроет адрес ${REDIRECT_URI}… и покажет, что страница недоступна. ` +
    "Так и должно быть. Скопируйте этот адрес целиком и вернитесь сюда.";
  alert.addAction("Вставить из буфера");
  alert.addAction("Вставить вручную");
  alert.addCancelAction("Позже");
  const action = await alert.presentAlert();
  if (action < 0) return false;
  let text;
  if (action === 0) {
    text = Pasteboard.pasteString();
  } else {
    const manual = new Alert();
    manual.title = "Адрес после входа";
    manual.addTextField(REDIRECT_URI + "?code=…", "").setURLKeyboard();
    manual.addAction("Готово");
    manual.addCancelAction("Отмена");
    if ((await manual.presentAlert()) !== 0) return false;
    text = manual.textFieldValue(0);
  }
  const code = parseCallback(text, pending.state);
  const previous = loadAuth();
  const auth = await exchangeCode(code, pending);
  removeSecret(KEY_PENDING);

  const journal = loadJournal().data;
  if (journal.openId && auth.openId && journal.openId !== auth.openId) {
    const fresh = await confirm(
      "Другой аккаунт TikTok",
      "Журнал ведётся для другого аккаунта. Начать новый? Старый останется в резервных копиях.",
      "Начать новый журнал",
      true
    );
    if (!fresh) {
      writeSecret(KEY_AUTH, previous);
      return false;
    }
    archiveJournal();
    saveJournal(emptyData());
  }
  const granted = String(auth.scope || "").split(",").map((s) => s.trim());
  const denied = SCOPES.filter((s) => !granted.includes(s));
  if (denied.length) {
    await notify("Доступ неполный", `TikTok не выдал разрешения: ${denied.join(", ")}. Часть данных останется N/A.`);
  }
  return true;
}

async function disconnect() {
  const ok = await confirm(
    "Отключить TikTok?",
    "Доступ будет отозван, ключи и токены удалены с iPhone. Журнал останется.",
    "Отключить",
    true
  );
  if (!ok) return;
  const auth = loadAuth();
  let revoked = false;
  try {
    const token = await accessToken(false, 20);
    await oauthRequest("revoke", { client_key: auth.clientKey, client_secret: auth.clientSecret, token }, 20);
    revoked = true;
  } catch (e) {
    revoked = false;
  }
  removeSecret(KEY_AUTH);
  removeSecret(KEY_PENDING);
  await notify(
    "TikTok отключён",
    revoked
      ? "Доступ отозван."
      : "Ключи удалены с iPhone, но отозвать доступ на стороне TikTok не удалось. Удалите приложение в настройках безопасности TikTok."
  );
}

// ───────────────────────────── Резервные копии ─────────────────────────────

/** Отдельная копия перед сбросом: ежедневная ротация её не удаляет. */
function archiveJournal() {
  ensureFolders();
  if (!tryReadJournal(DATA_FILE)) return;
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  replaceFile(DATA_FILE, fm.joinPath(BACKUPS, `archive-${stamp}.json`));
}

async function exportJournal() {
  const { data } = loadJournal();
  const name = `creators-grimoire-${dayKey(new Date())}.json`;
  const paths = await DocumentPicker.exportString(JSON.stringify(data, null, 2), name);
  if (paths && paths.length) await notify("Копия сохранена", "Ключи и токены TikTok в файл не попадают.");
}

async function replaceJournal(next, description) {
  const ok = await confirm(
    "Заменить журнал?",
    `${description}\n\nВидео: ${next.videos.length}\nПоследнее обновление: ${formatDateTime(next.lastUpdate && next.lastUpdate.at)}\n\n` +
      "Текущий журнал сохранится в резервных копиях.",
    "Заменить",
    true
  );
  if (!ok) return;
  archiveJournal();
  saveJournal(next);
}

async function importJournal() {
  const picked = await DocumentPicker.openFile();
  const path = Array.isArray(picked) ? picked[0] : picked;
  if (!path) return;
  await replaceJournal(readJournal(path), "Из выбранного файла.");
}

async function restoreJournal() {
  ensureFolders();
  const names = fm
    .listContents(BACKUPS)
    .filter((name) => /^(grimoire|archive)-.*\.json$/.test(name))
    .sort((a, b) => fm.modificationDate(fm.joinPath(BACKUPS, b)).getTime() - fm.modificationDate(fm.joinPath(BACKUPS, a)).getTime())
    .slice(0, 12);
  const files = [];
  const add = (label, path) => {
    const data = tryReadJournal(path);
    if (data) files.push([label, () => replaceJournal(data, label)]);
  };
  add("Перед последним изменением", LAST_FILE);
  for (const name of names) {
    const path = fm.joinPath(BACKUPS, name);
    const kind = name.startsWith("archive") ? "Архив" : "Ежедневная";
    add(`${kind} · ${formatDateTime(fm.modificationDate(path))}`, path);
  }
  if (!files.length) {
    await notify("Копий пока нет", "Они появятся после второго сохранения журнала.");
    return;
  }
  await choose("Локальные копии", "Выберите копию для восстановления.", files);
}

async function clearJournal() {
  if (!(await confirm("Очистить журнал?", "Копия останется в резервных копиях.", "Очистить", true))) return;
  archiveJournal();
  saveJournal(emptyData());
}

// ───────────────────────────── Приложение ─────────────────────────────

async function openVideo(video) {
  if (!video.url) {
    await notify("Нет ссылки", "Для этого видео ссылка на TikTok не указана.");
    return;
  }
  Safari.open(video.url);
}

/** Обработчик нажатия: один за раз, любая ошибка показывается пользователю. */
function createGuard() {
  let busy = false;
  return (action) => async () => {
    if (busy) return;
    busy = true;
    try {
      await action();
    } catch (e) {
      await notify("Чернила растеклись", e && e.message ? e.message : String(e));
    } finally {
      busy = false;
    }
  };
}

async function showVideo(id) {
  const table = new UITable();
  const guard = createGuard();
  const render = () => {
    table.removeAllRows();
    const video = loadJournal().data.videos.find((v) => v.id === id);
    if (!video) {
      addTextRow(table, "Запись удалена. Закройте эту страницу.", null, { color: C.ash });
      addFiller(table, 8);
      return;
    }
    const act = (action) =>
      guard(async () => {
        await action();
        render();
        table.reload();
      });
    addImageRow(table, videoImage(video, 0));
    addTextRow(table, videoTitle(video), null, { color: C.bone, height: 84, font: new Font("Georgia", 14) });
    addTextRow(table, `Опубликовано: ${formatDateTime(video.publishedAt)}`);
    addImageRow(table, buttonImage("Открыть в TikTok", true), guard(() => openVideo(video)));
    addImageRow(table, buttonImage("Записать новые значения"), act(() => updateVideo(video)));
    if (video.source === "manual") {
      addImageRow(table, buttonImage("Изменить описание, ссылку, дату"), act(() => editVideoInfo(video)));
    }
    // Видео из API вернулось бы при следующем обновлении, поэтому удаляем только ручные и исчезнувшие.
    if (video.source === "manual" || video.missing) {
      addImageRow(
        table,
        buttonImage("Удалить из журнала"),
        act(async () => {
          if (!(await confirm("Удалить запись?", "Видео в TikTok не изменится.", "Удалить", true))) return;
          mutate((data) => {
            data.videos = data.videos.filter((v) => v.id !== id);
          });
        })
      );
    }
    addTextRow(table, "История просмотров", null, { color: C.gold, font: serif(16), height: 48 });
    const history = video.history;
    if (!history.length) addTextRow(table, "Записей пока нет");
    for (let i = history.length - 1; i >= Math.max(0, history.length - 30); i--) {
      const entry = history[i];
      const before = i > 0 ? history[i - 1].views : null;
      const diff = entry.views !== null && before !== null ? entry.views - before : null;
      addTextRow(
        table,
        `${formatFull(entry.views)} Views${diff === null ? "" : `  ${formatDelta(diff)}`}`,
        `${formatDateTime(entry.t)} · ${entry.source === "api" ? "TikTok API" : "вручную"}`,
        { color: diff ? deltaColor(diff) : C.bone }
      );
    }
    addFiller(table, 5);
  };
  render();
  await table.present(true);
}

async function runApp() {
  const table = new UITable();
  const guard = createGuard();
  const banner = bannerImage();
  const state = { shown: PAGE_SIZE, busy: "" };

  const refresh = () => {
    render();
    table.reload();
  };
  const act = (action) =>
    guard(async () => {
      try {
        await action();
      } finally {
        refresh();
      }
    });
  const sync = async (quiet) => {
    state.busy = "Летопись обновляется…";
    refresh();
    let result;
    try {
      result = await syncFromTikTok(APP_PAGES, 30);
    } finally {
      state.busy = "";
      refresh();
    }
    if (result.errors.length && !quiet) {
      await notify(
        result.updated ? "Обновлено частично" : "Не удалось обновить",
        result.errors.map((e) => e.message).join("\n\n")
      );
    }
  };
  const update = () => (isConnected() ? sync(false) : manualRound());

  const loginAndSync = async (login) => {
    if (await login()) await sync(false);
  };
  const connection = async () => {
    const auth = loadAuth();
    const connected = isConnected();
    /** @type {any[]} */
    const items = [
      ["Войти через Safari", () => loginAndSync(() => startLogin(false))],
      ["Скопировать ссылку входа", () => loginAndSync(() => startLogin(true))],
    ];
    if (readSecret(KEY_PENDING)) items.push(["Завершить начатый вход", () => loginAndSync(() => finishLogin(""))]);
    items.push(["Ключи приложения TikTok", askCredentials]);
    items.push(["Скопировать Redirect URI", async () => Pasteboard.copyString(REDIRECT_URI)]);
    if (connected) items.push(["Отключить TikTok", disconnect, true]);
    const message = connected
      ? `Подключено. Повторный вход потребуется не позже ${formatDate(auth.refreshExpires)}, если скрипт не будет обновляться.`
      : "Не подключено. Нужны ключи своего приложения на developers.tiktok.com, шаги описаны в README.";
    await choose("Подключение к TikTok", message, items);
  };
  const backups = () =>
    choose("Резервные копии", `Копии создаются сами: перед каждым сохранением и раз в день (${KEEP_DAILY_BACKUPS} дней).`, [
      ["Экспорт в Файлы", exportJournal],
      ["Импорт из файла", importJournal],
      ["Восстановить локальную копию", restoreJournal],
      ["Очистить журнал", clearJournal, true],
    ]);
  const preview = () => {
    const { data } = loadJournal();
    return choose("Предпросмотр виджетов", "Показываются данные из вашего журнала.", [
      ["Small", () => buildWidget(data, "small").presentSmall()],
      ["Medium", () => buildWidget(data, "medium").presentMedium()],
      ["Large", () => buildWidget(data, "large").presentLarge()],
    ]);
  };
  const menu = () =>
    choose("Меню гримуара", null, [
      ["Ручное обновление по шагам", manualRound],
      ["Изменить статистику аккаунта", editAccount],
      ["Добавить видео вручную", addVideo],
      ["Подключение к TikTok", connection],
      ["Резервные копии", backups],
      ["Предпросмотр виджетов", preview],
    ]);

  function render() {
    table.removeAllRows();
    const { data, origin } = loadJournal();
    const connected = isConnected();
    addImageRow(table, banner);

    if (state.busy) {
      addTextRow(table, state.busy, " ", { center: true, color: C.gold });
    } else {
      const update = data.lastUpdate;
      addTextRow(
        table,
        `Обновлено: ${update ? formatDateTime(update.at) : "N/A"}`,
        update ? `Источник: ${update.source === "api" ? "TikTok API" : "ручной ввод"}` : "Данных пока нет",
        { center: true, color: C.bone }
      );
    }
    if (origin === "backup") {
      addTextRow(table, "Основной файл повреждён, показана резервная копия.", null, { color: C.ember, height: 48 });
    } else if (origin === "lost") {
      addTextRow(table, "Файлы журнала не читаются. Восстановите копию через меню.", null, { color: C.ember, height: 48 });
    }
    if (data.lastError && connected && !state.busy) {
      addTextRow(table, `Ошибка обновления ${formatShortDateTime(data.lastError.at)}`, "Нажмите, чтобы прочитать", {
        color: C.ember,
        onSelect: guard(() => notify("Последняя ошибка", data.lastError.message)),
      });
    }

    addImageRow(table, statsImage(data));
    const before = data.account.length > 1 ? data.account[data.account.length - 2].t : null;
    if (before) addTextRow(table, `Изменения с ${formatDateTime(before)}`, null, { center: true, color: C.grey });
    addImageRow(table, buttonImage(connected ? "Обновить из TikTok" : "Обновить вручную", true), act(update));
    if (!connected) addImageRow(table, buttonImage("Подключить TikTok"), act(connection));
    addImageRow(table, buttonImage("Меню"), act(menu));

    const videos = sortedVideos(data);
    addTextRow(table, "Последние видео", null, { color: C.gold, font: serif(18), height: 52 });
    if (!videos.length) {
      addTextRow(table, "Страницы пусты.", "Подключите TikTok или добавьте видео вручную.", { color: C.ash });
      addImageRow(table, buttonImage("Добавить видео вручную"), act(addVideo));
    }
    videos.slice(0, state.shown).forEach((video, i) => {
      addImageRow(table, videoImage(video, i), act(() => showVideo(video.id)));
    });
    const rest = videos.length - state.shown;
    if (rest > 0) {
      const next = Math.min(rest, PAGE_SIZE);
      addImageRow(
        table,
        buttonImage(`Показать ещё ${next} видео`),
        act(async () => {
          state.shown += PAGE_SIZE;
        })
      );
    }
    addFiller(table, Math.max(1, 5 - videos.length));
  }

  render();
  const closed = table.present(true);
  if (isConnected()) {
    const { lastUpdate } = loadJournal().data;
    if (!lastUpdate || minutesSince(lastUpdate.at) >= AUTO_REFRESH_MIN) await guard(() => sync(true))();
  }
  await closed;
}

// ───────────────────────────── Виджеты ─────────────────────────────

/** Ориентировочный размер виджета. iOS сама подгоняет фон под точный размер. */
function widgetSize(family) {
  const size = Device.screenSize();
  const screen = Math.min(430, Math.min(size.width, size.height));
  const wide = Math.round(screen * 0.86);
  const small = Math.round(screen * 0.4);
  if (family === "large") return new Size(wide, Math.round(wide * 1.05));
  if (family === "medium") return new Size(wide, small);
  return new Size(small, small);
}

function widgetBackground(family) {
  const size = widgetSize(family);
  const path = fm.joinPath(CACHE, `bg-v${ART_VERSION}-${family}-${size.width}x${size.height}.png`);
  try {
    if (fm.fileExists(path)) {
      const cached = fm.readImage(path);
      if (cached) return cached;
    }
  } catch (e) {
    // Повреждённый кэш просто рисуем заново.
  }
  const cell = 4;
  const canvas = new PixelCanvas(Math.ceil(size.width / cell), Math.ceil(size.height / cell), C.ink);
  paintRuins(canvas, true);
  const ctx = newContext(canvas.width * cell, canvas.height * cell, true);
  canvas.blit(ctx, 0, 0, cell);
  const image = ctx.getImage();
  try {
    ensureFolders();
    fm.writeImage(path, image);
  } catch (e) {
    // Без кэша виджет работает, просто рисуется дольше.
  }
  return image;
}

function addPixelText(stack, text, cell, hex, lowerHex) {
  const width = pixelTextWidth(text) * cell;
  const ctx = newContext(width, 7 * cell, false);
  drawPixelText(ctx, text, 0, 0, cell, hex, lowerHex);
  const image = stack.addImage(ctx.getImage());
  image.imageSize = new Size(width, 7 * cell);
  return image;
}

function addWidgetText(stack, text, font, hex, lines) {
  const label = stack.addText(text);
  label.font = font;
  label.textColor = color(hex);
  label.lineLimit = lines || 1;
  label.minimumScaleFactor = lines > 1 ? 1 : 0.7;
  return label;
}

/** Столбец фиксированной ширины. Распорка прижимает содержимое влево: сам по себе size его центрирует. */
function addColumn(stack, width) {
  const outer = stack.addStack();
  outer.layoutHorizontally();
  outer.size = new Size(width, 0);
  const inner = outer.addStack();
  inner.layoutVertically();
  outer.addSpacer();
  return inner;
}

function addMetric(stack, label, history, key, maxWidth, cells, options) {
  const o = options || {};
  const { value, diff } = reading(history, key);
  const box = stack.addStack();
  box.layoutVertically();
  const caption = label.toUpperCase();
  addPixelText(box, caption, Math.min(1.2, maxWidth / pixelTextWidth(caption)), C.ash);
  box.addSpacer(4);
  const number = fitNumber(value, maxWidth, cells);
  addPixelText(box, number.text, number.cell, value === null ? C.grey : o.color || C.bone);
  if (o.delta && diff !== null) {
    box.addSpacer(3);
    addWidgetText(box, formatDelta(diff, true), mono(9), deltaColor(diff));
  }
  return box;
}

function addUpdated(stack, data) {
  const update = data.lastUpdate;
  const stale = update && minutesSince(update.at) > 24 * 60;
  const text = update ? `обн. ${formatShortDateTime(update.at)}` : "обн. N/A";
  addWidgetText(stack, text, mono(9), stale ? C.ember : C.grey);
}

function buildWidget(data, family) {
  const kind = family === "medium" || family === "large" || family === "extraLarge" ? family : "small";
  const widget = new ListWidget();
  widget.backgroundColor = color(C.ink);
  try {
    widget.backgroundImage = widgetBackground(kind === "extraLarge" ? "large" : kind);
  } catch (e) {
    // Без рисунка остаётся тёмный фон.
  }
  widget.url = URLScheme.forRunningScript();
  widget.refreshAfterDate = new Date(Date.now() + AUTO_REFRESH_MIN * 60000);
  if (kind === "small") buildSmall(widget, data);
  else if (kind === "medium") buildMedium(widget, data);
  else buildLarge(widget, data);
  return widget;
}

function buildSmall(widget, data) {
  widget.setPadding(13, 14, 11, 12);
  const inner = widgetSize("small").width - 28;
  addPixelText(widget, "GRIMOIRE", 1.6, C.gold, "#9a7436");
  widget.addSpacer();
  addMetric(widget, "Followers", data.account, "followers", inner, [3, 2.5, 2]);
  widget.addSpacer(10);
  addMetric(widget, "Total likes", data.account, "likes", inner, [2.5, 2]);
  widget.addSpacer();
  addUpdated(widget, data);
}

function buildMedium(widget, data) {
  widget.setPadding(13, 14, 11, 14);
  const width = widgetSize("medium").width - 28;
  const leftW = Math.round(width * 0.36);
  const rightW = width - leftW - 14;
  const row = widget.addStack();
  row.layoutHorizontally();

  const left = addColumn(row, leftW);
  addPixelText(left, "GRIMOIRE", 1.6, C.gold, "#9a7436");
  left.addSpacer();
  addMetric(left, "Followers", data.account, "followers", leftW - 4, [3, 2.5, 2], { delta: true });
  left.addSpacer();
  addUpdated(left, data);
  row.addSpacer(14);

  const right = addColumn(row, rightW);
  const video = publicVideos(data)[0];
  if (!video) {
    addWidgetText(right, "Последнее видео", serif(12), C.ash);
    right.addSpacer(6);
    addWidgetText(right, "N/A", monoBold(16), C.grey);
    right.addSpacer(4);
    addWidgetText(right, "Откройте скрипт, чтобы добавить данные", mono(10), C.grey, 3);
    right.addSpacer();
    return;
  }
  if (video.url) right.url = video.url;
  addWidgetText(right, videoTitle(video), serif(12), C.bone, 2);
  right.addSpacer(3);
  addWidgetText(right, formatDate(video.publishedAt), mono(9), C.grey);
  right.addSpacer(6);
  right.addSpacer();
  const column = Math.floor(rightW / 2);
  for (let i = 0; i < VIDEO_FIELDS.length; i += 2) {
    if (i) right.addSpacer(8);
    const line = right.addStack();
    line.layoutHorizontally();
    for (const [key, label] of VIDEO_FIELDS.slice(i, i + 2)) {
      const box = addColumn(line, column);
      const { value, diff } = reading(video.history, key);
      const caption = diff && key === "views" ? `${label} ${formatDelta(diff, true)}` : label;
      addWidgetText(box, caption, mono(9), C.ash);
      box.addSpacer(3);
      const number = fitNumber(value, column - 10, key === "views" ? [2.2, 2, 1.6] : [2, 1.6]);
      addPixelText(box, number.text, number.cell, value === null ? C.grey : key === "views" ? C.gold : C.bone);
    }
  }
}

function buildLarge(widget, data) {
  widget.setPadding(16, 16, 13, 16);
  const width = widgetSize("large").width - 32;
  const head = widget.addStack();
  head.layoutHorizontally();
  head.centerAlignContent();
  addPixelText(head, "THE CREATOR'S GRIMOIRE", 1.4, C.gold, "#9a7436");
  head.addSpacer();
  addUpdated(head, data);
  widget.addSpacer(14);

  const column = Math.floor(width / 4);
  const stats = widget.addStack();
  stats.layoutHorizontally();
  for (const [key, label] of ACCOUNT_FIELDS) {
    const box = addColumn(stats, column);
    addMetric(box, label.replace("Total ", ""), data.account, key, column - 10, [2.2, 2, 1.6], {
      delta: true,
    });
  }
  widget.addSpacer(12);

  // На iPhone с невысоким экраном большой виджет ниже: четвёртое видео не помещается.
  const screen = Device.screenSize();
  const videos = publicVideos(data).slice(0, Math.max(screen.width, screen.height) < 700 ? 3 : 4);
  if (!videos.length) {
    widget.addSpacer();
    addWidgetText(widget, "Последние видео: N/A", serif(13), C.ash);
    widget.addSpacer(4);
    addWidgetText(widget, "Откройте скрипт, чтобы добавить данные", mono(10), C.grey, 2);
  }
  videos.forEach((video, i) => {
    if (i) widget.addSpacer(5);
    const box = widget.addStack();
    box.layoutVertically();
    box.setPadding(5, 8, 5, 8);
    box.backgroundColor = new Color(C.ink, 0.72);
    box.borderColor = color(C.goldDark);
    box.borderWidth = 1;
    if (video.url) box.url = video.url;
    const inner = width - 16;
    const top = box.addStack();
    top.layoutHorizontally();
    top.centerAlignContent();
    addWidgetText(top, clip(videoTitle(video), Math.floor((inner - 66) / 7.4)), serif(11), C.bone);
    top.addSpacer();
    addWidgetText(top, formatDate(video.publishedAt), mono(9), C.grey);
    box.addSpacer(3);
    const line = box.addStack();
    line.layoutHorizontally();
    for (const [key, label] of VIDEO_FIELDS) {
      const { value, diff } = reading(video.history, key);
      const main = key === "views";
      const cell = addColumn(line, Math.floor(inner * (main ? 0.37 : 0.21)));
      addWidgetText(cell, label, mono(8), C.grey);
      const numbers = cell.addStack();
      numbers.layoutHorizontally();
      addWidgetText(numbers, formatCompact(value), monoBold(11), value === null ? C.grey : main ? C.gold : C.bone);
      if (main && diff) {
        numbers.addSpacer(4);
        addWidgetText(numbers, formatDelta(diff, true), mono(9), deltaColor(diff));
      }
    }
  });
  widget.addSpacer();
}

async function runWidget() {
  let { data, origin } = loadJournal();
  const age = data.lastUpdate ? minutesSince(data.lastUpdate.at) : Infinity;
  if (origin !== "lost" && isConnected() && age >= AUTO_REFRESH_MIN) {
    try {
      data = (await syncFromTikTok(WIDGET_PAGES, 8)).data;
    } catch (e) {
      // Показываем последние сохранённые данные с их датой обновления.
    }
  }
  Script.setWidget(buildWidget(data, config.widgetFamily));
}

// ───────────────────────────── Запуск ─────────────────────────────

async function main() {
  if (config.runsInWidget) {
    try {
      await runWidget();
    } catch (e) {
      const widget = new ListWidget();
      widget.backgroundColor = color(C.ink);
      addWidgetText(widget, "Гримуар не открылся", serif(13), C.ember, 2);
      addWidgetText(widget, clip(e && e.message ? e.message : String(e), 120), mono(9), C.ash, 5);
      Script.setWidget(widget);
    }
  } else {
    try {
      await runApp();
    } catch (e) {
      await notify("Гримуар не открылся", e && e.message ? e.message : String(e));
    }
  }
  Script.complete();
}

await main();
