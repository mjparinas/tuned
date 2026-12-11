// The cancel-comeback admin code (docs/decisions/emails.md). Redeemed on the account page; not a Stripe or Play coupon.
import { COMEBACK_CODE } from "./premium-retention.mjs";

/** Row to seed in `codes` before the comeback email goes live (`ensure-comeback-code.mjs` or `seed-comeback-code.sql`). */
export const COMEBACK_CODE_SPEC = {
    code: COMEBACK_CODE,
    kind: "premium_yearly",
    quantity: 1,
    maxUses: 10_000,
    days: null,
    note: "Cancel comeback email; turn off in admin when the offer ends.",
    createdBy: "seed",
};
