import path from "node:path";
import os from "node:os";

/** Base config directory */
export const CONFIG_DIR = path.join(
  os.homedir(),
  ".config",
  "remote-opencode-sandbox",
);

/** Subdirectories */
export const INSTANCES_DIR = path.join(CONFIG_DIR, "instances");
export const TEMPLATES_DIR = path.join(CONFIG_DIR, "templates");
export const GLOBAL_CONFIG_PATH = path.join(CONFIG_DIR, "config.json");

/** Project-level config filename */
export const PROJECT_SANDBOX_FILE = ".sandbox.json";

/** Default instance name */
export const DEFAULT_INSTANCE = "default";

/**
 * Container workspace root.
 *
 * This lives INSIDE the container user's home directory on purpose.
 * The opencode web UI's project picker fuzzy-searches from `$HOME`, so
 * projects mounted outside the home directory are invisible in the picker.
 * Keeping the home directory small also makes that search near-instant.
 *
 * `CONTAINER_WORKSPACE_COMPAT_LINK` is symlinked to this path in the image so
 * any pre-existing hardcoded `/workspace/...` paths (in `.sandbox.json` files,
 * project configs, or user scripts) keep resolving.
 */
export const CONTAINER_WORKSPACE = "/home/coder/workspace";

/** Backwards-compatible symlink to CONTAINER_WORKSPACE */
export const CONTAINER_WORKSPACE_COMPAT_LINK = "/workspace";

/** Container user */
export const CONTAINER_USER = "coder";
export const CONTAINER_HOME = "/home/coder";

/** Read-only config/scripts mounted into the container */
export const CONTAINER_SANDBOX_DIR = `${CONTAINER_HOME}/.sandbox`;

/** Default Docker base image */
export const DEFAULT_BASE_IMAGE = "node:24-bookworm";

/** Watchdog settings */
export const WATCHDOG_INTERVAL = 15;
export const RESTART_DELAY = 5;
export const MAX_RAPID_RESTARTS = 5;
export const RAPID_WINDOW = 120;
export const BACKOFF_DELAY = 60;

/** Agent toolkit */
export const TOOLKIT_SYMLINK_NAME = ".toolkit";

/** Daemon worktrees — isolated git worktrees for cron agents */
export const CONTAINER_WORKTREES_DIR = `${CONTAINER_WORKSPACE}/.worktrees`;
export const DAEMON_PORT_OFFSET = 100;

/** ── Web UI (opencode web) ──────────────────────────────────────────
 *
 * The web UI binds to loopback ONLY. It is never published to the host and
 * never exposed on the Docker network. The only path in is the Tailscale
 * sidecar daemon, which proxies tailnet traffic to 127.0.0.1:<port>.
 */
export const WEB_DEFAULT_PORT = 7080;
export const WEB_DEFAULT_USERNAME = "opencode";
export const WEB_BIND_HOSTNAME = "127.0.0.1";
/** Secret keys written into the generated .env */
export const WEB_PASSWORD_ENV = "OPENCODE_SERVER_PASSWORD";
export const WEB_USERNAME_ENV = "OPENCODE_SERVER_USERNAME";
export const TAILSCALE_AUTHKEY_ENV = "TS_AUTHKEY";

/** ── Tailscale (userspace mode — requires no extra capabilities) ──── */
export const TAILSCALE_STATE_DIR = `${CONTAINER_HOME}/.tailscale`;
export const TAILSCALE_SOCKET = `${TAILSCALE_STATE_DIR}/tailscaled.sock`;
export const TAILSCALE_STATE_FILE = `${TAILSCALE_STATE_DIR}/tailscaled.state`;

/** Agent team defaults */
export const AGENT_DEFAULT_WORKER_MODEL = "github-copilot/claude-opus-4.6";
export const AGENT_DEFAULT_REVIEWER_MODEL = "github-copilot/claude-opus-4.6";
export const AGENT_DEFAULT_PLANNER_MODEL = "github-copilot/claude-opus-4.6";
export const AGENT_DEFAULT_WORKER_STEPS = 50;
export const AGENT_DEFAULT_REVIEWER_STEPS = 30;
export const AGENT_DEFAULT_PLANNER_STEPS = 20;
export const AGENT_DEFAULT_WORKER_INTERVAL = 30;
export const AGENT_DEFAULT_REVIEWER_INTERVAL = 60;
export const AGENT_DEFAULT_RUN_TIMEOUT = 300;
export const AGENT_DEFAULT_SERVE_PORT_BASE = 4096;
export const AGENT_DEFAULT_DISCORD_CHANNEL_SUFFIX = "dev";

/** Chrome zombie cleanup interval (in seconds) */
export const CHROME_CLEANUP_INTERVAL = 7200;
