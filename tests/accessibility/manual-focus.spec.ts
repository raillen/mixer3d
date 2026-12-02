import { expect, test, type Page } from "@playwright/test";

/**
 * F-19 evidência manual de foco (MIX-011): caminhos de teclado/foco ALÉM do
 * editor-a11y.spec.ts (axe, MIX-010) e do tests/e2e (Escape/restore, primeiro
 * controle). Aqui: contenção modal do dialog nativo, restauração de foco após
 * CONFIRMAÇÃO, fluxo de autoria 100% teclado com retenção de foco pós-commit,
 * guarda de atalhos dentro de campos (isTyping) e :focus-visible por tipo de
 * controle. Screen-reader real (NVDA/Orca) permanece NOT RUN — evidência humana.
 * evaluate em forma de string: os testes typecheckam sem lib DOM (tsconfig.node).
 */
const FORCE_FALLBACK = `
  delete window.showSaveFilePicker;
  delete window.showOpenFilePicker;
`;

// Chromium headless: o wrap do Tab modal passa por body (sem browser UI para
// receber o foco); o invariante real é que NENHUM controle de background recebe
// foco e o ciclo retorna ao dialog. Body não é interativo; background é inerte.
const ACTIVE_ELEMENT_NOT_IN_BACKGROUND =
  "document.activeElement?.closest('dialog') !== null || document.activeElement === document.body";
const ACTIVE_ELEMENT_INSIDE_DIALOG = "document.activeElement?.closest('dialog') !== null";

async function tabUntil(page: Page, predicateExpression: string, limit = 30): Promise<void> {
  for (let step = 0; step < limit; step += 1) {
    if (await page.evaluate<boolean>(predicateExpression)) {
      return;
    }
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab walk não alcançou o alvo: ${predicateExpression}`);
}

async function createProjectWithCube(page: Page, projectName: string): Promise<void> {
  await page.getByRole("button", { name: "Novo projeto…" }).click();
  await page.getByLabel("Nome do projeto").fill(projectName);
  await page.getByRole("button", { name: "Criar projeto" }).click();
  await expect(page.getByRole("status")).toContainText("criado");
  await page.getByRole("button", { name: "Criar cubo" }).click();
  await page.getByRole("button", { name: /Cubo/ }).click();
  await expect(page.getByText("Bounds world (núcleo)")).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(FORCE_FALLBACK);
});

test("dialog modal: foco contido no Tab/Shift+Tab, background inerte, confirmação restaura foco", async ({
  page,
}) => {
  await page.goto("/");
  const invoker = page.getByRole("button", { name: "Novo projeto…" });
  await invoker.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByLabel("Nome do projeto")).toBeFocused();

  // showModal torna o background inerte: 8 Tabs e 4 Shift+Tabs nunca alcançam
  // controles externos (o wrap pode parar em body, nunca em header/main/footer).
  for (let step = 0; step < 8; step += 1) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate<boolean>(ACTIVE_ELEMENT_NOT_IN_BACKGROUND), `Tab ${step}`).toBe(
      true,
    );
  }
  for (let step = 0; step < 4; step += 1) {
    await page.keyboard.press("Shift+Tab");
    expect(
      await page.evaluate<boolean>(ACTIVE_ELEMENT_NOT_IN_BACKGROUND),
      `Shift+Tab ${step}`,
    ).toBe(true);
  }
  // Ciclo completo: 4 focáveis + 1 parada de wrap = 5 Tabs retornam ao primeiro campo.
  await tabUntil(page, "document.activeElement?.id === 'project-name'", 6);
  await expect(page.getByLabel("Nome do projeto")).toBeFocused();

  // Background inerte: focus() programático em controle externo não move o foco.
  await page.evaluate("document.querySelector('header nav button')?.focus()");
  expect(await page.evaluate<boolean>(ACTIVE_ELEMENT_INSIDE_DIALOG)).toBe(true);

  // Confirmação por teclado (Enter no form): dialog fecha e o foco volta ao invocador.
  await page.getByLabel("Nome do projeto").fill("Projeto Foco");
  await page.getByLabel("Nome do projeto").press("Enter");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("status")).toContainText("criado");
  await expect(invoker).toBeFocused();
});

test("autoria 100% teclado: criar projeto/cubo, selecionar, transformar; foco retido e Ctrl+Z não vaza de campo", async ({
  page,
}) => {
  await page.goto("/");

  // Primeiro Tab alcança o primeiro controle; Enter abre o dialog (sem ponteiro).
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Novo projeto…" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Nome do projeto")).toBeFocused();
  await page.keyboard.type("Projeto Teclado");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("criado");
  await expect(page.getByRole("button", { name: "Novo projeto…" })).toBeFocused();

  // Tab até "Criar cubo" e Enter: o foco NÃO se perde após a mutação do DOM.
  await tabUntil(page, "document.activeElement?.textContent?.trim() === 'Criar cubo'");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: /Cubo/ })).toBeVisible();
  expect(
    await page.evaluate<boolean>("document.activeElement?.textContent?.trim() === 'Criar cubo'"),
  ).toBe(true);

  // Tab até o item do outliner e Enter seleciona (aria-pressed); foco permanece no item.
  await page.keyboard.press("Tab");
  expect(
    await page.evaluate<boolean>(
      "document.activeElement?.classList.contains('outliner-item') === true",
    ),
  ).toBe(true);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: /Cubo/ })).toHaveAttribute("aria-pressed", "true");
  expect(
    await page.evaluate<boolean>(
      "document.activeElement?.classList.contains('outliner-item') === true",
    ),
  ).toBe(true);

  // Tab até Translação X, edição por teclado e Enter aplica (revisão 2).
  await tabUntil(page, "document.activeElement?.id === 'transform-translation-x'");
  await page.keyboard.press("Control+a");
  await page.keyboard.type("2");
  await page.keyboard.press("Enter");
  await expect(page.getByText("[1.5, -0.5, -0.5] … [2.5, 0.5, 0.5]")).toBeVisible();
  await expect(page.getByText("revisão 2")).toBeVisible();
  expect(
    await page.evaluate<boolean>("document.activeElement?.id === 'transform-translation-x'"),
  ).toBe(true);

  // Guarda isTyping: Ctrl+Z DENTRO do campo não desfaz o documento (undo nativo do
  // input pode alterar o draft, mas os bounds autorais permanecem na revisão 2).
  await page.keyboard.press("Control+z");
  await expect(page.getByText("[1.5, -0.5, -0.5] … [2.5, 0.5, 0.5]")).toBeVisible();
  await expect(page.getByText("revisão 2")).toBeVisible();
});

test("foco visível (:focus-visible 3px) por tipo de controle: select do dialog, item do outliner e input numérico", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Novo projeto…" }).click();
  await expect(page.getByLabel("Nome do projeto")).toBeFocused();

  // Tab dentro do dialog alcança o select Unidades com outline forte.
  await page.keyboard.press("Tab");
  const unitsSelect = page.getByLabel("Unidades");
  await expect(unitsSelect).toBeFocused();
  await expect(unitsSelect).toHaveCSS("outline-width", "3px");
  await expect(unitsSelect).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();

  await createProjectWithCube(page, "Projeto Outline");
  // Re-foco por teclado (Shift+Tab) garante :focus-visible no item do outliner.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  const outlinerItem = page.getByRole("button", { name: /Cubo/ });
  await expect(outlinerItem).toBeFocused();
  await expect(outlinerItem).toHaveCSS("outline-width", "3px");

  // Input numérico alcançado por Tab também exibe o outline forte.
  await tabUntil(page, "document.activeElement?.id === 'transform-translation-x'");
  const translationInput = page.getByLabel("Translação X");
  await expect(translationInput).toBeFocused();
  await expect(translationInput).toHaveCSS("outline-width", "3px");
  await expect(translationInput).toHaveCSS("outline-offset", "2px");
});

test("atalho Control+S declarado (aria-keyshortcuts) salva via dispatcher fora de campos", async ({
  page,
}) => {
  await page.goto("/");
  await createProjectWithCube(page, "Projeto Atalho");
  // Foco atual: item do outliner (não-input) após o clique de seleção.
  const saveButton = page.getByRole("button", { name: "Salvar" });
  await expect(saveButton).toHaveAttribute("aria-keyshortcuts", "Control+S");

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.keyboard.press("Control+s"),
  ]);
  expect(download.suggestedFilename()).toBe("Projeto Atalho.mixer3d");
  await expect(page.getByRole("status")).toContainText("NÃO confirmada");
});
