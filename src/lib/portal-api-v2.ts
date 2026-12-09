// Portal do Parceiro (J1364) — BLOCO PROVISÓRIO do contrato v2 dos envios (código de envio, cabeçalho pelo portal, coringa v2).
// O contrato real é da J1363 (mowig-api, PR empilhado no #1267), publicado no #1234. Enquanto ele não chega, TODO nome de rota,
// corpo e resposta da v2 vive SÓ aqui, para o alinhamento ser num arquivo. O que não mudou desde a v1.1 (J1307) segue em
// `portal-api.ts`. Decisões: VINC-2/3/4/6 (ERP_40A) e CRG-1.3, CRG-3.11, 3.12a, 3.13 (ERP_10D).

/** Situação do alinhamento com o contrato publicado pela J1363. Troca para "REAL" quando o bloco abaixo bater com o #1234. */
export const CONTRATO_ENVIOS_V2 = { versao: "2", estado: "PROVISORIO" as "PROVISORIO" | "REAL" };

// ---------------------------------------------------------------------------------------------------------------------
// Código de envio (VINC-2/3/4) — gerado SEMPRE pela API; o navegador só mostra e copia.
// ---------------------------------------------------------------------------------------------------------------------
/** Alfabeto da VINC-3: 0–9 e A–Z sem I, L, O, U (32 símbolos). */
export const ALFABETO_CODIGO_ENVIO = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Forma do código (9 caracteres do alfabeto). Só para decidir se mostra; o verificador é da API e do Cerne. */
export function pareceCodigoEnvio(codigo: string | null | undefined): codigo is string {
  return typeof codigo === "string" && /^[0-9ABCDEFGHJKMNPQRSTVWXYZ]{9}$/.test(codigo);
}

/**
 * VINC-1 (reserva): enquanto o campo CÓDIGO DE ENVIO não existir na biblioteca dos lojistas (pendência do Valdemir),
 * o código pode ir no campo Ordem de Compra. Constante ÚNICA; desligada (vale a VINC-2).
 */
export const CODIGO_NA_ORDEM_DE_COMPRA = false;

export const INSTRUCAO_CODIGO_ENVIO =
  "Cole este código no campo CÓDIGO DE ENVIO das Informações adicionais do projeto no Promob, antes de exportar.";
export const INSTRUCAO_CODIGO_ENVIO_VIA_OC =
  "Cole este código no campo Ordem de Compra das Informações adicionais do projeto no Promob, antes de exportar. A ordem de compra real fica registrada aqui no portal.";

export function instrucaoCodigoEnvio(viaOc: boolean = CODIGO_NA_ORDEM_DE_COMPRA): string {
  return viaOc ? INSTRUCAO_CODIGO_ENVIO_VIA_OC : INSTRUCAO_CODIGO_ENVIO;
}

// ---------------------------------------------------------------------------------------------------------------------
// Cabeçalho do envio (VINC-6): OC, tipo, observação e consumidor final pelo portal; CNPJ e razão social do emissor logado.
// ---------------------------------------------------------------------------------------------------------------------
/** Tipo do conjunto (ERP_40 POR-H7). Declarado pelo lojista; o Comercial valida ou reclassifica. */
export type TipoEnvio = "VENDA" | "VENDA_ESPECIAL" | "AT" | "AT_ESPECIAL";

export const TIPOS_ENVIO: { valor: TipoEnvio; rotulo: string }[] = [
  { valor: "VENDA", rotulo: "Venda" },
  { valor: "VENDA_ESPECIAL", rotulo: "Venda especial" },
  { valor: "AT", rotulo: "Assistência técnica" },
  { valor: "AT_ESPECIAL", rotulo: "Assistência técnica especial" },
];

export interface ConsumidorFinal {
  nome: string;
  /** CPF ou CNPJ, só dígitos. */
  documento: string | null;
}

export interface CabecalhoEnvio {
  ordem_compra: string | null;
  tipo: TipoEnvio | null;
  observacao: string | null;
  consumidor_final: ConsumidorFinal | null;
}

/** Herdado do cadastro do emissor logado (vínculo); nenhuma rota recebe estes campos. */
export interface EmissorEnvio {
  cnpj: string | null;
  razao_social: string | null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Coringa v2 (CRG-3.11 a 3.13): padrão escolhido uma vez por coringa; o sistema deriva chapa, fita e tapa-furo.
// ---------------------------------------------------------------------------------------------------------------------
export type TipoDerivado = "CHAPA" | "FITA" | "TAPA_FURO" | string;

export interface ItemDerivado {
  tipo: TipoDerivado;
  /** Espessura da chapa ou largura da fita, quando houver. */
  medida: string | null;
  de: string;
  para: string | null;
  para_descricao: string | null;
  /** Padrão sem equivalente nesta espessura/fita: vira pendência "SEM EQUIVALENTE" do PCP (aviso, não bloqueia). */
  sem_equivalente: boolean;
}

export interface Derivacao {
  ok: true;
  coringa: string;
  padrao: string;
  itens: ItemDerivado[];
}

/** Linha enviada no PUT …/coringa: um padrão do cadastro OU texto livre de OUTRO PADRÃO (CRG-3.13). */
export type LinhaDeclaracaoV2 =
  { coringa: string; padrao: string } | { coringa: string; outro_padrao: string };

export interface LinhaDeclaradaV2 {
  coringa: string;
  coringa_descricao?: string | null;
  padrao: string | null;
  padrao_descricao: string | null;
  outro_padrao: string | null;
  derivados: ItemDerivado[];
  /** Só aparece quando a Mowig alterou (v1.1 mantida). */
  origem?: "LOJISTA" | "MOWIG" | "SISTEMA" | string | null;
}

export interface CorpoDeclaracaoV2 {
  tem_coringa: boolean;
  linhas: LinhaDeclaracaoV2[];
  versao?: number;
}

// ---------------------------------------------------------------------------------------------------------------------
// Envio v2
// ---------------------------------------------------------------------------------------------------------------------
export type SituacaoEnvioV2 = "RASCUNHO" | "CONFIRMADO";

export interface EventoEnvioV2 {
  tipo: string;
  em: string;
  por: "LOJISTA" | "MOWIG" | "SISTEMA" | string;
  texto: string;
}

export interface EnvioPortalV2 {
  id: number;
  situacao: SituacaoEnvioV2;
  nome_arquivo: string;
  /** VINC-2/3: 9 caracteres gerados pela API (um por linha do envio, VINC-4). Nulo só em envio antigo (v1). */
  codigo_envio: string | null;
  cabecalho: CabecalhoEnvio;
  emissor: EmissorEnvio | null;
  import_key: string | null;
  tem_coringa: boolean;
  editavel: boolean;
  criado_em: string;
  confirmado_em: string | null;
  versao: number;
  declaracao: LinhaDeclaradaV2[];
  pedido: number | null;
  trilha?: EventoEnvioV2[];
  avisos?: string[];
}

export interface CorpoNovoEnvioV2 {
  nome_arquivo: string;
  /** Opcional na v2: o código nasce antes do XML (o lojista cola no Promob e só então exporta). */
  cabecalho_xml?: string;
  tem_coringa: boolean;
  tipo: TipoEnvio;
  ordem_compra?: string;
  observacao?: string;
  consumidor_final?: ConsumidorFinal;
}

// ---------------------------------------------------------------------------------------------------------------------
// Rotas v2 (provisórias). `chamar` é o cliente autenticado de `portal-api.ts` (base + /v1/portal, JWT, erros).
// ---------------------------------------------------------------------------------------------------------------------
export type Chamar = <T>(
  caminho: string,
  init?: { metodo?: "GET" | "POST" | "PUT"; corpo?: unknown; chave?: string },
) => Promise<T>;

export const ROTAS_ENVIOS_V2 = {
  envios: "/envios?limite=50",
  envio: (id: number) => `/envios/${id}`,
  criar: "/envios",
  declaracao: (id: number) => `/envios/${id}/coringa`,
  confirmar: (id: number) => `/envios/${id}/confirmar`,
  derivacao: "/envios/coringa/derivacao",
};

type EnvioResposta = EnvioPortalV2 | { ok: true; envio: EnvioPortalV2 };

/** Aceita o envio solto ou embrulhado em `envio`, e completa campos v2 ausentes (envio antigo, v1). */
export function normalizarEnvioV2(r: EnvioResposta): EnvioPortalV2 {
  const e = ("envio" in r && r.envio ? r.envio : r) as Partial<EnvioPortalV2> & {
    ordem_compra?: string | null;
  };
  return {
    ...(e as EnvioPortalV2),
    codigo_envio: e.codigo_envio ?? null,
    cabecalho: e.cabecalho ?? {
      ordem_compra: e.ordem_compra ?? null,
      tipo: null,
      observacao: null,
      consumidor_final: null,
    },
    emissor: e.emissor ?? null,
    declaracao: (e.declaracao ?? []).map((d) => ({
      ...d,
      padrao: d.padrao ?? null,
      padrao_descricao: d.padrao_descricao ?? null,
      outro_padrao: d.outro_padrao ?? null,
      derivados: d.derivados ?? [],
    })),
  };
}

export interface EnviosApiV2 {
  envios(): Promise<{ envios: EnvioPortalV2[]; proximoCursor: string | null }>;
  envio(id: number): Promise<EnvioPortalV2>;
  criarEnvio(corpo: CorpoNovoEnvioV2, chave: string): Promise<EnvioPortalV2>;
  salvarDeclaracao(id: number, corpo: CorpoDeclaracaoV2): Promise<EnvioPortalV2>;
  confirmarEnvio(id: number, chave: string): Promise<EnvioPortalV2>;
  derivacaoCoringa(coringa: string, padrao: string): Promise<Derivacao>;
}

export function criarEnviosApiV2(chamar: Chamar): EnviosApiV2 {
  return {
    envios: async () => {
      const r = await chamar<{ envios?: EnvioResposta[]; proximoCursor?: string | null }>(
        ROTAS_ENVIOS_V2.envios,
      );
      return {
        envios: (r.envios ?? []).map(normalizarEnvioV2),
        proximoCursor: r.proximoCursor ?? null,
      };
    },
    envio: async (id) => normalizarEnvioV2(await chamar<EnvioResposta>(ROTAS_ENVIOS_V2.envio(id))),
    criarEnvio: async (corpo, chave) =>
      normalizarEnvioV2(
        await chamar<EnvioResposta>(ROTAS_ENVIOS_V2.criar, { metodo: "POST", corpo, chave }),
      ),
    salvarDeclaracao: async (id, corpo) =>
      normalizarEnvioV2(
        await chamar<EnvioResposta>(ROTAS_ENVIOS_V2.declaracao(id), { metodo: "PUT", corpo }),
      ),
    confirmarEnvio: async (id, chave) =>
      normalizarEnvioV2(
        await chamar<EnvioResposta>(ROTAS_ENVIOS_V2.confirmar(id), {
          metodo: "POST",
          corpo: {},
          chave,
        }),
      ),
    derivacaoCoringa: (coringa, padrao) =>
      chamar<Derivacao>(ROTAS_ENVIOS_V2.derivacao, {
        metodo: "POST",
        corpo: { coringa, padrao },
      }),
  };
}
