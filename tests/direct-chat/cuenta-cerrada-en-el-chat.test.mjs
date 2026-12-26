import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// A closed account with an open session reads and writes nothing in the chat: every handler asks before doing anything.
const ROUTES = ["direct-chat/route.ts", "direct-chat/attachments/route.ts", "direct-chat/mensaje/route.ts", "direct-chat/voz/route.ts", "direct-chat/voz/[id]/route.ts", "block/route.ts"];

test("every chat handler checks that the account is open", () => {
  for (const file of ROUTES) {
    const code = readFileSync(`src/app/api/${file}`, "utf8");
    const asks = code.match(/await (?:safeGetUser|knownPerson|currentUser)\(/g)?.length ?? 0;
    const gates = code.match(/cuentaCerrada\(user\)/g)?.length ?? 0;
    // route.ts asks once, inside currentUser, which its four handlers use.
    assert.ok(file === "direct-chat/route.ts" ? gates === 1 && !/await (?:safeGetUser|knownPerson)\((?![^)]*\)\;\n  return user &&)/.test(code) : gates === asks && gates > 0, file);
  }
});
