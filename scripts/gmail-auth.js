#!/usr/bin/env node
/**
 * One-time Gmail OAuth helper — obtains GMAIL_REFRESH_TOKEN.
 *
 * Prerequisites (Google Cloud Console, once):
 *   1. Create a project → enable the Gmail API
 *   2. OAuth consent screen: External, add yourself as test user
 *   3. Credentials → OAuth client ID → type "Web application",
 *      authorized redirect URI: http://localhost:8765/callback
 *   4. Put GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET in .env
 *
 * Then:  node scripts/gmail-auth.js
 * Opens a consent URL, catches the redirect on localhost:8765, prints
 * the refresh token to paste into .env / GitHub secrets. Never stores
 * anything itself.
 */
import { createServer } from 'node:http';
import { loadEnv } from '../src/config.js';

const PORT = 8765;
const REDIRECT_URI = `http://localhost:${PORT}/callback`;
const SCOPES = [
  'https://www.googleapis.com/auth/gmail.settings.basic', // vacation responder
  'https://www.googleapis.com/auth/gmail.send',           // message queue emails
  'https://www.googleapis.com/auth/gmail.readonly',       // Sunday digest
].join(' ');

loadEnv();
const clientId = process.env.GMAIL_CLIENT_ID;
const clientSecret = process.env.GMAIL_CLIENT_SECRET;

if (!clientId || !clientSecret) {
  console.error('Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET in .env first (see header comment).');
  process.exit(1);
}

const authUrl =
  'https://accounts.google.com/o/oauth2/v2/auth?' +
  new URLSearchParams({
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    response_type: 'code',
    scope: SCOPES,
    access_type: 'offline', // ← yields a refresh token
    prompt: 'consent',      // ← force refresh token even if previously granted
  });

const server = createServer(async (req, res) => {
  const url = new URL(req.url, REDIRECT_URI);
  if (url.pathname !== '/callback') {
    res.writeHead(404).end();
    return;
  }
  const code = url.searchParams.get('code');
  if (!code) {
    res.writeHead(400).end(`Error: ${url.searchParams.get('error') || 'no code'}`);
    return;
  }

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        grant_type: 'authorization_code',
        redirect_uri: REDIRECT_URI,
      }).toString(),
    });
    const data = await tokenRes.json();
    if (!tokenRes.ok) throw new Error(data.error_description || data.error);

    if (!data.refresh_token) {
      throw new Error('No refresh_token in response — revoke prior access at myaccount.google.com/permissions and retry.');
    }

    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('Done — refresh token printed in your terminal. You can close this tab.');
    console.log('\n✅ Success. Add to .env and GitHub Actions secrets:\n');
    console.log(`GMAIL_REFRESH_TOKEN=${data.refresh_token}\n`);
  } catch (err) {
    res.writeHead(500).end(`Token exchange failed: ${err.message}`);
    console.error(`\n✗ ${err.message}`);
  } finally {
    server.close();
  }
});

server.listen(PORT, () => {
  console.log('Open this URL in your browser and approve access:\n');
  console.log(`  ${authUrl}\n`);
  console.log(`Waiting for the redirect on ${REDIRECT_URI} …`);
});
