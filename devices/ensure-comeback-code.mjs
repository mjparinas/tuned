#!/usr/bin/env node
// Inserts the COMEBACK admin code when it isn't there yet (docs/decisions/emails.md). Needs the Worker's D1 binding;
// from a laptop, `npx wrangler d1 execute tuned --remote --file seed-comeback-code.sql`.
import { ensureComebackCode } from "./lib/admin/data.mjs";
import { COMEBACK_CODE_SPEC } from "./lib/comeback-code.mjs";

const result = await ensureComebackCode(COMEBACK_CODE_SPEC);
console.log(result.status === "created" ? `Created code ${result.code}.` : `Code ${result.code} already exists; left as-is.`);
