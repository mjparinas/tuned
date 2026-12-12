// POST /api/errors: see lib/admin/public.mjs and lib/sentry.mjs.
import { endpoints } from "../lib/admin/public-wire.mjs";

export const POST = (request) => endpoints.errors(request);
