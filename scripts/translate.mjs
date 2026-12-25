import { hasThai } from './lib.mjs';

const BRANDS = [
  ['Claude', /คล็อด|คลอดด์|คลอด|โคลด|คลาวด์/g],
  ['Anthropic', /แอนโทรปิก|แอนโธรปิก|แอนทรอปิก/g],
  ['OpenAI', /โอเพ่นเอไอ|โอเพนเอไอ/g],
  ['Gemini', /เจมิไน|เจมินี่|ราศีเมถุน/g],
  ['Grok', /กร็อก|โกรก/g],
  ['Llama', /ลามะ|ลามา/g],
  ['DeepMind', /ดีพมายด์/g],
];
/** รักษาชื่อเฉพาะที่ตัวแปลมักแปลผิด เช่น Claude เป็น "คลอด" */
export function keepBrands(original, thai) {
  for (const [brand, wrong] of BRANDS) {
    if (!new RegExp(`\\b${brand}\\b`).test(original) || thai.includes(brand)) continue;
    const fixed = thai.replace(wrong, ` ${brand} `).replace(/ {2,}/g, ' ').trim();
    thai = fixed !== thai ? fixed : `${thai} (${brand})`;
  }
  return thai;
}

export class QuotaError extends Error {}

/** แปลหัวข้อข่าวเป็นไทยผ่าน MyMemory (ฟรี มีโควตาต่อวัน) */
export async function toThai(item, fetchFn = fetch) {
  if (hasThai(item.title)) return item.title;
  const q = item.title.slice(0, 450);
  const url = 'https://api.mymemory.translated.net/get?' + new URLSearchParams({ q, langpair: 'en|th' });
  const res = await fetchFn(url, { signal: AbortSignal.timeout(12000) });
  if (res.status === 429) throw new QuotaError('โควตาแปลเต็ม');
  if (!res.ok) throw new Error(`แปลไม่สำเร็จ HTTP ${res.status}`);
  const data = await res.json();
  const out = String(data.responseData?.translatedText ?? '').trim();
  if (data.quotaFinished || Number(data.responseStatus) === 429 || /MYMEMORY WARNING/i.test(out)) throw new QuotaError('โควตาแปลเต็ม');
  if (Number(data.responseStatus) !== 200 || !out) throw new Error(`แปลไม่สำเร็จ สถานะ ${data.responseStatus}`);
  return hasThai(out) ? keepBrands(item.title, out) : `${item.source} เผยแพร่: ${item.title}`;
}
