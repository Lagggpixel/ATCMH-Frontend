import {websiteAccessReportedHeaders} from "@/src/lib/website-access";
import {
  legacyDashboardSessionCookie,
  loopbackSessionCookie,
  sessionCookie,
} from "@/src/lib/central-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const hopByHop = new Set([
  "connection", "content-encoding", "content-length", "keep-alive", "proxy-authenticate",
  "proxy-authorization", "te", "trailer", "transfer-encoding", "upgrade",
]);

function backendOrigin() {
  const value = process.env.DASHBOARD_API_URL;
  if (!value) throw new Error("DASHBOARD_API_URL is required");
  const url = new URL(value);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) {
    throw new Error("DASHBOARD_API_URL must be HTTPS or exact loopback HTTP");
  }
  return url.origin;
}

function frontendOrigin() {
  return new URL(process.env.FRONTEND_PUBLIC_ORIGIN ?? "http://localhost:3000").origin;
}

function oneSessionCookie(header: string | null) {
  const values = new Map<string, string>();
  for (const part of (header ?? "").split(";")) {
    const [name, ...raw] = part.trim().split("=");
    if (name) values.set(name, raw.join("="));
  }
  for (const name of [sessionCookie, loopbackSessionCookie, legacyDashboardSessionCookie]) {
    const value = values.get(name);
    if (value) return `${name}=${value}`;
  }
  return undefined;
}

async function proxy(request: Request, context: {params: Promise<{path: string[]}>}) {
  const {path} = await context.params;
  if (path[0]?.toLowerCase() === "internal" || path.some(segment => segment === "." || segment === ".." || /[\\/]/.test(segment))) return new Response("Not found", {status: 404});
  const incoming = new URL(request.url);
  const target = new URL(`/${path.map(encodeURIComponent).join("/")}${incoming.search}`, backendOrigin());
  const headers = new Headers();
  for (const name of ["accept", "content-type", "if-match", "if-none-match", "if-range", "range", "x-csrf-token"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  const cookie = oneSessionCookie(request.headers.get("cookie"));
  if (cookie) headers.set("cookie", cookie);
  headers.set("origin", frontendOrigin());
  for (const [name, value] of Object.entries(websiteAccessReportedHeaders())) headers.set(name, value);
  const method = request.method.toUpperCase();
  const body = method === "GET" || method === "HEAD" ? undefined : await request.arrayBuffer();
  const courseMediaUpload = method === "POST" && path.length === 4
    && path[0] === "admin" && path[1] === "courses" && path[3] === "media";
  const declaredLength = request.headers.get("content-length");
  if (courseMediaUpload && declaredLength !== null && Number(declaredLength) !== body?.byteLength) {
    return Response.json({error: "The upload arrived incomplete. Please upload the original file again."}, {status: 400});
  }
  const upstream = await fetch(target, {
    method,
    headers,
    body,
    cache: "no-store",
    redirect: "manual",
  });
  const responseHeaders = new Headers();
  upstream.headers.forEach((value, name) => {
    if (!hopByHop.has(name.toLowerCase()) && name.toLowerCase() !== "set-cookie") responseHeaders.append(name, value);
  });
  const courseMediaDownload = (path.length === 3 && path[0] === "courses" && path[1] === "media")
    || (path.length === 5 && path[0] === "admin" && path[1] === "courses" && path[3] === "media");
  const upstreamLength = upstream.headers.get("content-length");
  if (courseMediaDownload && upstreamLength !== null && !upstream.headers.has("content-encoding")) {
    responseHeaders.set("content-length", upstreamLength);
  }
  const setCookies = (upstream.headers as Headers & {getSetCookie?: () => string[]}).getSetCookie?.()
    ?? (upstream.headers.get("set-cookie") ? [upstream.headers.get("set-cookie")!] : []);
  for (const value of setCookies) responseHeaders.append("set-cookie", value);
  return new Response(upstream.body, {status: upstream.status, statusText: upstream.statusText, headers: responseHeaders});
}

export const GET = proxy;
export const HEAD = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
export const OPTIONS = proxy;
