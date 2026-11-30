import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ACTIONS_DIR = join(process.cwd(), "src", "actions");

// Auth/session actions and navigation must work while an account is read-only.
const ALLOWED_WITHOUT_GUARD = new Set([
  "loginAction",
  "logoutAction",
  "acceptInviteAction",
  "changePasswordAction",
  "createCheckoutAction",
  "switchWorkspaceAction",
]);

describe("mutation guards", () => {
  it("every session-based action checks write access", () => {
    const missing: string[] = [];

    for (const file of readdirSync(ACTIONS_DIR).filter((f) => f.endsWith(".ts"))) {
      const src = readFileSync(join(ACTIONS_DIR, file), "utf8");
      const starts = [...src.matchAll(/export async function (\w+)/g)];

      starts.forEach((match, index) => {
        const name = match[1];
        if (ALLOWED_WITHOUT_GUARD.has(name)) return;

        const start = match.index ?? 0;
        const end =
          index + 1 < starts.length ? (starts[index + 1].index ?? src.length) : src.length;
        const block = src.slice(start, end);

        const usesSession = /require(?:Session|Owner|Manager)\(/.test(block);
        if (usesSession && !/assertWritable\(/.test(block)) {
          missing.push(`${file}: ${name}`);
        }
      });
    }

    expect(missing).toEqual([]);
  });
});
