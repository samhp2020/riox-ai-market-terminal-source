# RioX AI Market Terminal V3.5.34 — Windows Setup

## What this download contains

This is the RioX AI Market Terminal source distribution for Windows. It includes the
frontend, backend, launch/stop scripts, and the V3.5.34 changelog.

**Default broker:** Zerodha Kite. Upstox integration is also retained as an optional
second broker; users can select one active broker in the application.

## Requirements

Install these before first launch:

1. Windows 10/11 (64-bit recommended).
2. Python 3.11 or newer. During installation, enable **Add Python to PATH**.
3. Node.js LTS (includes npm).
4. Internet access for first-time package installation.
5. A Zerodha account and Kite Connect app credentials for live broker data.

Check installations in Command Prompt:

```bat
python --version
node --version
npm --version
```

## Install and start

1. Download the latest RioX ZIP from the GitHub **Releases** page.
2. Extract the ZIP to a normal folder, for example `C:\RioX\`.
   Do not run it from inside the ZIP preview.
3. Double-click `START_RIOX_TERMINAL.bat`.
4. On first run, the launcher creates a Python virtual environment and installs
   backend/frontend dependencies. This can take several minutes.
5. A browser should open at `http://localhost:3000`.
6. Keep both terminal windows (backend and frontend) open while using RioX.
7. To stop the application, double-click `STOP_RIOX_TERMINAL.bat`.

If the browser does not open automatically, visit `http://localhost:3000` manually.

## Access RioX from other devices on your LAN

1. Start RioX on the Windows host PC.
2. Run `ipconfig` on the host and note the IPv4 address for its active Wi-Fi/Ethernet adapter.
3. Run `INSTALL_LAN_FIREWALL_ADMIN.bat` as Administrator once to allow the app through
   Windows Firewall on **Private** networks only.
4. From another device on the same trusted network, open `http://<HOST-PC-IP>:3000`.
5. The host PC must remain on and RioX's backend/frontend windows must remain running.

Do not use router port forwarding or expose ports 3000/8000 to the internet. For broker
OAuth on a second device, register the host LAN callback URL with the broker, e.g.
`http://<HOST-PC-IP>:8000/api/kite/callback`, and configure the exact same redirect URI.
A stable/reserved LAN IP is recommended.

## Connect Zerodha Kite (default)

1. Open the Kite developer console and create/configure your Kite Connect app.
2. Set its redirect URL to exactly:

   `http://localhost:8000/api/kite/callback`

3. In RioX, open **Set up Kite** / **Connect Kite**.
4. Complete Zerodha login and authorize the app.
5. Kite access tokens expire daily; reconnect when prompted, typically each trading day.

The backend sample configuration is `backend/.env.example`. The launcher/application
uses local configuration; never publish your real `.env` file, API secret, access token,
or other credentials.

## Optional Upstox connection

Upstox integration remains in this build as an optional broker. To use it, configure
your own Upstox developer app and callback URL:

`http://localhost:8000/api/upstox/callback`

Select Upstox as the active broker in the application. Kite is the default unless the
user explicitly selects Upstox.

## Optional AI and news integrations

Gemini, OpenRouter, and X integrations are optional and require the user's own API
credentials and any applicable provider account/plan. RioX can run without configuring
these optional integrations, subject to the features that need them.

## Troubleshooting

- **Python not found:** reinstall Python 3.11+ and enable **Add Python to PATH**.
- **npm not found:** install Node.js LTS, reopen Command Prompt, and retry.
- **Dependency installation fails:** check internet access, then run the launcher again.
- **Port already in use:** close any other app using ports 3000 or 8000.
- **Live market data missing:** confirm broker connection, credentials, market session,
  instrument permissions, and the broker's current API availability.
- **Windows blocks the BAT file:** inspect the file and allow it only if you trust this
  downloaded release.

## Important usage and risk notices

- This is a local self-hosted application, not a hosted service. The computer and both
  application processes must remain running while it is in use.
- Market data access, storage, and redistribution are subject to Zerodha/exchange/vendor
  terms. Do not redistribute live market data without required permissions.
- Technical indicators, alerts, estimates, and AI-generated commentary may be wrong.
  They are informational tools, not guaranteed trading signals or investment advice.
- You are responsible for protecting API keys, access tokens, and account credentials.
