// Portal do Parceiro (J1261) — visual da marca Mowig nas 5 telas: login, início, pedidos, pedido, cobrança (montar e pagar).
// Contra o dublê (e2e/servidor-fake.mjs), dados 100% sintéticos; capturas em docs/capturas/j1261/ (repo público, POR-H11).
// Só apresentação: confere fonte, cores da marca, cantos retos, ausência de rolagem horizontal e os textos novos.
import { expect, test, type Page } from "@playwright/test";

const FAKE = "http://127.0.0.1:4399";
const SENHA = "senha-de-teste-123";

test.beforeEach(async ({ request }) => {
  await request.post(`${FAKE}/__test/reset`);
});

async function entrar(page: Page) {
  await page.goto("/portal/entrar");
  await page.getByLabel("E-mail").fill("gestor@loja-teste.example");
  await page.getByLabel("Senha").fill(SENHA);
  await page.getByRole("button", { name: "Entrar no portal" }).click();
  await expect(page.getByRole("heading", { name: "Início", level: 1 })).toBeVisible();
}

async function captura(page: Page, nome: string, vp: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `docs/capturas/j1261/${nome}-${vp}.png`, fullPage: true });
}

async function semRolagemHorizontal(page: Page) {
  const { sw, cw } = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
  }));
  expect(sw, "a página não pode rolar na horizontal").toBeLessThanOrEqual(cw);
}

test("login: marca Mowig, Portal do Parceiro, Barlow, botão preto em caixa alta, primeiro acesso e slogan", async ({
  page,
}, info) => {
  await page.goto("/portal/entrar");
  await expect(page).toHaveTitle("Entrar — Portal do Parceiro");
  await expect(page.getByRole("img", { name: "Mowig" })).toBeVisible();
  await expect(page.getByText("Portal do Parceiro", { exact: true })).toBeVisible();
  await expect(page.getByText("Parceiro Mowig", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Seus pedidos, da fábrica até a sua loja.", level: 1 }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Primeiro acesso" })).toBeVisible();
  await expect(page.getByText("A indústria perto de você")).toBeVisible();
  await expect(page.getByRole("link", { name: "Esqueci a senha" })).toBeVisible();

  // fonte auto-hospedada carregada (sem link externo)
  expect(await page.evaluate(() => document.fonts.check('600 16px "Barlow"'))).toBe(true);
  const externas = await page.evaluate(() =>
    [...document.querySelectorAll("link[href]")]
      .map((l) => (l as HTMLLinkElement).href)
      .filter((h) => /fonts\.googleapis|fonts\.gstatic/.test(h)),
  );
  expect(externas).toEqual([]);

  await page.getByLabel("E-mail").fill("gestor@loja-teste.example");
  await page.getByLabel("Senha").fill(SENHA);
  const botao = page.getByRole("button", { name: "Entrar no portal" });
  await expect(botao).toBeEnabled();
  const estilo = await botao.evaluate((b) => {
    const s = getComputedStyle(b);
    return { fundo: s.backgroundColor, caixa: s.textTransform, canto: s.borderTopLeftRadius };
  });
  expect(estilo).toEqual({ fundo: "rgb(15, 16, 16)", caixa: "uppercase", canto: "0px" });
  const topo = await page
    .locator(".portal-cabecalho")
    .evaluate((h) => getComputedStyle(h).backgroundColor);
  expect(topo).toBe("rgb(15, 16, 16)");

  await semRolagemHorizontal(page);
  // captura com os campos preenchidos (o botão só habilita com e-mail e senha)
  await captura(page, "01-login", info.project.name);
});

test("início: próximos passos com o acento de pendência e menu no cabeçalho escuro", async ({
  page,
}, info) => {
  await entrar(page);
  await expect(page).toHaveTitle("Início — Portal do Parceiro");
  const menu = page.getByRole("navigation", { name: "Portal" });
  await expect(menu.getByRole("link", { name: "Início" })).toHaveAttribute("aria-current", "page");
  await expect(menu.getByRole("link", { name: "Cobranças" })).toBeVisible();

  const passos = page.getByTestId("proximos-passos");
  await expect(page.getByRole("heading", { name: "Próximos passos", level: 2 })).toBeVisible();
  await expect(page.getByTestId("passo-pagar")).toContainText("5102");
  await expect(passos.getByRole("link", { name: "Montar cobrança" })).toBeVisible();
  const acento = await page
    .getByTestId("passo-pagar")
    .evaluate((li) => getComputedStyle(li).borderLeftColor);
  expect(acento).toBe("rgb(89, 40, 18)");

  // título de seção: 13 px, 0.32em, traço de 1 px à esquerda
  const titulo = await page.getByRole("heading", { name: "Próximos passos" }).evaluate((h) => {
    const s = getComputedStyle(h);
    return { tam: s.fontSize, esp: s.letterSpacing, traco: s.borderLeftWidth };
  });
  expect(titulo.tam).toBe("13px");
  expect(parseFloat(titulo.esp)).toBeCloseTo(13 * 0.32, 1);
  expect(titulo.traco).toBe("1px");

  await semRolagemHorizontal(page);
  // Início = primeira dobra (próximos passos); a página inteira com o quadro é a captura "03-pedidos"
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `docs/capturas/j1261/02-inicio-${info.project.name}.png` });
});

test("pedidos: quadro das 7 etapas no visual novo", async ({ page }, info) => {
  await entrar(page);
  const quadro = page.getByTestId("quadro");
  await expect(quadro.getByRole("heading", { level: 3 })).toHaveCount(7);
  const canto = await page
    .getByTestId("pedido-5102")
    .evaluate((c) => getComputedStyle(c).borderTopLeftRadius);
  expect(canto).toBe("0px");
  await semRolagemHorizontal(page);
  await captura(page, "03-pedidos", info.project.name);
});

test("pedido: detalhe no visual novo, mesmo conteúdo", async ({ page }, info) => {
  await entrar(page);
  await page.getByTestId("pedido-5105").getByRole("link", { name: "Ver" }).click();
  await expect(page.getByRole("heading", { name: "Pedido", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Andamento" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Valores" })).toBeVisible();
  await semRolagemHorizontal(page);
  await captura(page, "04-pedido", info.project.name);
});

test("cobrança: montar e pagar no visual novo, mesmo comportamento", async ({ page }, info) => {
  const vp = info.project.name;
  await entrar(page);
  await page.getByTestId("pedido-5102").getByRole("link", { name: "Pagar" }).click();
  await expect(page.getByRole("heading", { name: "Montar cobrança" })).toBeVisible();
  await page.getByRole("checkbox", { name: /5103/ }).check();
  await expect(page.getByTestId("total-liquido")).toContainText("1.500,50");
  await semRolagemHorizontal(page);
  await captura(page, "05-cobranca-montar", vp);

  await page.getByRole("button", { name: "Criar cobrança" }).click();
  await page.getByRole("link", { name: "Pagar agora" }).click();
  await expect(page.getByRole("heading", { name: "Pagamento", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Pagar com PIX" }).click();
  await expect(page.getByAltText("QR Code do PIX")).toBeVisible();
  await semRolagemHorizontal(page);
  await captura(page, "06-cobranca-pagar", vp);
});
