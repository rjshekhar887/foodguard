import { expect, test } from "@playwright/test";

test("live empty state and complete demo walkthrough", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route(
    (url) => url.pathname.startsWith("/api/"),
    (route) => route.abort(),
  );
  await page.goto("/");
  await expect(page.getByText("Device status unknown")).toBeVisible();
  await page.getByRole("button", { name: "Explore demo" }).click();
  await expect(
    page.getByText("DEMO DATA — no real hardware readings"),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `test-results/overview-${test.info().project.name}.png`,
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Live monitoring", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Sensor", exact: true })
    .selectOption("mq2");
  await expect(page.getByRole("img")).toBeVisible();
  await page.getByText("View recorded values").click();
  await expect(
    page.getByRole("cell", { name: "Missing", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Batch", exact: true })
    .selectOption("DEMO-002");
  await expect(
    page.getByText("No current readings from this device."),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Register batch", exact: true })
    .click();
  await page.getByLabel("Food category").selectOption("Curd rice");
  await page.getByLabel("Cooking date and time").fill("2026-01-01T10:00");
  await page.getByLabel("Storage condition").selectOption("Refrigerated");
  await page.getByLabel("Monitoring device").selectOption("demo-esp32-01");
  await page.getByRole("button", { name: "Create demo batch" }).click();
  await expect(
    page.getByRole("heading", { name: "Batch details", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Not assessed · insufficient data"),
  ).toBeVisible();
  await page.getByLabel("Upload food image", { exact: true }).setInputFiles({
    name: "food.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jVioAAAAASUVORK5CYII=",
      "base64",
    ),
  });
  await expect(
    page.getByRole("img", { name: /Food image preview/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Attach to demo batch" }).click();
  await expect(page.getByText(/Demo image attached to DEMO-/)).toBeVisible();
  await page
    .getByRole("button", { name: "Batch history", exact: true })
    .click();
  await page.getByLabel("Search batches").fill("Curd rice");
  await expect(page.getByRole("cell", { name: /Curd rice/ })).toBeVisible();
  await page.getByRole("button", { name: /^View DEMO-/ }).click();
  await expect(
    page.getByRole("img", { name: /Food image attached/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Exit demo" }).click();
  await expect(page.getByText("Device status unknown")).toBeVisible();
  await expect(page.getByText("Curd rice", { exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});
