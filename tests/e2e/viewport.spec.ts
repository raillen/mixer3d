/**
 * v0.2 no navegador real: primitivas pela UI, clique no canvas, gizmo
 * (commit e Esc), atalhos com o viewport focado e render-on-demand.
 */
import { expect, test, type Page } from "@playwright/test";

async function openEditorWithCube(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Novo projeto…" }).click();
  await page.getByLabel("Nome do projeto").fill("Viewport");
  await page.getByRole("button", { name: "Criar projeto" }).click();
  await page.getByRole("button", { name: "Criar cubo" }).click();
  await expect(page.getByRole("button", { name: /Cubo/ })).toBeVisible();
}

/** Centro do canvas: a câmera padrão olha para a origem, onde o cubo nasce. */
async function canvasCenter(page: Page): Promise<{ x: number; y: number }> {
  const box = await page.locator("canvas").boundingBox();
  if (box === null) {
    throw new Error("canvas sem área.");
  }
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Região perto da origem coberta pelo gizmo de translação (centro: plano da vista). */
async function dragFromCenter(page: Page, deltaX: number): Promise<void> {
  const center = await canvasCenter(page);
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(center.x + deltaX, center.y, { steps: 8 });
}

test("clique no canvas seleciona, clique no vazio limpa", async ({ page }) => {
  await openEditorWithCube(page);
  const center = await canvasCenter(page);
  await page.mouse.click(center.x, center.y);
  await expect(page.getByRole("button", { name: /Cubo/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: "Medidas" })).toBeVisible();
  const box = await page.locator("canvas").boundingBox();
  await page.mouse.click((box?.x ?? 0) + 8, (box?.y ?? 0) + 8);
  await expect(page.getByRole("button", { name: /Cubo/ })).toHaveAttribute("aria-pressed", "false");
});

test("gizmo: arrasto gera um único Undo; Esc cancela sem alterar o documento", async ({ page }) => {
  await openEditorWithCube(page);
  await page.getByRole("button", { name: /Cubo/ }).click();
  await page.getByRole("button", { name: "Mover", exact: true }).click();
  await expect(page.getByRole("button", { name: "Mover", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  const translationX = page.getByLabel("Translação X");

  await page.locator("canvas").scrollIntoViewIfNeeded();
  await dragFromCenter(page, 90);
  await expect(page.getByRole("status")).toContainText("Preview");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("status")).toContainText("cancelado");
  await page.mouse.up();
  await expect(translationX).toHaveValue("0");
  await expect(page.getByText("revisão 1")).toBeVisible();

  await dragFromCenter(page, 90);
  await page.mouse.up();
  await expect(page.getByRole("status")).toContainText("Transform aplicado");
  await expect(page.getByText("revisão 2")).toBeVisible();
  await expect(translationX).not.toHaveValue("0");
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(translationX).toHaveValue("0");
});

test("atalhos valem só com o viewport focado; primitivas e exibição pela UI", async ({ page }) => {
  await openEditorWithCube(page);
  const rotate = page.getByRole("button", { name: "Girar", exact: true });
  await page.getByRole("button", { name: "Desfazer" }).focus();
  await page.keyboard.press("r");
  await expect(rotate).toHaveAttribute("aria-pressed", "false");
  await page.locator("canvas").focus();
  await page.keyboard.press("r");
  await expect(rotate).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("5");
  await expect(page.getByRole("button", { name: "Ortográfica" })).toBeVisible();
  await page.keyboard.press("z");
  await expect(page.getByLabel("Exibição", { exact: true })).toHaveValue("wireframe");

  await page.getByLabel("Primitiva").selectOption("torus");
  await page.getByRole("button", { name: "Criar toro" }).click();
  await expect(page.getByRole("button", { name: /Toro/ })).toBeVisible();
  await page.getByLabel("Raio do tubo").fill("9");
  await page.getByRole("button", { name: "Criar toro" }).click();
  await expect(page.getByRole("status")).toContainText("rejeitada");
});
