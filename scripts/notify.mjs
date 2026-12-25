import { readFile } from 'node:fs/promises';
import webpush from 'web-push';
import { buildMessages } from './lib.mjs';

const { VAPID_PRIVATE_KEY, PUSH_SUBSCRIPTION, SITE_URL } = process.env;
const root = new URL('../', import.meta.url);

const messages = process.argv.includes('--test')
  ? [{ title: 'ข่าว AI', body: 'ทดสอบการแจ้งเตือนสำเร็จ', id: '' }]
  : buildMessages(JSON.parse(await readFile(new URL('data/outbox.json', root), 'utf8')));

if (!messages.length) { console.log('ไม่มีข่าวที่ต้องแจ้งเตือน'); process.exit(0); }
if (!VAPID_PRIVATE_KEY || !PUSH_SUBSCRIPTION) { console.log('ยังไม่ได้ตั้งค่าการแจ้งเตือน ข้ามขั้นตอนนี้'); process.exit(0); }

const config = await readFile(new URL('public/config.js', root), 'utf8');
const publicKey = config.match(/VAPID_PUBLIC_KEY\s*=\s*'([^']+)'/)?.[1];
if (!publicKey) throw new Error('ไม่พบกุญแจสาธารณะใน public/config.js');
webpush.setVapidDetails(SITE_URL || 'https://github.com', publicKey, VAPID_PRIVATE_KEY);

let subs;
try { subs = [JSON.parse(PUSH_SUBSCRIPTION)].flat(); }
catch { throw new Error('PUSH_SUBSCRIPTION ไม่ถูกต้อง ให้คัดลอกรหัสจากแอปใหม่ทั้งหมด'); }

let errors = 0;
for (const sub of subs) for (const m of messages) {
  try { await webpush.sendNotification(sub, JSON.stringify(m), { TTL: 43200, urgency: 'high', timeout: 15000 }); }
  catch (e) {
    errors++;
    // ไม่พิมพ์ที่อยู่ปลายทาง เพราะบันทึกการทำงานเปิดเป็นสาธารณะ
    console.error(e.statusCode === 404 || e.statusCode === 410
      ? 'รหัสแจ้งเตือนหมดอายุ ให้เปิดแจ้งเตือนในแอปและคัดลอกรหัสใหม่'
      : `ส่งไม่สำเร็จ สถานะ ${e.statusCode ?? 'เชื่อมต่อไม่ได้'}`);
  }
}
console.log(`ส่งแจ้งเตือน ${subs.length * messages.length - errors} รายการ ไม่สำเร็จ ${errors}`);
if (errors) process.exitCode = 1;
