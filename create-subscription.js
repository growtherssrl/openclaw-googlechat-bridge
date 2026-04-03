const { OAuth2Client } = require("google-auth-library");
const http = require("http");
const url = require("url");
const open = require("child_process").exec;
const fs = require("fs");

const CLIENT_JSON = JSON.parse(fs.readFileSync("./oauth-client.json", "utf-8"));
const clientConfig = CLIENT_JSON.installed || CLIENT_JSON.web;
const CLIENT_ID = clientConfig.client_id;
const CLIENT_SECRET = clientConfig.client_secret;
const REDIRECT_URI = "http://localhost:3939/callback";

const SCOPES = [
  "https://www.googleapis.com/auth/chat.spaces.readonly",
  "https://www.googleapis.com/auth/chat.messages.readonly",
  "https://www.googleapis.com/auth/chat.memberships.readonly"
];

const SPACE_ID = process.argv[2] || "AAQAVyqRJtU";
const PROJECT_ID = "growthers-ai-open-claw-g-chat";

async function main() {
  const oAuth2Client = new OAuth2Client(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);

  const authorizeUrl = oAuth2Client.generateAuthUrl({
    access_type: "offline",
    scope: SCOPES
  });

  console.log("Opening browser for login...");
  open(`start "" "${authorizeUrl}"`);

  const code = await new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      const parsed = url.parse(req.url, true);
      if (parsed.pathname === "/callback" && parsed.query.code) {
        res.end("Login successful! You can close this window.");
        server.close();
        resolve(parsed.query.code);
      }
    });
    server.listen(3939, () => {
      console.log("Waiting for login on http://localhost:3000/callback ...");
    });
  });

  const { tokens } = await oAuth2Client.getToken(code);
  oAuth2Client.setCredentials(tokens);
  console.log("Authenticated successfully!");

  // Create subscription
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

  console.log(`Creating subscription for space: ${SPACE_ID}`);

  try {
    const res = await oAuth2Client.request({
      url: "https://workspaceevents.googleapis.com/v1/subscriptions",
      method: "POST",
      data: body
    });
    console.log("Success:", JSON.stringify(res.data, null, 2));
  } catch (err) {
    console.error("Error:", JSON.stringify(err.response?.data || err.message, null, 2));
  }
}

main();
