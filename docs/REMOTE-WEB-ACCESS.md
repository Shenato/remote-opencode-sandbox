# Remote Web Access (opencode web + Tailscale)

Adds a phone-friendly web UI for the sandbox, reachable from anywhere, without
GitHub, without port forwarding, and without weakening the container hardening.

**This is additive.** The Discord bridge keeps running exactly as before. Both
control surfaces are live at the same time and share the same opencode sessions.

---

## What you get

| | |
|---|---|
| **URL** | `https://sandbox-<instance>.<your-tailnet>.ts.net` |
| **Reachable from** | any device signed into your tailnet (phone, laptop, tablet) |
| **Installable** | yes — "Add to Home Screen" gives a standalone app |
| **Discord** | unchanged, still running |
| **Exposed ports** | none — the web UI is *not* published to the Docker host |

---

## Prerequisites

1. A Tailscale account (the Personal tier is free and sufficient — 3 users / 100 devices).
2. The Tailscale app installed on your phone, signed into the same tailnet.
3. An auth key from <https://login.tailscale.com/admin/settings/keys>.

When creating the auth key, use:

- **Reusable** — so container rebuilds don't need a new key
- **Ephemeral** — nodes auto-remove when the container stops, so dead entries don't pile up
- **Pre-approved** — so the container joins without manual approval
- **Tagged** `tag:sandbox` — required for the ACL lockdown in the security section below

---

## Setup

### 1. Configure secrets

Two secrets drive this. Either set them globally during `sandbox init`, or
per-instance in `secrets.json` (which always wins):

```bash
# ~/.config/remote-opencode-sandbox/instances/<instance>/secrets.json
{
  "TS_AUTHKEY": "tskey-auth-xxxxxxxxxxxx",
  "OPENCODE_SERVER_PASSWORD": "a-long-random-password"
}
```

If you omit `OPENCODE_SERVER_PASSWORD`, `sandbox build` generates a strong one
and prints it once. Retrieve it any time with `sandbox web`.

> `OPENCODE_SERVER_PASSWORD` is never optional in practice. opencode serves an
> **unauthenticated** server when it is unset — that would be an open
> remote-code-execution endpoint on your tailnet. The build always sets one.

#### Setting the password yourself

Two places, both work. Changes apply on the next `sandbox build`.

**Per-instance** — highest priority, use this to override one instance:

```jsonc
// ~/.config/remote-opencode-sandbox/instances/<instance>/secrets.json
{ "OPENCODE_SERVER_PASSWORD": "my-password" }
```

**Global** — applies to every instance:

```jsonc
// ~/.config/remote-opencode-sandbox/config.json
{ "webPassword": "my-password" }
```

Or answer the prompt during `sandbox init`.

#### Finding an auto-generated password

```bash
sandbox web -i <instance>
```

It is also printed once by `sandbox build`, and stored in plain text at
`~/.config/remote-opencode-sandbox/instances/<instance>/generated/.env`.

Auto-generated passwords are **stable** — rebuilding does not rotate them. To
force a new one, delete the `OPENCODE_SERVER_PASSWORD` line from that `.env`
(and from `secrets.json` / `config.json` if set) and rebuild.

#### Precedence

Highest first. Explicit configuration always beats a previously auto-generated
value, so setting a password after the first build takes effect immediately.

| # | Source | Notes |
|---|--------|-------|
| 1 | `instances/<name>/secrets.json` | per-instance override |
| 2 | `config.json` → `webPassword` | global default |
| 3 | existing `generated/.env` | a previous auto-generated value, sticky |
| 4 | auto-generated | 24 random bytes, base64url |

> Whichever you change, apply it with:
> `sandbox build -i <i> && sandbox down -i <i> && sandbox up -i <i>`
> — compose does not reload `.env` on a plain restart.

### 2. Build and start

```bash
sandbox build -i <instance>
sandbox down  -i <instance>   # required: compose does not reload .env on restart
sandbox up    -i <instance>
```

### 3. Get your URL

```bash
sandbox web -i <instance>
```

```
opencode web — instance "default"

  URL:      https://sandbox-default.tail1234.ts.net
  Exposure: tailnet only
  Username: opencode
  Password: rG3Zn0Q0T53u9n1aVG5BdaLRstAYgeZE
  Internal: 127.0.0.1:7080 (not published to the host)
```

### 4. Install on your phone

Open the URL in Chrome (Android) or Safari (iOS) → menu → **Add to Home Screen**.

You get a standalone app with its own icon and no browser chrome.

> This only works over the Tailscale HTTPS URL. Browsers require a *secure
> context* to offer installation, and Tailscale provisions a real Let's Encrypt
> certificate for `*.ts.net`. Over a plain `http://100.x.y.z:7080` address you'd
> get a browser tab and no install option.

---

## Security model

Four independent layers. An attacker must defeat all of them.

### 1. Network — Tailscale device identity

The web UI binds to `127.0.0.1` **inside** the container. It is not in
`ports:`, so it is not published to the Docker host, not on the Docker bridge
network, and not on your LAN. The only ingress is the Tailscale daemon.

**This is the answer to "can I use a certificate on my phone instead of a password?"**

You already are. Every Tailscale node has a WireGuard keypair; the node key is
signed by the coordination server and rotated automatically. Reaching the UI
requires possessing your phone's private key. That is device-certificate
authentication — strictly stronger than a password, and it's transparent.

Client-certificate mTLS is possible but not worth it here: on Android you'd
install a client cert into the system keystore, PWAs handle cert prompts
poorly, and it duplicates a guarantee WireGuard already provides. If you want
more assurance at this layer, enable [tailnet lock](https://tailscale.com/kb/1226/tailnet-lock)
instead — it cryptographically prevents even a compromised Tailscale
coordination server from injecting a rogue node into your tailnet.

### 2. Authorization — tailnet ACLs

Device identity says *who*; ACLs say *what they may reach*. Without an ACL,
every device on your tailnet can hit the agent. Lock it to your own devices by
adding this to your [tailnet policy file](https://login.tailscale.com/admin/acls):

```jsonc
{
  "tagOwners": { "tag:sandbox": ["autogroup:admin"] },
  "acls": [
    // Only your personal devices may reach the sandbox, and only on 443.
    {
      "action": "accept",
      "src":    ["autogroup:member"],
      "dst":    ["tag:sandbox:443"]
    },
    // The sandbox itself initiates nothing on the tailnet.
    { "action": "accept", "src": ["tag:sandbox"], "dst": [] }
  ]
}
```

Tag the auth key `tag:sandbox` for this to apply.

### 3. Application — HTTP basic auth

`OPENCODE_SERVER_PASSWORD` guards the HTTP endpoint. This is defence in depth:
it means a compromised *other* device on your tailnet still can't drive the
agent.

### 4. Container — unchanged hardening

The Tailscale daemon runs in **userspace-networking mode**, which needs no
`NET_ADMIN` capability and no `/dev/net/tun`. Your existing posture is fully
preserved:

- `cap_drop: ALL` (only CHOWN, DAC_OVERRIDE, FOWNER, SETGID, SETUID, and
  SYS_ADMIN-for-Chrome are added back — **no networking capabilities**)
- `no-new-privileges: true`
- runs as non-root `coder` (UID 1000)
- tmpfs `/tmp` and `/run`
- read-only credential mounts

### What is *not* protected

The agent has write access to every mounted project and its git credentials.
Anyone who gets past all four layers can commit and push. Scope your per-project
PATs narrowly — the existing `includeIf` routing already supports this.

### Do not enable funnel unless you mean it

`"funnel": true` publishes the UI to the **public internet**, reducing your
protection to the basic-auth password alone. It is off by default. Leave it off.

---

## Configuration reference

All optional — defaults are applied when omitted.

```jsonc
// instances/<name>/instance.json
{
  "name": "default",
  "projects": ["my-app"],

  "web": {
    "enabled": true,          // default true; false disables the web UI entirely
    "port": 7080,             // loopback port inside the container; never published
    "username": "opencode",   // HTTP basic auth username

    "tailscale": {
      "enabled": true,        // default true
      "hostname": "sandbox-default",  // tailnet name → https://<hostname>.<tailnet>.ts.net
      "serve": true,          // HTTPS inside the tailnet (required for PWA install)
      "funnel": false         // PUBLIC internet exposure — leave false
    }
  }
}
```

To disable web access and go back to Discord-only:

```jsonc
{ "web": { "enabled": false } }
```

---

## Workspace path change

The container workspace moved:

```
/workspace/<project>   →   /home/coder/workspace/<project>
```

**Why:** the opencode web UI's project picker fuzzy-searches from `$HOME`.
Projects mounted outside the home directory never appear in the picker. Keeping
the home directory small also makes that search near-instant — searching a large
home directory takes many seconds before results appear.

**Compatibility:** the image symlinks `/workspace → /home/coder/workspace`, so
any existing hardcoded path in a `.sandbox.json`, a service command, or a script
keeps working. No action needed.

---

## Troubleshooting

### `sandbox web` says "container not running or Tailscale not connected"

```bash
sandbox logs -i <instance> -f | grep tailscale
```

- `ERROR: TS_AUTHKEY is not set` → add the key to `secrets.json`, then
  `sandbox build && sandbox down && sandbox up`
- `authkey expired` / `invalid key` → generate a new key; make it **reusable**
- The script deliberately sleeps instead of exiting on a missing key, so the
  watchdog doesn't hot-loop on a config error. Everything else keeps running.

### Password changes don't take effect

`docker compose restart` does not reload `.env`. Always:

```bash
sandbox down -i <instance> && sandbox up -i <instance>
```

### Phone can't reach the URL

1. Is the phone signed into the **same tailnet**? (`tailscale status` in the app)
2. Does your ACL allow it? A restrictive `dst` blocks your own devices too.
3. Try the raw tailnet IP first to isolate DNS: `http://100.x.y.z:7080`.

### No "Add to Home Screen" option

You must use the `https://...ts.net` URL. A raw IP or plain HTTP is not a secure
context, so the browser will not offer installation.

### Projects don't appear in the picker

They must be under `/home/coder/workspace`. Confirm with:

```bash
sandbox shell -i <instance>
ls ~/workspace
```

### Discord stopped working

It shouldn't — the two are independent daemons. Check both:

```bash
sandbox logs -i <instance> | grep -E "remote-opencode|web:"
```

Then `sandbox restart-bot -i <instance>` to restart just the Discord bridge.

---

## Rollback

This is a self-contained branch. To revert:

```bash
git checkout master
sandbox build -i <instance>
sandbox down -i <instance> && sandbox up -i <instance>
```

Discord-only behaviour returns and the workspace moves back to `/workspace`.
