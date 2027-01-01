// Portal do Parceiro (J2049) — pedido devolvido para a loja corrigir, contra o dublê (e2e/servidor-fake.mjs).
// Dados 100% sintéticos; capturas em 390 e 1440 em docs/capturas/j2049/ (repo público, POR-H11).
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const FAKE = "http://127.0.0.1:4399";
const SENHA = "senha-de-teste-123";
const DONA = "dona@loja-teste.example";
const BOTAO = { name: "Enviar o projeto corrigido" };

test.use({ deviceScaleFactor: 2 });

test.beforeEach(async ({ page, request }) => {
  await request.post(`${FAKE}/__test/reset`);
  // o projeto estreito da suíte tem 375 px; o canvas é de 390
  if ((page.viewportSize()?.width ?? 0) < 400)
    await page.setViewportSize({ width: 390, height: 844 });
});

const modo = (request: APIRequestContext, m: string) =>
  request.post(`${FAKE}/__test/api?modo=${m}`);

async function entrar(page: Page, email = DONA) {
  await page.goto("/portal/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(SENHA);
  await page.getByRole("button", { name: "Entrar no portal" }).click();
  await expect(page.getByRole("heading", { name: "Início", level: 1 })).toBeVisible();
}

async function foto(page: Page, nome: string) {
  await page.evaluate(() => document.fonts.ready);
  const { sw, cw } = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
  }));
  expect(sw, "a página não pode rolar na horizontal").toBeLessThanOrEqual(cw);
  await page.screenshot({
    path: `docs/capturas/j2049/${nome}-${page.viewportSize()!.width}.png`,
    fullPage: true,
  });
}

test("devolvido sem pagamento: corrige com dois cliques e abre um envio só", async ({
  page,
  request,
}) => {
  await entrar(page);
  await page.goto("/portal/pedido/5201");
  await expect(page.getByText("A fábrica devolveu este pedido")).toBeVisible();
  await expect(page.getByTestId("devolucao-credito")).toHaveCount(0);
  await foto(page, "01-devolvido-sem-pagamento");

  await page.getByRole("button", BOTAO).dblclick();
  await expect(
    page.getByRole("heading", { name: "Pedido 5201 corrigido", level: 1 }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "pedido 5201" })).toBeVisible();
  await foto(page, "05-envio-da-correcao");
  expect(await (await request.get(`${FAKE}/__test/correcoes`)).json()).toEqual({ envios: 1 });
});

test("devolvido com crédito: mostra o que a API diz", async ({ page }) => {
  await entrar(page);
  await page.goto("/portal/pedido/5202");
  const credito = page.getByTestId("devolucao-credito");
  await expect(credito).toContainText(/R\$\s7\.473,54/);
  await expect(credito).toContainText(/R\$\s8\.623,54/);
  await foto(page, "02-devolvido-com-credito");
});

test("papel sem valores: mesmo pedido, sem crédito", async ({ page }) => {
  await entrar(page, "implantador@loja-teste.example");
  await page.goto("/portal/pedido/5202");
  await expect(page.getByRole("button", BOTAO)).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/crédito|R\$/);
  await foto(page, "03-papel-sem-valores");
});

test("desfeita, pedido novo e pedido sem devolução", async ({ page }) => {
  await entrar(page);
  await page.goto("/portal/pedido/5203");
  await expect(page.getByText("Devolução desfeita")).toBeVisible();
  await expect(page.getByRole("button", BOTAO)).toHaveCount(0);
  await foto(page, "04-devolucao-desfeita");
  await page.goto("/portal/pedido/5204");
  await expect(page.getByTestId("substitui-pedido")).toHaveText("Substitui o pedido 5190.");
  await foto(page, "06-pedido-novo");
  await page.goto("/portal/pedido/5105");
  await expect(page.getByRole("heading", { name: "Andamento" })).toBeVisible();
  await expect(page.getByTestId("devolucao")).toHaveCount(0);
  await foto(page, "07-sem-devolucao");
});

test("API antiga (404) e fora do ar (503): a tela de hoje, sem erro", async ({ page, request }) => {
  await entrar(page);
  for (const m of ["antiga", "fora"]) {
    await modo(request, m);
    const resposta = page.waitForResponse((r) => r.url().endsWith("/5201/devolucao"));
    await page.goto("/portal/pedido/5201");
    expect((await resposta).status()).toBe(m === "antiga" ? 404 : 503);
    await expect(page.getByRole("heading", { name: "Andamento" })).toBeVisible();
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page.getByTestId("devolucao")).toHaveCount(0);
  }
});

test("lista: etiqueta e pendência quando a API manda os devolvidos", async ({ page, request }) => {
  await entrar(page);
  await expect(page.getByTestId("quadro")).toBeVisible();
  await expect(page.getByTestId("devolvidos")).toHaveCount(0);
  await modo(request, "lista");
  await page.reload();
  await expect(page.getByTestId("passo-devolvido")).toContainText("2");
  await expect(page.getByTestId("pedido-devolvido-5201")).toContainText("DEVOLVIDO");
  await foto(page, "08-lista-com-devolvidos");
});

test("duas lojas: uma não vê nada da outra, nem trocando o login na mesma aba", async ({
  page,
  request,
}) => {
  await modo(request, "lista");
  await entrar(page);
  await expect(page.getByTestId("pedido-devolvido-5201")).toBeVisible();
  await expect(page.getByTestId("pedido-devolvido-6201")).toHaveCount(0);
  await page.getByRole("button", { name: "Sair" }).click();
  await page.getByLabel("E-mail").fill("dona@segunda-loja.example");
  await page.getByLabel("Senha").fill(SENHA);
  // qualquer quadro da primeira loja que aparecer, mesmo por um instante, fica registrado
  await page.evaluate(() => {
    const w = window as unknown as { vazou: boolean };
    w.vazou = false;
    new MutationObserver(() => {
      if (document.body.textContent?.includes("OC-B201")) w.vazou = true;
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.getByRole("button", { name: "Entrar no portal" }).click();
  await expect(page.getByTestId("pedido-devolvido-6201")).toBeVisible();
  await expect(page.getByTestId("pedido-devolvido-5201")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { vazou: boolean }).vazou)).toBe(false);
  await page.goto("/portal/pedido/5202");
  await expect(page.getByText("Pedido não encontrado.")).toBeVisible();
  await expect(page.locator("main")).not.toContainText(/crédito|R\$|devolveu/);
});
