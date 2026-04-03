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

const TOKEN_FILE = "./oauth-tokens.json";

async function getAuthClient() {
  const oAuth2Client = new OAuth2Client(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);

  // Try to use saved tokens
  if (fs.existsSync(TOKEN_FILE)) {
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

  // Interactive login
  const authorizeUrl = oAuth2Client.generateAuthUrl({
    access_type: "offline",
    scope: SCOPES,
    prompt: "consent"
  });

  console.log("Opening browser for login...");
  open(`start "" "${authorizeUrl}"`);

  const code = await new Promise((resolve) => {
    const server = http.createServer(async (req, res) => {
      const parsed = url.parse(req.url, true);
      if (parsed.pathname === "/callback" && parsed.query.code) {
        res.end("Login successful! You can close this window.");
        server.close();
        resolve(parsed.query.code);
      }
    });
    server.listen(3939, () => {
      console.log("Waiting for login on http://localhost:3939/callback ...");
    });
  });

  const { tokens } = await oAuth2Client.getToken(code);
  oAuth2Client.setCredentials(tokens);
  fs.writeFileSync(TOKEN_FILE, JSON.stringify(tokens, null, 2));
  console.log("Tokens saved to", TOKEN_FILE);
  return oAuth2Client;
}

async function main() {
  const client = await getAuthClient();

  // List subscriptions
  try {
    const subName = "subscriptions/chat-spaces-czpBQVFBVnlxUkp0VToxMDk4MTg1MDQ0NjE2MjE2MjMyNTA6MTA4OTczODIwMjI3ODExNDMwNjcz";
    const listRes = await client.request({
      url: `https://workspaceevents.googleapis.com/v1/${subName}`
    });
    const subscriptions = [listRes.data];

    //const subscriptions = listRes.data.subscriptions || [];
    console.log(`Found ${subscriptions.length} subscriptions`);

    for (const sub of subscriptions) {
      console.log(`Subscription: ${sub.name}, expires: ${sub.expireTime}`);

      // Renew: extend by 7 days
      // Try incremental: current expiry + 4 hours
      const currentExpiry = new Date(sub.expireTime).getTime();
      const newExpiry = new Date(currentExpiry + 4 * 60 * 60 * 1000).toISOString();
      const patchRes = await client.request({
        url: `https://workspaceevents.googleapis.com/v1/${sub.name}`,
        method: "PATCH",
        params: { updateMask: "expireTime" },
        data: { expireTime: newExpiry }
      });
      console.log(`Renewed until ${newExpiry}`);
    }
  } catch (err) {
    console.error("Error:", JSON.stringify(err.response?.data || err.message, null, 2));
  }
}

main();
