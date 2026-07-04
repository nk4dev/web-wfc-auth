import { Hono } from "hono";
import { cors } from "hono/cors";
import { streamSSE } from "hono/streaming";
import { handle } from "hono/vercel";

// Vercel の Node.js ランタイムで実行する（SSE ストリーミングのため edge ではなく nodejs）
export const config = {
  runtime: "nodejs",
};

const app = new Hono();

// Vite プロキシ経由のため CORS は localhost のみで十分
app.use(
  "/api/*",
  cors({
    origin: ["http://localhost:5225", "http://127.0.0.1:5225"],
    allowMethods: ["GET", "POST"],
    allowHeaders: ["Content-Type"],
  }),
);

// 認可済みハッシュ（サーバー側のみ、クライアントに公開しない）
const AUTHORIZED_HASHES = new Set(
  (process.env.AUTHORIZED_HASHES ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean),
);
console.log(AUTHORIZED_HASHES);
if (AUTHORIZED_HASHES.size === 0) {
  // デモ用ハッシュ: "DEMO-CARD-001" / "DEMO-CARD-002"
  AUTHORIZED_HASHES.add(
    "d14c1a6c2decaa41526cdaf645be58be91824e04c3da06da161ff2f98ad4bef4",
  );
  AUTHORIZED_HASHES.add(
    "01455939957a9a82bbae731dcbecae8b4dce666104be837a106513d8bed1ed31",
  );

  console.warn(
    "[warn] AUTHORIZED_HASHES が未設定のためデモ用ハッシュを使用します",
  );
}

// 解除ログ（最大100件、インメモリ）
const unlockLog = [];
function appendLog(entry) {
  unlockLog.unshift(entry);
  if (unlockLog.length > 100) unlockLog.pop();
}

// ===== SSE =====
const sseClients = new Set();

async function broadcast(event, data) {
  const payload = JSON.stringify(data);
  const dead = [];
  for (const stream of sseClients) {
    try {
      await stream.writeSSE({ event, data: payload });
    } catch {
      dead.push(stream);
    }
  }
  dead.forEach((s) => sseClients.delete(s));
}

// GET /api/events  — PC がここに接続してロック解除イベントを待つ
app.get("/api/events", (c) => {
  return streamSSE(c, async (stream) => {
    sseClients.add(stream);
    console.log(`[SSE] 接続 (計 ${sseClients.size} 台)`);

    stream.onAbort(() => {
      sseClients.delete(stream);
      console.log(`[SSE] 切断 (計 ${sseClients.size} 台)`);
    });

    // 接続確認イベントを即送信
    await stream.writeSSE({ event: "connected", data: "{}" });

    // 定期的な keepalive（30秒ごと）
    while (!stream.closed) {
      await stream.sleep(30000);
      if (!stream.closed) {
        await stream.writeSSE({ event: "ping", data: "{}" });
      }
    }
  });
});

// POST /api/auth
// body: { hash: string }
// response: { granted: boolean }
app.post("/api/auth", async (c) => {
  let body;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "リクエストボディが不正です" }, 400);
  }

  const { hash } = body ?? {};
  if (!hash || typeof hash !== "string" || !/^[0-9a-f]{64}$/i.test(hash)) {
    return c.json(
      { error: "hash は64文字の16進数文字列で指定してください" },
      400,
    );
  }

  const granted = AUTHORIZED_HASHES.has(hash.toLowerCase());
  const entry = {
    hashPrefix: hash.slice(0, 8) + "…",
    granted,
    timestamp: new Date().toISOString(),
  };
  appendLog(entry);

  // 認証成功時に全 SSE クライアントへブロードキャスト
  if (granted) {
    await broadcast("unlock", {
      hashPrefix: entry.hashPrefix,
      timestamp: entry.timestamp,
    });
    console.log(`[auth] 認証成功 → ${sseClients.size} 台へブロードキャスト`);
  }

  return c.json({ granted });
});

// POST /api/register
// body: { hash: string }
// response: { ok: true, hash: string } | { error: string }
app.post("/api/register", async (c) => {
  let body;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "リクエストボディが不正です" }, 400);
  }

  const { hash } = body ?? {};
  if (!hash || typeof hash !== "string" || !/^[0-9a-f]{64}$/i.test(hash)) {
    return c.json(
      { error: "hash は64文字の16進数文字列で指定してください" },
      400,
    );
  }

  const normalized = hash.toLowerCase();
  if (AUTHORIZED_HASHES.has(normalized)) {
    return c.json({ error: "このカードはすでに登録されています" }, 409);
  }

  AUTHORIZED_HASHES.add(normalized);
  console.log(
    `[register] 新規カード登録: ${normalized.slice(0, 8)}… (合計: ${AUTHORIZED_HASHES.size} 件)`,
  );
  return c.json({ ok: true, hash: normalized });
});

// GET /api/unlock-log
app.get("/api/unlock-log", (c) => c.json({ log: unlockLog }));

// ヘルスチェック
app.get("/api/health", (c) => c.json({ ok: true }));

// ===== Vercel Functions ハンドラー =====
// 本番（Vercel）ではこのハンドラーが /api/* のリクエストを処理する。
export default handle(app);

// ===== ローカル開発用サーバー =====
// `node api/index.js`（npm run server 経由）で起動したときだけ Node サーバーを立てる。
// Vercel 上では process.env.VERCEL が定義されるためこのブロックは実行されない。
if (!process.env.VERCEL) {
  const { serve } = await import("@hono/node-server");
  const PORT = Number(process.env.PORT ?? 3000);
  serve({ fetch: app.fetch, port: PORT }, () => {
    console.log(`API server  → http://localhost:${PORT}`);
    console.log(`認可済みカード: ${AUTHORIZED_HASHES.size} 件`);
  });
}
