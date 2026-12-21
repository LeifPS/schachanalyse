// Erzeugt ein VAPID-Schlüsselpaar für Push-Erinnerungen.
//   node scripts/gen-vapid.mjs
// Danach: VAPID_PUBLIC in wrangler.jsonc unter "vars" eintragen und
//   npx wrangler secret put VAPID_PRIVATE   (den privaten Schlüssel einfügen)
import { generateVapid } from '../src/webpush.js';
const k = await generateVapid();
console.log(`VAPID_PUBLIC=${k.publicKey}\nVAPID_PRIVATE=${k.privateKey}`);
