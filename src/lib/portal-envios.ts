// Portal do Parceiro (J1308, CRG-3; J1364, v2) — regras de apresentação do envio do projeto e do coringa declarado (puras,
// testáveis). Contrato v1.1 (J1307) + bloco provisório v2 (`portal-api-v2.ts`). A API decide liberação, catálogo, padrões,
// derivação, código de envio e validade; aqui só se lê o cabeçalho do XML, se monta o corpo e se escolhe o que mostrar.
import type {
  CoringaCatalogo,
  EnvioPortal,
  SituacaoEnvios,
  TipoEventoEnvio,
  TomPilula,
} from "@/lib/portal-api";
import type {
  CorpoDeclaracaoV2,
  CorpoNovoEnvioV2,
  ItemDerivado,
  LinhaDeclaracaoV2,
  LinhaDeclaradaV2,
  TipoEnvio,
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

/** Valor da opção OUTRO PADRÃO na lista suspensa (CRG-3.13). Nunca é código de material. */
export const OUTRO_PADRAO = "__OUTRO_PADRAO__";
export const ROTULO_OUTRO_PADRAO = "OUTRO PADRÃO (descrever)";
export const LIMITE_OUTRO_PADRAO = 120;

/** Linha da tela (o que o lojista escolheu): coringa -> padrão do cadastro, ou OUTRO PADRÃO com texto livre. */
export interface LinhaForm {
  coringa: string;
  /** Código do padrão, OUTRO_PADRAO ou vazio enquanto não escolhe. */
  padrao: string;
  /** Texto livre quando `padrao === OUTRO_PADRAO`. */
  outro: string;
}

export function linhaVazia(): LinhaForm {
  return { coringa: "", padrao: "", outro: "" };
}

/** A linha está completa (coringa + padrão, ou OUTRO PADRÃO com texto)? */
export function linhaCompleta(l: LinhaForm): boolean {
  if (!l.coringa || !l.padrao) return false;
  return l.padrao !== OUTRO_PADRAO || l.outro.trim().length > 0;
}

/** Problemas da declaração antes de mandar (a API confere de novo): coringa repetido (CRG-3.2) e linha sem padrão. */
export function problemasDaDeclaracao(temCoringa: boolean, linhas: LinhaForm[]): string[] {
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

/** Corpo do PUT /envios/:id/coringa (v2). Sem coringa = linhas vazias; OUTRO PADRÃO vai como texto livre. */
export function montarDeclaracao(
  temCoringa: boolean,
  linhas: LinhaForm[],
  versao?: number,
): CorpoDeclaracaoV2 {
  const corpo: CorpoDeclaracaoV2 = {
    tem_coringa: temCoringa,
    linhas: temCoringa
      ? linhas
          .filter(linhaCompleta)
          .map((l): LinhaDeclaracaoV2 =>
            l.padrao === OUTRO_PADRAO
              ? { coringa: l.coringa, outro_padrao: l.outro.trim().slice(0, LIMITE_OUTRO_PADRAO) }
              : { coringa: l.coringa, padrao: l.padrao },
          )
      : [],
  };
  if (versao !== undefined) corpo.versao = versao;
  return corpo;
}

/** A declaração salva vira as linhas da tela. */
export function linhasDoEnvio(e: Pick<EnvioPortal, "declaracao">): LinhaForm[] {
  return e.declaracao.map((d) =>
    d.outro_padrao
      ? { coringa: d.coringa, padrao: OUTRO_PADRAO, outro: d.outro_padrao }
      : { coringa: d.coringa, padrao: d.padrao ?? "", outro: "" },
  );
}

/** Texto do padrão declarado (leitura). */
export function textoDoPadrao(
  d: Pick<LinhaDeclaradaV2, "padrao" | "padrao_descricao" | "outro_padrao">,
): string {
  if (d.outro_padrao) return `OUTRO PADRÃO: ${d.outro_padrao}`;
  return d.padrao_descricao ?? d.padrao ?? "—";
}

export const ROTULO_DERIVADO: Record<string, string> = {
  CHAPA: "Chapa",
  FITA: "Fita",
  TAPA_FURO: "Tapa-furo",
};

/** "Chapa 18 mm", "Fita 22 mm", "Tapa-furo". */
export function rotuloDerivado(i: Pick<ItemDerivado, "tipo" | "medida">): string {
  const base = ROTULO_DERIVADO[i.tipo] ?? i.tipo;
  return i.medida ? `${base} ${i.medida} mm` : base;
}

/** Algum item derivado sem equivalente? (CRG-3.11: aviso; o PCP resolve.) */
export function temSemEquivalente(itens: Pick<ItemDerivado, "sem_equivalente">[]): boolean {
  return itens.some((i) => i.sem_equivalente);
}

export const AVISO_SEM_EQUIVALENTE =
  "SEM EQUIVALENTE: este padrão não tem material em alguma espessura ou fita. Pode confirmar; o PCP da Mowig define o material e avisa aqui.";
export const AVISO_OUTRO_PADRAO =
  "OUTRO PADRÃO: o Comercial e o Suprimentos da Mowig cadastram o material. Até lá o pedido fica como coringa sem de/para.";
export const AVISO_CADASTRO_VAZIO =
  "Ainda não há padrões cadastrados para este coringa. Use OUTRO PADRÃO e descreva o material.";

// ---------------------------------------------------------------------------------------------------------------------
// Cabeçalho do envio (VINC-6)
// ---------------------------------------------------------------------------------------------------------------------
export interface CabecalhoForm {
  tipo: TipoEnvio | "";
  oc: string;
  observacao: string;
  temConsumidor: boolean;
  consumidorNome: string;
  consumidorDocumento: string;
}

export const LIMITE_OBSERVACAO = 500;

export function cabecalhoVazio(): CabecalhoForm {
  return {
    tipo: "",
    oc: "",
    observacao: "",
    temConsumidor: false,
    consumidorNome: "",
    consumidorDocumento: "",
  };
}

export function somenteDigitos(t: string): string {
  return t.replace(/\D/g, "");
}

/** Problemas do cabeçalho antes de criar (a API confere de novo). */
export function problemasDoCabecalho(c: CabecalhoForm): string[] {
  const p: string[] = [];
  if (!c.tipo) p.push("Escolha o tipo do envio.");
  if (c.temConsumidor) {
    if (!c.consumidorNome.trim()) p.push("Informe o nome do consumidor final.");
    const doc = somenteDigitos(c.consumidorDocumento);
    if (doc && doc.length !== 11 && doc.length !== 14)
      p.push("CPF ou CNPJ do consumidor final incompleto.");
  }
  return p;
}

/** Campos do cabeçalho no POST /envios (v2). CNPJ e razão social nunca vão: vêm do emissor logado. */
export function camposDoCabecalho(
  c: CabecalhoForm,
): Pick<CorpoNovoEnvioV2, "tipo" | "ordem_compra" | "observacao" | "consumidor_final"> {
  const corpo: Pick<CorpoNovoEnvioV2, "tipo" | "ordem_compra" | "observacao" | "consumidor_final"> =
    { tipo: c.tipo as TipoEnvio };
  if (c.oc.trim()) corpo.ordem_compra = c.oc.trim().slice(0, 60);
  if (c.observacao.trim()) corpo.observacao = c.observacao.trim().slice(0, LIMITE_OBSERVACAO);
  if (c.temConsumidor && c.consumidorNome.trim()) {
    const doc = somenteDigitos(c.consumidorDocumento);
    corpo.consumidor_final = {
      nome: c.consumidorNome.trim().slice(0, 120),
      documento: doc || null,
    };
  }
  return corpo;
}

/** CNPJ com máscara para leitura (só formatação). */
export function cnpjBr(cnpj: string | null | undefined): string {
  const d = somenteDigitos(cnpj ?? "");
  if (d.length !== 14) return cnpj ?? "—";
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

/**
 * Pendências que a Mowig sinaliza na trilha (CRG-3.8; v2: SEM EQUIVALENTE e OUTRO PADRÃO). O aviso de ImportKey só vale
 * para envio sem código de envio (v1): na v2 o código liga o XML sozinho (VINC-5).
 */
export function pendenciasDoEnvio(
  e: Pick<EnvioPortal, "trilha" | "import_key" | "avisos"> & { codigo_envio?: string | null },
): string[] {
  const p: string[] = [];
  const tipos = new Set((e.trilha ?? []).map((t) => t.tipo as TipoEventoEnvio | string));
  if (tipos.has("PENDENCIA_CORINGA_SEM_DE_PARA"))
    p.push(
      "CORINGA SEM DE/PARA: há coringa no projeto sem material definido. A Mowig vai resolver e avisar aqui.",
    );
  if (tipos.has("PENDENCIA_SEM_EQUIVALENTE")) p.push(AVISO_SEM_EQUIVALENTE);
  if (tipos.has("PENDENCIA_OUTRO_PADRAO")) p.push(AVISO_OUTRO_PADRAO);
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
