import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, parseFeed, selectNew, pickNotifications, buildMessages, safeUrl, clean, DAY } from '../scripts/lib.mjs';
import { toThai, keepBrands, QuotaError } from '../scripts/translate.mjs';

const now = Date.parse('2026-12-25T06:00:00Z');
const mk = (id, title, extra = {}) => ({ id, title, th: `ไทย ${id}`, url: `https://a.com/${id}`, source: 'A', published: now - 3600e3, category: 'model', quiet: false, ...extra });
const reply = (body, status = 200) => async () => new Response(JSON.stringify(body), { status });

test('จัดหมวดข่าว', () => {
  const lab = { official: true };
  assert.equal(classify('Introducing GPT-6.2 Cyber and cyber-critical models', lab), 'model');
  assert.equal(classify('Introducing OpenAI Voyager', lab), 'model');
  assert.equal(classify('Hebbia gets the right answer in 40% fewer steps with GPT-6.3', lab), 'general');
  assert.equal(classify('Google เปิดตัวโมเดล Gemini ใหม่'), 'model');
  assert.equal(classify('Sam Altman proposes a new federal agency'), 'people');
  assert.equal(classify('ซีอีโอของ OpenAI เตือนเรื่อง AI'), 'people');
  assert.equal(classify('OpenAI resumes testing its poet agents'), 'test');
  assert.equal(classify('The night sky is not your server farm'), 'general');
});

test('อ่านฟีด RSS และ Atom ตัดลิงก์อันตรายและแหล่งที่บล็อก', () => {
  const rss = `<rss><channel>
    <item><title><![CDATA[A &amp; B <b>AI</b>]]></title><link>https://a.com/x?utm_source=q&amp;id=1</link><pubDate>Fri, 25 Dec 2026 01:00:00 GMT</pubDate></item>
    <item><title>bad</title><link>javascript:alert(1)</link><pubDate>Fri, 25 Dec 2026 01:00:00 GMT</pubDate></item>
    <item><title>no date</title><link>https://a.com/y</link></item></channel></rss>`;
  const r = parseFeed(rss, { name: 'A' }, now);
  assert.deepEqual(r.map((i) => [i.title, i.url]), [['A & B AI', 'https://a.com/x?id=1']]);
  const atom = `<feed><entry><title>T</title><link rel="self" href="https://a.com/self"/><link rel="alternate" href="https://a.com/post"/><updated>2026-12-24T00:00:00Z</updated></entry></feed>`;
  assert.equal(parseFeed(atom, { name: 'A' }, now)[0].url, 'https://a.com/post');
  const g = (p) => `<rss><channel><item><title>หัวข้อ - ${p}</title><link>https://news.google.com/rss/articles/z</link><source url="https://p.com">${p}</source><pubDate>Fri, 25 Dec 2026 01:00:00 GMT</pubDate></item></channel></rss>`;
  const item = parseFeed(g('Techsauce'), { name: 'G', aggregator: true }, now)[0];
  assert.deepEqual([item.title, item.source], ['หัวข้อ', 'Techsauce']);
  assert.equal(parseFeed(g('OrcaRouter'), { name: 'G', aggregator: true }, now).length, 0);
});

test('ข้อความและลิงก์', () => {
  assert.equal(clean('GPT &lt; 5 &#8217; &#x110000000; ok'), 'GPT < 5 ’ ok');
  assert.equal(safeUrl('ftp://a.com'), null);
  assert.equal(safeUrl('nope'), null);
});

test('ตัดข่าวซ้ำและข่าวเก่า', () => {
  const known = [mk('1', 'OpenAI launches GPT-7 model for everyone today')];
  const r = selectNew([
    known[0],
    mk('2', 'OpenAI launches GPT-7 model for everyone'),
    mk('3', 'Google releases Gemini 5'),
    mk('4', 'Something very old', { published: now - 9 * DAY }),
  ], known, now);
  assert.deepEqual(r.map((i) => i.id), ['3']);
  assert.equal(selectNew([mk('5', 'Google releases Gemini 6')], [mk('3', 'Google releases Gemini 5')], now).length, 1, 'คนละเวอร์ชันไม่ใช่ข่าวซ้ำ');
});

test('เลือกข่าวแจ้งเตือน', () => {
  const p = { category: 'people' };
  const list = [mk('1', 'Sam Altman says A', p), mk('2', 'Altman says B', p), mk('3', 'X', { category: 'general' }), mk('4', 'Y', { quiet: true }), mk('5', 'Z', { published: now - 2 * DAY }), mk('6', 'New model')];
  const a = pickNotifications(list, {}, now);
  assert.deepEqual(a.picked.map((i) => i.id), ['1', '6']);
  assert.equal(pickNotifications([mk('7', 'Altman again', p)], a.notified, now + 3600e3).picked.length, 0);
  assert.equal(pickNotifications([mk('7', 'Altman again', p)], a.notified, now + 7 * 3600e3).picked.length, 1);
});

test('โมเดลเวอร์ชันเดียวกันจากหลายสำนักแจ้งครั้งเดียว', () => {
  const r = pickNotifications([mk('1', 'Anthropic เปิดตัว Claude Opus 5.6'), mk('2', 'เปิดตัว Opus 5.6 แล้ว'), mk('3', 'เปิดตัว Claude Opus 5.7')], {}, now);
  assert.deepEqual(r.picked.map((i) => i.id), ['1', '3']);
});

test('รวมข้อความเมื่อมีหลายข่าว', () => {
  assert.equal(buildMessages([]).length, 0);
  assert.equal(buildMessages([mk('1', 'a'), mk('2', 'b')]).length, 2);
  const many = buildMessages(['1', '2', '3', '4', '5'].map((i) => mk(i, i)));
  assert.equal(many.length, 1);
  assert.match(many[0].title, /5 เรื่อง/);
});

test('แปลไทย รักษาชื่อเฉพาะ และตรวจโควตา', async () => {
  assert.equal(keepBrands('Claude is refusing math', 'ตอนนี้คลอดไม่ยอมทำเลข'), 'ตอนนี้ Claude ไม่ยอมทำเลข');
  assert.equal(keepBrands('Grok wins', 'ชนะแล้ว'), 'ชนะแล้ว (Grok)');
  const ok = (t) => reply({ responseStatus: 200, responseData: { translatedText: t } });
  assert.equal(await toThai(mk('1', 'Hello'), ok('สวัสดี')), 'สวัสดี');
  assert.equal(await toThai(mk('1', 'GPT-7'), ok('GPT-7')), 'A เผยแพร่: GPT-7');
  assert.equal(await toThai(mk('1', 'ไทยแล้ว'), () => { throw new Error('ไม่ควรเรียก'); }), 'ไทยแล้ว');
  await assert.rejects(toThai(mk('1', 'x'), reply({}, 429)), QuotaError);
  await assert.rejects(toThai(mk('1', 'x'), ok('MYMEMORY WARNING: YOU USED ALL')), QuotaError);
});
