import { expect, test } from "@playwright/test";

test("plan a trip -> modify by text -> save -> reload -> trip persists", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.route("**/api/agent", async (route) => {
    const body = route.request().postDataJSON() as {
      requestId: string;
      message: string;
      tripState: Record<string, unknown>;
    };

    if (body.message.includes("Plan")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          requestId: body.requestId,
          reply: "Planned a 2-day trip to Hampi.",
          spokenSummary: "Planned a 2-day trip to Hampi.",
          diff: [{ field: "destination", action: "added", summary: "Destination set to Hampi." }],
          toolTrace: [{ tool: "searchPlaces", ok: true, durationMs: 42 }],
          followUpQuestions: [],
          status: "ok",
          warnings: [],
          tripState: {
            ...body.tripState,
            title: "Hampi Getaway",
            destination: { name: "Hampi", lat: 15.335, lon: 76.46, verified: true },
            durationDays: 2,
            travellers: { count: 2 },
            budgetPerPerson: 4000,
            itinerary: [
              {
                day: 1,
                title: "Temples",
                stops: [
                  {
                    id: "s1",
                    name: "Virupaksha Temple",
                    category: "culture",
                    lat: 15.335,
                    lon: 76.46,
                    timeSlot: "09:00 - 11:00",
                    durationMinutes: 120,
                    estimatedCostPerPerson: 50,
                    description: "Ancient temple.",
                    source: "verified",
                    sourceProvider: "nominatim",
                  },
                ],
              },
              {
                day: 2,
                title: "Ruins",
                stops: [
                  {
                    id: "s2",
                    name: "Vittala Temple",
                    category: "culture",
                    lat: 15.342,
                    lon: 76.475,
                    timeSlot: "10:00 - 12:00",
                    durationMinutes: 120,
                    estimatedCostPerPerson: 100,
                    description: "Stone chariot.",
                    source: "verified",
                    sourceProvider: "nominatim",
                  },
                ],
              },
            ],
            lastDiff: [{ field: "destination", action: "added", summary: "Destination set to Hampi." }],
          },
        }),
      });
      return;
    }

    // Modify by text: "make it 1 day"
    const prevTrip = body.tripState as { itinerary: Array<unknown> };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        requestId: body.requestId,
        reply: "Trimmed your trip to 1 day while keeping Day 1 intact.",
        spokenSummary: "Trimmed your trip to 1 day.",
        diff: [{ field: "itinerary", action: "removed", summary: "Removed 1 day; kept Day 1 intact." }],
        toolTrace: [{ tool: "updateItinerary", ok: true, durationMs: 12 }],
        followUpQuestions: [],
        status: "ok",
        warnings: [],
        tripState: {
          ...body.tripState,
          durationDays: 1,
          itinerary: prevTrip.itinerary.slice(0, 1),
          lastDiff: [{ field: "itinerary", action: "removed", summary: "Removed 1 day; kept Day 1 intact." }],
        },
      }),
    });
  });

  await page.goto("/");

  const input = page.getByLabel("Ask Roam to plan or modify your trip");
  const sendBtn = page.getByRole("button", { name: "Send message" });

  await input.fill("Plan a 2-day trip to Hampi");
  await expect(sendBtn).toBeEnabled();
  await sendBtn.click();

  await expect(page.getByText("Virupaksha Temple")).toBeVisible();
  await expect(page.getByText("Vittala Temple")).toBeVisible();

  await input.fill("Actually make it 1 day");
  await expect(sendBtn).toBeEnabled();
  await sendBtn.click();

  await expect(page.getByText("Vittala Temple")).not.toBeVisible();
  await expect(page.getByText("Virupaksha Temple")).toBeVisible();

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.reload();

  await expect(page.getByText("Virupaksha Temple")).toBeVisible();
  await expect(page.getByText("Vittala Temple")).not.toBeVisible();

  await page.getByRole("tab", { name: "Map" }).click();
  await expect(page.getByLabel("Interactive trip map")).toBeVisible();

  expect(pageErrors).toEqual([]);
});
