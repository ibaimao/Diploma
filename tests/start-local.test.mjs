import assert from "node:assert/strict";
import test from "node:test";
import { checkNodeVersion, startPlanner } from "../scripts/start-local.mjs";

test("the launcher accepts newer Node.js versions without requiring a downgrade", () => {
  for (const version of ["24.15.0", "24.24.0", "25.9.0", "26.15.0"]) {
    assert.doesNotThrow(() => checkNodeVersion(version));
  }
  for (const version of ["22.22.2", "24.14.9"]) {
    assert.throws(() => checkNodeVersion(version), /24\.15\.0 или новее/);
  }
});

function simulate({
  docker = "linux",
  status,
  installed = true,
  calls = [],
} = {}) {
  startPlanner((command, args, message, options) => {
    calls.push({ command, args, options });
    if (command === "docker") return docker;
    if (args.includes("status"))
      return (
        status ??
        'API_URL="http://127.0.0.1:54321"\r\nSERVICE_ROLE_KEY="test-only"\r\n'
      );
  }, installed);
  return calls;
}

test("fresh local launch installs dependencies, applies local migrations and opens Vite", () => {
  const [docker, install, db, migrate, status, server] = simulate({
    installed: false,
  });
  assert.equal(docker.command, "docker");
  assert.deepEqual(install.args, ["ci"]);
  assert.equal(db.args[2], "start");
  assert.equal(db.options.stdio[1], "ignore");
  assert.deepEqual(migrate.args.slice(2), ["migration", "up", "--local"]);
  assert.equal(status.options.stdio[1], "pipe");
  assert.equal(server.options.env.SUPABASE_URL, "http://127.0.0.1:54321");
  assert.equal(server.options.env.SUPABASE_SECRET_KEY, "test-only");
  assert.deepEqual(server.args.slice(1), [
    "--host",
    "localhost",
    "--port",
    "5173",
    "--strictPort",
    "--open",
  ]);
  assert.ok(simulate().every(({ command }) => command !== "npm"));
});

test("launcher stops at Docker configuration, missing credentials or a nonlocal URL", () => {
  const calls = [];
  assert.throws(
    () => simulate({ docker: "windows", calls }),
    /Linux containers/,
  );
  assert.equal(calls.length, 1);
  for (const status of [
    "",
    'API_URL="http://127.0.0.1:54321"',
    'API_URL="https://remote.invalid"\nSERVICE_ROLE_KEY="test-only"',
  ]) {
    const calls = [];
    assert.throws(() => simulate({ status, calls }), /Supabase/);
    assert.ok(calls.every(({ command }) => command !== process.execPath));
  }
});
