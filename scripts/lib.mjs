import { createHash } from 'node:crypto';
import { XMLParser } from 'fast-xml-parser';

export const DAY = 86400e3;
export const hasThai = (s) => /[\u0E00-\u0E7F]/.test(s);

const PERSON = [
  ['Sam Altman', /Altman|อัลต์แมน|อัลท์แมน|อัลต์แมน|(CEO|ซีอีโอ)(ของ)?\s*OpenAI|OpenAI CEO/i],
  ['Demis Hassabis', /Hassabis|ฮัสซาบิส/i],
  ['Dario Amodei', /Amodei|อโมเดอี|อาโมเดอี|(CEO|ซีอีโอ)(ของ)?\s*Anthropic|Anthropic CEO/i],
  ['Elon Musk', /\bMusk\b|อีลอน มัสก์/i],
  ['Jensen Huang', /Jensen Huang|เจนเซน|เจนเซ่น|(CEO|ซีอีโอ)(ของ)?\s*Nvidia|Nvidia CEO/i],
  ['Mark Zuckerberg', /Zuckerberg|ซักเคอร์เบิร์ก|ซัคเคอร์เบิร์ก/i],
  ['Satya Nadella', /Nadella|นาเดลลา/i],
  ['Sundar Pichai', /Pichai|พิชัย/i],
  ['Ilya Sutskever', /Sutskever|ซุตสเกเวอร์/i],
  ['Yann LeCun', /LeCun|เลอคุน/i],
  ['Geoffrey Hinton', /Hinton|ฮินตัน/i],
  ['Yoshua Bengio', /Bengio|เบนจิโอ/i],
  ['Andrej Karpathy', /Karpathy/i],
  ['Mira Murati', /Murati|มูราติ/i],
  ['Mustafa Suleyman', /Suleyman/i],
  ['Fei-Fei Li', /Fei-Fei Li/i],
  ['Greg Brockman', /Brockman/i],
  ['Liang Wenfeng', /Liang Wenfeng/i],
];
export const personOf = (title) => PERSON.find(([, re]) => re.test(title))?.[0] ?? null;
const MODEL = /\b(GPT[- ]?\w*|ChatGPT|Claude|Gemini|Gemma|Llama|Grok|DeepSeek|Qwen|Mistral|Kimi|Sora|Veo|Copilot|Opus|Sonnet|Haiku|Codex|Nemotron|Phi-\d|LLM|models?)(?![A-Za-z])|โมเดล/i;
const RELEASE = /\b(introduc\w*|launch\w*|releas\w*|unveil\w*|announc\w*|debut\w*|rolls? out|rolling out|now available|open[- ]?sourc\w*|open[- ]weights?|preview|system card)\b|เปิดตัว|ปล่อย|อัปเดต|อัพเดท|อัปเกรด|รุ่นใหม่/i;
const VERSION = /\b(GPT|Claude|Gemini|Gemma|Llama|Grok|DeepSeek|Qwen|Mistral|Kimi|Sora|Veo|Opus|Sonnet|Haiku|Nemotron|Phi)([- ][A-Za-z]+)?[- ]?[vVoRK]?\d+(\.\d+)?/i;
const TEST = /\b(benchmark\w*|evaluat\w*|experiment\w*|red[- ]team\w*|jailbreak\w*|safety test\w*|stress[- ]test\w*|tested|testing|clinical trial|study finds|researchers|piloting)\b|ทดสอบ|ทดลอง|งานวิจัย|นักวิจัย|ผลวิจัย/i;

export function classify(title, source = {}) {
  if (source.category) return source.category;
  if (MODEL.test(title) && RELEASE.test(title)) return 'model';
  if (source.official && (/^introducing\b/i.test(title) || (VERSION.test(title) && (/\bnew\b/i.test(title) || title.search(VERSION) === 0)))) return 'model';
  if (personOf(title)) return 'people';
  if (TEST.test(title)) return 'test';
  return 'general';
}

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  processEntities: false,
  parseTagValue: false,
});
const AI = /\b(A\.?I\.?|AGI|LLMs?|OpenAI|Anthropic|DeepMind|Nvidia|chatbots?|agentic|machine learning|neural|robots?)\b|artificial intelligence|\b(ChatGPT|Claude|Gemini|Copilot|Grok|DeepSeek)\b/i;
const BLOCKED = /^(OrcaRouter|Vietnam\.vn|Facebook|Instagram|TikTok|YouTube)$/i;
const arr = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const text = (x) => (x == null ? '' : typeof x === 'object' ? String(x['#text'] ?? '') : String(x));

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…' };
const codePoint = (n) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '');
export function decode(s) {
  const once = (v) => v.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => {
    if (e[0] === '#') return codePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return NAMED[e.toLowerCase()] ?? m;
  });
  return once(once(s));
}
export const clean = (s) => decode(s).replace(/<\/?[a-z][^>]*>/gi, '').replace(/\s+/g, ' ').trim();

export function safeUrl(u) {
  try {
    const url = new URL(u);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    for (const k of [...url.searchParams.keys()]) if (/^(utm_|fbclid|gclid)/i.test(k)) url.searchParams.delete(k);
    url.hash = '';
    return url.href;
  } catch { return null; }
}

export function parseFeed(xml, source, now = Date.now()) {
  const doc = parser.parse(xml);
  const rss = arr(doc.rss?.channel?.item);
  const entries = rss.length ? rss : arr(doc.feed?.entry);
  const match = source.match ? new RegExp(source.match, 'i') : null;
  const items = [];
  for (const e of entries) {
    let title = clean(text(e.title));
    const links = arr(e.link);
    const alt = links.find((l) => typeof l === 'object' && (!l['@rel'] || l['@rel'] === 'alternate'));
    const url = safeUrl(clean(alt?.['@href'] ?? text(links[0])));
    const published = Date.parse(text(e.pubDate) || text(e.published) || text(e.updated) || text(e['dc:date']));
    if (!title || !url || !Number.isFinite(published)) continue;
    let name = source.name;
    if (url.startsWith('https://news.google.com/')) {
      const publisher = clean(text(e.source));
      if (publisher && title.endsWith(` - ${publisher}`)) title = title.slice(0, -(publisher.length + 3)).trim();
      if (source.aggregator && publisher) name = publisher;
    }
    if (BLOCKED.test(name) || title.length > 260) continue;
    if (match && !match.test(title)) continue;
    if (source.aiOnly && !AI.test(`${title} ${clean(text(e.description) || text(e.summary)).slice(0, 600)}`)) continue;
    items.push({
      id: createHash('sha256').update(url).digest('hex').slice(0, 12),
      title, url, source: name,
      published: Math.min(published, now),
      category: classify(title, source),
      quiet: Boolean(source.quiet),
    });
  }
  const perName = new Map();
  return items.sort((a, b) => b.published - a.published).filter((i) => {
    if (!source.aggregator) return true;
    const n = (perName.get(i.source) ?? 0) + 1;
    perName.set(i.source, n);
    return n <= 2;
  }).slice(0, source.limit ?? 10);
}

function grams(s) {
  const t = s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
  const g = new Set();
  for (let i = 0; i < t.length - 2; i++) g.add(t.slice(i, i + 3));
  return g;
}
export function similar(a, b) {
  // ตัวเลขต่างกันมักหมายถึงคนละเวอร์ชัน เช่น Gemini 5 กับ Gemini 6
  const nums = (s) => new Set(s.match(/\d+(\.\d+)?/g) ?? []);
  const na = nums(a), nb = nums(b);
  if ([...na].some((n) => !nb.has(n)) && [...nb].some((n) => !na.has(n))) return false;
  const x = grams(a), y = grams(b);
  if (!x.size || !y.size) return a === b;
  let hit = 0;
  for (const g of x) if (y.has(g)) hit++;
  return hit / (x.size + y.size - hit) >= 0.6;
}

/** คืนเฉพาะข่าวที่ยังไม่เคยเห็น: ตัดลิงก์ซ้ำ ข่าวเก่า และหัวข้อที่เกือบเหมือนกัน */
export function selectNew(candidates, known, now = Date.now(), maxAge = 7 * DAY) {
  const ids = new Set(known.map((k) => k.id));
  const seen = [...known];
  const out = [];
  for (const c of [...candidates].sort((a, b) => a.published - b.published)) {
    if (now - c.published > maxAge || ids.has(c.id)) continue;
    if (seen.some((k) => Math.abs(k.published - c.published) < 3 * DAY && similar(k.title, c.title))) continue;
    ids.add(c.id);
    seen.push(c);
    out.push(c);
  }
  return out;
}

export const shouldNotify = (item, now = Date.now()) =>
  !item.quiet && item.category !== 'general' && now - item.published < DAY;

/** หัวเรื่องของข่าว ใช้กันแจ้งเตือนเรื่องเดียวกันซ้ำจากหลายสำนัก */
export function topicOf(item) {
  if (item.category === 'people') return personOf(item.title);
  if (item.category !== 'model') return null;
  return item.title.match(VERSION)?.[0].toLowerCase().replace(/[- ]+/g, ' ').replace(/^claude (?=[a-z])/, '') ?? null;
}

/** เลือกข่าวที่จะแจ้งเตือน: บุคคลเดียวกันเว้น 6 ชั่วโมง โมเดลเวอร์ชันเดียวกันเว้น 24 ชั่วโมง */
export function pickNotifications(items, notified = {}, now = Date.now()) {
  const recent = Object.fromEntries(Object.entries(notified).filter(([, until]) => until > now));
  const picked = [];
  for (const i of [...items].sort((a, b) => b.published - a.published)) {
    if (!shouldNotify(i, now)) continue;
    const topic = topicOf(i);
    if (topic) {
      if (recent[topic]) continue;
      recent[topic] = now + (i.category === 'people' ? DAY / 4 : DAY);
    }
    picked.push(i);
  }
  return { picked, notified: recent };
}

export const CATEGORY_TH = { model: 'โมเดลใหม่', people: 'บุคคลสำคัญ', test: 'ทดลองและทดสอบ', general: 'ข่าวทั่วไป' };

export function buildMessages(items) {
  const rank = { model: 0, people: 1, test: 2 };
  const sorted = [...items].sort((a, b) => rank[a.category] - rank[b.category] || b.published - a.published);
  if (sorted.length <= 3) {
    return sorted.map((i) => ({ title: CATEGORY_TH[i.category], body: i.th, id: i.id }));
  }
  return [{
    title: `ข่าว AI ใหม่ ${sorted.length} เรื่อง`,
    body: sorted.slice(0, 3).map((i) => `• ${i.th}`).join('\n'),
    id: sorted[0].id,
  }];
}
