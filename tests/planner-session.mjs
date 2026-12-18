// Existing planner scenarios use a completed profile. The account suite uses real sessions.
export async function usePlannerFixture(page) {
  await page
    .context()
    .route("**/api/account/game", (route) =>
      route.fulfill({
        json: {
          balance: 0,
          quests: [],
          items: [],
          inventory: [],
          equipped: {},
        },
      }),
    );
  await page.context().route("**/api/account/session", (route) =>
    route.fulfill({
      json: {
        sync: false, // Isolated UI tests exercise the local repository without an API.
        profile: {
          id: "planner-test",
          login: "planner-test",
          display_name: "Проверка",
          avatar: "cat",
          planning_areas: [],
        },
      },
    }),
  );
}
