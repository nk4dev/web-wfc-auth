import { useState, useEffect, useRef, useCallback } from "react";
import { NFCUnlock } from "../nfc-unlock.js";

const SESSION_MS = 5 * 60 * 1000; // 5分でロック

export default function NFCGate({ children }) {
  // idle | scanning | unlocked | denied | error
  const [status, setStatus] = useState("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [lastUid, setLastUid] = useState("");
  const [remaining, setRemaining] = useState(0);
  const [sseReady, setSseReady] = useState(false);
  const nfcRef = useRef(null);
  const esRef = useRef(null);
  if (nfcRef.current === null) nfcRef.current = new NFCUnlock();

  const supported = NFCUnlock.isSupported();

  // ===== PC: SSE でロック解除イベントを待つ =====
  useEffect(() => {
    if (supported) return; // スマホは SSE 不要
    const es = new EventSource("/api/events");
    esRef.current = es;

    es.addEventListener("connected", () => setSseReady(true));
    es.addEventListener("ping", () => {}); // keepalive
    es.addEventListener("unlock", () => {
      setStatus("unlocked");
    });
    es.addEventListener("error", () => setSseReady(false));
    es.addEventListener("open", () => setSseReady(true));

    return () => {
      es.close();
      setSseReady(false);
    };
  }, [supported]);

  // セッションタイムアウト + 残り時間のカウントダウン
  useEffect(() => {
    if (status !== "unlocked") return;
    const startedAt = Date.now();
    setRemaining(SESSION_MS);
    const tick = setInterval(() => {
      const left = SESSION_MS - (Date.now() - startedAt);
      if (left <= 0) {
        clearInterval(tick);
        setStatus("idle");
      } else {
        setRemaining(left);
      }
    }, 1000);
    return () => clearInterval(tick);
  }, [status]);

  // アンマウント時にスキャン停止
  useEffect(() => () => nfcRef.current?.stopScan(), []);

  const callbacks = {
    onScanning: () => setStatus("scanning"),
    onUnlocked: (uid) => {
      setLastUid(uid);
      setStatus("unlocked");
      nfcRef.current.stopScan();
    },
    onDenied: (uid) => {
      setLastUid(uid);
      setStatus("denied");
      setTimeout(() => setStatus((s) => (s === "denied" ? "idle" : s)), 3000);
    },
    onError: (err) => {
      setErrorMsg(err.message);
      setStatus("error");
    },
  };

  const handleScan = useCallback(async () => {
    setErrorMsg("");
    await nfcRef.current.startScan(callbacks);
  }, []);

  const handleSimulate = useCallback((value) => {
    setErrorMsg("");
    setStatus("scanning");
    nfcRef.current.simulateTap(value, callbacks);
  }, []);

  const lock = () => {
    nfcRef.current.stopScan();
    setStatus("idle");
  };

  // ===== スマホ: 認証成功 → PCで続行画面 =====
  if (status === "unlocked" && supported) {
    return (
      <div className="lock-screen">
        <div className="card">
          <div className="lock-icon" aria-hidden>✅</div>
          <h1>認証成功</h1>
          <p className="subtitle">PCでの操作を続けてください</p>
          <p className="msg msg--ok">このスマートフォンの認証によりPCが自動でロック解除されました</p>
          <button className="btn btn--ghost" style={{ marginTop: 8 }} onClick={lock}>
            再スキャン
          </button>
        </div>
      </div>
    );
  }

  // ===== PC/スマホ共通: 認証済み → ダッシュボード =====
  if (status === "unlocked") {
    const mmss = new Date(Math.max(remaining, 0)).toISOString().substring(14, 19);
    return (
      <div className="app-shell">
        <header className="topbar">
          <span className="badge badge--ok">🔓 認証済み</span>
          <span className="session">自動ロックまで {mmss}</span>
          <button className="btn btn--ghost" onClick={lock}>
            ロック
          </button>
        </header>
        {children}
      </div>
    );
  }

  // ===== ロック画面 =====
  return (
    <div className="lock-screen">
      <div className="card">
        <div className={`lock-icon lock-icon--${status}`} aria-hidden>
          {status === "scanning" ? "📡" : status === "denied" ? "⛔" : status === "error" ? "⚠️" : supported ? "🔒" : "🖥️"}
        </div>

        <h1>NFC Unlock</h1>

        {/* PC: スマホ認証待ち */}
        {!supported && status === "idle" && (
          <>
            <p className="subtitle">スマートフォンでNFCカードをかざすと自動でロック解除されます</p>
            <div className="sse-status">
              <span className={`dot ${sseReady ? "dot--ok" : "dot--off"}`}>
                ● {sseReady ? "スマートフォンの認証を待機中…" : "サーバーへ接続中…"}
              </span>
            </div>
          </>
        )}

        {/* スマホ: 通常ロック画面 */}
        {supported && <p className="subtitle">登録済みカードをかざして解除します</p>}

        {status === "scanning" && (
          <p className="msg msg--info">カードをかざしてください…</p>
        )}
        {status === "denied" && (
          <p className="msg msg--deny">このカードは登録されていません（{lastUid}）</p>
        )}
        {status === "error" && <p className="msg msg--error">{errorMsg}</p>}

        {/* スマホのみ: NFC スキャンボタン */}
        {supported && status !== "scanning" && (
          <button className="btn btn--primary" onClick={handleScan}>
            NFCでロック解除
          </button>
        )}

        <div className="support-note">
          {supported ? (
            <span className="dot dot--ok">● この端末はWeb NFC対応</span>
          ) : (
            <span className="dot dot--off">● この端末はWeb NFC非対応（PC/iOSなど）</span>
          )}
        </div>

        <div className="demo">
          <p className="demo__label">デモ — 実機なしで認証フローを試す</p>
          <div className="demo__row">
            <button className="btn btn--demo" onClick={() => handleSimulate("DEMO-CARD-001")}>
              ✅ 登録済みカードをかざす
            </button>
            <button className="btn btn--demo" onClick={() => handleSimulate("UNKNOWN-CARD")}>
              ❌ 未登録カードをかざす
            </button>
          </div>
          <p className="demo__hint">
            デモも本番と同じく値をSHA-256でハッシュ化してサーバーで照合します。
          </p>
        </div>
      </div>
    </div>
  );
}
