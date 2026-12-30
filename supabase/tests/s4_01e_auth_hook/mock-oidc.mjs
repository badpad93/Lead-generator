// Local stand-in for an OpenID Connect provider, shaped like GoTrue's
// "keycloak" provider (authorize / token / userinfo), plus a discard-only
// SMTP sink. Lets the real Supabase Auth server run native social sign-in
// and "Confirm email" against synthetic identities. Test-only; 127.0.0.1.
// POST /__next sets the identity the next sign-in returns.
import http from "node:http";
import net from "node:net";
import crypto from "node:crypto";

const PORT = Number(process.env.MOCK_OIDC_PORT ?? 9998);
const BASE = "/realms/test/protocol/openid-connect";
let next = { sub: "kc-default", email: "default@example.test", email_verified: true, name: "Synthetic Person" };
const issued = new Map();

function json(res, status, body) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (c) => { raw += c; });
    req.on("end", () => resolve(raw));
  });
}

async function setNext(req, res) {
  next = JSON.parse(await readBody(req));
  return json(res, 200, { ok: true });
}

function authorize(_req, res, url) {
  const code = crypto.randomBytes(12).toString("hex");
  issued.set(code, { ...next });
  const back = new URL(url.searchParams.get("redirect_uri"));
  back.searchParams.set("code", code);
  back.searchParams.set("state", url.searchParams.get("state") ?? "");
  res.writeHead(302, { location: back.toString() });
  res.end();
}

async function token(req, res) {
  const who = issued.get(new URLSearchParams(await readBody(req)).get("code"));
  if (!who) return json(res, 400, { error: "invalid_grant" });
  const access = crypto.randomBytes(12).toString("hex");
  issued.set(`at:${access}`, who);
  return json(res, 200, { access_token: access, token_type: "Bearer", expires_in: 300 });
}

function userinfo(req, res) {
  const who = issued.get(`at:${(req.headers.authorization ?? "").replace(/^Bearer /i, "")}`);
  return who ? json(res, 200, who) : json(res, 401, { error: "invalid_token" });
}

const ROUTES = {
  "POST /__next": setNext,
  [`GET ${BASE}/auth`]: authorize,
  [`POST ${BASE}/token`]: token,
  [`GET ${BASE}/userinfo`]: userinfo,
};

http.createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const handler = ROUTES[`${req.method} ${url.pathname}`];
  if (!handler) return json(res, 404, { error: "not found" });
  Promise.resolve(handler(req, res, url)).catch((e) => json(res, 500, { error: String(e) }));
}).listen(PORT, "127.0.0.1", () => console.warn(`[mock-oidc] http://127.0.0.1:${PORT}`));

// Discard-only SMTP sink on 127.0.0.1:2500 so GoTrue can run with
// "Confirm email" on. Nothing leaves the host.
const SMTP_REPLIES = { EHLO: "250 local-sink", HELO: "250 local-sink", DATA: "354 end with .", QUIT: "221 bye" };

function smtpLine(socket, state, line) {
  if (state.inData) {
    if (line === ".") { state.inData = false; socket.write("250 OK\r\n"); }
    return;
  }
  if (!line) return;
  const cmd = line.slice(0, 4).toUpperCase();
  socket.write(`${SMTP_REPLIES[cmd] ?? "250 OK"}\r\n`);
  if (cmd === "DATA") state.inData = true;
  if (cmd === "QUIT") socket.end();
}

net.createServer((socket) => {
  const state = { inData: false };
  socket.write("220 local-sink ESMTP\r\n");
  socket.on("data", (chunk) => chunk.toString().split("\r\n").forEach((line) => smtpLine(socket, state, line)));
}).listen(Number(process.env.MOCK_SMTP_PORT ?? 2500), "127.0.0.1");
