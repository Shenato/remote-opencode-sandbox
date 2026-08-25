// ─── Core Types for remote-opencode-sandbox ───────────────────────────────

/** SSH key configuration for git authentication */
export interface SshConfig {
  /** Path to the private key on the host (e.g., "~/.ssh/id_ed25519") */
  keyPath: string;
  /** Associated GitHub username (for git URL rewriting) */
  githubUsername?: string;
}

/** Global configuration stored at ~/.config/remote-opencode-sandbox/config.json */
export interface GlobalConfig {
  /** Discord bot token for remote-opencode */
  discordToken?: string;
  /** Default GitHub PAT (can be overridden per-project) */
  defaultGithubPat?: string;
  /** Git identity */
  git?: {
    name: string;
    email: string;
  };
  /** SSH key configuration for git operations */
  ssh?: SshConfig;
  /** Default instance name */
  defaultInstance: string;
  /**
   * Tailscale auth key used to join the sandbox container to your tailnet.
   * Prefer a REUSABLE + EPHEMERAL + PREAUTHORIZED key, ideally tagged
   * (e.g. `tag:sandbox`) so tailnet ACLs can restrict who reaches it.
   * Can be overridden per-instance via secrets.json (TS_AUTHKEY).
   */
  tailscaleAuthKey?: string;
  /**
   * Default HTTP basic-auth password for the opencode web UI.
   * Applies to every instance unless overridden in that instance's
   * secrets.json (OPENCODE_SERVER_PASSWORD).
   */
  webPassword?: string;
}

/**
 * Remote web access configuration.
 *
 * Runs `opencode web` inside the container bound to loopback, and exposes it
 * to your devices over Tailscale. This is additive — the Discord bridge keeps
 * running independently, so both control surfaces work at the same time.
 */
export interface WebAccessConfig {
  /** Enable the opencode web UI daemon (default: true) */
  enabled?: boolean;
  /** Loopback port inside the container (default: 7080). Never published. */
  port?: number;
  /** HTTP basic-auth username (default: "opencode") */
  username?: string;
  /** Tailscale exposure settings */
  tailscale?: TailscaleConfig;
}

/**
 * Tailscale sidecar configuration.
 *
 * Runs `tailscaled` in userspace-networking mode so it needs NO extra Linux
 * capabilities and no /dev/net/tun — the container's `cap_drop: ALL` and
 * `no-new-privileges` hardening stays fully intact.
 */
export interface TailscaleConfig {
  /** Enable the Tailscale daemon (default: true when web access is enabled) */
  enabled?: boolean;
  /** Hostname on the tailnet (default: "sandbox-<instance>") */
  hostname?: string;
  /**
   * Serve the web UI over HTTPS inside the tailnet via `tailscale serve`.
   * Default: true. This provisions a real Let's Encrypt certificate for
   * <hostname>.<tailnet>.ts.net, which is REQUIRED for the browser to treat
   * the page as a secure context and offer "Install app" (PWA).
   */
  serve?: boolean;
  /**
   * Expose the UI to the PUBLIC internet via `tailscale funnel`.
   * Default: false. Leave this off unless you fully understand the exposure —
   * funnel makes the UI reachable by anyone who knows the URL, leaving the
   * basic-auth password as the only barrier.
   */
  funnel?: boolean;
}

/** An instance is a single Docker container that can host multiple projects */
export interface InstanceConfig {
  name: string;
  /** Projects in this instance (by project name) */
  projects: string[];
  /** Instance-level env overrides (apply to all projects in this instance) */
  envOverrides?: Record<string, string>;
  /** Instance-level extra packages to install in the Docker image */
  extraPackages?: string[];
  /** Instance-level MCP servers */
  mcp?: Record<string, McpServer>;
  /** Docker image settings */
  docker?: DockerConfig;
  /** Instance-level container services (not tied to any project) */
  services?: ContainerService[];
  /**
   * Extra repositories to clone into /workspace/ at container startup.
   *
   * These are repos created by the bot or added by the user that aren't
   * full "projects" (no template, no host bind mount). They live entirely
   * inside the container, persisted via named Docker volumes.
   *
   * Format: HTTPS GitHub URLs, e.g. "https://github.com/org/repo.git"
   * The repo is cloned into /workspace/<repo-name>/.
   * On subsequent starts, existing repos are pulled instead of cloned.
   */
  extraRepos?: string[];
  /** Multi-agent team configuration (worker/reviewer/planner on kanban boards) */
  agentTeam?: AgentTeamConfig;
  /**
   * Remote web access (opencode web UI + Tailscale).
   * Enabled by default. Runs alongside the Discord bridge, not instead of it.
   */
  web?: WebAccessConfig;
  /**
   * Local path to a remote-opencode source directory.
   * When set, `sandbox build` will `npm pack` this directory and install
   * the resulting tarball in the Docker image instead of `remote-opencode@latest` from npm.
   * Useful for testing local forks before submitting PRs.
   */
  localRemoteOpencodePath?: string;
}

/** Docker image configuration */
export interface DockerConfig {
  baseImage: string;
  installChrome: boolean;
  installBun: boolean;
  installSupabaseCli: boolean;
  extraPackages: string[];
  /**
   * Exact opencode version to install, e.g. "1.18.18".
   *
   * This is pinned on purpose. The installer previously ran unpinned
   * (`curl … | bash`, always "latest"), which Docker then froze as a cached
   * layer — nothing above it changed, so the layer never rebuilt and the
   * image silently kept a months-old binary while claiming to track latest.
   * That is the worst of both worlds: neither reproducible nor current.
   *
   * The version is emitted as a Dockerfile ARG, so changing it invalidates
   * the layer and the bump actually takes effect. To roll back, set this to
   * the previous version and rebuild.
   *
   * Defaults to DEFAULT_OPENCODE_VERSION when unset.
   */
  opencodeVersion?: string;
  /** Custom install steps for arbitrary software (escape hatch for templates) */
  installSteps?: DockerInstallStep[];
  /**
   * Hard memory ceiling for the container (docker-compose `mem_limit`),
   * e.g. "8g". Prevents runaway opencode serve daemons from consuming all
   * host RAM and triggering the host OOM killer. Defaults to
   * DEFAULT_CONTAINER_MEM_LIMIT when unset.
   */
  memLimit?: string;
  /**
   * Soft memory reservation (docker-compose `mem_reservation`), e.g. "4g".
   * Defaults to DEFAULT_CONTAINER_MEM_RESERVATION when unset.
   */
  memReservation?: string;
  /**
   * Maximum number of PIDs (docker-compose `pids_limit`). Guards against
   * process/fork storms. Defaults to DEFAULT_CONTAINER_PIDS_LIMIT when unset.
   *
   * IMPORTANT: under cgroup v2 this counts **threads**, not processes. Browser
   * automation (Cypress/Playwright) costs ~160 threads per run, so this needs
   * to be several thousand for E2E-heavy projects.
   */
  pidsLimit?: number;
  /**
   * Size of /dev/shm (docker-compose `shm_size`), e.g. "2gb". Chrome needs
   * far more than Docker's 64MB default. Defaults to
   * DEFAULT_CONTAINER_SHM_SIZE when unset.
   */
  shmSize?: string;
  /**
   * Cap for toolchain thread pools (UV_THREADPOOL_SIZE, GOMAXPROCS,
   * RAYON_NUM_THREADS, ...). Prevents every tool from sizing its pool to the
   * host's full CPU count. Defaults to DEFAULT_THREAD_POOL_CAP when unset.
   */
  threadPoolCap?: number;
  /**
   * Number of CPUs the container may use (docker-compose `cpus`).
   * Left unset by default — the thread-pool caps address the thread explosion
   * without throttling actual throughput.
   */
  cpus?: number;
}

/**
 * A custom Dockerfile install step.
 *
 * Templates use this to install arbitrary software without needing
 * changes to the core Dockerfile generator. Each step produces a
 * labelled block in the generated Dockerfile.
 */
export interface DockerInstallStep {
  /** Unique name for this step (used for merging across config layers) */
  name: string;
  /** Comment emitted above the block in the Dockerfile */
  comment?: string;
  /** Extra apt packages required by this step (merged into the main apt-get install) */
  aptPackages?: string[];
  /** Raw Dockerfile lines (RUN, ENV, COPY, etc.) emitted verbatim */
  instructions: string[];
  /** Which USER context to emit these instructions under (default: root) */
  user?: "root" | "coder";
  /**
   * Human-readable description of what this software does and how the bot
   * should use it. Included in the generated AGENTS.md so the AI agent
   * knows about installed tools. If omitted, the `comment` field is used.
   */
  description?: string;
}

/** A project registered in the sandbox */
export interface ProjectConfig {
  /** Project display name (derived from directory name) */
  name: string;
  /**
   * Whether this project is included in the instance build. Defaults to
   * `true` when unset. Set to `false` to turn a project off without deleting
   * its config — it is skipped entirely by `listProjectsInInstance()` and so
   * never gets a workspace clone, container services, or agent daemons in
   * the generated Dockerfile/compose/entrypoint.
   */
  enabled?: boolean;
  /**
   * Absolute path to the project on the host.
   * Required for host-mounted projects (bind mount into container).
   * Omit for remote-only projects that are cloned inside the container.
   */
  hostPath?: string;
  /**
   * Git URL (SSH or HTTPS) to clone the project from.
   * Required for remote-only projects (no hostPath).
   * When set, the project is cloned into /workspace/<name> at container startup
   * and pulled on subsequent restarts (like extraRepos, but with full project treatment).
   */
  gitUrl?: string;
  /** Which instance this project belongs to */
  instance: string;
  /** Template used (e.g., "web-supabase", "node-basic") */
  template: string;
  /** GitHub PAT for this project (or "default" to use global) */
  githubPat: string | "default";
  /** Services this project needs */
  services: ServiceManifest;
  /** Env var overrides (localhost → host.docker.internal, etc.) */
  envOverrides: Record<string, string>;
  /** Env var names to pass through from .env files as-is */
  envPassthrough: string[];
  /** Secret env var names (stored in instance .env, never in project) */
  envSecrets: string[];
  /** Port mappings ("host:container") */
  ports: string[];
  /** MCP servers for this project */
  mcp?: Record<string, McpServer>;
  /** OpenCode permission level */
  permission: "allow" | "ask";
  /** Per-project agent team overrides (serve port, cron, model overrides) */
  agentConfig?: ProjectAgentConfig;
}

/** Project-level .sandbox.json that lives in the repo */
export interface ProjectSandboxFile {
  template?: string;
  services?: ServiceManifest;
  env?: {
    override?: Record<string, string>;
    passthrough?: string[];
    secrets?: string[];
  };
  ports?: string[];
  mcp?: Record<string, McpServer>;
  permission?: "allow" | "ask";
  docker?: Partial<DockerConfig>;
}

/** Services manifest for a project */
export interface ServiceManifest {
  /** Services that run inside the container */
  container: ContainerService[];
  /** Services that run on the host */
  host: HostService[];
}

/** A service running inside the Docker container */
export interface ContainerService {
  name: string;
  command: string;
  /** Working directory inside the container (auto-set to /workspace/<project>) */
  workdir?: string;
  /** Port this service listens on */
  port?: number;
  /** Service type */
  type: "daemon" | "oneshot";
  /** Restart policy for daemons */
  restart: "always" | "on-failure" | "never";
  /** Names of services that must complete/start before this one */
  dependsOn?: string[];
  /** Extra env vars for this service only */
  env?: Record<string, string>;
}

/** A service running on the host machine */
export interface HostService {
  name: string;
  /** Command to start the service */
  start: string;
  /** Command to stop the service */
  stop: string;
  /** Working directory on the host */
  workdir?: string;
  /** Health check command */
  healthCheck?: string;
  /** Service type */
  type: "daemon" | "oneshot";
  /** Names of services that must complete before this one */
  dependsOn?: string[];
}

// ─── Agent Team Types ──────────────────────────────────────────────────────

/**
 * Instance-level agent team configuration.
 *
 * When enabled, the sandbox generates a multi-agent system with worker,
 * reviewer, and planner agents that operate on per-project kanban boards.
 * A user-provided toolkit repo (e.g. `agents-setup`) supplies the CLI
 * that orchestrates cron loops, board management, and Discord notifications.
 */
export interface AgentTeamConfig {
  /** Master switch — generates agent infrastructure when true */
  enabled: boolean;
  /**
   * Git URL of the toolkit repo (HTTPS or SSH).
   *
   * This is NOT treated as a regular extraRepo — it is a first-class entity:
   * 1. Cloned into /workspace/<repo-name>/
   * 2. Symlinked to /workspace/.toolkit for workspace-root discoverability
   * 3. `bun install` is run in it
   * 4. Its `setup` command creates /workspace/.agents/ (skills, workspace config)
   * 5. Its `init` command scaffolds per-project .agents/ dirs
   *
   * Must expose a CLI at `bin/cli.ts` with commands: setup, init, work, review, plan, daemon.
   */
  toolkitRepo?: string;
  /** Toolkit type for the default toolkit (default: "agents-setup") */
  toolkitType?: ToolkitType;
  /** Default model for the worker agent (can be overridden per-project) */
  workerModel?: string;
  /** Default model for the reviewer agent (can be overridden per-project) */
  reviewerModel?: string;
  /** Default model for the planner agent (can be overridden per-project) */
  plannerModel?: string;
  /** Max steps for the worker agent per run */
  workerSteps?: number;
  /** Max steps for the reviewer agent per run */
  reviewerSteps?: number;
  /** Max steps for the planner agent per run */
  plannerSteps?: number;
  /** Minutes between worker cron runs (default: 30) */
  workerIntervalMinutes?: number;
  /** Minutes between reviewer cron runs (default: 60) */
  reviewerIntervalMinutes?: number;
  /** Hard timeout in seconds for each agent run (default: 300) */
  runTimeoutSeconds?: number;
  /** Discord notification settings for agent activity */
  discord?: AgentDiscordConfig;
  /**
   * Agent configs for repos that aren't full projects (e.g. repos in `extraRepos`).
   *
   * Keyed by repo name (the directory name under /workspace/, e.g. "sand-surfer").
   * These repos get the same agent services (opencode-serve, agents-init, agents-daemon)
   * as full projects, but they aren't bind-mounted from the host — they live inside
   * the container volume.
   */
  repoAgentConfigs?: Record<string, ProjectAgentConfig>;
}

/** Discord notification config for the agent team */
export interface AgentDiscordConfig {
  /** Whether agents should send Discord notifications (default: true when agent team enabled) */
  enabled?: boolean;
  /**
   * Discord channel name suffix for notifications.
   * Agents look for a channel named "<project-name>-<suffix>" or fall back to "<project-name>".
   * Default: "dev"
   */
  channelSuffix?: string;
}

/**
 * Toolkit type determines which CLI interface the agent team system
 * uses to interact with the toolkit.
 *
 * - `"agents-setup"` — Standard interface: `bin/cli.ts` with setup, init, daemon commands.
 *   The sandbox generates setup/init oneshots and a daemon service.
 *
 * - `"opencode-orchestrator"` — Self-contained server: `src/server.ts` with built-in cron
 *   pipeline and `src/cli.ts` for project management. The sandbox generates a project
 *   registration oneshot and runs server.ts as the daemon. No setup/init needed.
 */
export type ToolkitType = "agents-setup" | "opencode-orchestrator";

/**
 * Per-project agent overrides stored in ProjectConfig.
 *
 * These let individual projects customize their agent behaviour
 * (different models, disable cron, change serve port) without
 * affecting other projects in the same instance.
 */
export interface ProjectAgentConfig {
  /** Port for `opencode serve` for this project (must be unique per instance) */
  servePort: number;
  /** Whether the cron daemon runs for this project (default: false) */
  cronEnabled?: boolean;
  /**
   * Override the toolkit repo for this project.
   *
   * When set, this project uses a different toolkit than the instance-level
   * `agentTeam.toolkitRepo`. The toolkit is cloned and installed independently.
   */
  toolkitRepo?: string;
  /**
   * Override the toolkit type for this project.
   *
   * Determines the CLI interface used. Defaults to "agents-setup".
   * Set to "opencode-orchestrator" for projects using the opencode-orchestrator toolkit.
   */
  toolkitType?: ToolkitType;
  /** Override the worker model for this project */
  workerModel?: string;
  /** Override the reviewer model for this project */
  reviewerModel?: string;
  /** Override the planner model for this project */
  plannerModel?: string;
}

/** Fully resolved per-project agent config (all defaults applied) */
export interface ResolvedProjectAgentConfig {
  servePort: number;
  /** Port for daemon's separate opencode serve (servePort + offset). Only set when cronEnabled. */
  daemonPort?: number;
  /**
   * Path to the isolated **clone** daemon agents work in. Only set when
   * cronEnabled. A clone (not a worktree) so the daemon's branch and commit
   * activity cannot leak into the user's bind-mounted main checkout.
   */
  daemonWorkdir?: string;
  cronEnabled: boolean;
  /** Name of this project's toolkit (e.g. "agents-setup" or "opencode-orchestrator") */
  toolkitName: string;
  /** The CLI interface type of this project's toolkit */
  toolkitType: ToolkitType;
  /** Actual clone path of this project's toolkit inside the container */
  toolkitPath: string;
  /** Symlink path for this project's toolkit (same as toolkitPath when project uses a non-default toolkit) */
  toolkitSymlinkPath: string;
  workerModel: string;
  reviewerModel: string;
  plannerModel: string;
  workerSteps: number;
  reviewerSteps: number;
  plannerSteps: number;
  workerIntervalMinutes: number;
  reviewerIntervalMinutes: number;
  runTimeoutSeconds: number;
}

/** Resolved info for a single toolkit repo */
export interface ResolvedToolkitConfig {
  /** Name derived from the repo URL (e.g. "agents-setup") */
  name: string;
  /** Full git URL */
  repo: string;
  /** Clone path inside container: /workspace/<name> */
  path: string;
  /** CLI interface type */
  type: ToolkitType;
  /** Whether this is the default (instance-level) toolkit */
  isDefault: boolean;
  /**
   * Whether this toolkit is also a project in the instance.
   *
   * When true, the toolkit is NOT separately cloned or installed —
   * it reuses the project's clone at /workspace/<name> and its
   * existing :install oneshot service.
   */
  isProject: boolean;
}

/** Fully resolved instance-level agent team config */
export interface ResolvedAgentTeamConfig {
  enabled: boolean;
  /** Name derived from the default toolkit repo URL (e.g. "agents-setup") */
  toolkitName: string;
  /** Full git URL of the default toolkit repo */
  toolkitRepo: string;
  /** Actual clone path inside the container: /workspace/<toolkitName> */
  toolkitPath: string;
  /** Symlink path at workspace root: /workspace/.toolkit */
  toolkitSymlinkPath: string;
  /** All unique toolkits used across projects, keyed by toolkit name */
  toolkits: Record<string, ResolvedToolkitConfig>;
  /** Discord notification settings */
  discord: { enabled: boolean; channelSuffix: string };
  /** Per-project resolved configs, keyed by project name (includes both projects and extra repos) */
  projects: Record<string, ResolvedProjectAgentConfig>;
}

/** MCP server configuration */
export interface McpServer {
  type: "local" | "remote";
  command?: string[];
  url?: string;
  enabled?: boolean;
  /** Environment variables passed to this MCP server process */
  environment?: Record<string, string>;
}

/** Template definition */
export interface Template {
  name: string;
  description: string;
  /** Docker image settings */
  docker: DockerConfig;
  /** Default services */
  services: ServiceManifest;
  /** Default env overrides */
  envOverrides: Record<string, string>;
  /** Env rewrite rules for auto-detection */
  envRewriteRules: EnvRewriteRule[];
  /** Default MCP servers */
  mcp: Record<string, McpServer>;
  /** Default port mappings */
  ports: string[];
  /** Default permission level */
  permission: "allow" | "ask";
  /** Default extra env var names to prompt as secrets */
  defaultSecrets: string[];
  /** Default agent team configuration (disabled by default) */
  agentTeam?: AgentTeamConfig;
}

/** Rule for automatically rewriting env vars for container use */
export interface EnvRewriteRule {
  /** Regex pattern to match in env var values */
  pattern: string;
  /** Replacement string */
  replace: string;
  /** Human-readable description */
  description: string;
}

/** Resolved/merged configuration ready for generation */
export interface ResolvedInstance {
  name: string;
  projects: ResolvedProject[];
  docker: DockerConfig;
  mcp: Record<string, McpServer>;
  /** All container services across all projects */
  allContainerServices: ContainerService[];
  /** All host services across all projects */
  allHostServices: HostService[];
  /** Merged env overrides */
  envOverrides: Record<string, string>;
  /** Merged secrets */
  envSecrets: Record<string, string>;
  /** All port mappings */
  ports: string[];
  /** Permission level (most permissive wins) */
  permission: "allow" | "ask";
  /** SSH key configuration (resolved from global config) */
  ssh?: SshConfig;
  /** Extra repos to clone/pull at container startup */
  extraRepos: string[];
  /** Resolved agent team config (undefined when agent team disabled) */
  agentTeam?: ResolvedAgentTeamConfig;
  /** Resolved web access config (undefined when web access disabled) */
  web?: ResolvedWebConfig;
  /** Local remote-opencode tarball filename (set when localRemoteOpencodePath is configured) */
  localRemoteOpencodeTarball?: string;
}

/** Fully resolved web access configuration */
export interface ResolvedWebConfig {
  /** Loopback port inside the container */
  port: number;
  /** HTTP basic-auth username */
  username: string;
  /** Tailnet hostname */
  tailscaleHostname: string;
  /** Whether the Tailscale daemon should run */
  tailscaleEnabled: boolean;
  /** Whether to run `tailscale serve` (HTTPS inside the tailnet) */
  serve: boolean;
  /** Whether to run `tailscale funnel` (PUBLIC internet exposure) */
  funnel: boolean;
}

export interface ResolvedProject {
  name: string;
  /** Host path for bind-mounted projects. Undefined for remote-only projects. */
  hostPath?: string;
  /** Git URL for remote-only projects. Undefined for host-mounted projects. */
  gitUrl?: string;
  /** Whether this project is remote-only (cloned inside container, not bind-mounted) */
  isRemote: boolean;
  workspacePath: string; // /workspace/<name>
  services: ServiceManifest;
  envOverrides: Record<string, string>;
  /** Resolved agent config for this project (undefined when agent team disabled) */
  agentConfig?: ResolvedProjectAgentConfig;
}
