import { createServer } from "node:http";

/**
 * A stand-in for DBByte, written from their OpenAPI file and docs. It keeps the
 * rules that matter: bearer keys, 409 on duplicates, a file-type list, paging.
 */
const OK_TYPES = /^(image\/(jpeg|png|gif|webp|svg\+xml|avif)|text\/(plain|markdown|csv)|application\/(json|pdf|zip)|video\/|audio\/)/;

export async function dbbyteStub(port = 0, pageSize = 1000) {
  const files = new Map<string, { bytes: Buffer; type: string }>();
  const stats = { requests: 0 };
  const server = createServer(async (req, res) => {
    stats.requests++;
    const url = new URL(req.url!, "http://x");
    const send = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (req.headers.authorization !== "Bearer dbk_test") return send(401, { error: "Invalid API key" });
    const [, , bucket, action, ...rest] = url.pathname.split("/");
    if (bucket !== "portfolio") return send(404, { error: "Bucket not found" });
    const name = rest.map(decodeURIComponent).join("/");
    if (req.method === "POST" && action === "upload") {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const form = await new Response(Buffer.concat(chunks), { headers: { "content-type": req.headers["content-type"]! } }).formData();
      const file = form.get("file") as File;
      const raw = Buffer.concat(chunks).toString("latin1").match(/filename="([^"]+)"/)![1];
      if (!OK_TYPES.test(file.type)) return send(400, { error: `File type not allowed: ${file.type}` });
      if (files.has(raw) && url.searchParams.get("overwrite") !== "true") return send(409, { error: `A file named "${raw}" already exists in this bucket.` });
      files.set(raw, { bytes: Buffer.from(await file.arrayBuffer()), type: file.type });
      return send(200, { success: true, key: `${Date.now()}-${raw}`, name: raw, size: file.size, mimeType: file.type });
    }
    if (req.method === "GET" && action === "list") {
      const all = [...files.keys()].filter((k) => k.startsWith(url.searchParams.get("prefix") ?? ""));
      const from = Number(url.searchParams.get("cursor") ?? 0);
      const to = from + Math.min(pageSize, Number(url.searchParams.get("limit") ?? 100));
      return send(200, { files: all.slice(from, to).map((n) => ({ key: `1-${n}`, name: n })), nextCursor: to < all.length ? String(to) : null, hasMore: to < all.length });
    }
    const f = files.get(name);
    if (!f) return send(404, { error: "File not found" });
    if (req.method === "GET" && action === "download") {
      res.writeHead(200, { "content-type": f.type });
      return res.end(f.bytes);
    }
    if (req.method === "DELETE" && action === "delete") {
      files.delete(name);
      return send(200, { success: true });
    }
    send(404, { error: "Not found" });
  });
  await new Promise<void>((r) => server.listen(port, "127.0.0.1", r));
  const at = server.address() as { port: number };
  return { url: `http://127.0.0.1:${at.port}`, files, stats, close: () => server.close() };
}

// `node --experimental-strip-types tests/dbbyte-stub.ts 4900` runs it on its own.
if (process.argv[1]?.endsWith("dbbyte-stub.ts")) console.log("DBByte stand-in at", (await dbbyteStub(Number(process.argv[2] ?? 4900))).url);
