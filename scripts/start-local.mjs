import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
const vite = "node_modules/vite/bin/vite.js";

export function checkNodeVersion(version) {
  const [major, minor] = version.split(".").map(Number);
  if (major < 24 || (major === 24 && minor < 15)) {
    throw new Error(
      `Текущая версия Node.js — v${version}. Для планировщика нужна версия 24.15.0 или новее. Обновите Node.js и повторите запуск.`,
    );
  }
}

// npm is a command file on Windows. Only fixed arguments go to cmd.
function runCommand(command, args, message, options = {}) {
  const isCommandFile = process.platform === "win32" && command === "npm";
  const result = isCommandFile
    ? spawnSync(
        process.env.ComSpec || "cmd.exe",
        ["/d", "/c", [command + ".cmd", ...args].join(" ")],
        options,
      )
    : spawnSync(command, args, options);
  if (result.status !== 0) throw new Error(message);
  return result.stdout;
}

export function startPlanner(
  run = runCommand,
  haveDependencies = existsSync(vite),
) {
  if (!haveDependencies) {
    console.log("Устанавливаю компоненты планировщика…");
    run(
      "npm",
      ["ci"],
      "Не удалось установить компоненты. Проверьте подключение к интернету и сообщение npm выше.",
      { stdio: "inherit" },
    );
  }

  console.log(
    "Открываю планировщик на http://localhost:5173. Оставьте это окно открытым, пока пользуетесь приложением.",
  );
  run(
    process.execPath,
    [
      vite,
      "--mode",
      "sqlite",
      "--host",
      "localhost",
      "--port",
      "5173",
      "--strictPort",
      "--open",
    ],
    "Сервер остановлен. Если порт 5173 занят планировщиком, откройте http://localhost:5173.",
    { stdio: "inherit" },
  );
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  try {
    checkNodeVersion(process.versions.node);
    startPlanner();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
