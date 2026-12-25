import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import webpush from 'web-push';

const root = new URL('../', import.meta.url);
const secret = new URL('.secrets/vapid-private-key.txt', root);
if (await access(secret).then(() => true, () => false)) {
  console.log('มีกุญแจอยู่แล้ว ไม่สร้างทับ');
} else {
  const keys = webpush.generateVAPIDKeys();
  const cfg = new URL('public/config.js', root);
  const src = await readFile(cfg, 'utf8');
  await mkdir(new URL('.secrets/', root), { recursive: true, mode: 0o700 });
  await writeFile(secret, keys.privateKey, { mode: 0o600 });
  await writeFile(cfg, src.replace(/VAPID_PUBLIC_KEY\s*=\s*'[^']*'/, `VAPID_PUBLIC_KEY = '${keys.publicKey}'`));
  console.log('สร้างกุญแจแล้ว กุญแจลับอยู่ใน .secrets/ ห้ามเผยแพร่');
}
