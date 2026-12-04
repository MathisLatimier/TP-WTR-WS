import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const SERVER_URL = process.env.SERVER_URL ?? "http://localhost:3001";

const proxy = {
  "/socket.io": { target: SERVER_URL, ws: true },
};

export default defineConfig({
  plugins: [react()],
  server: { host: true, port: 3000, proxy },
  preview: { host: true, port: 3000, proxy },
});
