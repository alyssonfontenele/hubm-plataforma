// Portal do Parceiro (J1364) — contrato v2 dos envios (código de envio, cabeçalho pelo portal, arquivos, coringa v2).
// Fonte: comentário da J1363 no mowig-api #1234 (2026-12-09T02:31Z, "rascunho estável"; doc `docs/portal/CONTRATO-PORTAL-V2.md`
// na `j1363/portal-contrato-v2`). É ADITIVO sobre a v1.1 (J1307): as rotas v1.1 seguem em `portal-api.ts`; tudo o que é v2
// (rotas, corpos e respostas) vive SÓ aqui, para o alinhamento ser num arquivo. Decisões: VINC-2/3/4/6 (ERP_40A) e CRG-1.3,
// CRG-3.11, 3.12a, 3.13 (ERP_10D).

/** Alinhamento com o contrato publicado pela J1363 no #1234. */
export const CONTRATO_ENVIOS_V2 = {
  versao: "2",
  estado: "REAL" as "PROVISORIO" | "REAL",
  fonte: "mowig-api #1234, J1363, 2026-12-09T02:31Z",
};

// ---------------------------------------------------------------------------------------------------------------------
// Código de envio (VINC-2/3/4) — gerado SEMPRE pela API; o navegador só mostra e copia.
// ---------------------------------------------------------------------------------------------------------------------
/** Alfabeto da VINC-3: 0–9 e A–Z sem I, L, O, U (32 símbolos). */
export const ALFABETO_CODIGO_ENVIO = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** Forma do código (9 caracteres do alfabeto). Só decide se mostra; o verificador é da API e do Cerne. */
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
// Cabeçalho (VINC-6): OC, tipo, por conta, observação e consumidor final pelo portal; CNPJ e razão social do emissor.
// ---------------------------------------------------------------------------------------------------------------------
/** Tipo do conjunto (ERP_40 POR-H7). Declarado pelo lojista; o Comercial valida ou reclassifica. */
export type TipoEnvio = "VENDA" | "VENDA_ESPECIAL" | "AT" | "AT_ESPECIAL";
/** Quem paga a assistência (obrigatório só em AT e AT_ESPECIAL). */
export type PorConta = "LOJA" | "INDUSTRIA";

export const TIPOS_ENVIO: { valor: TipoEnvio; rotulo: string }[] = [
  { valor: "VENDA", rotulo: "Venda" },
  { valor: "VENDA_ESPECIAL", rotulo: "Venda especial" },
  { valor: "AT", rotulo: "Assistência técnica" },
  { valor: "AT_ESPECIAL", rotulo: "Assistência técnica especial" },
];

export const POR_CONTA: { valor: PorConta; rotulo: string }[] = [
  { valor: "LOJA", rotulo: "Loja" },
  { valor: "INDUSTRIA", rotulo: "Indústria" },
];

export function exigePorConta(tipo: TipoEnvio | "" | null | undefined): boolean {
  return tipo === "AT" || tipo === "AT_ESPECIAL";
}

/** Limite da observação no contrato (≤ 600). */
export const LIMITE_OBSERVACAO = 600;

/** Corpo do PUT /envios/:id/cabecalho (todos opcionais) e campos de cabeçalho do POST /envios. */
export interface CamposCabecalho {
  ordem_compra?: string;
  tipo?: TipoEnvio;
  por_conta?: PorConta;
  observacao?: string;
  consumidor_final?: boolean;
}

/** Herdado do cadastro do emissor logado (vínculo); nenhuma rota recebe estes campos. */
export interface EmissorEnvio {
  cnpj: string | null;
  razao_social: string | null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Arquivos (bucket privado; PUT cru, ≤ 21 MiB)
// ---------------------------------------------------------------------------------------------------------------------
export type TipoArquivo = "PROMOB" | "XML";
export const LIMITE_ARQUIVO_BYTES = 21 * 1024 * 1024;

export interface ArquivoEnvio {
  tipo: TipoArquivo | string;
  nome: string;
  tamanho: number;
  sha256: string;
  em: string;
}

// ---------------------------------------------------------------------------------------------------------------------
// Coringa v2 (CRG-3.11 a 3.13): padrão escolhido uma vez por coringa; a API deriva chapa, fita e tapa-furo.
// ---------------------------------------------------------------------------------------------------------------------
export interface ItemCoringa {
  codigo: string;
  tipo: string;
  espessura: string | null;
  largura: string | null;
}

export interface PadraoPermitido {
  padrao: string;
  nome: string;
}

export interface CoringaComPadroes {
  /** Representação do coringa (ex.: "012"). */
  coringa: string;
  nome: string;
  grupo: string | null;
  itens: ItemCoringa[];
  /** Cadastro vazio = [] (CRG-3.12a): a tela oferece só OUTRO PADRÃO. */
  padroes: PadraoPermitido[];
  outro_padrao: boolean;
}

export interface PadroesCoringas {
  disponivel: boolean;
  coringas: CoringaComPadroes[];
  aviso: string | null;
}

/** Linha do PUT …/padroes: um padrão do cadastro OU texto livre de OUTRO PADRÃO (CRG-3.13, ≤ 120). */
export type PadraoDeclarado =
  { coringa: string; padrao: string } | { coringa: string; outro_padrao: string };

export interface CorpoPadroes {
  tem_coringa: boolean;
  padroes: PadraoDeclarado[];
  versao?: number;
}

export type SituacaoDerivacao = "OK" | "SEM_EQUIVALENTE" | "OUTRO_PADRAO";

export interface ItemDerivacao {
  coringa: string;
  item: string;
  tipo: string;
  espessura: string | null;
  largura: string | null;
  real: string | null;
  real_descricao: string | null;
  situacao: SituacaoDerivacao | string;
  texto_borda?: string | null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Campos v2 do envio (somam-se aos da v1.1)
// ---------------------------------------------------------------------------------------------------------------------
export interface CamposEnvioV2 {
  /** VINC-2/3: 9 caracteres gerados pela API (um por envio = linha, VINC-4). Nulo só em envio antigo (v1.1). */
  codigo_envio: string | null;
  tipo: TipoEnvio | null;
  por_conta: PorConta | null;
  observacao: string | null;
  consumidor_final: boolean;
  emissor: EmissorEnvio | null;
  arquivos: ArquivoEnvio[];
  /** Padrões declarados (mesma forma do PUT). */
  padroes: PadraoDeclarado[];
  derivacao: ItemDerivacao[];
  /** `OUTRO_PADRAO`, `SEM_EQUIVALENTE`. */
  pendencias: string[];
}

/** Completa os campos v2 ausentes (envio antigo, v1.1) sem inventar código. */
export function camposV2<T extends Partial<CamposEnvioV2>>(e: T): T & CamposEnvioV2 {
  return {
    ...e,
    codigo_envio: e.codigo_envio ?? null,
    tipo: e.tipo ?? null,
    por_conta: e.por_conta ?? null,
    observacao: e.observacao ?? null,
    consumidor_final: e.consumidor_final === true,
    emissor: e.emissor ?? null,
    arquivos: e.arquivos ?? [],
    padroes: e.padroes ?? [],
    derivacao: e.derivacao ?? [],
    pendencias: e.pendencias ?? [],
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Rotas v2. `chamar` é o cliente JSON autenticado de `portal-api.ts`; `enviarCru` manda corpo binário.
// ---------------------------------------------------------------------------------------------------------------------
export type Chamar = <T>(
  caminho: string,
  init?: { metodo?: "GET" | "POST" | "PUT"; corpo?: unknown; chave?: string },
) => Promise<T>;
export type EnviarCru = <T>(caminho: string, corpo: Blob) => Promise<T>;

export const ROTAS_ENVIOS_V2 = {
  padroes: "/envios/coringa/padroes",
  cabecalho: (id: number) => `/envios/${id}/cabecalho`,
  padroesDoEnvio: (id: number) => `/envios/${id}/padroes`,
  arquivo: (id: number, tipo: TipoArquivo, nome: string) =>
    `/envios/${id}/arquivo?${new URLSearchParams({ tipo, nome: nome.slice(0, 200) }).toString()}`,
};

/** Rotas v2 que devolvem o envio (`{ ok, envio }` ou solto); a normalização fica com quem chama. */
export interface EnviosApiV2<E> {
  padroesCoringa(): Promise<PadroesCoringas>;
  salvarCabecalho(id: number, corpo: CamposCabecalho): Promise<E>;
  salvarPadroes(id: number, corpo: CorpoPadroes): Promise<E>;
  enviarArquivo(id: number, tipo: TipoArquivo, arquivo: File): Promise<E>;
}

export function criarEnviosApiV2<E>(
  chamar: Chamar,
  enviarCru: EnviarCru,
  normalizar: (r: unknown) => E,
): EnviosApiV2<E> {
  return {
    padroesCoringa: async () => {
      const r = await chamar<{
        disponivel?: boolean;
        coringas?: CoringaComPadroes[];
        aviso?: string | null;
      }>(ROTAS_ENVIOS_V2.padroes);
      return {
        disponivel: r.disponivel !== false,
        coringas: (r.coringas ?? []).map((c) => ({
          ...c,
          grupo: c.grupo ?? null,
          itens: c.itens ?? [],
          padroes: c.padroes ?? [],
          outro_padrao: c.outro_padrao !== false,
        })),
        aviso: r.aviso ?? null,
      };
    },
    salvarCabecalho: async (id, corpo) =>
      normalizar(await chamar(ROTAS_ENVIOS_V2.cabecalho(id), { metodo: "PUT", corpo })),
    salvarPadroes: async (id, corpo) =>
      normalizar(await chamar(ROTAS_ENVIOS_V2.padroesDoEnvio(id), { metodo: "PUT", corpo })),
    enviarArquivo: async (id, tipo, arquivo) =>
      normalizar(await enviarCru(ROTAS_ENVIOS_V2.arquivo(id, tipo, arquivo.name), arquivo)),
  };
}
