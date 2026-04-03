# Google Chat Pub/Sub Bridge for OpenClaw

Bridge that enables OpenClaw to receive **all messages** in Google Chat spaces without requiring @mention.

## Problem

Google Chat only sends webhook events to bots when they are @mentioned in groups/spaces. This bridge uses the Google Workspace Events API + Pub/Sub to capture all messages and forward them to OpenClaw's webhook.

## Architecture

```
Message in group → Google Workspace Events API → Pub/Sub topic → Cloud Function → OpenClaw webhook
```

- Messages **with** @mention: handled directly by OpenClaw via webhook (Cloud Function skips them)
- Messages **without** @mention: captured by Pub/Sub, forwarded by Cloud Function to OpenClaw

## Prerequisites

- Google Cloud project with billing enabled
- OpenClaw installed and configured with Google Chat
- Google Chat app configured as HTTP endpoint
- `gcloud` CLI installed and authenticated

## Setup

### 1. Enable APIs

```bash
gcloud services enable \
  pubsub.googleapis.com \
  workspaceevents.googleapis.com \
  cloudfunctions.googleapis.com \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  --project=YOUR_PROJECT_ID
```

### 2. Create Pub/Sub topic

```bash
gcloud pubsub topics create openclaw-chat-events --project=YOUR_PROJECT_ID

gcloud pubsub topics add-iam-policy-binding openclaw-chat-events \
  --project=YOUR_PROJECT_ID \
  --member="serviceAccount:chat-api-push@system.gserviceaccount.com" \
  --role="roles/pubsub.publisher"
```

### 3. Deploy Cloud Function

```bash
gcloud functions deploy gchat-pubsub-bridge \
  --gen2 \
  --region=europe-west1 \
  --runtime=nodejs20 \
  --source=. \
  --entry-point=eventsApp \
  --trigger-topic=openclaw-chat-events \
  --service-account=YOUR_SERVICE_ACCOUNT \
  --set-env-vars="OPENCLAW_WEBHOOK=https://your-gateway/googlechat,BOT_USER_ID=users/YOUR_BOT_ID,GATEWAY_PASSWORD=your-secret" \
  --project=YOUR_PROJECT_ID \
  --memory=256MB \
  --allow-unauthenticated
```

### 4. Create OAuth client

1. Google Cloud Console → Credentials → Create OAuth Client ID
2. Type: Web Application
3. Redirect URI: `http://localhost:3939/callback`
4. Download JSON → save as `oauth-client.json`

### 5. Create Workspace Events subscription

```bash
node create-subscription.js YOUR_SPACE_ID
```

This opens the browser for OAuth login, then creates the subscription.

### 6. Setup auto-renewal

The subscription expires every ~4 hours. Run the refresh script periodically:

```bash
node refresh-subscription.js
```

Use cron, Windows Task Scheduler, or similar to run every 3 hours.

## OpenClaw Configuration

OpenClaw must accept requests from the bridge. Add a bypass in the webhook handler that checks for a shared secret in the Authorization header. Set the `OPENCLAW_GCHAT_BRIDGE_SECRET` environment variable in your OpenClaw gateway startup script to match the `GATEWAY_PASSWORD` in the Cloud Function.

## Cost

All within Google Cloud free tier:
- Pub/Sub: 10GB/month free
- Cloud Functions: 2M invocations/month free
- Cloud Scheduler: 3 jobs free

## Adding more spaces

```bash
node create-subscription.js NEW_SPACE_ID
```

The same Cloud Function handles all spaces automatically.

## Author

[Growthers Srl](https://growthers.io)

## License

GPL-3.0
