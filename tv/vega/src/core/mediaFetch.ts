// Adapts Vega's XHR-based Http to the Fetch shape @tuned/shared/mediaserver expects.
import type { Fetch, HttpInit, HttpResponse } from "@tuned/shared/platform";
import type { Http } from "./http";

/** A Fetch over the stick's Http, so Plex / Jellyfin / Emby clients in @tuned/shared run unchanged. */
export function asFetch(http: Http): Fetch {
    return async (url: string, init: HttpInit = {}): Promise<HttpResponse> => {
        const method = (init.method ?? "GET").toUpperCase();
        if (method === "POST") {
            let body: unknown = null;
            const raw =
                typeof init.body === "string" ? init.body : init.body instanceof Uint8Array ? new TextDecoder().decode(init.body) : "";
            try {
                body = raw ? JSON.parse(raw) : null;
            } catch {
                body = raw || null;
            }
            const answer = await http.postJson(url, body, init.headers);
            const text = typeof answer.body === "string" ? answer.body : JSON.stringify(answer.body ?? null);
            return response(answer.status, text);
        }
        if (method !== "GET") {
            // Shared media-server clients only GET and POST.
            return response(405, "Method not allowed");
        }
        try {
            const text = await http.text(url, { headers: init.headers });
            return response(200, text);
        } catch (error) {
            const status = typeof (error as { status?: number })?.status === "number" ? (error as { status: number }).status : 0;
            if (status) return response(status, "");
            throw error;
        }
    };
}

function response(status: number, text: string): HttpResponse {
    return {
        ok: status >= 200 && status < 300,
        status,
        headers: { get: () => null },
        text: async () => text,
        json: async () => JSON.parse(text),
        body: null,
    };
}
