// Portal do Parceiro (J1364) — contrato v2 dos envios (código de envio, cabeçalho pelo portal, arquivos, coringa v2).
// Fonte: `docs/portal/CONTRATO-PORTAL-V2.md` v2.0 da J1363 (`j1363/portal-contrato-v2`) e o comentário no mowig-api #1234
// (02:31Z, atualizado 02:55Z: arquivo em base64 no JSON; sem aviso SEM_ARQUIVO). É ADITIVO sobre a v1.1 (J1307): as rotas v1.1 seguem em `portal-api.ts`; tudo o que é v2
// (rotas, corpos e respostas) vive SÓ aqui, para o alinhamento ser num arquivo. Decisões: VINC-2/3/4/6 (ERP_40A) e CRG-1.3,
// CRG-3.11, 3.12a, 3.13 (ERP_10D).

/** Alinhamento com o contrato publicado pela J1363 no #1234. */
export const CONTRATO_ENVIOS_V2 = {
  versao: "2",
  estado: "REAL" as "PROVISORIO" | "REAL",
  fonte:
    "mowig-api docs/portal/CONTRATO-PORTAL-V2.md v2.0 (J1363); #1234 atualizado 2026-12-09T02:55Z",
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

/**
 * Campos de cabeçalho do POST /envios (ausente = sem valor) e corpo do PUT /envios/:id/cabecalho (ausente mantém, `null`
 * limpa). `por_conta` só em AT e AT_ESPECIAL (fora deles = 422 CABECALHO_INVALIDO).
 */
export interface CamposCabecalho {
  ordem_compra?: string | null;
  tipo?: TipoEnvio;
  por_conta?: PorConta | null;
  observacao?: string | null;
  consumidor_final?: boolean;
}

/** Herdado do cadastro do emissor logado (vínculo); nenhuma rota recebe estes campos. */
export interface EmissorEnvio {
  cnpj: string | null;
  razao_social: string | null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Arquivos (bucket privado; JSON com base64, arquivo ≤ 20 MB; reenviar = nova versão)
// ---------------------------------------------------------------------------------------------------------------------
export type TipoArquivo = "PROMOB" | "XML";
export const LIMITE_ARQUIVO_BYTES = 20 * 1024 * 1024;

/** Conteúdo do arquivo em base64 (sem o prefixo `data:`), para o corpo JSON do PUT …/arquivo. */
export async function arquivoEmBase64(arquivo: Blob): Promise<string> {
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  let binario = "";
  const passo = 0x8000;
  for (let i = 0; i < bytes.length; i += passo)
    binario += String.fromCharCode(...bytes.subarray(i, i + passo));
  return btoa(binario);
}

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

/** Linha do PUT …/padroes: um padrão do cadastro OU texto livre de OUTRO PADRÃO (CRG-3.13, 1 a 120). */
export type PadraoDeclarado =
  { coringa: string; padrao: string } | { coringa: string; outro_padrao: string };

/** Padrão salvo, como vem no envio: `outro_padrao` booleano e `nome` (do padrão ou o texto do OUTRO PADRÃO). */
export interface PadraoSalvo {
  coringa: string;
  padrao: string | null;
  nome: string | null;
  outro_padrao: boolean;
}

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
  /** Em SEM_EQUIVALENTE: `NENHUM` ou `AMBIGUO`. */
  detalhe?: string | null;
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
  /** Padrões salvos (um por coringa). */
  padroes: PadraoSalvo[];
  derivacao: ItemDerivacao[];
  /** `OUTRO_PADRAO`, `SEM_EQUIVALENTE`. */
  pendencias: string[];
}

/** Normaliza um padrão salvo (aceita também a forma do PUT, com `outro_padrao` em texto). */
export function padraoSalvo(
  p: Partial<PadraoSalvo> & { coringa: string; outro_padrao?: boolean | string | null },
): PadraoSalvo {
  if (typeof p.outro_padrao === "string" && p.outro_padrao)
    return { coringa: p.coringa, padrao: null, nome: p.outro_padrao, outro_padrao: true };
  return {
    coringa: p.coringa,
    padrao: p.padrao ?? null,
    nome: p.nome ?? null,
    outro_padrao: p.outro_padrao === true,
  };
}

/** Completa os campos v2 ausentes (envio antigo, v1.1) sem inventar código. */
export function camposV2<
  T extends Partial<Omit<CamposEnvioV2, "padroes">> & {
    padroes?: Parameters<typeof padraoSalvo>[0][];
  },
>(e: T): Omit<T, "padroes"> & CamposEnvioV2 {
  return {
    ...e,
    codigo_envio: e.codigo_envio ?? null,
    tipo: e.tipo ?? null,
    por_conta: e.por_conta ?? null,
    observacao: e.observacao ?? null,
    consumidor_final: e.consumidor_final === true,
    emissor: e.emissor ?? null,
    arquivos: e.arquivos ?? [],
    padroes: (e.padroes ?? []).map(padraoSalvo),
    derivacao: e.derivacao ?? [],
    pendencias: e.pendencias ?? [],
  };
}

// ---------------------------------------------------------------------------------------------------------------------
// Rotas v2. `chamar` é o cliente JSON autenticado de `portal-api.ts`.
// ---------------------------------------------------------------------------------------------------------------------
export type Chamar = <T>(
  caminho: string,
  init?: { metodo?: "GET" | "POST" | "PUT"; corpo?: unknown; chave?: string },
) => Promise<T>;

export const ROTAS_ENVIOS_V2 = {
  padroes: "/envios/coringa/padroes",
  cabecalho: (id: number) => `/envios/${id}/cabecalho`,
  padroesDoEnvio: (id: number) => `/envios/${id}/padroes`,
  arquivo: (id: number) => `/envios/${id}/arquivo`,
};

/** Rotas v2 que devolvem o envio (`{ ok, envio }` ou solto); a normalização fica com quem chama. */
export interface EnviosApiV2<E> {
  padroesCoringa(): Promise<PadroesCoringas>;
  salvarCabecalho(id: number, corpo: CamposCabecalho): Promise<E>;
  salvarPadroes(id: number, corpo: CorpoPadroes): Promise<E>;
  enviarArquivo(id: number, tipo: TipoArquivo, arquivo: File): Promise<E>;
}

export function criarEnviosApiV2<E>(chamar: Chamar, normalizar: (r: unknown) => E): EnviosApiV2<E> {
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
      normalizar(
        await chamar(ROTAS_ENVIOS_V2.arquivo(id), {
          metodo: "PUT",
          corpo: {
            tipo,
            nome: arquivo.name.slice(0, 200),
            conteudo_base64: await arquivoEmBase64(arquivo),
          },
        }),
      ),
  };
}
