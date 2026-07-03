# Web NFC Auth

Web NFC API を使ったカード認証（ロック解除）の React デモアプリ。
登録済みカードを端末にかざすと保護コンテンツが表示されます。

PC や iOS など Web NFC 非対応環境でも、**デモ（シミュレーション）モード**で
認証フロー（SHA-256 ハッシュ照合）を本番と同じロジックで試せます。

## 動かす

```bash
npm install
npm run dev
```

`http://localhost:5173` を開く。

### 実機（Android Chrome）で試す

Web NFC は **Android 版 Chrome + HTTPS（または localhost）** が必須です。

```bash
npm run dev -- --host   # LAN に公開
```

HTTPS が必要な場合は [mkcert](https://github.com/FiloSottile/mkcert) などで
ローカル証明書を用意してください。

## カードの登録

実機でカードをかざして取得した UID をハッシュ化します（生の UID は保存しません）。

```bash
npm run register -- "04:A3:2F:1B:E9:01:80"
```

出力されたハッシュを `.env` に設定します（`.env.example` を参照）。

```env
VITE_AUTHORIZED_HASHES="<hash1>,<hash2>"
```

## 構成

| ファイル | 役割 |
|---|---|
| `src/nfc-unlock.js` | NFC 読み取り・ハッシュ照合のコアロジック（`simulateTap` でデモ対応） |
| `src/components/NFCGate.jsx` | 認証ゲート UI（スキャン・タイムアウト・状態管理） |
| `src/components/ProtectedDashboard.jsx` | 認証後に表示される保護コンテンツの例 |
| `scripts/register-card.js` | カード UID をハッシュ化する登録スクリプト |

## セキュリティ上の注意点

| 項目 | 対処 |
|---|---|
| 生の UID を保存しない | SHA-256 ハッシュのみを保存・比較 |
| HTTPS 必須 | `localhost` 以外は HTTPS がないと API が動作しない |
| セッション管理 | タイムアウト後に自動ロック（既定 5 分） |
| 単一認証要素のリスク | 重要操作には PIN や生体認証を併用 |
| カード紛失対策 | ハッシュをサーバーで管理し失効処理できるように |

> ⚠️ NFC カードの UID は複製・偽装され得ます。本デモはクライアント側照合のため、
> 本番では認可リストをサーバーで管理し、サーバー側で検証してください。
