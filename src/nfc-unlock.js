// ===== ハッシュ化ユーティリティ =====
export async function hashValue(value) {
  const encoded = new TextEncoder().encode(value);
  const buffer = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// ===== NFCから読み取れる識別子を抽出 =====
// 優先順位: シリアル番号 → NDEFテキスト → NDEFのURL
function extractIdentifier(serialNumber, message) {
  if (serialNumber) return serialNumber;
  if (!message) return null;
  for (const record of message.records) {
    if (record.recordType === "text") {
      const encoding = record.encoding ?? "utf-8";
      return new TextDecoder(encoding).decode(record.data);
    }
    if (record.recordType === "url") {
      return new TextDecoder().decode(record.data);
    }
  }
  return null;
}

// ===== バックエンドに認証リクエストを送る =====
async function requestAuth(hash) {
  const res = await fetch("/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ hash }),
  });
  if (!res.ok) {
    throw new Error(`認証サーバーエラー: HTTP ${res.status}`);
  }
  const { granted } = await res.json();
  return granted;
}

// ===== NFCアンロッククラス =====
export class NFCUnlock {
  #abortController = null;
  #reader = null;

  /** ブラウザがWeb NFC APIに対応しているか */
  static isSupported() {
    return typeof window !== "undefined" && "NDEFReader" in window;
  }

  /** 識別子をハッシュ化してバックエンドで照合し、対応するコールバックを呼ぶ */
  async #evaluate(identifier, { onUnlocked, onDenied, onError }) {
    try {
      if (!identifier) {
        onError?.(new Error("カードから値を読み取れませんでした"));
        return;
      }
      const hash = await hashValue(identifier);
      const granted = await requestAuth(hash);
      if (granted) {
        onUnlocked?.(identifier, hash);
      } else {
        onDenied?.(identifier, hash);
      }
    } catch (err) {
      onError?.(err);
    }
  }

  /**
   * スキャン開始
   * @param {Object} cb
   * @param {(uid:string, hash:string)=>void} cb.onUnlocked
   * @param {(uid:string, hash:string)=>void} cb.onDenied
   * @param {(error:Error)=>void}             cb.onError
   * @param {()=>void}                        cb.onScanning
   */
  async startScan(cb = {}) {
    const { onError, onScanning } = cb;
    if (!NFCUnlock.isSupported()) {
      onError?.(new Error("このブラウザはWeb NFCに対応していません"));
      return;
    }
    try {
      this.#reader = new NDEFReader();
      this.#abortController = new AbortController();
      await this.#reader.scan({ signal: this.#abortController.signal });
      onScanning?.();

      this.#reader.addEventListener("reading", ({ serialNumber, message }) => {
        const identifier = extractIdentifier(serialNumber, message);
        this.#evaluate(identifier, cb);
      });

      this.#reader.addEventListener("readingerror", () => {
        onError?.(new Error("カードの読み取りに失敗しました。かざし直してください"));
      });
    } catch (error) {
      if (error.name === "NotAllowedError") {
        onError?.(new Error("NFC権限が拒否されました。ブラウザの設定を確認してください"));
      } else if (error.name === "AbortError") {
        // 正常な中断 — 無視
      } else {
        onError?.(error);
      }
    }
  }

  /**
   * デモ用: 実機なしで任意の識別子をかざしたことにする。
   * 認証はバックエンドに問い合わせる（本番と同一フロー）。
   */
  async simulateTap(identifier, cb = {}) {
    await this.#evaluate(identifier, cb);
  }

  /** スキャン停止 */
  stopScan() {
    this.#abortController?.abort();
    this.#abortController = null;
    this.#reader = null;
  }
}
