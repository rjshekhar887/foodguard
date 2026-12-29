import { expect, test } from "@playwright/test";

test("real backend registration, polling, assessment, alerts and image persistence", async ({
  page,
  request,
}, info) => {
  test.skip(
    process.env.VITE_RUN_LIVE_TESTS !== "1",
    "Needs disposable FastAPI server",
  );
  test.setTimeout(60_000);
  const base = process.env.VITE_API_BASE_URL || "http://localhost:8000";
  const deviceId = "UI_TEST_" + info.project.name + "_" + Date.now();
  await page.goto("/");
  await expect(page.getByText(/Last synced/)).toBeVisible();
  await page
    .getByRole("button", { name: "Register batch", exact: true })
    .click();
  await page.getByLabel("Food category").selectOption("Dal/sambar");
  // datetime-local value in browser local time
  const cooked = await page.evaluate(() => {
    const d = new Date(Date.now() - 150 * 60_000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000)
      .toISOString()
      .slice(0, 16);
  });
  await page.getByLabel("Cooking date and time").fill(cooked);
  await page.getByLabel("Storage condition").selectOption("Room temperature");
  await page.getByLabel("Monitoring device").fill(deviceId);
  await page.getByRole("button", { name: "Save batch" }).click();
  await expect(
    page.getByRole("heading", { name: "Batch details", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("INSUFFICIENT_DATA", { exact: true }),
  ).toBeVisible();
  const batchId = await page
    .getByRole("combobox", { name: "Batch", exact: true })
    .inputValue();
  for (const minutes of [15, 0]) {
    const res = await request.post(base + "/api/readings", {
      data: {
        device_id: deviceId,
        timestamp: new Date(Date.now() - minutes * 60_000).toISOString(),
        food_temperature: 32.5,
        ambient_temperature: 29.2,
        humidity: 65,
        mq135_raw: 1450,
        mq2_raw: 920,
        dht22_status: "OK",
        ds18b20_status: "OK",
        sensor_status: "CONNECTED",
      },
    });
    expect(res.status()).toBe(201);
    expect((await res.json()).reading.batch_id).toBe(batchId);
  }
  await expect(
    page.getByText("WARNING_REVIEW_REQUIRED", { exact: true }),
  ).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText("32.5", { exact: false }).first()).toBeVisible();
  await page.getByRole("button", { name: "Refresh assessment" }).click();
  await expect(page.getByText("Backend assessment refreshed.")).toBeVisible();
  await page.getByLabel("Upload food image", { exact: true }).setInputFiles({
    name: "food.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jVioAAAAASUVORK5CYII=",
      "base64",
    ),
  });
  await page.getByRole("button", { name: "Upload to batch" }).click();
  await expect(
    page.getByText("Image uploaded.", { exact: true }),
  ).toBeVisible();
  await page.reload();
  await page
    .getByRole("button", { name: "Batch history", exact: true })
    .click();
  await page.getByRole("button", { name: "View " + batchId }).click();
  await expect(
    page.getByRole("img", { name: "Food image attached for " + batchId }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await expect(
    page
      .getByRole("heading", {
        name: new RegExp("WARNING_REVIEW_REQUIRED.*" + batchId),
      })
      .first(),
  ).toBeVisible();
});
