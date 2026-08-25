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

/**
 * Default opencode version installed into the image.
 *
 * Pinned deliberately — see DockerConfig.opencodeVersion for why an unpinned
 * `curl | bash` install is unsafe here (Docker layer caching froze it at
 * 1.3.3 for four months). Bump this to upgrade; override per-instance with
 * `docker.opencodeVersion`. Roll back by setting either to the old version
 * and rebuilding.
 */
export const DEFAULT_OPENCODE_VERSION = "1.18.18";

/** Watchdog settings */
export const WATCHDOG_INTERVAL = 15;
export const RESTART_DELAY = 5;
export const MAX_RAPID_RESTARTS = 5;
export const RAPID_WINDOW = 120;
export const BACKOFF_DELAY = 60;

/** Agent toolkit */
export const TOOLKIT_SYMLINK_NAME = ".toolkit";

/**
 * Daemon workspaces — isolated **clones** for cron agents.
 *
 * These used to be git worktrees, but a worktree shares its ref store with the
 * main checkout, so a daemon agent could switch branches or create commits that
 * surfaced in the user's bind-mounted working copy. A full clone has an
 * independent ref store and object database, so daemon activity cannot touch
 * the main checkout's git state at all.
 *
 * CONTAINER_WORKTREES_DIR is retained for cleanup of pre-existing worktrees
 * created by older builds.
 */
export const CONTAINER_AGENT_CLONES_DIR = `${CONTAINER_WORKSPACE}/.agent-clones`;
export const CONTAINER_WORKTREES_DIR = `${CONTAINER_WORKSPACE}/.worktrees`;
export const DAEMON_PORT_OFFSET = 100;

/** Branch daemon agents commit to inside their clone. */
export const DAEMON_BRANCH_PREFIX = "agents/daemon";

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
/**
 * Max agentic steps per run.
 *
 * 0 means NO CAP, and that is deliberate. opencode terminates the agentic loop
 * by issuing a final request whose conversation ends with an assistant turn (a
 * prefill); Anthropic models served via github-copilot reject that with
 * "This model does not support assistant message prefill", killing the run at
 * exactly step N of N — before the worker has committed or pushed. Runs are
 * bounded by AGENT_DEFAULT_RUN_TIMEOUT instead.
 */
export const AGENT_DEFAULT_WORKER_STEPS = 0;
export const AGENT_DEFAULT_REVIEWER_STEPS = 0;
export const AGENT_DEFAULT_PLANNER_STEPS = 0;
export const AGENT_DEFAULT_WORKER_INTERVAL = 30;
export const AGENT_DEFAULT_REVIEWER_INTERVAL = 60;
/**
 * Wall-clock bound on a single agent run, in seconds.
 *
 * This is the ONLY bound now that step caps are off, so it needs real headroom —
 * implementing a ticket, running tests and pushing can legitimately take the
 * better part of an hour. Exceeding AGENT_DEFAULT_WORKER_INTERVAL is safe: the
 * daemon loop is sequential (run, then sleep) and a global file lock serialises
 * runs across projects, so a long run delays the next tick rather than
 * overlapping with it.
 */
export const AGENT_DEFAULT_RUN_TIMEOUT = 3600;
export const AGENT_DEFAULT_SERVE_PORT_BASE = 4096;
export const AGENT_DEFAULT_DISCORD_CHANNEL_SUFFIX = "dev";

/**
 * Leak-reaping interval (seconds).
 *
 * Was 2h, which let orphaned Chrome/Cypress/MCP processes accumulate for hours.
 * Because `pids_limit` counts THREADS (not processes) under cgroup v2, a single
 * leaked Cypress process holds ~160 slots, so reaping must be frequent.
 */
export const CHROME_CLEANUP_INTERVAL = 300;

/**
 * PID (thread) pressure thresholds.
 *
 * When the container's cgroup pids.current crosses WARN, we log; when it
 * crosses CRITICAL we run an emergency reap of orphaned browser/MCP processes
 * immediately instead of waiting for the next cleanup cycle. This is what
 * prevents `pthread_create` failures mid-Cypress-run.
 */
export const PID_PRESSURE_WARN_PCT = 70;
export const PID_PRESSURE_CRITICAL_PCT = 85;

/**
 * Max age (minutes) for an *orphaned* (reparented to PID 1) browser/MCP
 * process before it is reaped. Live test runs keep their parent, so anything
 * orphaned this long is a genuine leak.
 */
export const ORPHAN_MAX_AGE_MINUTES = 10;

/** OpenCode DB maintenance (VACUUM/checkpoint) — runs only when agents are idle */
export const DB_MAINTENANCE_INTERVAL = 1800; // how often to attempt (seconds)
export const DB_IDLE_CPU_THRESHOLD = 20; // % total CPU across opencode/agent procs below which is "idle"
export const DB_IDLE_SAMPLE_MS = 3000; // CPU sampling window (ms)

/**
 * Session retention (days) for the OpenCode DB.
 *
 * The `part` table stores full tool output blobs, which is what actually makes
 * opencode.db swell (tens of MB per week of agent activity). Sessions older
 * than this are deleted during idle maintenance; FK cascades remove their
 * messages and parts. Set to 0 to disable pruning.
 */
export const DB_SESSION_RETENTION_DAYS = 30;

/**
 * Hard cap for the WAL file (bytes). SQLite's `journal_size_limit` truncates
 * the WAL back to this after each checkpoint instead of letting it grow
 * unbounded, which is how the WAL reached ~10MB+ between restarts.
 */
export const DB_WAL_SIZE_LIMIT_BYTES = 64 * 1024 * 1024;

/**
 * Container resource guardrails (docker-compose). These cap how much of the
 * host a single sandbox container can consume so a runaway/crash-looping
 * opencode serve daemon can't exhaust host RAM (which manifests as the OOM
 * killer misreporting spawns as "path does not exist"). Overridable per
 * instance via instance.json `docker.memLimit` / `memReservation` / `pidsLimit`.
 */
/**
 * Container resource guardrails (docker-compose). These cap how much of the
 * host a single sandbox container can consume so a runaway/crash-looping
 * opencode serve daemon can't exhaust host RAM (which manifests as the OOM
 * killer misreporting spawns as "path does not exist"). Overridable per
 * instance via instance.json `docker.memLimit` / `memReservation` / `pidsLimit`.
 *
 * NOTE on pidsLimit: under cgroup v2 this counts **threads**, not processes.
 * A container running ~120 processes was measured at ~1013 threads because
 * every modern toolchain sizes its pool to the visible CPU count (Cypress
 * alone = ~160 threads, esbuild = ~38, each `opencode` = ~13-23). The old
 * 1024 default therefore sat permanently at ~99% and made Cypress renderers
 * die with pthread_create failures. 8192 gives real headroom; the thread-pool
 * env caps in the compose generator reduce the baseline at the same time.
 */
export const DEFAULT_CONTAINER_MEM_LIMIT = "16g";
export const DEFAULT_CONTAINER_MEM_RESERVATION = "4g";
export const DEFAULT_CONTAINER_PIDS_LIMIT = 8192;

/**
 * Size of /dev/shm. Chrome's default in Docker is 64MB, which is why the
 * `--disable-dev-shm-usage` workaround exists (it pushes shared memory onto
 * disk and makes Cypress runs slow and flaky). Giving /dev/shm a real size
 * lets Chrome use it properly.
 */
export const DEFAULT_CONTAINER_SHM_SIZE = "2gb";

/**
 * Cap on thread-pool sizing for toolchains inside the container.
 *
 * The container sees every host CPU (22 on the current host), and Node/libuv,
 * Go (esbuild, supabase CLI), Rust/rayon (ripgrep) and V8 all size their pools
 * from that number. Pinning these to a sane value cuts baseline thread usage
 * dramatically without meaningfully slowing agent work.
 */
export const DEFAULT_THREAD_POOL_CAP = 4;
