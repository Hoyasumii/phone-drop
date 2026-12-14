import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import Busboy from "busboy";
import qrcode from "qrcode-terminal";
import { renderPage } from "./ui.js";

const PORT = Number(process.env.PORT ?? 8080);
const SHARE_DIR = process.env.SHARE_DIR ?? path.join(os.homedir(), "PhoneDrop");
const COOKIE_NAME = "pd_token";
const TOKEN_FILE = path.join(os.homedir(), ".phone-drop-token");

// The token is kept between restarts so a link/QR code already open on the phone keeps working.
// Delete ~/.phone-drop-token to rotate it.
function loadToken(): string {
  try {
    const existing = fs.readFileSync(TOKEN_FILE, "utf8").trim();
    if (existing.length >= 8) return existing;
  } catch {
    // no token yet
  }
  const fresh = crypto.randomBytes(9).toString("base64url");
  try {
    fs.writeFileSync(TOKEN_FILE, fresh + "\n", { mode: 0o600 });
  } catch {
    // keep going with an in-memory token
  }
  return fresh;
}

const TOKEN = loadToken();

fs.mkdirSync(SHARE_DIR, { recursive: true });

function getLanIp(): string {
  const nets = os.networkInterfaces();
  const preferred = ["en0", "en1", "wlan0", "eth0"];
  const names = [
    ...preferred.filter((n) => n in nets),
    ...Object.keys(nets).filter((n) => !preferred.includes(n)),
  ];
  for (const name of names) {
    for (const net of nets[name] ?? []) {
      if (net.family === "IPv4" && !net.internal) return net.address;
    }
  }
  return "localhost";
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function readCookie(req: http.IncomingMessage, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return rest.join("=");
  }
  return undefined;
}

function sanitizeName(raw: string): string {
  let name = path.basename(raw.replace(/\\/g, "/"));
  name = name.replace(/[\u0000-\u001f<>:"|?*]/g, "_").trim();
  if (!name || name === "." || name === "..") name = "file";
  if (name.startsWith(".")) name = "file" + name;
  return name;
}

function uniquePath(dir: string, name: string): string {
  const ext = path.extname(name);
  const base = path.basename(name, ext);
  let candidate = path.join(dir, name);
  let n = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${base} (${n})${ext}`);
    n++;
  }
  return candidate;
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function listFiles() {
  const entries = await fsp.readdir(SHARE_DIR, { withFileTypes: true });
  const files = await Promise.all(
    entries
      .filter((e) => e.isFile() && !e.name.startsWith("."))
      .map(async (e) => {
        const st = await fsp.stat(path.join(SHARE_DIR, e.name));
        return { name: e.name, size: st.size, modified: st.mtimeMs };
      }),
  );
  return files.sort((a, b) => b.modified - a.modified);
}

function handleUpload(req: http.IncomingMessage, res: http.ServerResponse): void {
  let bb: Busboy.Busboy;
  try {
    bb = Busboy({ headers: req.headers, defParamCharset: "utf8" });
  } catch {
    sendJson(res, 400, { error: "Invalid upload" });
    return;
  }

  const saved: string[] = [];
  const written: string[] = [];
  const jobs: Promise<void>[] = [];

  bb.on("file", (_field, file, info) => {
    if (!info.filename) {
      file.resume();
      return;
    }
    const target = uniquePath(SHARE_DIR, sanitizeName(info.filename));
    const out = fs.createWriteStream(target, { flags: "wx" });
    written.push(target);
    jobs.push(
      new Promise<void>((resolve, reject) => {
        out.on("close", resolve);
        out.on("error", reject);
        file.on("error", reject);
      }),
    );
    saved.push(path.basename(target));
    file.pipe(out);
  });

  const cleanup = async () => {
    await Promise.all(written.map((p) => fsp.rm(p, { force: true })));
  };

  bb.on("close", () => {
    Promise.all(jobs)
      .then(() => sendJson(res, 200, { saved }))
      .catch(async () => {
        await cleanup();
        sendJson(res, 500, { error: "Failed to save file" });
      });
  });
  bb.on("error", async () => {
    await cleanup();
    if (!res.headersSent) sendJson(res, 400, { error: "Upload error" });
  });
  req.on("aborted", () => {
    void cleanup();
  });

  req.pipe(bb);
}

async function handleDownload(res: http.ServerResponse, rawName: string): Promise<void> {
  let name: string;
  try {
    name = path.basename(decodeURIComponent(rawName));
  } catch {
    res.writeHead(400).end("Bad request");
    return;
  }
  const full = path.join(SHARE_DIR, name);
  try {
    const st = await fsp.stat(full);
    if (!st.isFile()) throw new Error("not a file");
    res.writeHead(200, {
      "Content-Type": "application/octet-stream",
      "Content-Length": st.size,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
    });
    fs.createReadStream(full).pipe(res);
  } catch {
    res.writeHead(404).end("Not found");
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);

  // The token may come in the URL (?t=...) or in the cookie; the URL works even where cookies don't.
  const supplied = url.searchParams.get("t") ?? readCookie(req, COOKIE_NAME);
  if (!supplied || !safeEqual(supplied, TOKEN)) {
    res.writeHead(401, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(
      "Não autorizado.\nAbra o link completo (com ?t=...) ou escaneie o QR code mostrado no terminal do Mac.\nSe reiniciou o servidor, escaneie de novo.",
    );
    return;
  }

  try {
    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Set-Cookie": `${COOKIE_NAME}=${TOKEN}; HttpOnly; SameSite=Lax; Path=/`,
      });
      res.end(renderPage(TOKEN));
    } else if (req.method === "GET" && url.pathname === "/api/files") {
      sendJson(res, 200, await listFiles());
    } else if (req.method === "GET" && url.pathname.startsWith("/files/")) {
      await handleDownload(res, url.pathname.slice("/files/".length));
    } else if (req.method === "POST" && url.pathname === "/api/upload") {
      handleUpload(req, res);
    } else {
      res.writeHead(404).end("Not found");
    }
  } catch {
    if (!res.headersSent) res.writeHead(500);
    res.end("Server error");
  }
});

server.listen(PORT, "0.0.0.0", () => {
  const link = `http://${getLanIp()}:${PORT}/?t=${TOKEN}`;
  console.log("\nPhone Drop is running.\n");
  console.log(`Shared folder: ${SHARE_DIR}`);
  console.log("Scan this QR code with your Android phone (same Wi-Fi as the Mac):\n");
  qrcode.generate(link, { small: true });
  console.log(`\nOr open: ${link}\n`);
});
