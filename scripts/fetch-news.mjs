import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { parseFeed, selectNew, pickNotifications, DAY } from './lib.mjs';
import { toThai, QuotaError } from './translate.mjs';

const root = new URL('../', import.meta.url);
const NEWS = new URL('public/news.json', root);
const STATE = new URL('data/state.json', root);
const OUTBOX = new URL('data/outbox.json', root);
const KEEP = 14 * DAY;
const now = Date.now();

async function readJson(url, fallback) {
  try { return JSON.parse(await readFile(url, 'utf8')); }
  catch (e) { if (e.code === 'ENOENT') return fallback; throw e; }
}

const sources = await readJson(new URL('sources.json', root));
const news = await readJson(NEWS, { items: [] });
const state = await readJson(STATE, { initialized: false, pending: [] });

const failed = [];
const batches = await Promise.all(sources.map(async (s) => {
  try {
    const res = await fetch(s.url, {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; RSSReader/1.0)' },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const items = parseFeed(await res.text(), s, now);
    console.log(`อ่านได้ ${s.name}: ${items.length}`);
    return items;
  } catch (e) {
    failed.push(s.name);
    console.warn(`อ่านไม่ได้ ${s.name}: ${e.message}`);
    return [];
  }
}));
if (failed.length === sources.length) throw new Error('อ่านแหล่งข่าวไม่ได้เลยสักแห่ง');

const known = [...news.items, ...state.pending];
const fresh = selectNew(batches.flat(), known, now);
const rank = { model: 0, people: 1, test: 2, general: 3 };
const queue = [...state.pending, ...fresh]
  .filter((i) => now - i.published < 7 * DAY)
  .sort((a, b) => rank[a.category] - rank[b.category] || b.published - a.published);

const done = [];
const pending = [];
let quota = false;
async function worker() {
  for (let item; (item = queue.shift());) {
    if (quota) { pending.push(item); continue; }
    try { done.push({ ...item, th: await toThai(item) }); }
    catch (e) {
      if (e instanceof QuotaError) quota = true;
      const tries = (item.tries ?? 0) + (e instanceof QuotaError ? 0 : 1);
      if (tries < 5) pending.push({ ...item, tries });
      console.warn(`${e.message}: ${item.title}`);
    }
  }
}
await Promise.all([worker(), worker(), worker()]);

const items = [...done.map(({ tries, ...i }) => i), ...news.items]
  .filter((i) => now - i.published < KEEP)
  .sort((a, b) => b.published - a.published)
  .slice(0, 400);

// รอบแรกเก็บข่าวตั้งต้นอย่างเดียว ไม่ส่งแจ้งเตือนย้อนหลัง
const { picked: outbox, notified } = state.initialized
  ? pickNotifications(done, state.notified, now)
  : { picked: [], notified: {} };

await mkdir(new URL('data/', root), { recursive: true });
await writeFile(NEWS, JSON.stringify({ updated: now, failed, waiting: pending.length, items }, null, 1));
await writeFile(STATE, JSON.stringify({ initialized: true, pending, notified }, null, 1));
await writeFile(OUTBOX, JSON.stringify(outbox, null, 1));
console.log(`ข่าวใหม่ ${done.length} | รอแปล ${pending.length} | จะแจ้งเตือน ${outbox.length} | ทั้งหมด ${items.length}`);
