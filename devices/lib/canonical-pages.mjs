// Public pages are served at the trailing-slash addresses named by their canonical tags and sitemap.xml.
// Other pages keep Cloudflare's drop-trailing-slash behaviour, including /tv, which the Android app opens.
const PUBLIC_PAGE = /^\/(?:blog|privacy|simulator)(?:\/|$)/;

function isHtml(response, path) {
    const type = response.headers.get("content-type");
    if (type) return type.toLowerCase().startsWith("text/html");
    return response.status === 304 && !path.split("/").pop().includes(".");
}

function redirect(url, path, status = 308) {
    return new Response(null, { status, headers: { Location: `${path}${url.search}` } });
}

function canonicalRedirect(request, response) {
    const location = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !location) return response;
    const url = new URL(request.url);
    const target = new URL(location, url);
    if (target.origin !== url.origin || !PUBLIC_PAGE.test(target.pathname)) return response;
    if (target.pathname.endsWith("/") || /\.[^/]+$/.test(target.pathname.split("/").pop())) return response;

    let path = target.pathname;
    // /blog/index/ first redirects to /blog/index, which itself is an alias of /blog.
    if (path.endsWith("/index")) path = path.slice(0, -"/index".length);
    const headers = new Headers(response.headers);
    headers.set("Location", `${path}/${target.search}`);
    return new Response(response.body, { status: 308, headers });
}

/** Serves public pages at their canonical addresses and redirects their other addresses there. */
export async function pageAssets(request, assets) {
    if (request.method !== "GET" && request.method !== "HEAD") return assets.fetch(request);
    const url = new URL(request.url);
    const path = url.pathname;

    if (PUBLIC_PAGE.test(path) && path.endsWith("/") && !path.endsWith("//")) {
        const stripped = new URL(url);
        stripped.pathname = path.slice(0, -1);
        const response = await assets.fetch(new Request(stripped, request));
        if ((response.status === 200 || response.status === 304) && isHtml(response, stripped.pathname)) return response;
        if (response.status === 404) return response;
        if (response.status >= 300 && response.status < 400) return canonicalRedirect(request, response);
        // A file such as /blog/feed.xml is not a page: keep the asset server's answer for its trailing-slash address.
        await response.body?.cancel();
        return canonicalRedirect(request, await assets.fetch(request));
    }

    const response = await assets.fetch(request);
    if (PUBLIC_PAGE.test(path) && !path.endsWith("/") && (response.status === 200 || response.status === 304) && isHtml(response, path)) {
        await response.body?.cancel();
        return redirect(url, `${path}/`);
    }
    return canonicalRedirect(request, response);
}
