import { requestLimit } from "./server/account-http.ts";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { onRequest } from "./functions/api/account/[action].ts";

function localAccounts(): Plugin {
  return {
    name: "local-account-api",
    async configureServer(server) {
      const forceSQLite = server.config.mode === "sqlite";
      const vars =
        !forceSQLite && existsSync(".dev.vars")
          ? parseEnv(readFileSync(".dev.vars", "utf8"))
          : {};
      const env = {
        SUPABASE_URL: process.env.SUPABASE_URL ?? vars.SUPABASE_URL ?? "",
        SUPABASE_SECRET_KEY:
          process.env.SUPABASE_SECRET_KEY ?? vars.SUPABASE_SECRET_KEY ?? "",
      };
      const sqlite =
        forceSQLite || (!env.SUPABASE_URL && !env.SUPABASE_SECRET_KEY)
          ? await import("./server/sqlite-accounts.ts")
          : null;
      let local:
        | ReturnType<NonNullable<typeof sqlite>["openLocalAccounts"]>
        | undefined;
      server.httpServer?.once("close", () => local?.close());

      server.middlewares.use(
        "/api/account",
        async (incoming, outgoing, next) => {
          try {
            const origin = `http${server.config.server.https ? "s" : ""}://${incoming.headers.host}`;
            const url = new URL(incoming.url ?? "/", origin);
            const ip = incoming.socket.remoteAddress ?? "";
            if (
              sqlite &&
              (!["localhost", "127.0.0.1", "[::1]"].includes(
                new URL(origin).hostname,
              ) ||
                !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(ip))
            ) {
              outgoing.writeHead(403).end();
              return;
            }
            const headers = new Headers();
            for (const name of ["cookie", "origin", "content-type"]) {
              const value = incoming.headers[name];
              if (typeof value === "string") headers.set(name, value);
            }
            headers.set("CF-Connecting-IP", ip || "127.0.0.1");
            const chunks: Buffer[] = [];
            let size = 0;
            for await (const part of incoming) {
              size += part.length;
              if (size > requestLimit(url.pathname.slice(1))) {
                outgoing.writeHead(413).end();
                return;
              }
              chunks.push(Buffer.from(part));
            }
            const request = new Request(url, {
              method: incoming.method,
              headers,
              body: chunks.length
                ? Buffer.concat(chunks).toString()
                : undefined,
            });
            const action = url.pathname.slice(1);
            if (sqlite && !local)
              local = sqlite.openLocalAccounts("local-data/planner.sqlite");
            const response = local
              ? await local.respond(request, action)
              : await onRequest({ request, params: { action }, env });
            response.headers.forEach((value, name) => {
              if (name !== "set-cookie") outgoing.setHeader(name, value);
            });
            outgoing.setHeader("Set-Cookie", response.headers.getSetCookie());
            outgoing.writeHead(response.status).end(await response.text());
          } catch (error) {
            next(error);
          }
        },
      );
    },
  };
}
export default defineConfig({
  plugins: [react(), localAccounts()],
  server: {
    fs: {
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem,key,p12,pfx,cer,der}",
        ".npmrc",
        ".yarnrc.yml",
        "**/.git/**",
        ".dev.vars*",
        "**/local-data/**",
        "**/work/**",
      ],
    },
    watch: { ignored: "**/local-data/**" },
  },
});
