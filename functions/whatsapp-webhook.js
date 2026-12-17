const { onRequest } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const crypto = require("node:crypto");

// Configure these with Firebase Secret Manager before deploying.
// Never place either value in browser code, the Android app, or GitHub.
const WHATSAPP_VERIFY_TOKEN = defineSecret("WHATSAPP_VERIFY_TOKEN");
const META_APP_SECRET = defineSecret("META_APP_SECRET");

function constantTimeEqual(left, right) {
  const a = Buffer.from(String(left || ""));
  const b = Buffer.from(String(right || ""));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Meta WhatsApp Cloud API webhook.
 * GET: verifies the callback URL using the configured verify token.
 * POST: validates Meta's X-Hub-Signature-256 before acknowledging events.
 *
 * This endpoint intentionally does not log message bodies or phone numbers.
 * OTP sending/verification will be added only after a production number and
 * an approved AUTHENTICATION template are configured.
 */
exports.whatsappWebhook = onRequest(
  {
    region: "us-central1",
    secrets: [WHATSAPP_VERIFY_TOKEN, META_APP_SECRET],
    maxInstances: 3,
    timeoutSeconds: 30
  },
  async (req, res) => {
    if (req.method === "GET") {
      const mode = req.query["hub.mode"] || req.query.hub_mode;
      const token = req.query["hub.verify_token"] || req.query.hub_verify_token;
      const challenge = req.query["hub.challenge"] || req.query.hub_challenge;

      if (mode === "subscribe" &&
          typeof challenge === "string" &&
          constantTimeEqual(token, WHATSAPP_VERIFY_TOKEN.value())) {
        return res.status(200).type("text/plain").send(challenge);
      }
      return res.sendStatus(403);
    }

    if (req.method === "POST") {
      const signature = req.get("x-hub-signature-256") || "";
      const rawBody = req.rawBody;
      if (!Buffer.isBuffer(rawBody) || !signature.startsWith("sha256=")) {
        return res.sendStatus(401);
      }

      const expected = "sha256=" + crypto
        .createHmac("sha256", META_APP_SECRET.value())
        .update(rawBody)
        .digest("hex");

      if (!constantTimeEqual(signature, expected)) {
        return res.sendStatus(401);
      }

      // Acknowledge only valid Meta-signed notifications. Keep payloads and
      // user phone numbers out of logs until a specific event handler is added.
      const payload = req.body || {};
      if (payload.object !== "whatsapp_business_account") {
        return res.sendStatus(404);
      }

      return res.sendStatus(200);
    }

    res.set("Allow", "GET, POST");
    return res.sendStatus(405);
  }
);
