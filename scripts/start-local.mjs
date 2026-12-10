import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import * as util from "node:util";

const cli = ["--yes", "supabase@2.76.8"];
const unusedServices =
  "realtime,storage-api,imgproxy,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor";
const vite = "node_modules/vite/bin/vite.js";

export function checkNodeVersion(version) {
  const [major, minor] = version.split(".").map(Number);
  if (major < 24 || (major === 24 && minor < 15)) {
    throw new Error(
      `Текущая версия Node.js — v${version}. Для планировщика нужна версия 24.15.0 или новее. Обновите Node.js и повторите запуск.`,
    );
  }
}

// npm and npx are command files on Windows. Only fixed arguments go to cmd.
function runCommand(command, args, message, options = {}) {
  const isCommandFile =
    process.platform === "win32" && ["npm", "npx"].includes(command);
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
  const dockerOS = run(
    "docker",
    ["info", "--format", "{{.OSType}}"],
    "Откройте Docker Desktop и дождитесь сообщения Engine running. Если Docker Desktop ещё не установлен, см. docs/WINDOWS_SETUP.md.",
    { encoding: "utf8" },
  );
  if (dockerOS.trim() !== "linux") {
    throw new Error(
      "В меню Docker Desktop выберите Switch to Linux containers и повторите запуск.",
    );
  }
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
    "Запускаю локальную базу. При первом запуске Docker скачает образы. Это может занять несколько минут.",
  );
  run(
    "npx",
    [...cli, "start", "-x", unusedServices],
    "Не удалось запустить Supabase. Подробности выше.",
    { stdio: ["ignore", "ignore", "inherit"] },
  );
  run(
    "npx",
    [...cli, "migration", "up", "--local"],
    "Не удалось подготовить локальную базу. Подробности выше.",
    { stdio: "inherit" },
  );

  const config = run(
    "npx",
    [...cli, "status", "-o", "env"],
    "Не удалось получить параметры локального Supabase.",
    { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
  );
  const { API_URL, SERVICE_ROLE_KEY } = util.parseEnv(config);
  if (
    !["http://127.0.0.1:54321", "http://localhost:54321"].includes(API_URL) ||
    !SERVICE_ROLE_KEY
  ) {
    throw new Error(
      "Проверьте адрес и порт локального Supabase в supabase/config.toml. Ожидается порт 54321.",
    );
  }
  console.log(
    "Открываю планировщик на http://localhost:5173. Оставьте это окно открытым, пока пользуетесь приложением.",
  );
  run(
    process.execPath,
    [vite, "--host", "localhost", "--port", "5173", "--strictPort", "--open"],
    "Сервер остановлен. Если порт 5173 занят планировщиком, откройте http://localhost:5173.",
    {
      stdio: "inherit",
      env: {
        ...process.env,
        SUPABASE_URL: API_URL,
        SUPABASE_SECRET_KEY: SERVICE_ROLE_KEY,
      },
    },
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
