import type { Session, User } from "@supabase/supabase-js";

/** Lojista = usuário do Auth com app_metadata.tipo = 'lojista' (gravado só pelo servidor; sem linha em profiles). */
export function isLojistaUser(user: User | null | undefined): boolean {
  return user?.app_metadata?.tipo === "lojista";
}

export function isLojistaSession(session: Session | null | undefined): boolean {
  return isLojistaUser(session?.user);
}

/** API do ERP de PRODUÇÃO (rotas /v1/portal/*). Origem também liberada em connect-src (vercel.json). */
const ORIGEM_PRODUCAO_PADRAO = "https://mowig-api-596192369800.southamerica-east1.run.app";
export const PORTAL_API_URL_PRODUCAO = (
  (import.meta.env.VITE_PORTAL_API_URL as string | undefined) ?? ORIGEM_PRODUCAO_PADRAO
).replace(/\/$/, "");

/** Origem do Cerne TESTE (PORTAL-TESTE-1, J1534) — só para conferir a CSP; a URL de uso vem de VITE_PORTAL_API_URL_TESTE. */
export const PORTAL_API_ORIGEM_TESTE =
  "https://mowig-api-teste-596192369800.southamerica-east1.run.app";

/**
 * J1534 (PORTAL-TESTE-1): lojista de teste = lojista com app_metadata.ambiente = "teste" (gravado só pelo servidor,
 * pela função portal-lojista-admin chamada pelo Cerne TESTE). Nenhuma tela do lojista grava essa marca.
 */
export function isLojistaTeste(user: User | null | undefined): boolean {
  return isLojistaUser(user) && user?.app_metadata?.ambiente === "teste";
}

type EnvPortal = { VITE_PORTAL_API_URL_TESTE?: string };

/**
 * A ÚNICA fonte da URL da API do portal (todo o portal-api.ts, envios, coletas, cobranças, ver-como passam por aqui).
 * - lojista de teste → VITE_PORTAL_API_URL_TESTE; sem valor = `null` (portal em preparação para ele): NUNCA cai na produção;
 * - todos os demais → a URL de produção de hoje.
 */
export function portalApiUrl(
  user: User | null | undefined,
  env: EnvPortal = import.meta.env as EnvPortal,
): string | null {
  if (isLojistaTeste(user)) {
    const teste = (env.VITE_PORTAL_API_URL_TESTE ?? "").trim().replace(/\/$/, "");
    if (!teste.startsWith("https://")) return null;
    // salvaguarda: se a variável de teste apontar para a produção por engano, o lojista de teste fica sem portal
    try {
      const origem = new URL(teste).origin;
      if (origem === new URL(PORTAL_API_URL_PRODUCAO).origin || origem === ORIGEM_PRODUCAO_PADRAO)
        return null;
    } catch {
      return null;
    }
    return teste;
  }
  return PORTAL_API_URL_PRODUCAO;
}

// J661: o contrato do /me mudou na J557 (papéis GESTOR/FINANCEIRO/IMPLANTADOR/CONSULTA + `capacidades`); o tipo vive em portal-api.ts.
import type { PortalMe } from "@/lib/portal-api";
export type { PortalMe };

export type PortalMeResultado =
  | { estado: "ok"; me: PortalMe }
  | { estado: "em-preparacao" } // ERP 503 (portal desligado) ou fora do ar
  | { estado: "nao-autenticado" } // 401
  | { estado: "sem-acesso" }; // 403 (sem vínculo vigente)

export async function buscarPortalMe(
  accessToken: string,
  user: User | null | undefined,
  fetchImpl: typeof fetch = (...a) => fetch(...a),
): Promise<PortalMeResultado> {
  const base = portalApiUrl(user);
  if (!base) return { estado: "em-preparacao" }; // lojista de teste sem URL do Cerne TESTE
  let resp: Response;
  try {
    resp = await fetchImpl(`${base}/v1/portal/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  } catch {
    // rede/CORS ainda não liberado: tratado como portal em preparação
    return { estado: "em-preparacao" };
  }
  if (resp.status === 401) return { estado: "nao-autenticado" };
  if (resp.status === 403) return { estado: "sem-acesso" };
  if (!resp.ok) return { estado: "em-preparacao" };
  const corpo = (await resp.json()) as PortalMe;
  return { estado: "ok", me: corpo };
}

/** Tradução das mensagens do Supabase Auth para o lojista. */
export function mensagemErroAuth(
  erro: { message?: string; code?: string } | null | undefined,
): string {
  const msg = (erro?.message ?? "").toLowerCase();
  const code = erro?.code ?? "";
  if (code === "user_banned" || msg.includes("banned"))
    return "Acesso desativado. Fale com a Mowig.";
  if (code === "invalid_credentials" || msg.includes("invalid login"))
    return "E-mail ou senha incorretos.";
  if (
    code === "over_request_rate_limit" ||
    code === "over_email_send_rate_limit" ||
    msg.includes("rate limit")
  )
    return "Muitas tentativas. Aguarde alguns minutos e tente de novo.";
  if (code === "weak_password" || msg.includes("password"))
    return "A senha não atende aos requisitos de segurança.";
  return "Não foi possível concluir. Tente novamente.";
}

export const SENHA_MIN = 10;

export function validarSenha(senha: string): string | null {
  if (senha.length < SENHA_MIN) return `A senha precisa ter pelo menos ${SENHA_MIN} caracteres.`;
  if (!/[A-Za-z]/.test(senha) || !/\d/.test(senha)) return "Use letras e números na senha.";
  return null;
}
