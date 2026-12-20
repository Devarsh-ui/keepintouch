import { env } from "../config.js";
import { EmailLog } from "../models.js";
import { fail } from "../security.js";

const escape = (value) =>
  String(value).replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ],
  );
export async function sendEmail(to, subject, message, type) {
  const htmlContent = `<div style="font-family:Arial,sans-serif;background:#f3f1ed;padding:32px"><div style="max-width:520px;margin:auto;background:#fff;padding:30px;border-radius:12px"><h2 style="color:#5845a9">Keep in Touch</h2><h3>${escape(subject)}</h3><p style="white-space:pre-wrap;line-height:1.6">${escape(message)}</p><hr style="border:0;border-top:1px solid #ddd"><small>Stay close, no matter the distance.</small></div></div>`;
  let response;
  try {
    response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": env.BREVO_API_KEY,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sender: { name: env.BREVO_SENDER_NAME, email: env.BREVO_SENDER_EMAIL },
        to: [{ email: to }],
        subject,
        htmlContent,
      }),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    /* Report only the delivery outcome. */
  }
  const data = response?.ok ? await response.json() : {};
  await EmailLog.create({
    type,
    recipient: to,
    status: response?.ok ? "submitted" : "failed",
    providerId: data.messageId,
  });
  if (!response?.ok)
    fail(503, "Email delivery unavailable. Try again shortly.");
}
