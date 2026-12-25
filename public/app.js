import { VAPID_PUBLIC_KEY } from './config.js';

const $ = (id) => document.getElementById(id);
const CATS = [['all', 'ทั้งหมด'], ['model', 'โมเดลใหม่'], ['people', 'บุคคลสำคัญ'], ['test', 'ทดลองและทดสอบ'], ['general', 'ข่าวทั่วไป']];
const LABEL = Object.fromEntries(CATS);
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* โหมดส่วนตัว */ } },
};
let data = null;
let cat = 'all';
let picked = new URLSearchParams(location.search).get('open');
let lastSeen = Number(store.get('lastSeen')) || Date.now();

const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};
const dayFmt = new Intl.DateTimeFormat('th-TH', { weekday: 'long', day: 'numeric', month: 'long' });
const dayKey = (t) => new Date(t).toDateString();
function dayName(t) {
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (dayKey(t) === dayKey(Date.now())) return 'วันนี้';
  if (dayKey(t) === y.toDateString()) return 'เมื่อวาน';
  return dayFmt.format(t);
}
function ago(t) {
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return 'เมื่อสักครู่';
  if (m < 60) return `${m} นาทีที่แล้ว`;
  if (m < 1440) return `${Math.floor(m / 60)} ชั่วโมงที่แล้ว`;
  return `${Math.floor(m / 1440)} วันที่แล้ว`;
}
const thaiText = (s) => /[\u0E00-\u0E7F]/.test(s);
// ข่าวต้นฉบับภาษาอังกฤษเปิดผ่านหน้าแปลไทยของ Google
function readUrl(i) {
  if (!/^https?:\/\//.test(i.url)) return '#';
  if (thaiText(i.title) || i.url.startsWith('https://news.google.com/')) return i.url;
  return 'https://translate.google.com/translate?' + new URLSearchParams({ sl: 'auto', tl: 'th', u: i.url });
}

function renderTabs() {
  $('tabs').replaceChildren(...CATS.map(([id, name]) => {
    const b = el('button', { type: 'button', textContent: name });
    b.setAttribute('aria-pressed', String(id === cat));
    b.onclick = () => { cat = id; renderTabs(); renderList(); scrollTo(0, 0); };
    return b;
  }));
  $('tabs').querySelector('[aria-pressed="true"]').scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function renderList() {
  if (!data) return;
  const items = data.items.filter((i) => (cat === 'all' ? !i.quiet : i.category === cat));
  if (!items.length) {
    $('list').replaceChildren(el('p', { className: 'empty', textContent: 'ยังไม่มีข่าวในหมวดนี้' }));
    return;
  }
  const out = [];
  let key, group;
  for (const i of items) {
    if (dayKey(i.published) !== key) {
      key = dayKey(i.published);
      group = el('ul', { className: 'group' });
      out.push(el('h2', { className: 'day', textContent: dayName(i.published) }), group);
    }
    const meta = el('p');
    if (i.published > lastSeen) meta.append(el('span', { className: 'new', textContent: 'ใหม่ ' }));
    meta.append([cat === 'all' ? LABEL[i.category] : null, i.source, ago(i.published)].filter(Boolean).join(' · '));
    const a = el('a', { className: 'story', href: readUrl(i), target: '_blank', rel: 'noopener noreferrer' },
      el('h3', { textContent: i.th }), meta);
    const li = el('li', {}, a);
    if (i.id === picked) li.className = 'picked';
    group.append(li);
  }
  $('list').replaceChildren(...out);
}
function showPicked() {
  if (!picked) return;
  if (cat !== 'all') { cat = 'all'; renderTabs(); }
  renderList();
  document.querySelector('.picked')?.scrollIntoView({ block: 'center' });
}
async function load() {
  $('refresh').disabled = true;
  try {
    const res = await fetch('news.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(res.status);
    data = await res.json();
    renderList();
    const late = Date.now() - data.updated > 3 * 3600e3;
    $('status').textContent = (navigator.onLine ? '' : 'ออฟไลน์ · ') + `ตรวจข่าวล่าสุด ${ago(data.updated)}` + (late ? ' · ล่าช้ากว่าปกติ' : '');
    store.set('lastSeen', Date.now());
  } catch {
    $('status').textContent = 'โหลดข่าวไม่สำเร็จ';
    if (!data) $('list').replaceChildren(el('p', { className: 'empty', textContent: 'ตรวจอินเทอร์เน็ต แล้วกดรีเฟรช' }));
  } finally { $('refresh').disabled = false; }
}

const keyBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const isPhone = /iPhone|iPad/.test(navigator.userAgent);

async function renderSettings() {
  const info = $('push-info');
  $('enable-push').hidden = true;
  $('code-box').hidden = true;
  if (isPhone && !installed()) {
    info.textContent = 'ต้องเพิ่มแอปไปยังหน้าจอโฮมก่อน\n1. กดปุ่มแชร์ใน Safari\n2. เลือก "เพิ่มไปยังหน้าจอโฮม"\n3. เปิดแอปจากไอคอนข่าว AI แล้วกลับมาที่หน้านี้';
    return;
  }
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
    info.textContent = 'เครื่องนี้ไม่รองรับการแจ้งเตือน ต้องใช้ iOS 16.4 ขึ้นไป';
    return;
  }
  if (!VAPID_PUBLIC_KEY) { info.textContent = 'ระบบแจ้งเตือนยังไม่ได้ตั้งค่า'; return; }
  if (Notification.permission === 'denied') {
    info.textContent = 'คุณปิดการแจ้งเตือนไว้ เปิดได้ที่ การตั้งค่า > การแจ้งเตือน > ข่าว AI';
    return;
  }
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (sub) {
    info.textContent = 'เครื่องนี้พร้อมรับการแจ้งเตือนแล้ว';
    $('code').value = JSON.stringify(sub);
    $('code-box').hidden = false;
  } else {
    info.textContent = 'รับข่าวสำคัญทันทีที่ระบบตรวจพบ';
    $('enable-push').hidden = false;
  }
}
$('enable-push').onclick = async () => {
  try {
    if (await Notification.requestPermission() === 'granted') {
      const reg = await navigator.serviceWorker.ready;
      await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) });
    }
    await renderSettings();
  } catch { $('push-info').textContent = 'เปิดการแจ้งเตือนไม่สำเร็จ ลองใหม่อีกครั้ง'; }
};
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('code').value); $('copy').textContent = 'คัดลอกแล้ว'; }
  catch { $('code').select(); $('copy').textContent = 'กดค้างที่รหัสเพื่อคัดลอก'; }
  setTimeout(() => { $('copy').textContent = 'คัดลอกรหัส'; }, 2500);
};
$('open-settings').onclick = () => { $('settings').showModal(); renderSettings(); };
$('close-settings').onclick = () => $('settings').close();
$('settings').onclick = (e) => { if (e.target === $('settings')) $('settings').close(); };
$('refresh').onclick = load;

let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (Date.now() - hiddenAt > 60e3) { lastSeen = Number(store.get('lastSeen')) || lastSeen; load(); }
});
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch((e) => console.warn('ใช้งานออฟไลน์ไม่ได้', e));
  navigator.serviceWorker.addEventListener('message', async (e) => {
    if (!e.data?.open) return;
    picked = e.data.open;
    await load();
    showPicked();
  });
}
renderTabs();
await load();
showPicked();
