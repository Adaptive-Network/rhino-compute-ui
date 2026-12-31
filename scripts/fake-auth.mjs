// A stand-in for Neon Auth, to try accounts on this machine: it prints the code instead of sending an email, and forgets
// everything when it stops. Run it with `pnpm fake-auth`. It only knows the four requests that the app makes.
import { createHash, randomBytes, randomInt } from "node:crypto";
import { createServer } from "node:http";

const COOKIE = "__Secure-neon-auth.session_token";
const codes = new Map();
const sessions = new Map();
// The same address is the same user after a restart too, like in the real one.
const idOf = (email) => createHash("sha256").update(email).digest("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12}).*/, "$1-$2-$3-$4-$5");

createServer(async (request, response) => {
  const send = (status, body, headers = {}) => response.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(body));
  let text = "";
  for await (const chunk of request) text += chunk;
  const { email: given = "", otp } = text ? JSON.parse(text) : {};
  const email = given.toLowerCase();
  const token = request.headers.cookie?.split("; ").find((cookie) => cookie.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);

  switch (request.url.replace(/^.*\/auth\//, "")) {
    case "email-otp/send-verification-otp": {
      const code = String(randomInt(1e6)).padStart(6, "0");
      codes.set(email, code);
      console.log(`Code for ${email}: ${code}`);
      return send(200, { success: true });
    }
    case "sign-in/email-otp": {
      if (!otp || codes.get(email) !== otp) return send(400, { code: "INVALID_OTP", message: "Invalid OTP" });
      codes.delete(email);
      const [id, now, key] = [idOf(email), new Date().toISOString(), randomBytes(24).toString("hex")];
      const user = { id, email, name: "", emailVerified: true, createdAt: now, updatedAt: now };
      const session = { id: key.slice(0, 8), userId: id, token: key, createdAt: now, updatedAt: now, expiresAt: new Date(Date.now() + 7 * 86400_000).toISOString() };
      sessions.set(key, { session, user });
      return send(200, { token: key, user }, { "set-cookie": `${COOKIE}=${key}; Path=/; Max-Age=604800; HttpOnly; Secure; SameSite=None` });
    }
    case "get-session":
      return send(200, sessions.get(token) ?? null);
    case "sign-out":
      sessions.delete(token);
      return send(200, { success: true }, { "set-cookie": `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None` });
    default:
      return send(404, { code: "NOT_FOUND", message: "The stand-in doesn't know this request" });
  }
}).listen(6600, "127.0.0.1", () => console.log("Stand-in for Neon Auth on http://localhost:6600/auth"));
