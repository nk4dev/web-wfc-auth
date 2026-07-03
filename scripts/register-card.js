// scripts/register-card.js
// 実機でカードをかざして取得したUID(またはNDEFテキスト)をハッシュ化する。
//   node scripts/register-card.js "04:A3:2F:1B:E9:01:80"
//   npm run register -- "04:A3:2F:1B:E9:01:80"
import crypto from "node:crypto";

const uid = process.argv[2];
if (!uid) {
  console.error("使い方: node scripts/register-card.js \"<UID または NDEFテキスト>\"");
  process.exit(1);
}

const hash = crypto.createHash("sha256").update(uid).digest("hex");
console.log("\nSHA-256 ハッシュ:");
console.log(hash);
console.log("\n.env に追記してください（複数はカンマ区切り）:");
console.log(`AUTHORIZED_HASHES="${hash}"\n`);
