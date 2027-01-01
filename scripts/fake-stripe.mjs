// A stand-in for Stripe, to try top-ups on this machine without an account: its page has one button that pays. It forgets
// everything when it stops. Run it with `pnpm fake-stripe`, and give the app STRIPE_SECRET_KEY=sk_test_local and
// STRIPE_WEBHOOK_SECRET=whsec_local. It only knows the requests that the app makes.
import { createHmac, randomBytes } from "node:crypto";
import { createServer } from "node:http";

const APP = process.env.APP_URL ?? "http://localhost:3000";
const sessions = new Map();
const newId = (kind) => `${kind}_test_${randomBytes(12).toString("hex")}`;
const publicOf = ({ success_url: _, ...session }) => session;

async function send(type, object) {
  const body = JSON.stringify({ id: newId("evt"), object: "event", type, livemode: false, data: { object } });
  const time = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", "whsec_local").update(`${time}.${body}`).digest("hex");
  const { status } = await fetch(`${APP}/api/stripe/webhook`, { method: "POST", body, headers: { "stripe-signature": `t=${time},v1=${signature}` } });
  console.log(`${type}: the app answered ${status}`);
}

createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost:6700");
  const json = (status, body) => response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  let text = "";
  for await (const chunk of request) text += chunk;
  const [, id] = /^\/(?:v1\/checkout\/sessions|pay)\/(\w+)$/.exec(url.pathname) ?? [];
  const session = sessions.get(id);

  if (request.method === "POST" && url.pathname === "/v1/checkout/sessions") {
    const form = new URLSearchParams(text);
    const amount = Number(form.get("line_items[0][price_data][unit_amount]"));
    const made = { id: newId("cs"), object: "checkout.session", status: "open", payment_status: "unpaid", payment_intent: null, amount_total: amount, success_url: form.get("success_url") };
    sessions.set(made.id, made);
    return json(200, { ...publicOf(made), url: `http://localhost:6700/pay/${made.id}` });
  }
  if (!session) return json(404, { error: { type: "invalid_request_error", message: "The stand-in doesn't know this" } });
  if (url.pathname.startsWith("/v1/")) return json(200, publicOf(session));
  if (request.method === "GET") {
    const page = `<title>Stand-in for Stripe</title><body style="font:16px system-ui;margin:4rem auto;max-width:24rem"><h1>Stand-in for Stripe</h1><p>No real money.</p><form method="post"><button>Pay $${session.amount_total / 100}</button></form>`;
    return response.writeHead(200, { "content-type": "text/html" }).end(page);
  }
  Object.assign(session, { status: "complete", payment_status: "paid", payment_intent: { id: newId("pi"), latest_charge: { amount_refunded: 0 } } });
  await send("checkout.session.completed", publicOf(session)).catch((error) => console.log(`The app didn't answer: ${error.message}`));
  response.writeHead(303, { location: session.success_url.replace("{CHECKOUT_SESSION_ID}", session.id) }).end();
}).listen(6700, "127.0.0.1", () => console.log("Stand-in for Stripe on http://localhost:6700"));
