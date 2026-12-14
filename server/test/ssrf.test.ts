import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSafeFetch, validateOutboundUrl } from "../src/net/fetch.ts";
import { guardedLookup, isPublicAddress, type Resolver } from "../src/net/ssrf.ts";

describe("isPublicAddress", () => {
  const blocked = [
    "127.0.0.1", "127.1.2.3", "0.0.0.0", "10.0.0.1", "172.16.5.4", "192.168.1.1",
    "169.254.169.254", // cloud metadata
    "100.64.0.1", "192.0.0.170", "198.18.0.1", "224.0.0.1", "255.255.255.255", "240.0.0.1",
    "::", "::1", "fe80::1", "fc00::1", "fd00:ec2::254", "ff02::1",
    "::ffff:127.0.0.1", "::ffff:169.254.169.254", "::ffff:10.0.0.1",
    "64:ff9b::a00:1", "2002:7f00:1::", "2001::1", "2001:db8::1", "100::1",
    "not-an-ip",
  ];
  const allowed = ["93.184.216.34", "1.1.1.1", "8.8.8.8", "2606:4700:4700::1111", "2a00:1450:4001:80b::200e", "::ffff:8.8.8.8"];
  it.each(blocked)("blocks %s", (a) => expect(isPublicAddress(a)).toBe(false));
  it.each(allowed)("allows %s", (a) => expect(isPublicAddress(a)).toBe(true));
});

describe("guardedLookup", () => {
  const resolver = (map: Record<string, string[]>): Resolver => async (h) =>
    (map[h] ?? []).map((address) => ({ address, family: address.includes(":") ? 6 : 4 }));
  const run = (r: Resolver, host: string, all = false) =>
    new Promise<{ err: Error | null; addr: unknown }>((res) => guardedLookup(r, isPublicAddress)(host, { all }, (err, addr) => res({ err, addr })));

  it("passes public addresses through", async () => {
    expect(await run(resolver({ "ok.test": ["93.184.216.34"] }), "ok.test")).toEqual({ err: null, addr: "93.184.216.34" });
    expect((await run(resolver({ "ok.test": ["93.184.216.34"] }), "ok.test", true)).addr).toEqual([{ address: "93.184.216.34", family: 4 }]);
  });
  it("blocks if ANY resolved address is private (no picking the good one)", async () => {
    const r = await run(resolver({ "mixed.test": ["93.184.216.34", "10.0.0.1"] }), "mixed.test");
    expect(r.err?.message).toMatch(/non-public/);
  });
  it("blocks names resolving to loopback / metadata / ULA", async () => {
    for (const ip of ["127.0.0.1", "169.254.169.254", "fd00::1", "::1"]) {
      expect((await run(resolver({ "evil.test": [ip] }), "evil.test")).err?.message).toMatch(/non-public/);
    }
  });
});

describe("validateOutboundUrl", () => {
  const ports = [80, 443, 8080, 8443];
  it.each(["file:///etc/passwd", "ftp://x.example/", "gopher://x.example/", "javascript:alert(1)", "data:text/plain,hi", "http://user:pw@x.example/", "http://x.example:22/", "http://x.example:6379/", "not a url"])(
    "rejects %s",
    (u) => expect(() => validateOutboundUrl(u, ports)).toThrow(),
  );
  it("accepts plain http(s)", () => {
    expect(validateOutboundUrl("https://x.example/feed", ports).href).toBe("https://x.example/feed");
    expect(validateOutboundUrl("http://x.example:8080/feed", ports).port).toBe("8080");
  });
});

describe("safeFetch against a live local server", () => {
  let server: Server;
  let port = 0;
  beforeAll(async () => {
    server = createServer((req, res) => {
      const u = new URL(req.url!, "http://x");
      switch (u.pathname) {
        case "/feed":
          res.writeHead(200, { "content-type": "application/rss+xml" }).end("<rss/>");
          return;
        case "/html":
          res.writeHead(200, { "content-type": "text/html" }).end("<html/>");
          return;
        case "/redirect-metadata":
          res.writeHead(302, { location: "http://169.254.169.254/latest/meta-data/" }).end();
          return;
        case "/redirect-internal-name":
          res.writeHead(302, { location: `http://internal.test:${port}/feed` }).end();
          return;
        case "/redirect-file":
          res.writeHead(302, { location: "file:///etc/passwd" }).end();
          return;
        case "/redirect-ok":
          res.writeHead(301, { location: "/feed" }).end();
          return;
        case "/loop":
          res.writeHead(302, { location: "/loop" }).end();
          return;
        case "/big":
          res.writeHead(200, { "content-type": "application/rss+xml" });
          res.end("x".repeat(200_000)); // chunked, no content-length lie needed
          return;
        case "/slow":
          setTimeout(() => res.writeHead(200, { "content-type": "application/rss+xml" }).end("<rss/>"), 3000);
          return;
        default:
          res.writeHead(404).end();
      }
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  // Test policy: the local test server (127.0.0.1) is reachable only under the name "local.test";
  // everything else uses the production policy.
  const resolver: Resolver = async (h) => {
    if (h === "local.test") return [{ address: "127.0.0.1", family: 4 }];
    if (h === "internal.test") return [{ address: "10.1.2.3", family: 4 }];
    if (h === "localhost") return [{ address: "127.0.0.1", family: 4 }];
    return [];
  };
  const mk = () =>
    createSafeFetch({
      userAgent: "test",
      resolver,
      allowedPorts: [port, 80, 443],
      addressPolicy: (a) => a === "127.0.0.1" || isPublicAddress(a),
    });
  const prod = () => createSafeFetch({ userAgent: "test", resolver, allowedPorts: [port, 80, 443] });
  const url = (p: string) => `http://local.test:${port}${p}`;

  it("fetches an allowed feed", async () => {
    const r = await mk()(url("/feed"), { accept: ["application/rss+xml"] });
    expect(r.body).toBe("<rss/>");
  });
  it("production policy refuses localhost and 127.0.0.1 literals", async () => {
    await expect(prod()(`http://localhost:${port}/feed`)).rejects.toMatchObject({ code: "blocked" });
    await expect(prod()(`http://127.0.0.1:${port}/feed`)).rejects.toMatchObject({ code: "blocked" });
    await expect(prod()(`http://[::1]:${port}/feed`)).rejects.toMatchObject({ code: "blocked" });
    await expect(prod()(`http://[::ffff:127.0.0.1]:${port}/feed`)).rejects.toMatchObject({ code: "blocked" });
    await expect(prod()(`http://0x7f000001:${port}/feed`)).rejects.toMatchObject({ code: "blocked" });
  });
  it("re-checks every redirect hop: metadata IP literal", async () => {
    await expect(mk()(url("/redirect-metadata"))).rejects.toMatchObject({ code: "blocked" });
  });
  it("re-checks every redirect hop: name resolving to a private IP", async () => {
    await expect(mk()(url("/redirect-internal-name"))).rejects.toMatchObject({ code: "blocked" });
  });
  it("refuses redirects to non-http schemes", async () => {
    await expect(mk()(url("/redirect-file"))).rejects.toMatchObject({ code: "bad_url" });
  });
  it("follows a safe relative redirect and caps redirect loops", async () => {
    expect((await mk()(url("/redirect-ok"))).url).toBe(url("/feed"));
    await expect(mk()(url("/loop"))).rejects.toMatchObject({ code: "too_many_redirects" });
  });
  it("enforces content-type allowlist", async () => {
    await expect(mk()(url("/html"), { accept: ["application/rss+xml"] })).rejects.toMatchObject({ code: "bad_content_type" });
  });
  it("enforces the size cap while streaming", async () => {
    await expect(mk()(url("/big"), { maxBytes: 50_000 })).rejects.toMatchObject({ code: "too_large" });
  });
  it("enforces the total timeout", async () => {
    await expect(mk()(url("/slow"), { timeoutMs: 300 })).rejects.toMatchObject({ code: "timeout" });
  });
  it("maps upstream 404 to bad_status", async () => {
    await expect(mk()(url("/nope"))).rejects.toMatchObject({ code: "bad_status", status: 404 });
  });
});
