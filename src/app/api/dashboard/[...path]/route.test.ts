import assert from "node:assert/strict";
import test from "node:test";
import {GET, HEAD, POST, PUT} from "./route";

test("relay supplies only its derived access marker and cannot proxy internal routes", async () => {
  const previous = {...process.env};
  const originalFetch = globalThis.fetch;
  const forwarded: Request[] = [];
  process.env.DASHBOARD_API_URL = "https://backend.test";
  process.env.FRONTEND_PUBLIC_ORIGIN = "https://www.atcmh.org";
  process.env.EXAMS_AUTH_KEY = "internal-secret";
  globalThis.fetch = async (input, init) => {forwarded.push(new Request(input, init)); return Response.json({ok: true});};
  try {
    const request = new Request("https://www.atcmh.org/api/dashboard/admin/me", {headers: {"X-Exams-Auth-Key": "attacker", "X-Atcmh-Access-Reported": "attacker", cookie: "__Host-atcmh_session=session"}});
    await GET(request, {params: Promise.resolve({path: ["admin", "me"]})});
    assert.equal(forwarded[0].headers.get("X-Exams-Auth-Key"), null);
    assert.match(forwarded[0].headers.get("X-Atcmh-Access-Reported")!, /^[a-f0-9]{64}$/);
    assert.equal(forwarded[0].headers.get("cookie"), "__Host-atcmh_session=session");
    for (const path of [["internal", "auth"], ["internal/auth"], ["admin", "..", "internal"]]) {
      assert.equal((await GET(request, {params: Promise.resolve({path})})).status, 404);
    }
    assert.equal(forwarded.length, 1);
    const revision = "2026-09-29T10:11:12.123Z";
    await PUT(new Request("https://www.atcmh.org/api/dashboard/admin/courses/course-1", {method: "PUT", headers: {"If-Match": revision}}), {params: Promise.resolve({path: ["admin", "courses", "course-1"]})});
    assert.equal(forwarded[1].headers.get("If-Match"), revision);
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of ["DASHBOARD_API_URL", "FRONTEND_PUBLIC_ORIGIN", "EXAMS_AUTH_KEY"]) {
      if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key];
    }
  }
});

test("course media relay rejects a shortened upload and preserves range and HEAD headers", async context => {
    const before = process.env.DASHBOARD_API_URL;
    process.env.DASHBOARD_API_URL = "https://backend.test";
    context.after(() => {
        if (before === undefined) delete process.env.DASHBOARD_API_URL; else process.env.DASHBOARD_API_URL = before;
    });
    const forwarded = context.mock.method(globalThis, "fetch", async (_url: URL, init: RequestInit) => {
        const requestHeaders = new Headers(init.headers);
        if (init.method === "POST") {
            assert.equal((init.body as ArrayBuffer).byteLength, 3);
            return new Response(null, {status: 201});
        }
        if (init.method === "HEAD") return new Response(null, {headers: {"Content-Length": "40"}});
        assert.equal(requestHeaders.get("Range"), "bytes=0-1");
        assert.equal(requestHeaders.get("If-Range"), '"etag"');
        return new Response("ab", {status: 206, headers: {"Accept-Ranges": "bytes", "Content-Range": "bytes 0-1/40", "Content-Length": "2"}});
    });
    const upload = {params: Promise.resolve({path: ["admin", "courses", "course-1", "media"]})};
    const download = {params: Promise.resolve({path: ["courses", "media", "asset-1"]})};
    const url = "https://www.atcmh.org/api/dashboard";
    const uploadRequest = (length: string) => new Request(`${url}/admin/courses/course-1/media`, {
        method: "POST", headers: {"Content-Length": length}, body: "abc",
    });
    assert.equal((await POST(uploadRequest("4"), upload)).status, 400);
    assert.equal(forwarded.mock.callCount(), 0);
    assert.equal((await POST(uploadRequest("3"), upload)).status, 201);
    const media = await GET(new Request(`${url}/courses/media/asset-1`, {
        headers: {Range: "bytes=0-1", "If-Range": '"etag"'},
    }), download);
    assert.equal(media.status, 206);
    assert.equal(media.headers.get("Accept-Ranges"), "bytes");
    assert.equal(media.headers.get("Content-Range"), "bytes 0-1/40");
    assert.equal(media.headers.get("Content-Length"), "2");
    assert.equal(await media.text(), "ab");
    const head = await HEAD(new Request(`${url}/courses/media/asset-1`, {method: "HEAD"}), download);
    assert.equal(head.headers.get("Content-Length"), "40");
    assert.equal(await head.text(), "");
});
