import { copyFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { countDistinctColors, decodePng } from "../visual/png-pixels.ts";

/**
 * F-18 (browser): cube render real, transform numérico, undo/redo, save/open
 * via dispatcher. Fallback explícito forçado (sem File System Access API):
 * download + input file. Pixels REAIS do canvas via screenshot PNG decodificado.
 */
const FORCE_FALLBACK_AND_COUNT_RAF = `
  delete window.showSaveFilePicker;
  delete window.showOpenFilePicker;
  window.__mixRafCount = 0;
  const originalRaf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) => {
    window.__mixRafCount += 1;
    return originalRaf(callback);
  };
`;

async function createProjectWithCube(page: Page, projectName: string): Promise<void> {
  await page.getByRole("button", { name: "Novo projeto…" }).click();
  await page.getByLabel("Nome do projeto").fill(projectName);
  await page.getByRole("button", { name: "Criar projeto" }).click();
  await expect(page.getByRole("status")).toContainText("criado");
  await page.getByRole("button", { name: "Criar cubo" }).click();
  await expect(page.getByRole("button", { name: /Cubo/ })).toBeVisible();
  await page.getByRole("button", { name: /Cubo/ }).click();
  await expect(page.getByText("Bounds world (núcleo)")).toBeVisible();
}

async function canvasPixels(page: Page): Promise<ReturnType<typeof decodePng>> {
  await page.waitForTimeout(300);
  const screenshot = await page.locator("canvas").screenshot();
  return decodePng(screenshot);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(FORCE_FALLBACK_AND_COUNT_RAF);
});

test("cube render real, transform numérico, undo/redo e idle sem RAF contínuo", async ({
  page,
}) => {
  await page.goto("/");
  await createProjectWithCube(page, "Projeto E2E");

  // Cubo REALMENTE renderizado: região central com múltiplas cores (faces/normais).
  const withCube = await canvasPixels(page);
  expect(countDistinctColors(withCube, 48)).toBeGreaterThan(2);
  await expect(page.getByText("[-0.5, -0.5, -0.5] … [0.5, 0.5, 0.5]")).toBeVisible();

  // Transform numérico via formulário (Enter aplica) → bounds do núcleo atualizam.
  await page.getByLabel("Translação X").fill("2");
  await page.getByLabel("Translação X").press("Enter");
  await expect(page.getByText("[1.5, -0.5, -0.5] … [2.5, 0.5, 0.5]")).toBeVisible();
  await expect(page.getByText("revisão 2")).toBeVisible();
  const moved = await canvasPixels(page);
  expect(countDistinctColors(moved, 48)).toBeGreaterThan(2);

  // Undo/Redo por botão e por teclado (Ctrl+Z fora de campos).
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.getByText("[-0.5, -0.5, -0.5] … [0.5, 0.5, 0.5]")).toBeVisible();
  await page.getByRole("button", { name: "Refazer" }).click();
  await expect(page.getByText("[1.5, -0.5, -0.5] … [2.5, 0.5, 0.5]")).toBeVisible();
  await page.locator("h1").click();
  await page.keyboard.press("Control+z");
  await expect(page.getByText("[-0.5, -0.5, -0.5] … [0.5, 0.5, 0.5]")).toBeVisible();

  // Idle: nenhum RAF contínuo (render-on-demand).
  const before = await page.evaluate<number>("window.__mixRafCount");
  await page.waitForTimeout(700);
  const after = await page.evaluate<number>("window.__mixRafCount");
  expect(after).toBe(before);
});

test("save/open roundtrip via dispatcher: downloadInitiated não confirma; open restaura", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await createProjectWithCube(page, "Projeto Save");
  await page.getByLabel("Translação X").fill("2");
  await page.getByLabel("Translação X").press("Enter");
  await expect(page.getByText("[1.5, -0.5, -0.5] … [2.5, 0.5, 0.5]")).toBeVisible();

  // Save fallback: download iniciado, NÃO confirmado; dirty permanece.
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Salvar" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("Projeto Save.mixer3d");
  const downloadedPath = await download.path();
  const savedPath = testInfo.outputPath("projeto-save.mixer3d");
  copyFileSync(downloadedPath, savedPath);
  await expect(page.getByRole("status")).toContainText("NÃO confirmada");
  await expect(page.getByText("não salvo").first()).toBeVisible();

  // Substituir documento dirty exige confirmação do host (dialog nativo).
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Novo projeto…" }).click();
  await page.getByLabel("Nome do projeto").fill("Outro projeto");
  await page.getByRole("button", { name: "Criar projeto" }).click();
  await expect(page.getByText("Outro projeto", { exact: true })).toBeVisible();

  // Open via input file fallback → roundtrip restaura conteúdo/revision/dirty.
  // O documento atual é dirty: o dispatcher exige confirmação do host (dialog nativo).
  page.once("dialog", (dialog) => void dialog.accept());
  const [fileChooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "Abrir…" }).click(),
  ]);
  await fileChooser.setFiles(savedPath);
  await expect(page.getByRole("status")).toContainText("aberto");
  await expect(page.getByText("Projeto Save", { exact: true })).toBeVisible();
  await expect(page.getByText("revisão 2")).toBeVisible();
  await expect(page.getByText("salvo", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Cubo/ }).click();
  await expect(page.getByText("[1.5, -0.5, -0.5] … [2.5, 0.5, 0.5]")).toBeVisible();
});

test("caminhos de cancelamento: dialog Escape restaura foco; substituição dirty cancelada", async ({
  page,
}) => {
  await page.goto("/");
  await createProjectWithCube(page, "Projeto Cancel");

  // Dialog nativo: Escape fecha e devolve o foco ao botão invocador.
  const invoker = page.getByRole("button", { name: "Novo projeto…" });
  await invoker.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByLabel("Nome do projeto")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(invoker).toBeFocused();

  // Confirmação de substituição dirty: dismiss preserva o documento atual.
  page.once("dialog", (dialog) => void dialog.dismiss());
  await invoker.click();
  await page.getByLabel("Nome do projeto").fill("Não deve substituir");
  await page.getByRole("button", { name: "Criar projeto" }).click();
  await expect(page.getByRole("status")).toContainText("cancelada");
  await expect(page.getByText("Projeto Cancel", { exact: true })).toBeVisible();
});

test("teclado, foco visível, labels e reflow (F-19 manual)", async ({ page }) => {
  await page.goto("/");
  await createProjectWithCube(page, "Projeto A11y");

  // Todo input tem label programático.
  for (const identifier of [
    "primitive-kind",
    "primitive-name",
    "viewport-shading",
    "transform-translation-x",
    "transform-rotation-w",
    "transform-scale-z",
  ]) {
    await expect(page.locator(`label[for="${identifier}"]`)).toHaveCount(1);
  }

  // Status announce via aria-live.
  await expect(page.getByRole("status")).toHaveAttribute("aria-live", "polite");

  // Foco visível por teclado: outline forte no primeiro controle.
  await page.locator("h1").click();
  await page.keyboard.press("Tab");
  const firstControl = page.getByRole("button", { name: "Novo projeto…" });
  await expect(firstControl).toBeFocused();
  await expect(firstControl).toHaveCSS("outline-width", "3px");

  // Navegação por teclado até o campo numérico e edição sem ponteiro.
  await page.getByLabel("Translação Y").focus();
  await page.getByLabel("Translação Y").fill("1");
  await page.getByLabel("Translação Y").press("Enter");
  await expect(page.getByText("[-0.5, 0.5, -0.5] … [0.5, 1.5, 0.5]")).toBeVisible();

  // Escape restaura o draft do campo (cancel path do numeric field).
  await page.getByLabel("Translação Y").fill("99");
  await page.getByLabel("Translação Y").press("Escape");
  await expect(page.getByLabel("Translação Y")).toHaveValue("1");

  // Reflow em viewport estreito (zoom ~200%): sem overflow horizontal.
  await page.setViewportSize({ width: 480, height: 900 });
  const bodyBox = await page.locator("body").boundingBox();
  expect(bodyBox?.width ?? 0).toBeLessThanOrEqual(480);

  // Reduced motion: app continua funcional.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.getByText("[-0.5, -0.5, -0.5] … [0.5, 0.5, 0.5]")).toBeVisible();
});
