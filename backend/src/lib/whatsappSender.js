export function isWhatsAppConfigured() {
  return Boolean(
    (process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) ||
      (process.env.GREEN_API_INSTANCE && process.env.GREEN_API_TOKEN)
  );
}

export function whatsappProvider() {
  if (process.env.GREEN_API_INSTANCE && process.env.GREEN_API_TOKEN) return "GREEN_API";
  if (process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID) return "CLOUD_API";
  return null;
}

async function sendViaGreenApi(to, body) {
  const instance = process.env.GREEN_API_INSTANCE;
  const token = process.env.GREEN_API_TOKEN;
  const res = await fetch(`https://api.green-api.com/waInstance${instance}/sendMessage/${token}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chatId: `${to}@c.us`, message: body }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error || data.statusCode >= 400) {
    const err = new Error(data.message || data.error || "Green API rejected the WhatsApp send.");
    err.status = 502;
    throw err;
  }
  return { provider: "GREEN_API", remoteId: data.idMessage || data.id };
}

async function sendViaCloudApi(to, body) {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const version = process.env.WHATSAPP_API_VERSION || "v21.0";
  const template = process.env.WHATSAPP_TEMPLATE_NAME;
  const language = process.env.WHATSAPP_TEMPLATE_LANG || "en";

  const payload = template
    ? {
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: template,
          language: { code: language },
          components: [
            {
              type: "body",
              parameters: body
                .split("\n")
                .filter((line) => line.trim())
                .slice(0, 3)
                .map((text) => ({ type: "text", text: text.slice(0, 1024) })),
            },
          ],
        },
      }
    : {
        messaging_product: "whatsapp",
        to,
        type: "text",
        text: { body, preview_url: false },
      };

  const res = await fetch(`https://graph.facebook.com/${version}/${phoneId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) {
    const err = new Error(data.error?.message || "WhatsApp Cloud API rejected the send.");
    err.status = 502;
    throw err;
  }
  return { provider: "CLOUD_API", remoteId: data.messages?.[0]?.id };
}

export async function sendWhatsAppText(to, body) {
  if (!isWhatsAppConfigured()) {
    const err = new Error(
      "WhatsApp sending is not connected. Add GREEN_API_INSTANCE and GREEN_API_TOKEN, or WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID, then restart the API."
    );
    err.status = 503;
    throw err;
  }
  if (process.env.GREEN_API_INSTANCE && process.env.GREEN_API_TOKEN) {
    return sendViaGreenApi(to, body);
  }
  return sendViaCloudApi(to, body);
}
