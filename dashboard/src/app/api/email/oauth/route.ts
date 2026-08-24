import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

const configFilePath = path.join(process.cwd(), '..', 'email_config.json');

function loadConfig() {
  if (fs.existsSync(configFilePath)) {
    try {
      return JSON.parse(fs.readFileSync(configFilePath, 'utf8'));
    } catch (e) {
      console.error("Error reading config file", e);
    }
  }
  return {};
}

function saveConfig(config: any) {
  try {
    fs.writeFileSync(configFilePath, JSON.stringify(config, null, 2), 'utf8');
    return true;
  } catch (e) {
    console.error("Error writing config file", e);
    return false;
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get('code');
  const error = searchParams.get('error');

  const config = loadConfig();
  const oauth = config.oauth2 || {};
  
  const clientId = oauth.clientId || process.env.GOOGLE_CLIENT_ID;
  const clientSecret = oauth.clientSecret || process.env.GOOGLE_CLIENT_SECRET;
  
  // Use protocol-aware origin to determine redirect URI
  const origin = new URL(request.url).origin;
  const redirectUri = `${origin}/api/email/oauth`;

  if (error) {
    console.error("OAuth error returned from Google:", error);
    return NextResponse.redirect(`${origin}/profile?oauth_error=${encodeURIComponent(error)}`);
  }

  // Part 2: OAuth Callback Handling (Exchange code for tokens)
  if (code) {
    if (!clientId || !clientSecret) {
      return NextResponse.json({ error: "Client ID or Client Secret missing in configuration." }, { status: 400 });
    }

    try {
      const response = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: clientId,
          client_secret: clientSecret,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error_description || data.error || "Token exchange failed");
      }

      // Update config with tokens
      config.authMode = "oauth2";
      config.oauth2 = {
        ...oauth,
        accessToken: data.access_token,
        refreshToken: data.refresh_token || oauth.refreshToken, // refresh_token might not be returned on re-auth
        expiryDate: Date.now() + data.expires_in * 1000,
      };
      
      saveConfig(config);
      
      return NextResponse.redirect(`${origin}/profile?oauth_success=true`);
    } catch (err: any) {
      console.error("Error exchanging OAuth code:", err);
      return NextResponse.redirect(`${origin}/profile?oauth_error=${encodeURIComponent(err.message || "Failed to exchange authorization code")}`);
    }
  }

  // Part 1: OAuth Authentication Trigger (Redirect to Google)
  if (!clientId) {
    return NextResponse.json({ error: "Google Client ID is not configured. Save it in settings first." }, { status: 400 });
  }

  const scopes = [
    "https://www.googleapis.com/auth/gmail.readonly",
    "https://www.googleapis.com/auth/gmail.modify"
  ];

  const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?` + new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: scopes.join(" "),
    access_type: "offline",
    prompt: "consent", // Force consent screen to ensure refresh token is returned
  }).toString();

  return NextResponse.redirect(authUrl);
}

// POST endpoint to configure credentials
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { clientId, clientSecret, authMode, telegramBotToken, telegramChatId } = body;
    
    const config = loadConfig();
    
    if (authMode !== undefined) {
      config.authMode = authMode;
    }
    
    if (clientId !== undefined || clientSecret !== undefined) {
      config.oauth2 = {
        ...(config.oauth2 || {}),
        ...(clientId !== undefined ? { clientId } : {}),
        ...(clientSecret !== undefined ? { clientSecret } : {}),
      };
    }
    
    if (telegramBotToken !== undefined || telegramChatId !== undefined) {
      config.telegram = {
        ...(config.telegram || {}),
        ...(telegramBotToken !== undefined ? { botToken: telegramBotToken } : {}),
        ...(telegramChatId !== undefined ? { chatId: telegramChatId } : {}),
      };
    }
    
    saveConfig(config);
    
    return NextResponse.json({ success: true, config });
  } catch (err: any) {
    console.error("Error updating config:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
