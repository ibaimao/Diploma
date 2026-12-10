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

test("launch needs only npm on first run and forces the local database", () => {
  for (const installed of [false, true]) {
    const calls = [];
    startPlanner((command, args) => calls.push([command, args]), installed);
    const vite = [
      process.execPath,
      [
        "node_modules/vite/bin/vite.js",
        "--mode",
        "sqlite",
        "--host",
        "localhost",
        "--port",
        "5173",
        "--strictPort",
        "--open",
      ],
    ];
    assert.deepEqual(calls, installed ? [vite] : [["npm", ["ci"]], vite]);
  }
});
