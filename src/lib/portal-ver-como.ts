// Portal do Parceiro — J1430 (POR-ALC-1): VER COMO A LOJA pela equipe da Mowig.
// A tela só guarda QUAL loja a pessoa escolheu (sessionStorage da aba). Quem pode ver qual loja, e o quê, decide o servidor
// (matriz do Cerne, mowig-api) a cada chamada: a loja escolhida aqui nunca alarga o escopo. Sempre só leitura.
import type { User } from "@supabase/supabase-js";
import { isLojistaUser, portalApiUrl } from "@/lib/portal";
import type { PerfilVerComo } from "@/lib/portal-api";

const CHAVE = "portal.verComo.loja";

export interface LojaVerComo {
  numero: number;
  nome: string;
}

export interface LojaResumo {
  numero: number;
  nome: string | null;
  razaoSocial: string | null;
  cnpj: string | null;
  situacao?: string | null;
}

export interface ResultadoLojas {
  perfis: PerfilVerComo[];
  lojas: LojaResumo[];
}

export const ROTULO_PERFIL_VER_COMO: Record<PerfilVerComo, string> = {
  ADMIN: "Administração",
  DIRETORIA: "Diretoria",
  SUPERVISAO_COMERCIAL: "Supervisão comercial",
  REPRESENTANTE: "Representante",
  FINANCEIRO: "Financeiro (só cobrança e crédito)",
};

/** Login de equipe da Mowig no HubM (Google). O servidor confere de novo: isto só decide qual tela abrir. */
export function isEquipeMowigUser(user: User | null | undefined): boolean {
  if (!user || isLojistaUser(user)) return false;
  const provedor = String(user.app_metadata?.provider ?? "").toLowerCase();
  return provedor === "google";
}

function armazenamento(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function lerLojaVerComo(): LojaVerComo | null {
  const bruto = armazenamento()?.getItem(CHAVE);
  if (!bruto) return null;
  try {
    const o = JSON.parse(bruto) as Partial<LojaVerComo>;
    if (Number.isInteger(o.numero) && (o.numero ?? 0) > 0 && typeof o.nome === "string")
      return { numero: o.numero as number, nome: o.nome };
  } catch {
    /* valor estragado: trata como sem loja */
  }
  return null;
}

export function guardarLojaVerComo(loja: LojaVerComo): void {
  armazenamento()?.setItem(CHAVE, JSON.stringify({ numero: loja.numero, nome: loja.nome }));
}

export function sairDoVerComo(): void {
  armazenamento()?.removeItem(CHAVE);
}

export function nomeDaLojaResumo(l: LojaResumo): string {
  return l.nome ?? l.razaoSocial ?? `Parceiro ${l.numero}`;
}

export class VerComoErro extends Error {
  constructor(
    readonly status: number,
    readonly codigo: string | null,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

const MENSAGENS: Record<string, string> = {
  SEM_PERFIL:
    "Seu perfil na Mowig não dá acesso ao VER COMO A LOJA. Quem vê: administração, diretoria, supervisão comercial, representantes (só as lojas deles) e financeiro (só cobrança e crédito).",
  CONTA_NAO_E_DE_EQUIPE:
    "Esta conta não é de equipe da Mowig. Entre com o login de equipe (Google).",
};

/** GET /v1/equipe-portal/ver-como/lojas?q= — o recorte (todas ou só as do representante) vem do servidor. */
export async function buscarLojasVerComo(
  token: string,
  q: string,
  opcoes: { usuario?: User | null; baseUrl?: string; fetchImpl?: typeof fetch } = {},
): Promise<ResultadoLojas> {
  // J1534: mesma fonte única de URL do portal (a equipe nunca é lojista de teste → produção).
  const base = (opcoes.baseUrl ?? portalApiUrl(opcoes.usuario))?.replace(/\/$/, "") ?? null;
  if (!base)
    throw new VerComoErro(
      503,
      null,
      "VER COMO A LOJA indisponível neste momento. Tente mais tarde.",
    );
  const f = opcoes.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const qs = q.trim() ? `?${new URLSearchParams({ q: q.trim().slice(0, 80) }).toString()}` : "";
  let resp: Response;
  try {
    resp = await f(`${base}/v1/equipe-portal/ver-como/lojas${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    throw new VerComoErro(0, null, "Sem conexão com o servidor.");
  }
  let json: unknown = null;
  try {
    json = await resp.json();
  } catch {
    json = null;
  }
  if (!resp.ok) {
    const o = (json ?? {}) as { codigo?: string; erro?: string };
    const codigo = o.codigo ?? null;
    const msg =
      (codigo && MENSAGENS[codigo]) ??
      (resp.status === 401 ? "Sessão expirada. Entre novamente." : null) ??
      (resp.status === 503
        ? "VER COMO A LOJA indisponível neste momento. Tente mais tarde."
        : null) ??
      o.erro ??
      "Não foi possível buscar as lojas.";
    throw new VerComoErro(resp.status, codigo, msg);
  }
  const o = json as Partial<ResultadoLojas>;
  return { perfis: o.perfis ?? [], lojas: o.lojas ?? [] };
}
