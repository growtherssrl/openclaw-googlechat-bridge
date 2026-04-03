const functions = require("@google-cloud/functions-framework");
const { GoogleAuth } = require("google-auth-library");

const OPENCLAW_WEBHOOK = process.env.OPENCLAW_WEBHOOK || "https://growthers.tailc23d6c.ts.net/googlechat";
const BOT_USER_ID = process.env.BOT_USER_ID || "users/108973820227811430673";

// Main Pub/Sub handler — receives ALL space events
functions.cloudEvent("eventsApp", async (cloudEvent) => {
  const data = cloudEvent.data;
  if (!data?.message?.data) {
    console.log("No message data, skipping");
    return;
  }

  // Get event type from Pub/Sub message attributes
  const attributes = data.message.attributes || {};
  const eventType = attributes["ce-type"] || cloudEvent.type || "";
  console.log("Event type from attributes:", eventType);

  const rawDecoded = Buffer.from(data.message.data, "base64").toString("utf-8");
  const decoded = JSON.parse(rawDecoded);
  console.log("Payload keys:", Object.keys(decoded));

  // The payload has the message directly: { message: { name, sender, text, space, ... } }
  const message = decoded.message;
  if (!message) {
    console.log("No message in payload, skipping");
    return;
  }

  // Skip messages from the bot itself
  const senderName = message.sender?.name || "";
  if (senderName === BOT_USER_ID) {
    console.log("Message from bot itself, skipping");
    return;
  }

  // Skip messages that already mention the bot (OpenClaw handles those via webhook)
  const annotations = message.annotations || [];
  const botMentioned = annotations.some(
    (a) => a.type === "USER_MENTION" && a.userMention?.user?.name === BOT_USER_ID
  );
  if (botMentioned) {
    console.log("Bot already mentioned, OpenClaw handles via webhook, skipping");
    return;
  }

  // Build the Chat API webhook payload that OpenClaw expects
  const space = message.space || {};
  const payload = {
    type: "MESSAGE",
    eventTime: message.createTime,
    space: space,
    message: message,
    user: message.sender
  };

  console.log("Forwarding to OpenClaw:", message.text?.substring(0, 50));

  const GATEWAY_PASSWORD = process.env.GATEWAY_PASSWORD || "";

  try {
    const response = await fetch(OPENCLAW_WEBHOOK, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${GATEWAY_PASSWORD}`
      },
      body: JSON.stringify(payload)
    });

    const responseText = await response.text();
    console.log("OpenClaw response:", response.status, responseText.substring(0, 200));
  } catch (err) {
    console.error("Failed to forward to OpenClaw:", err.message);
  }
});

// HTTP handler for subscription renewal (called by Cloud Scheduler)
functions.http("renewSubscription", async (req, res) => {
  const auth = new GoogleAuth({
    scopes: ["https://www.googleapis.com/auth/chat.app.spaces.readonly"]
  });
  const client = await auth.getClient();

  const projectId = process.env.GCP_PROJECT || "growthers-ai-open-claw-g-chat";
  const topicName = `projects/${projectId}/topics/openclaw-chat-events`;

  try {
    const listRes = await client.request({
      url: "https://workspaceevents.googleapis.com/v1/subscriptions",
      params: { filter: `notification_endpoint.pubsub_topic="${topicName}"` }
    });

    const subscriptions = listRes.data.subscriptions || [];
    console.log(`Found ${subscriptions.length} subscriptions to renew`);

    for (const sub of subscriptions) {
      const newExpiry = new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString();
      await client.request({
        url: `https://workspaceevents.googleapis.com/v1/${sub.name}`,
        method: "PATCH",
        params: { updateMask: "expireTime" },
        data: { expireTime: newExpiry }
      });
      console.log(`Renewed ${sub.name} until ${newExpiry}`);
    }

    res.json({ renewed: subscriptions.length });
  } catch (err) {
    console.error("Renewal failed:", err.message);
    res.status(500).json({ error: err.message });
  }
});
