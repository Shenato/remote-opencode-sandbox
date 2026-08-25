import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execSync } from "node:child_process";
import {
  resolveInstance,
  instanceGeneratedDir,
  saveInstanceSecrets,
  loadInstanceSecrets,
  loadSecretsJson,
  loadGlobalConfig,
  listProjectsInInstance,
} from "../config/manager.ts";
import {
  generateDockerfile,
  generateCompose,
  generateEntrypoint,
  generateOpenCodeConfig,
  generateGitCredentials,
  generateAgentsMd,
  generateTailscaleScript,
  generateNoInteractiveQuestionPlugin,
} from "../generators/index.ts";
import {
  WEB_PASSWORD_ENV,
  TAILSCALE_AUTHKEY_ENV,
} from "../constants.ts";

/**
 * Build (generate) all Docker files for an instance.
 * This reads the resolved config and writes:
 *   - Dockerfile
 *   - docker-compose.yml
 *   - docker-entrypoint.sh
 *   - opencode.docker.json
 *   - .env (secrets)
 */
export function buildInstance(instanceName: string): {
  success: boolean;
  generatedDir: string;
  error?: string;
  /** Set when a web UI password was auto-generated on this run (show it once). */
  generatedWebPassword?: string;
  /** Set when Tailscale is enabled but no auth key is configured. */
  missingTailscaleKey?: boolean;
} {
  let generatedWebPassword: string | undefined;
  let missingTailscaleKey = false;
  const resolved = resolveInstance(instanceName);
  const genDir = instanceGeneratedDir(instanceName);

  if (!resolved) {
    return {
      success: false,
      generatedDir: genDir,
      error: `Instance "${instanceName}" has no projects or does not exist.`,
    };
  }

  // Ensure generated directory exists
  fs.mkdirSync(genDir, { recursive: true });

  // If a local remote-opencode fork is configured, npm pack it into the build context
  const instanceConfigRaw = JSON.parse(
    fs.readFileSync(
      path.join(path.dirname(genDir), "instance.json"),
      "utf-8"
    )
  );
  if (instanceConfigRaw.localRemoteOpencodePath) {
    const localPath = path.resolve(instanceConfigRaw.localRemoteOpencodePath);
    if (!fs.existsSync(path.join(localPath, "package.json"))) {
      return {
        success: false,
        generatedDir: genDir,
        error: `localRemoteOpencodePath "${localPath}" does not contain a package.json`,
      };
    }
    try {
      // Build first (compiles TypeScript to dist/)
      console.log(`  Building local remote-opencode...`);
      execSync("npm run build", { cwd: localPath, stdio: "pipe" });
      const tarballName = execSync("npm pack --pack-destination " + JSON.stringify(genDir), {
        cwd: localPath,
        encoding: "utf-8",
      }).trim().split("\n").pop()!;
      resolved.localRemoteOpencodeTarball = tarballName;
      console.log(`  Packed local remote-opencode: ${tarballName}`);
    } catch (err) {
      return {
        success: false,
        generatedDir: genDir,
        error: `Failed to npm pack local remote-opencode at "${localPath}": ${err}`,
      };
    }
  }

  // Generate all files
  const dockerfile = generateDockerfile(resolved);
  const compose = generateCompose(resolved);
  const entrypoint = generateEntrypoint(resolved);
  const opencodeConfig = generateOpenCodeConfig(resolved);
  const agentsMd = generateAgentsMd(resolved);

  // Write them
  fs.writeFileSync(path.join(genDir, "Dockerfile"), dockerfile, "utf-8");
  fs.writeFileSync(path.join(genDir, "docker-compose.yml"), compose, "utf-8");
  fs.writeFileSync(path.join(genDir, "docker-entrypoint.sh"), entrypoint, {
    encoding: "utf-8",
    mode: 0o755,
  });
  // Written twice, on purpose:
  //
  //  - top level, because the Dockerfile COPYs it into the image as a fallback
  //    and the build context is this directory.
  //  - inside opencode-config/, because that DIRECTORY is what compose mounts.
  //
  // A single-file bind mount cannot be used here. Docker Desktop's file-sharing
  // layer caches single-file mounts by inode and does not notice a rewrite, so
  // the container kept serving a week-old config (same inode, stale contents)
  // while the host file was current. Directory mounts do propagate correctly —
  // the git-credentials mount has always used that shape. The entrypoint copies
  // from the mounted directory to the path OPENCODE_CONFIG points at.
  fs.writeFileSync(
    path.join(genDir, "opencode.docker.json"),
    opencodeConfig,
    "utf-8"
  );
  const opencodeConfigDir = path.join(genDir, "opencode-config");
  fs.mkdirSync(opencodeConfigDir, { recursive: true });
  fs.writeFileSync(
    path.join(opencodeConfigDir, "opencode.docker.json"),
    opencodeConfig,
    "utf-8"
  );
  fs.writeFileSync(path.join(genDir, "AGENTS.md"), agentsMd, "utf-8");

  // Tailscale bootstrap script + persistent node state directory
  if (resolved.web?.tailscaleEnabled) {
    fs.writeFileSync(
      path.join(genDir, "tailscale-up.sh"),
      generateTailscaleScript(resolved),
      { encoding: "utf-8", mode: 0o755 },
    );
    // Pre-create the state dir on the host so Docker doesn't create it as root.
    const tsStateDir = path.join(genDir, "tailscale-state");
    if (!fs.existsSync(tsStateDir)) {
      fs.mkdirSync(tsStateDir, { recursive: true, mode: 0o700 });
    }
  }

  // OpenCode plugins — copied into ~/.config/opencode/plugins/ in the image
  const pluginDir = path.join(genDir, "opencode-plugins");
  fs.mkdirSync(pluginDir, { recursive: true });
  fs.writeFileSync(
    path.join(pluginDir, "no-interactive-question.js"),
    generateNoInteractiveQuestionPlugin(),
    "utf-8"
  );

  // Ensure .env exists with at least the global secrets
  const globalConfig = loadGlobalConfig();
  const existingSecrets = loadInstanceSecrets(instanceName);
  const secrets: Record<string, string> = { ...existingSecrets };

  // Ensure git identity is in secrets
  if (globalConfig.git) {
    secrets["GIT_AUTHOR_NAME"] = globalConfig.git.name;
    secrets["GIT_COMMITTER_NAME"] = globalConfig.git.name;
    secrets["GIT_AUTHOR_EMAIL"] = globalConfig.git.email;
    secrets["GIT_COMMITTER_EMAIL"] = globalConfig.git.email;
  }

  // GH_TOKEN in .env is used by gh CLI (which reads env vars directly).
  // Git credential authentication is handled separately via per-project
  // credential files (more secure, supports different PATs per project).
  //
  // The default PAT is used for GH_TOKEN because it typically has broader
  // permissions (e.g. repo creation) needed for `gh` CLI operations that
  // aren't project-scoped. Per-project PATs only route git push/pull via
  // credential helpers (includeIf).
  const projects = listProjectsInInstance(instanceName);
  if (!secrets["GH_TOKEN"]) {
    // Seed with a per-project PAT as baseline (if no default PAT exists)
    for (const proj of projects) {
      if (proj.githubPat !== "default" && proj.githubPat) {
        secrets["GH_TOKEN"] = proj.githubPat;
      }
    }
  }
  // Default PAT always wins — it's the one with broad permissions
  if (globalConfig.defaultGithubPat) {
    secrets["GH_TOKEN"] = globalConfig.defaultGithubPat;
  }

  // ── Web UI secrets ───────────────────────────────────────────────
  // Precedence, highest first:
  //   1. instance secrets.json   (explicit, per-instance)
  //   2. global config value     (explicit, all instances)
  //   3. existing generated .env (a previous auto-generated value — sticky)
  //   4. freshly generated
  //
  // Explicit user configuration must beat a previously auto-generated value,
  // otherwise setting a password after the first build would silently do
  // nothing. secrets.json still wins over global config so a single instance
  // can override the default.
  //
  // A password is ALWAYS present — opencode serves an unauthenticated server
  // when OPENCODE_SERVER_PASSWORD is unset, which would be an open remote-code-
  // execution endpoint on the tailnet. Never leave it blank.
  if (resolved.web) {
    const explicit = loadSecretsJson(instanceName);

    if (!explicit[WEB_PASSWORD_ENV] && globalConfig.webPassword) {
      secrets[WEB_PASSWORD_ENV] = globalConfig.webPassword;
    }
    if (!secrets[WEB_PASSWORD_ENV]) {
      secrets[WEB_PASSWORD_ENV] = crypto.randomBytes(24).toString("base64url");
      generatedWebPassword = secrets[WEB_PASSWORD_ENV];
    }

    if (!explicit[TAILSCALE_AUTHKEY_ENV] && globalConfig.tailscaleAuthKey) {
      secrets[TAILSCALE_AUTHKEY_ENV] = globalConfig.tailscaleAuthKey;
    }
    if (resolved.web.tailscaleEnabled && !secrets[TAILSCALE_AUTHKEY_ENV]) {
      missingTailscaleKey = true;
    }
  }

  saveInstanceSecrets(instanceName, secrets);

  // Generate per-project git credential files (PATs routed via includeIf)
  generateGitCredentials(projects, globalConfig.defaultGithubPat, genDir, resolved.ssh);

  return {
    success: true,
    generatedDir: genDir,
    generatedWebPassword,
    missingTailscaleKey,
  };
}
