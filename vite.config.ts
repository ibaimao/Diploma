import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { onRequest } from "./functions/api/account/[action]";

// Vite serves the same Pages handler during development. Only the local server
// reads .dev.vars. In production Cloudflare supplies bindings and the client IP.
function localAccounts(): Plugin {
  return {
    name: "local-account-api",
    configureServer(server) {
      const vars = existsSync(".dev.vars")
        ? parseEnv(readFileSync(".dev.vars", "utf8"))
        : {};
      server.middlewares.use(
        "/api/account",
        async (incoming, outgoing, next) => {
          try {
            const origin = `http${server.config.server.https ? "s" : ""}://${incoming.headers.host}`;
            const url = new URL(incoming.url ?? "/", origin);
            const headers = new Headers();
            for (const name of ["cookie", "origin", "content-type"]) {
              const value = incoming.headers[name];
              if (typeof value === "string") headers.set(name, value);
            }
            headers.set(
              "CF-Connecting-IP",
              incoming.socket.remoteAddress ?? "127.0.0.1",
            );
            const chunks: Buffer[] = [];
            let size = 0;
            for await (const part of incoming) {
              size += part.length;
              if (size > 4096) {
                outgoing.writeHead(413).end();
                return;
              }
              chunks.push(Buffer.from(part));
            }
            const response = await onRequest({
              request: new Request(url, {
                method: incoming.method,
                headers,
                body: chunks.length
                  ? Buffer.concat(chunks).toString()
                  : undefined,
              }),
              params: { action: url.pathname.slice(1) },
              env: {
                SUPABASE_URL:
                  process.env.SUPABASE_URL ?? vars.SUPABASE_URL ?? "",
                SUPABASE_SECRET_KEY:
                  process.env.SUPABASE_SECRET_KEY ??
                  vars.SUPABASE_SECRET_KEY ??
                  "",
              },
            });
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
export default defineConfig({ plugins: [react(), localAccounts()] });
