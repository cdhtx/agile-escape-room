# Clack: Google Drive setup

Drive support is optional. Without these variables the Drive actions are hidden or report "not configured", and everything else works.

## Steps

1. Create a project in the Google Cloud console.
2. APIs & Services > Library: enable **Google Drive API** and **Google Picker API**.
3. APIs & Services > OAuth consent screen: set app name and support email, add the scope `https://www.googleapis.com/auth/drive.file`. While in "Testing", add your Google account as a test user.
4. Credentials > Create credentials > **OAuth client ID** > type **Web application**. Under Authorized JavaScript origins add `http://localhost:3000` and your production origin. No redirect URI is needed.
5. Credentials > Create credentials > **API key**. Restrict it to the **Picker API** and to HTTP referrers (`http://localhost:3000/*` and your production origin).
6. Project settings: copy the **project number** (not the project ID).
7. Add to `.env.local` and restart `next dev` (the values are inlined at build time):

```
NEXT_PUBLIC_GOOGLE_CLIENT_ID=1234-abc.apps.googleusercontent.com
NEXT_PUBLIC_GOOGLE_API_KEY=AIza...
NEXT_PUBLIC_GOOGLE_APP_ID=123456789012
```

`APP_ID` is required so the Picker grants the app `drive.file` access to the files and folders the user picks.

## Why there is no client secret

The app uses the Google Identity Services token model: the browser obtains a short-lived access token directly, with no authorization-code exchange, so no secret exists. The client ID and API key are public identifiers (the API key is restricted by API and referrer). The `drive.file` scope only grants access to files the app created or the user picked, never the rest of the Drive. The access token is kept in memory only and is never written to localStorage.

## Testing failure modes

- Revoked permission: connect, then remove Clack at https://myaccount.google.com/permissions. The next Drive call returns 401/403 and shows the reconnect or permission message.
- Offline: DevTools > Network > Offline, then save to Drive. Expect the `offline` error; the local draft is unaffected.
- Conflict: save to Drive, edit the file in Drive (or a second tab), then save again. Expect the conflict prompt with the remote modified time.
