import { chromium, firefox } from "playwright";

export async function launchBrowser(
  engine = process.env.BROWSER ?? "chromium",
) {
  if (!["firefox", "chromium", "chrome", "msedge"].includes(engine))
    throw new Error("Unsupported browser: " + engine);
  const browser =
    engine === "firefox"
      ? await firefox.launch(
          process.env.FIREFOX_PATH
            ? {
                channel: "moz-firefox",
                executablePath: process.env.FIREFOX_PATH,
              }
            : {},
        )
      : await chromium.launch(
          engine === "chromium"
            ? { executablePath: process.env.CHROMIUM_PATH }
            : { channel: engine },
        );
  console.log(engine, browser.version());
  return browser;
}
