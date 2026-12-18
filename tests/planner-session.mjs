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
  let tray = { revision: 0, payload: "[]" };
  await page.context().route("**/api/account/unplaced", (route) => {
    const { tasks } = route.request().postDataJSON();
    if (tasks)
      tray = { revision: tray.revision + 1, payload: JSON.stringify(tasks) };
    return route.fulfill({ json: tray });
  });
  await page.context().route("**/api/account/session", (route) =>
    route.fulfill({
      json: {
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
