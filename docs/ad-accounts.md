# Connecting ad accounts

The optional Node service at `/tools/accounts/` imports campaign reports on demand. Visitors authorize their own accounts through the provider. The application can list accounts and read reports. It has no operation for buying ads, changing budgets or editing campaigns. The optimizer produces recommendations for human review.

A static copy of `dist/` supports the example and CSV workflow. Live connections require the Node service to serve **both** the account page and `/api/ads/*` on the same origin.

## Prepare a deployment

Use Node.js 22.12 or newer and the repository root containing `package-lock.json`. Include development dependencies during the build. Start with no provider credentials so you can verify the routing first.

```sh
npm ci --include=dev
node --test test/providers.test.js
npm run build
npm start
```

In another terminal, run the following checks.

```sh
curl -i http://127.0.0.1:3000/api/ads/status
curl -fsS http://127.0.0.1:3000/tools/accounts/ | grep -o 'name="gfh-accounts"'
```

A fresh unconfigured service returns HTTP 200, `Cache-Control: no-store` and `{"enabled":[],"connected":{}}`. The HTML check should print the marker added by `server/index.mjs`. Vite dev and preview servers do not provide the account API. The provider tests use in-memory fixtures and require no credentials.

### Hostinger Node hosting

1. Confirm that the selected plan supports a [Node.js web app](https://www.hostinger.com/nodejs-hosting) with a custom server entry point. In hPanel, create a Node.js app from the repository or upload the project source without local secrets or `node_modules`. Use staging first if the subdomain already serves a site.
2. Choose a supported Node version and the repository root. Install dependencies as above, set the build command to `npm run build` and start command to `npm start` or entry file to `server/index.mjs`. Keep `dist/` alongside `server/` at runtime. Publishing only the generated assets bypasses OAuth.
3. Set environment variables in the app's server settings. Use the port assigned by the host. Set `HOST=0.0.0.0` when the managed proxy must reach the app on a container interface. Keep the Node port private behind HTTPS.
4. Attach `ads.globalfacthub.com` to the Node app. Use the DNS target shown for that app and verify the TLS certificate before enabling sign-in. Leave the main domain and mail records intact. If your hosting plan supports static files only, keep CSV mode or use a Node-capable host.
5. Route the account page and API through one Node process. Preserve callback paths, query strings, cookies, the browser's `Origin` and the `X-GFH-Report` request header. Bypass CDN caching for `/tools/accounts/` and `/api/ads/*`. Repeat the checks above using the public HTTPS origin.

The service keeps sessions in process memory. A restart or a request reaching a different worker can interrupt authorization and invalidate connections. Restart after changing environment settings or replacing the build.

## Configure the server

Set variables in the runtime environment. The start command does not load a local dotenv file automatically. Keep secrets out of Git, browser code, `VITE_*` variables, uploaded reports and build logs. Configure only providers you intend to offer. Each requires all credentials in its row.

| Setting | Value |
| --- | --- |
| `ADS_ORIGIN` | Required with any provider. Use `https://ads.globalfacthub.com` with no path, query or fragment. Local HTTP is allowed only on loopback, for example `http://127.0.0.1:3000`, subject to provider redirect rules. |
| `HOST`, `PORT` | Default to `127.0.0.1` and `3000`. These control the listener. Redirects use the public origin. |
| Google Ads | `GOOGLE_ADS_CLIENT_ID`, `GOOGLE_ADS_CLIENT_SECRET`, `GOOGLE_ADS_DEVELOPER_TOKEN`. Optional `GOOGLE_ADS_VERSION` defaults to `v26`. |
| Meta Ads | `META_ADS_APP_ID`, `META_ADS_APP_SECRET`. Optional `META_ADS_VERSION` defaults to `v27.0`. |
| TikTok Ads | `TIKTOK_ADS_APP_ID`, `TIKTOK_ADS_APP_SECRET`. The adapter uses Business API `v1.3`. |

Check API versions and app access against current provider documentation before launch and after upgrades. The server validates version syntax. A provider appearing in `enabled` confirms configuration presence only. It does not verify credentials, version availability or app approval.

Register the exact callback for each app. Substitute the staging origin when testing with a separate staging app. Omit any trailing slash after the provider name.

| Provider | Production redirect URI |
| --- | --- |
| Google | `https://ads.globalfacthub.com/api/ads/callback/google` |
| Meta | `https://ads.globalfacthub.com/api/ads/callback/meta` |
| TikTok | `https://ads.globalfacthub.com/api/ads/callback/tiktok` |

## Provider setup and reported results

### Google Ads

Enable the Google Ads API in your Google Cloud project. Configure an OAuth consent screen and a **Web application** client with the Google redirect URI. Obtain a developer token through a Google Ads manager account. Confirm its access level permits your intended accounts. Add test users or complete verification as required for your audience.

The OAuth request uses online access, PKCE and `https://www.googleapis.com/auth/adwords`. **That scope can permit writes.** Give the connecting user read-only account access where possible. This application only issues listing and reporting queries.

The initial list contains directly accessible customer IDs. For a manager, select the ID and choose **Browse this manager’s clients**. Select an enabled non-manager client to import. The server supplies the selected manager as `login-customer-id`.

Spend equals `cost_micros / 1,000,000` in account currency. Reports include impressions, clicks, `conversions` and `conversions_value`. Conversions can be fractional. Assigned lead values can appear alongside sales. Keep Google value separate from revenue until you verify the conversion actions and their values. Only then enable the ROAS checkbox.

[OAuth overview](https://developers.google.com/google-ads/api/docs/oauth/overview) · [Developer tokens](https://developers.google.com/google-ads/api/docs/get-started/dev-token) · [Listing accounts](https://developers.google.com/google-ads/api/docs/account-management/listing-accounts)

### Meta Ads

Configure a Meta app with Facebook Login, the Meta redirect URI and Marketing API access. Request `ads_read` and confirm the user has reporting access to the intended ad accounts. Check App Review, business verification, Advanced Access and app mode requirements before inviting people outside your app's test roles.

The service lists `/me/adaccounts` and requests campaign-level Insights. Clicks are `inline_link_clicks`. The purchase count uses `omni_purchase` when present and otherwise `purchase`. Revenue uses only the matching type in `action_values`. The two purchase categories are never summed. Missing purchases or values stay blank.

[Facebook Login](https://developers.facebook.com/docs/facebook-login/) · [Marketing API Insights](https://developers.facebook.com/docs/marketing-api/insights/)

### TikTok Ads

Create a TikTok for Business developer app, register the TikTok redirect URI and obtain permission for advertiser information and reporting. Confirm the approved permissions in the portal. The authorization URL relies on the app's granted permissions. During consent, select the advertisers you intend to report on.

The server exchanges `auth_code` for an access token and advertiser IDs. It requests advertiser details in batches of 50. The integrated `BASIC` report uses `AUCTION_CAMPAIGN` and returns spend, impressions, clicks and the provider's `conversion` metric. Check the campaign objective before interpreting conversions as purchases. Revenue remains unavailable.

[TikTok API for Business portal](https://business-api.tiktok.com/portal/) · [API documentation](https://business-api.tiktok.com/portal/docs?id=1740302848100353)

## Verify a connection

1. Open `/tools/accounts/` in a clean browser session. Confirm only configured providers show **Ready to connect**. Use a permitted test account and finish one authorization at a time in the same browser. Starting another authorization replaces the pending state.
2. After returning, confirm the connection expiry. Connect any other providers before importing data because authorization navigates away from the page and clears unsaved reports.
3. Select **List ad accounts**, choose an account and import one completed reporting day. Compare campaign IDs, date, currency, spend, impressions and the relevant outcome columns with the provider's own report. Check attribution settings and time zones. Two networks can claim the same order.
4. Test **Export report**, **Clear results** and **Disconnect**. Confirm the provider disappears from `connected` at `/api/ads/status`. Remove the test download and revoke the test grant in the provider console if no longer needed.

### Limits and recovery

| Symptom or limit | Operator action |
| --- | --- |
| Setup required or missing marker | Check the running process, credential names, API route and CDN rules. Confirm the Node server handles the HTML request. |
| Invalid or failed sign-in | Check the exact redirect, app mode, authorized users, single worker and cookie handling. Start a fresh connection within the 10-minute authorization window. |
| 401 or 403 | Reconnect expired sessions. For denied access, check the public origin, provider permissions, manager selection and app approval. |
| 409, 429 or 503 | Allow one listing or report request at a time per connection, up to 30 per minute. The service accepts up to 500 concurrent sessions. Providers can impose lower quotas. |
| Empty or oversized report | Use 1–31 inclusive calendar days through today in UTC. Presets end yesterday UTC. Each provider applies its account time zone. Shorten the date range or select a smaller account. |
| Incomplete response or timeout | Each upstream response is limited to 6 MiB and 18 seconds. The browser waits up to 90 seconds per request. Check provider availability and version support. Failed page validation discards the import. |

Account listings and campaign reports are capped at 2,000 rows. TikTok connections support up to 500 advertiser IDs. Combined reports also allow 2,000 campaigns and require the same dates and currency. Reimporting a provider and account replaces that selection. No currency conversion occurs. For individual campaign optimization, select at most 32 campaigns or group a multi-channel report by platform.

## Privacy and operating safeguards

- **Before launch**, publish an accurate privacy notice and your support and data deletion procedures. Review each provider's user data requirements, including the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy) and [Meta Platform Terms](https://developers.facebook.com/terms/). Limit access at the hosting layer if the service is intended for an internal team. The application has no separate operator-managed user allowlist. Apply abuse controls at the edge.
- **During sign-in**, the browser receives an opaque, HTTP-only, SameSite=Lax session cookie. HTTPS uses the Secure `__Host-gfh_ads` cookie. The server checks OAuth state and rotates the session ID on success. The server holds access tokens and the authorized account list in process memory. It returns account details to the browser for selection and keeps tokens server-side. Connections expire after at most 45 minutes or earlier according to provider expiry. There is no automatic refresh. Expired entries are removed on requests and by a periodic cleanup.
- **During reporting**, the server processes account IDs, names, currencies, time zones and campaign metrics. Reports are held in the current page without a server database. Disable request body capture, session recording and sensitive logging at the proxy, hosting and observability layers. Redact cookies, authorization headers, callback query strings, codes, state, tokens and account data. Avoid untrusted scripts on this origin.
- **When transferring reports**, the page writes a CSV payload to this tab's `sessionStorage` under `gfh-report-in-transit`. The receiving audit or optimization tool removes the entry on read and accepts it for up to two minutes. An interrupted transfer can leave an expired entry in storage until consumed or cleared. Downloaded CSVs include account and campaign identifiers. Protect and delete them separately.
- **When finished**, clear report results and disconnect each provider. Disconnect removes the local connection. To revoke app permissions at the provider, use its account settings. Close the tab or clear its session storage on shared devices. For a suspected secret leak, rotate affected credentials, invalidate provider grants as appropriate and restart the service to clear sessions.
