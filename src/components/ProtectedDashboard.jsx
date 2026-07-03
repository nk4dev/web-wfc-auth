import RegisterCard from "./RegisterCard.jsx";

export default function ProtectedDashboard() {
  return (
    <main className="dashboard">
      <h2>保護されたダッシュボード</h2>
      <p>NFC認証を通過したユーザーだけがこの画面を見られます。</p>

      <div className="grid">
        <div className="tile">
          <span className="tile__num">12</span>
          <span className="tile__label">アクティブ端末</span>
        </div>
        <div className="tile">
          <span className="tile__num">3</span>
          <span className="tile__label">登録カード</span>
        </div>
        <div className="tile">
          <span className="tile__num">98%</span>
          <span className="tile__label">稼働率</span>
        </div>
      </div>

      <RegisterCard />

      <p className="note">
        ※ 重要な操作にはPINや生体認証など、NFC以外の要素も併用することを推奨します。
      </p>
    </main>
  );
}
