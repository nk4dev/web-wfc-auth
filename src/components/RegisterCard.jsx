import { useState, useRef } from "react";
import { hashValue, NFCUnlock } from "../nfc-unlock.js";


function extractIdentifier(serialNumber, message) {
  if (serialNumber) return serialNumber;
  if (!message) return null;
  for (const record of message.records) {
    if (record.recordType === "text") {
      return new TextDecoder(record.encoding ?? "utf-8").decode(record.data);
    }
    if (record.recordType === "url") {
      return new TextDecoder().decode(record.data);
    }
  }
  return null;
}

// step: idle | scanning | confirm | registering | success | duplicate | error
export default function RegisterCard() {
  const [step, setStep] = useState("idle");
  const [cardId, setCardId] = useState("");
  const [hash, setHash] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [demoInput, setDemoInput] = useState("");
  const [copied, setCopied] = useState(false);
  const abortRef = useRef(null);
  const supported = NFCUnlock.isSupported();

  function reset() {
    abortRef.current?.abort();
    abortRef.current = null;
    setStep("idle");
    setCardId("");
    setHash("");
    setErrorMsg("");
    setDemoInput("");
    setCopied(false);
  }

  async function onCardRead(identifier) {
    abortRef.current?.abort();
    abortRef.current = null;
    const h = await hashValue(identifier);
    setCardId(identifier);
    setHash(h);
    setStep("confirm");
  }

  async function startNFCScan() {
    setStep("scanning");
    try {
      const reader = new NDEFReader();
      abortRef.current = new AbortController();
      await reader.scan({ signal: abortRef.current.signal });
      reader.addEventListener("reading", ({ serialNumber, message }) => {
        const id = extractIdentifier(serialNumber, message);
        if (id) onCardRead(id);
        else {
          setErrorMsg("カードから値を読み取れませんでした");
          setStep("error");
        }
      });
      reader.addEventListener("readingerror", () => {
        setErrorMsg("カードの読み取りに失敗しました。かざし直してください");
        setStep("error");
      });
    } catch (e) {
      if (e.name !== "AbortError") {
        setErrorMsg(e.name === "NotAllowedError"
          ? "NFC権限が拒否されました。ブラウザの設定を確認してください"
          : e.message);
        setStep("error");
      }
    }
  }

  async function handleDemoScan() {
    const id = demoInput.trim();
    if (!id) return;
    await onCardRead(id);
  }

  async function handleRegister() {
    setStep("registering");
    try {
      const res = await fetch("http://localhost:3000/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hash }),
      });
      const data = await res.json();
      if (res.status === 409) {
        setStep("duplicate");
      } else if (!res.ok) {
        setErrorMsg(data.error ?? "登録に失敗しました");
        setStep("error");
      } else {
        setStep("success");
      }
    } catch (e) {
      setErrorMsg("サーバーへの接続に失敗しました");
      setStep("error");
    }
  }

  function copyHash() {
    navigator.clipboard.writeText(hash).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }

  return (
    <div className="reg-card">
      <div className="reg-card__header">
        <span className="reg-icon">💳</span>
        <div>
          <h3 className="reg-card__title">NFCカード登録</h3>
          <p className="reg-card__sub">カードをかざして認可リストに追加します</p>
        </div>
      </div>

      {/* ── idle ── */}
      {step === "idle" && (
        <div className="reg-body">
          <button
            className="btn btn--primary"
            onClick={supported ? startNFCScan : () => setStep("scanning")}
          >
            {supported ? "📡 カードをスキャン" : "📡 スキャン開始（デモ）"}
          </button>
        </div>
      )}

      {/* ── scanning ── */}
      {step === "scanning" && (
        <div className="reg-body">
          {supported ? (
            <p className="msg msg--info reg-scan-msg">
              <span className="scan-anim">📡</span>
              カードをかざしてください…
            </p>
          ) : (
            <div className="reg-demo-input">
              <p className="demo__label">デモ — 識別子を手入力</p>
              <div className="reg-demo-row">
                <input
                  className="reg-input"
                  type="text"
                  placeholder="例: DEMO-CARD-003"
                  value={demoInput}
                  onChange={(e) => setDemoInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleDemoScan()}
                  autoFocus
                />
                <button
                  className="btn btn--primary"
                  onClick={handleDemoScan}
                  disabled={!demoInput.trim()}
                >
                  確認
                </button>
              </div>
            </div>
          )}
          <button className="btn btn--ghost reg-cancel" onClick={reset}>
            キャンセル
          </button>
        </div>
      )}

      {/* ── confirm ── */}
      {step === "confirm" && (
        <div className="reg-body">
          <div className="reg-info">
            <div className="reg-info-row">
              <span className="reg-info-label">識別子</span>
              <code className="reg-info-value">{cardId}</code>
            </div>
            <div className="reg-info-row">
              <span className="reg-info-label">SHA-256</span>
              <code className="reg-info-value reg-info-hash">{hash.slice(0, 16)}…</code>
            </div>
          </div>
          <p className="reg-note">このカードを認可リストに追加しますか？</p>
          <div className="reg-actions">
            <button className="btn btn--ghost" onClick={reset}>キャンセル</button>
            <button className="btn btn--primary" onClick={handleRegister}>登録する</button>
          </div>
        </div>
      )}

      {/* ── registering ── */}
      {step === "registering" && (
        <div className="reg-body reg-body--center">
          <div className="reg-spinner" aria-label="登録中" />
          <p className="reg-note">登録中…</p>
        </div>
      )}

      {/* ── success ── */}
      {step === "success" && (
        <div className="reg-body">
          <p className="msg msg--ok">✅ カードを登録しました（セッション中有効）</p>
          <p className="reg-note">永続化するには <code>.env</code> の <code>AUTHORIZED_HASHES</code> に追記してください：</p>
          <div className="reg-hash-box">
            <code className="reg-hash-text">{hash}</code>
            <button className="btn btn--ghost reg-copy" onClick={copyHash}>
              {copied ? "✓ コピー済み" : "コピー"}
            </button>
          </div>
          <button className="btn btn--ghost reg-cancel" onClick={reset}>
            別のカードを登録
          </button>
        </div>
      )}

      {/* ── duplicate ── */}
      {step === "duplicate" && (
        <div className="reg-body">
          <p className="msg msg--warn">⚠️ このカードはすでに登録済みです</p>
          <button className="btn btn--ghost reg-cancel" onClick={reset}>戻る</button>
        </div>
      )}

      {/* ── error ── */}
      {step === "error" && (
        <div className="reg-body">
          <p className="msg msg--error">{errorMsg}</p>
          <button className="btn btn--ghost reg-cancel" onClick={reset}>戻る</button>
        </div>
      )}
    </div>
  );
}
