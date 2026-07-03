import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Web NFC は HTTPS（または localhost）が必須。
// 実機(Android)で確認する場合は `npm run dev -- --host` で LAN 公開し、
// HTTPS が必要なら mkcert などで証明書を用意してください。
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5225,
    // /api/* を Vite サーバー経由でバックエンドに転送する。
    // これにより CORS 不要・モバイル実機からも動作する。
    proxy: {
      "/api": {
        target: "http://localhost:3000",
        changeOrigin: true,
      },
    },
  },
});
