// Portal do Parceiro (J1364) — telas ENVIOS e ENVIO no contrato v2 (J1363), contra o dublê (e2e/servidor-fake.mjs).
// Dados 100% sintéticos; capturas em docs/capturas/j1364/ (repo público, POR-H11).
import { expect, test, type Page } from "@playwright/test";

const FAKE = "http://127.0.0.1:4399";
const SENHA = "senha-de-teste-123";
const INSTRUCAO =
  "Cole este código no campo CÓDIGO DE ENVIO das Informações adicionais do projeto no Promob, antes de exportar.";

test.beforeEach(async ({ request }) => {
  await request.post(`${FAKE}/__test/reset`);
});

async function entrar(page: Page) {
  await page.goto("/portal/entrar");
  await page.getByLabel("E-mail").fill("implantador@loja-teste.example");
  await page.getByLabel("Senha").fill(SENHA);
  await page.getByRole("button", { name: "Entrar no portal" }).click();
  await expect(page.getByRole("heading", { name: "Início", level: 1 })).toBeVisible();
}

async function captura(page: Page, nome: string, vp: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `docs/capturas/j1364/${nome}-${vp}.png`, fullPage: true });
}

async function semRolagemHorizontal(page: Page) {
  const { sw, cw } = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
  }));
  expect(sw, "a página não pode rolar na horizontal").toBeLessThanOrEqual(cw);
}

test("envios v2: código com COPIAR, cabeçalho, padrões, arquivos e confirmar", async ({
  page,
}, info) => {
  const vp = info.project.name;
  await entrar(page);
  await page.goto("/portal/envios");
  await expect(page.getByRole("heading", { name: "Envios de projeto", level: 1 })).toBeVisible();
  const linha = page.getByTestId("envio-52");
  await expect(linha.getByTestId("codigo-envio-valor")).toHaveText("7K2M9QX4B");
  await expect(linha.getByTestId("codigo-envio-instrucao")).toHaveText(INSTRUCAO);
  await expect(page.getByLabel("CNPJ do emissor")).toHaveAttribute("readonly", "");
  await semRolagemHorizontal(page);
  await captura(page, "01-envios", vp);

  // novo envio: cabeçalho pelo portal, AT exige "por conta de"
  await page.getByLabel("Nome do projeto").fill("SALA EXEMPLO");
  await page.getByLabel("Tipo do envio").selectOption("AT");
  await page.getByLabel("Por conta de").selectOption("INDUSTRIA");
  await page.getByLabel("Ordem de compra (opcional)").fill("OC 1210");
  await page.getByLabel("Sim, tem coringa").check();
  await page.getByRole("button", { name: "Registrar envio" }).click();
  await expect(page.getByRole("heading", { name: "SALA EXEMPLO", level: 1 })).toBeVisible();
  await expect(page.getByTestId("codigo-envio-valor")).toHaveText(/^[0-9A-Z]{9}$/);
  await expect(page.getByText(/Falta anexar o projeto/)).toBeVisible();

  // coringa 1: padrão com SEM EQUIVALENTE; coringa 2: cadastro vazio -> OUTRO PADRÃO
  // label envolve o select: o nome acessível inclui a opção escolhida, então a linha é achada pelo testid
  const linha1 = page.getByTestId("linha-coringa-1");
  await linha1.locator("select").nth(0).selectOption("012");
  await linha1.locator("select").nth(1).selectOption("NOG");
  await page.getByRole("button", { name: "Adicionar coringa" }).click();
  const linha2 = page.getByTestId("linha-coringa-2");
  await linha2.locator("select").nth(0).selectOption("031");
  await expect(page.getByText(/Ainda não há padrões cadastrados/)).toBeVisible();
  await linha2.locator("select").nth(1).selectOption({ label: "OUTRO PADRÃO (descrever)" });
  await page.getByLabel("Descreva o outro padrão").fill("Fabricante Exemplo Nogueira");
  await expect(page.getByRole("button", { name: "Confirmar envio" })).toBeDisabled();
  await page.getByRole("button", { name: "Salvar e ver derivação" }).click();
  await expect(page.getByText("SEM EQUIVALENTE", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirmar envio" })).toBeEnabled();

  // arquivos
  await page.getByLabel("Anexar projeto (.promob)").setInputFiles({
    name: "SALA EXEMPLO.promob",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("conteudo-sintetico"),
  });
  await expect(page.getByTestId("arquivos")).toContainText("SALA EXEMPLO.promob");
  await semRolagemHorizontal(page);
  await captura(page, "02-envio-rascunho", vp);

  // confirmar: depois só leitura
  await page.getByRole("button", { name: "Confirmar envio" }).click();
  await page.getByRole("button", { name: "Confirmar envio de SALA EXEMPLO" }).click();
  await expect(
    page.getByText("Envio confirmado: alteração só pelo Comercial ou PCP da Mowig."),
  ).toBeVisible();
  await expect(page.getByTestId("linha-coringa-1")).toHaveCount(0);
  await expect(page.getByLabel("Anexar projeto (.promob)")).toHaveCount(0);
  await expect(page.getByTestId("padroes-leitura")).toContainText(
    "OUTRO PADRÃO: Fabricante Exemplo Nogueira",
  );
  await semRolagemHorizontal(page);
  await captura(page, "03-envio-confirmado", vp);
});
