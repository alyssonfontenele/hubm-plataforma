// J1371 · Smoke de TELAS do Portal do Parceiro contra o TESTE do Cerne + branch Supabase portal-mowig (fora do e2e normal).
// O app roda local (vite dev) apontado para o branch e para o TESTE. O Chrome sobe com --disable-web-security só neste
// navegador de teste, porque o CORS do TESTE (PORTAL_ORIGENS) não inclui localhost; nada disso vai para produção.
import { defineConfig } from "@playwright/test";

const PORTA = 4410;
const req = (n: string) => {
  const v = process.env[n];
  if (!v) throw new Error(`Falta a variável ${n}`);
  return v.replace(/\/$/, "");
};

export default defineConfig({
  testDir: ".",
  testMatch: "smoke-telas.e2e.ts",
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 20_000 },
  reporter: [["list"]],
  outputDir: "../../test-results/smoke-portal",
  use: {
    baseURL: `http://127.0.0.1:${PORTA}`,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    viewport: { width: 1440, height: 900 },
    screenshot: "on",
    launchOptions: { args: ["--disable-web-security"] },
  },
  webServer: {
    command: `npx vite dev --host 127.0.0.1 --port ${PORTA} --strictPort`,
    cwd: "../..",
    url: `http://127.0.0.1:${PORTA}/portal/entrar`,
    timeout: 120_000,
    reuseExistingServer: false,
    env: {
      VITE_SUPABASE_URL: req("SMOKE_SUPABASE_URL"),
      VITE_SUPABASE_ANON_KEY: req("SMOKE_SUPABASE_ANON_KEY"),
      VITE_COMPANY_SLUG: "mowig",
      VITE_PORTAL_API_URL: req("SMOKE_CERNE_URL"),
    },
  },
});
