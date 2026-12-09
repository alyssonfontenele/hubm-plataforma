// Portal do Parceiro (J1308, CRG-3) — regras de apresentação do envio do projeto e do coringa declarado (puras, testáveis).
// Contrato: mowig-api docs/portal/CONTRATO-CORINGA.md (versão 1.1, J1307) + contrato v2 da J1363 (`portal-api-v2.ts`, J1364).
// A API decide liberação, catálogo, padrões, derivação, código de envio e validade; aqui só se lê o cabeçalho do XML,
// se monta o corpo e se escolhe o que mostrar.
import type {
  CoringaCatalogo,
  EnvioPortal,
  LinhaDeclaracao,
  SituacaoEnvios,
  TipoEventoEnvio,
  TomPilula,
} from "@/lib/portal-api";
import {
  exigePorConta,
  LIMITE_OBSERVACAO,
  type CamposCabecalho,
  type CoringaComPadroes,
  type CorpoPadroes,
  type ItemDerivacao,
  type ArquivoEnvio,
  type PadraoDeclarado,
  type PadraoSalvo,
  type PorConta,
  type TipoEnvio,
} from "@/lib/portal-api-v2";

/** Limite do contrato para `cabecalho_xml` (§3.4): só o início do XML trafega, onde fica a ImportKey. */
export const LIMITE_CABECALHO = 65_536;

/** Lê só o começo do arquivo XML (a ImportKey está no cabeçalho); o arquivo inteiro nunca sai do navegador. */
export async function lerCabecalhoXml(arquivo: Blob): Promise<string> {
  const pedaco = arquivo.slice(0, LIMITE_CABECALHO);
  const texto = await pedaco.text();
  return texto.slice(0, LIMITE_CABECALHO);
}

/** O XML parece do Promob? Só um filtro de tela para errar cedo; quem valida é a API. */
export function pareceXmlPromob(cabecalho: string): boolean {
  return /<\?xml|<PROMOB|<IMPORTKEY/i.test(cabecalho.slice(0, 4096));
}

export const ROTULO_SITUACAO_ENVIO: Record<EnvioPortal["situacao"], string> = {
  RASCUNHO: "Rascunho",
  CONFIRMADO: "Confirmado",
};

export function tomDoEnvio(e: Pick<EnvioPortal, "situacao" | "pedido">): TomPilula {
  if (e.situacao === "RASCUNHO") return "atencao";
  return e.pedido ? "ok" : "neutro";
}

/** Texto para quem não pode enviar (motivo vem da API). */
export function textoSemLiberacao(s: Pick<SituacaoEnvios, "motivo">): string {
  if (s.motivo === "PAPEL")
    return "Seu perfil só acompanha os envios. Para enviar projetos, peça ao gestor ou ao implantador da sua loja.";
  return "O envio de projetos pelo portal ainda não está liberado para a sua loja. Continue enviando por e-mail à Mowig.";
}

/** MDF coringa: é ele que o lojista escolhe; fita e tapa-furo saem da sugestão pela cor (CRG-1.2, contrato §3.3). */
export function ehMdf(c: Pick<CoringaCatalogo, "tipo">): boolean {
  return c.tipo.toUpperCase() === "MDF";
}

/** Rótulo do coringa na tela: "Coringa 2 · Grupo 1 · 18 mm". */
export function rotuloCoringa(
  c: Pick<CoringaCatalogo, "nome" | "grupo" | "espessura" | "descricao">,
): string {
  const nome = c.nome
    .replace(/\s*GRUPO\s*\d+\s*/i, " ")
    .trim()
    .toLowerCase()
    .replace(/(^|\s)\S/g, (l) => l.toUpperCase())
    .replace(/^Curinga/, "Coringa");
  const partes = [nome || c.descricao];
  if (c.grupo) partes.push(`Grupo ${c.grupo}`);
  if (c.espessura) partes.push(`${c.espessura} mm`);
  return partes.join(" · ");
}

/** Linha da tela (o que o lojista escolheu): coringa -> material real, ou vazio enquanto não escolhe. */
export interface LinhaForm {
  coringa: string;
  real: string;
}

/** Problemas da declaração antes de mandar (a API confere de novo): coringa repetido (CRG-3.2) e linha sem material. */
export function problemasDaDeclaracao(temCoringa: boolean, linhas: LinhaForm[]): string[] {
  if (!temCoringa) return [];
  const erros: string[] = [];
  if (linhas.length === 0)
    erros.push("Adicione ao menos um coringa ou marque que o projeto não tem coringa.");
  const vistos = new Set<string>();
  for (const l of linhas) {
    if (!l.coringa) erros.push("Escolha o coringa em todas as linhas.");
    else if (vistos.has(l.coringa)) erros.push("Cada coringa só pode ter um material por envio.");
    else vistos.add(l.coringa);
    if (l.coringa && !l.real) erros.push("Escolha o material real de cada coringa.");
  }
  return [...new Set(erros)];
}

/** Corpo do PUT /envios/:id/coringa (§3.7). Sem coringa = linhas vazias. */
export function montarDeclaracao(
  temCoringa: boolean,
  linhas: LinhaForm[],
  versao?: number,
): { tem_coringa: boolean; linhas: LinhaDeclaracao[]; versao?: number } {
  const corpo: { tem_coringa: boolean; linhas: LinhaDeclaracao[]; versao?: number } = {
    tem_coringa: temCoringa,
    linhas: temCoringa
      ? linhas.filter((l) => l.coringa && l.real).map((l) => ({ coringa: l.coringa, real: l.real }))
      : [],
  };
  if (versao !== undefined) corpo.versao = versao;
  return corpo;
}

/** A declaração salva (só MDF) vira as linhas da tela. */
export function linhasDoEnvio(e: Pick<EnvioPortal, "declaracao">): LinhaForm[] {
  return e.declaracao
    .filter((d) => d.tipo.toUpperCase() === "MDF")
    .map((d) => ({ coringa: d.coringa, real: d.real }));
}

/**
 * Pendências que a Mowig sinaliza (CRG-3.8; v2: `pendencias` OUTRO_PADRAO e SEM_EQUIVALENTE; falta de
 * arquivo pelos `arquivos`, só em RASCUNHO). O aviso de
 * ImportKey só vale para envio sem código de envio (v1.1): na v2 o código liga o XML sozinho (VINC-5).
 */
export function pendenciasDoEnvio(
  e: Pick<EnvioPortal, "trilha" | "import_key" | "avisos"> &
    Partial<Pick<EnvioPortal, "codigo_envio" | "pendencias" | "arquivos" | "situacao">>,
): string[] {
  const p: string[] = [];
  const tipos = new Set((e.trilha ?? []).map((t) => t.tipo as TipoEventoEnvio | string));
  if (tipos.has("PENDENCIA_CORINGA_SEM_DE_PARA"))
    p.push(
      "CORINGA SEM DE/PARA: há coringa no projeto sem material definido. A Mowig vai resolver e avisar aqui.",
    );
  const pend = new Set(e.pendencias ?? []);
  if (pend.has("SEM_EQUIVALENTE")) p.push(AVISO_SEM_EQUIVALENTE);
  if (pend.has("OUTRO_PADRAO")) p.push(AVISO_OUTRO_PADRAO);
  if (e.situacao === "RASCUNHO" && e.arquivos && faltaArquivo(e.arquivos))
    p.push(AVISO_SEM_ARQUIVO);
  if (!e.codigo_envio && (!e.import_key || (e.avisos ?? []).includes("SEM_IMPORT_KEY")))
    p.push(
      "Não lemos a identificação do projeto (ImportKey) no XML. A Mowig confere o coringa manualmente.",
    );
  return p;
}

export const ROTULO_POR: Record<string, string> = {
  LOJISTA: "Loja",
  MOWIG: "Mowig",
  SISTEMA: "Sistema",
};

// ---------------------------------------------------------------------------------------------------------------------
// Contrato v2 (J1363 → J1364): padrão por coringa (CRG-3.11 a 3.13) e cabeçalho pelo portal (VINC-6)
// ---------------------------------------------------------------------------------------------------------------------
/** Valor da opção OUTRO PADRÃO na lista suspensa (CRG-3.13). Nunca é código de padrão. */
export const OUTRO_PADRAO = "__OUTRO_PADRAO__";
export const ROTULO_OUTRO_PADRAO = "OUTRO PADRÃO (descrever)";
export const LIMITE_OUTRO_PADRAO = 120;

export const AVISO_SEM_EQUIVALENTE =
  "SEM EQUIVALENTE: o padrão escolhido não tem material em alguma espessura ou fita. Pode confirmar; o PCP da Mowig define o material e avisa aqui.";
export const AVISO_OUTRO_PADRAO =
  "OUTRO PADRÃO: o Comercial e o Suprimentos da Mowig cadastram o material. Até lá o pedido fica como coringa sem de/para.";
export const AVISO_CADASTRO_VAZIO =
  "Ainda não há padrões cadastrados para este coringa. Use OUTRO PADRÃO e descreva o material.";
export const AVISO_SEM_ARQUIVO =
  "Falta anexar o projeto: depois de colar o código no Promob e exportar, anexe o .promob e o XML aqui.";

/** Linha da tela: coringa -> padrão do cadastro, ou OUTRO PADRÃO com texto livre. */
export interface LinhaPadrao {
  coringa: string;
  /** Código do padrão, OUTRO_PADRAO ou vazio enquanto não escolhe. */
  padrao: string;
  /** Texto livre quando `padrao === OUTRO_PADRAO`. */
  outro: string;
}

export function linhaPadraoVazia(): LinhaPadrao {
  return { coringa: "", padrao: "", outro: "" };
}

export function linhaPadraoCompleta(l: LinhaPadrao): boolean {
  if (!l.coringa || !l.padrao) return false;
  return l.padrao !== OUTRO_PADRAO || l.outro.trim().length > 0;
}

/** Problemas antes de mandar (a API confere de novo): coringa repetido (CRG-3.2), sem padrão, OUTRO PADRÃO sem texto. */
export function problemasDosPadroes(temCoringa: boolean, linhas: LinhaPadrao[]): string[] {
  if (!temCoringa) return [];
  const erros: string[] = [];
  if (linhas.length === 0)
    erros.push("Adicione ao menos um coringa ou marque que o projeto não tem coringa.");
  const vistos = new Set<string>();
  for (const l of linhas) {
    if (!l.coringa) erros.push("Escolha o coringa em todas as linhas.");
    else if (vistos.has(l.coringa)) erros.push("Cada coringa só pode ter um padrão por envio.");
    else vistos.add(l.coringa);
    if (l.coringa && !l.padrao) erros.push("Escolha o padrão de cada coringa.");
    if (l.padrao === OUTRO_PADRAO && !l.outro.trim())
      erros.push("Descreva o OUTRO PADRÃO (fabricante, nome e cor).");
  }
  return [...new Set(erros)];
}

/** Corpo do PUT /envios/:id/padroes. Sem coringa = lista vazia; OUTRO PADRÃO vai como texto livre (≤ 120). */
export function montarPadroes(
  temCoringa: boolean,
  linhas: LinhaPadrao[],
  versao?: number,
): CorpoPadroes {
  const corpo: CorpoPadroes = {
    tem_coringa: temCoringa,
    padroes: temCoringa
      ? linhas
          .filter(linhaPadraoCompleta)
          .map((l): PadraoDeclarado =>
            l.padrao === OUTRO_PADRAO
              ? { coringa: l.coringa, outro_padrao: l.outro.trim().slice(0, LIMITE_OUTRO_PADRAO) }
              : { coringa: l.coringa, padrao: l.padrao },
          )
      : [],
  };
  if (versao !== undefined) corpo.versao = versao;
  return corpo;
}

/** Os padrões salvos viram as linhas da tela. */
export function linhasDosPadroes(e: Pick<EnvioPortal, "padroes">): LinhaPadrao[] {
  return e.padroes.map((d) =>
    d.outro_padrao
      ? { coringa: d.coringa, padrao: OUTRO_PADRAO, outro: d.nome ?? "" }
      : { coringa: d.coringa, padrao: d.padrao ?? "", outro: "" },
  );
}

/** Falta o .promob ou o XML vigente? (Substitui o aviso SEM_ARQUIVO, que saiu do contrato.) */
export function faltaArquivo(arquivos: Pick<ArquivoEnvio, "tipo">[]): boolean {
  const tipos = new Set(arquivos.map((a) => a.tipo));
  return !tipos.has("PROMOB") || !tipos.has("XML");
}

/** As linhas da tela mudaram desde o último salvar? (Só confirma o que viu derivado, CRG-3.11.) */
export function padroesMudaram(
  temCoringaSalvo: boolean,
  salvos: LinhaPadrao[],
  temCoringa: boolean,
  linhas: LinhaPadrao[],
): boolean {
  const chave = (t: boolean, ls: LinhaPadrao[]) => JSON.stringify(montarPadroes(t, ls));
  return chave(temCoringaSalvo, salvos) !== chave(temCoringa, linhas);
}

/** "Coringa 2 · Grupo 1 · 15/18 mm" a partir da representação v2. */
export function rotuloCoringaV2(
  c: Pick<CoringaComPadroes, "coringa" | "nome" | "grupo" | "itens">,
): string {
  const nome = (c.nome || `Coringa ${c.coringa}`)
    .replace(/\s*GRUPO\s*\d+\s*/i, " ")
    .trim()
    .toLowerCase()
    .replace(/(^|\s)\S/g, (l) => l.toUpperCase())
    .replace(/^Curinga/, "Coringa");
  const partes = [nome];
  if (c.grupo) partes.push(`Grupo ${c.grupo}`);
  const esp = [
    ...new Set(
      c.itens
        .filter((i) => i.tipo.toUpperCase() === "MDF" && i.espessura)
        .map((i) => Number(i.espessura)),
    ),
  ]
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);
  if (esp.length > 0) partes.push(`${esp.join("/")} mm`);
  return partes.join(" · ");
}

/** Texto do padrão salvo (leitura). */
export function textoDoPadrao(
  d: PadraoSalvo,
  coringas: Pick<CoringaComPadroes, "coringa" | "padroes">[] = [],
): string {
  if (d.outro_padrao) return `OUTRO PADRÃO: ${d.nome ?? "—"}`;
  const codigo = d.padrao ?? "";
  const doCadastro = coringas
    .find((c) => c.coringa === d.coringa)
    ?.padroes.find((p) => p.padrao === codigo)?.nome;
  return d.nome ?? doCadastro ?? codigo;
}

const ROTULO_TIPO_ITEM: Record<string, string> = {
  MDF: "Chapa",
  FITA: "Fita",
  TAPA_FURO: "Tapa-furo",
  TAPAFURO: "Tapa-furo",
};

/** "Chapa 18 mm", "Fita 22 mm", "Tapa-furo". */
export function rotuloItemDerivado(
  i: Pick<ItemDerivacao, "tipo" | "espessura" | "largura">,
): string {
  const base = ROTULO_TIPO_ITEM[i.tipo.toUpperCase()] ?? i.tipo;
  const medida = i.tipo.toUpperCase() === "FITA" ? i.largura : i.espessura;
  return medida ? `${base} ${medida} mm` : base;
}

export function derivacaoDoCoringa(
  e: Pick<EnvioPortal, "derivacao">,
  coringa: string,
): ItemDerivacao[] {
  return e.derivacao.filter((d) => d.coringa === coringa);
}

// --- Cabeçalho (VINC-6) ---
export interface CabecalhoForm {
  tipo: TipoEnvio | "";
  porConta: PorConta | "";
  oc: string;
  observacao: string;
  consumidorFinal: boolean;
}

export function cabecalhoVazio(): CabecalhoForm {
  return { tipo: "", porConta: "", oc: "", observacao: "", consumidorFinal: false };
}

export function cabecalhoDoEnvio(
  e: Pick<EnvioPortal, "tipo" | "por_conta" | "ordem_compra" | "observacao" | "consumidor_final">,
): CabecalhoForm {
  return {
    tipo: e.tipo ?? "",
    porConta: e.por_conta ?? "",
    oc: e.ordem_compra ?? "",
    observacao: e.observacao ?? "",
    consumidorFinal: e.consumidor_final,
  };
}

/** Problemas do cabeçalho antes de mandar (a API confere de novo: AT sem por_conta = 422 CABECALHO_INVALIDO). */
export function problemasDoCabecalho(c: CabecalhoForm): string[] {
  const p: string[] = [];
  if (!c.tipo) p.push("Escolha o tipo do envio.");
  if (exigePorConta(c.tipo) && !c.porConta)
    p.push("Em assistência técnica, diga se é por conta da loja ou da indústria.");
  return p;
}

/**
 * PUT …/cabecalho: manda todos os campos; vazio vai `null` (limpa) e `por_conta` fora de AT vai `null` (o contrato
 * recusa por_conta fora de AT). CNPJ e razão social nunca vão.
 */
export function cabecalhoParaSalvar(c: CabecalhoForm): CamposCabecalho {
  const corpo: CamposCabecalho = {
    ordem_compra: c.oc.trim() ? c.oc.trim().slice(0, 60) : null,
    por_conta: exigePorConta(c.tipo) && c.porConta ? c.porConta : null,
    observacao: c.observacao.trim() ? c.observacao.trim().slice(0, LIMITE_OBSERVACAO) : null,
    consumidor_final: c.consumidorFinal,
  };
  if (c.tipo) corpo.tipo = c.tipo;
  return corpo;
}

/** Campos do cabeçalho no POST /envios (vazio = ausente). CNPJ e razão social nunca vão: vêm do emissor logado. */
export function camposDoCabecalho(c: CabecalhoForm): CamposCabecalho {
  const corpo: CamposCabecalho = { consumidor_final: c.consumidorFinal };
  if (c.tipo) corpo.tipo = c.tipo;
  if (exigePorConta(c.tipo) && c.porConta) corpo.por_conta = c.porConta;
  if (c.oc.trim()) corpo.ordem_compra = c.oc.trim().slice(0, 60);
  if (c.observacao.trim()) corpo.observacao = c.observacao.trim().slice(0, LIMITE_OBSERVACAO);
  return corpo;
}

export function somenteDigitos(t: string): string {
  return t.replace(/\D/g, "");
}

/** CNPJ com máscara para leitura (só formatação). */
export function cnpjBr(cnpj: string | null | undefined): string {
  const d = somenteDigitos(cnpj ?? "");
  if (d.length !== 14) return cnpj || "—";
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

/** Tamanho legível do arquivo. */
export function tamanhoArquivo(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}
