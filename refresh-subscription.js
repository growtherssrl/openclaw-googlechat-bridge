const { OAuth2Client } = require("google-auth-library");
const fs = require("fs");

const CLIENT_JSON = JSON.parse(fs.readFileSync(__dirname + "/oauth-client.json", "utf-8"));
const clientConfig = CLIENT_JSON.installed || CLIENT_JSON.web;
const CLIENT_ID = clientConfig.client_id;
const CLIENT_SECRET = clientConfig.client_secret;
const TOKEN_FILE = __dirname + "/oauth-tokens.json";
const PROJECT_ID = "growthers-ai-open-claw-g-chat";
const SPACE_ID = process.argv[2] || "AAQAVyqRJtU";

async function getAuthClient() {
  const oAuth2Client = new OAuth2Client(CLIENT_ID, CLIENT_SECRET, "http://localhost:3939/callback");
  if (!fs.existsSync(TOKEN_FILE)) {
    console.error("No tokens found. Run renew-subscription.js first for interactive login.");
    process.exit(1);
  }
  const tokens = JSON.parse(fs.readFileSync(TOKEN_FILE, "utf-8"));
  oAuth2Client.setCredentials(tokens);
  // Refresh if expired
  if (tokens.expiry_date && tokens.expiry_date < Date.now()) {
    const { credentials } = await oAuth2Client.refreshAccessToken();
    oAuth2Client.setCredentials(credentials);
    fs.writeFileSync(TOKEN_FILE, JSON.stringify(credentials, null, 2));
  }
  return oAuth2Client;
}

async function main() {
  const client = await getAuthClient();
  const subName = "subscriptions/chat-spaces-czpBQVFBVnlxUkp0VToxMDk4MTg1MDQ0NjE2MjE2MjMyNTA6MTA4OTczODIwMjI3ODExNDMwNjcz";

  // Step 1: Delete existing subscription
  try {
    await client.request({
      url: `https://workspaceevents.googleapis.com/v1/${subName}`,
      method: "DELETE"
    });
    console.log("Deleted existing subscription");
  } catch (err) {
    console.log("No existing subscription to delete (or already expired):", err.response?.data?.error?.message || err.message);
  }

  // Wait a bit for deletion to propagate
  await new Promise(r => setTimeout(r, 2000));

  // Step 2: Create new subscription
  const body = {
    targetResource: `//chat.googleapis.com/spaces/${SPACE_ID}`,
    eventTypes: ["google.workspace.chat.message.v1.created"],
    notificationEndpoint: {
      pubsubTopic: `projects/${PROJECT_ID}/topics/openclaw-chat-events`
    },
    payloadOptions: {
      includeResource: true
    }
  };

  try {
    const res = await client.request({
      url: "https://workspaceevents.googleapis.com/v1/subscriptions",
      method: "POST",
      data: body
    });
    const sub = res.data.response || res.data;
    console.log("New subscription created:", sub.name || "pending");
    console.log("Expires:", sub.expireTime || "see operation result");
    console.log("State:", sub.state || "pending");
  } catch (err) {
    console.error("Failed to create subscription:", JSON.stringify(err.response?.data || err.message, null, 2));
  }
}

main();
