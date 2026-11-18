#!/usr/bin/env node
// skillify CLI 0.1.0. Generated from apps/cli; do not edit. Usage: node .skillify/cli.mjs help

// src/commands/doctor.ts
import { existsSync as existsSync3 } from "node:fs";
import { join as join4 } from "node:path";

// ../../packages/core/src/hash.ts
var encoder = new TextEncoder();
async function sha256Hex(data) {
  let bytes = typeof data == "string" ? encoder.encode(data) : data, digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function bundleHash(files) {
  let lines = [...files].sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0).map((file) => `${file.path}\0${file.sha256}
`).join("");
  return sha256Hex(lines);
}
async function hashFiles(files) {
  let hashed = await Promise.all(
    files.map(async (file) => {
      let bytes = typeof file.content == "string" ? encoder.encode(file.content) : file.content;
      return { path: file.path, sha256: await sha256Hex(bytes), size: bytes.byteLength };
    })
  );
  return { hash: await bundleHash(hashed), files: hashed };
}

// ../../packages/core/src/lint.ts
var LIMITS = {
  nameLength: 64,
  descriptionLength: 1024,
  /** Descriptions sit in every session's context; short ones keep the per-repo budget small. */
  descriptionSoft: 400,
  skillMdLines: 500,
  fileBytes: 512 * 1024,
  bundleBytes: 4 * 1024 * 1024,
  files: 100
}, SKILL_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// ../../packages/core/src/protocol.ts
var TARGET_DIRS = {
  agents: ".agents/skills",
  claude: ".claude/skills"
};
var CONFIG_PATH = ".skillify/config.json", LOCK_PATH = ".skillify/lock.json";

// ../../packages/core/src/render.ts
var AGENTS_START = "<!-- skillify:start -->", AGENTS_END = "<!-- skillify:end -->";
function mergeAgentsMd(existing, block) {
  if (!existing?.trim()) return `# Agent guide

${block}
`;
  let start = existing.indexOf(AGENTS_START), end = existing.indexOf(AGENTS_END);
  return start !== -1 && end > start ? existing.slice(0, start) + block + existing.slice(end + AGENTS_END.length) : `${existing.replace(/\s*$/, "")}

${block}
`;
}

// src/apply.ts
import { copyFileSync, existsSync as existsSync2, readFileSync as readFileSync2, rmSync } from "node:fs";
import { join as join2 } from "node:path";
import { fileURLToPath } from "node:url";

// src/repo.ts
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";

// src/ui.ts
var VERSION = "0.1.0", color = process.stdout.isTTY && !process.env.NO_COLOR, paint = (code) => (text) => color ? `\x1B[${code}m${text}\x1B[0m` : text, bold = paint(1), dim = paint(2), red = paint(31), green = paint(32), yellow = paint(33), cyan = paint(36);
var CliError = class extends Error {
  constructor(message, code = 1) {
    super(message);
    this.code = code;
  }
  code;
};
function parseArgs(argv, booleans) {
  let positionals = [], flags = {};
  for (let index = 0; index < argv.length; index++) {
    let arg = argv[index];
    if (arg === "-h" && (arg = "--help"), !arg.startsWith("--")) {
      positionals.push(arg);
      continue;
    }
    let [name, inline] = arg.slice(2).split(/=(.*)/s);
    if (name.startsWith("no-")) flags[name.slice(3)] = !1;
    else if (inline !== void 0) flags[name] = inline;
    else if (booleans.includes(name) || name === "help") flags[name] = !0;
    else {
      let value = argv[index + 1];
      if (value === void 0 || value.startsWith("--")) throw new CliError(`--${name} needs a value.`);
      flags[name] = value, index++;
    }
  }
  return { command: positionals.shift() ?? "help", positionals, flags };
}
function str(flags, name) {
  let value = flags[name];
  return typeof value == "string" ? value : void 0;
}
function table(rows) {
  let widths = [], visible = (text) => text.replace(/\x1b\[\d+m/g, "").length;
  for (let row of rows) row.forEach((cell, i) => widths[i] = Math.max(widths[i] ?? 0, visible(cell)));
  return rows.map((row) => row.map((cell, i) => i === row.length - 1 ? cell : cell + " ".repeat(widths[i] - visible(cell))).join("  ")).join(`
`);
}

// src/repo.ts
function git(root, ...args) {
  try {
    return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || void 0;
  } catch {
    return;
  }
}
function findRoot(cwd = process.cwd()) {
  return git(cwd, "rev-parse", "--show-toplevel") ?? cwd;
}
function gitInfo(root) {
  return { commit: git(root, "rev-parse", "HEAD"), branch: git(root, "rev-parse", "--abbrev-ref", "HEAD") };
}
function remoteName(root) {
  let url = git(root, "remote", "get-url", "origin"), match = url && /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/.exec(url);
  return match ? `${match[1]}/${match[2]}`.toLowerCase() : void 0;
}
function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw new CliError(`${path} isn't valid JSON: ${error.message}`);
  }
}
function writeText(path, content) {
  mkdirSync(dirname(path), { recursive: !0 }), writeFileSync(path, content);
}
var writeJson = (path, value) => writeText(path, JSON.stringify(value, null, 2) + `
`);
function readConfig(root) {
  return readJson(join(root, CONFIG_PATH));
}
function requireConfig(root) {
  let config = readConfig(root);
  if (!config) throw new CliError(`This repo has no ${CONFIG_PATH}. Install it first: Skillify \u2192 your repository \u2192 Install.`);
  return config;
}
function readLock(root) {
  return readJson(join(root, LOCK_PATH));
}
function walk(dir, base = dir) {
  let out = [];
  for (let entry of readdirSync(dir, { withFileTypes: !0 })) {
    let full = join(dir, entry.name);
    entry.isDirectory() ? out.push(...walk(full, base)) : entry.isFile() && out.push({ path: relative(base, full).split(sep).join("/"), content: readFileSync(full) });
  }
  return out;
}
async function diskHash(dir) {
  return existsSync(dir) ? (await hashFiles(walk(dir))).hash : null;
}
function skillDir(root, target, slug) {
  let base = TARGET_DIRS[target];
  if (!base || !Object.hasOwn(TARGET_DIRS, target)) throw new CliError(`Unknown install target "${target}".`);
  if (!SKILL_NAME.test(slug) || slug.length > 64) throw new CliError(`Refusing to use "${slug}" as a skill directory name.`);
  return join(root, base, slug);
}
async function skillOnDisk(root, targets, slug, expected) {
  let hashes = [];
  for (let target of targets) {
    let hash = await diskHash(skillDir(root, target, slug));
    hash && hashes.push(hash);
  }
  return hashes.length === 0 ? null : hashes.find((hash) => hash !== expected) ?? hashes[0];
}

// src/paths.ts
function isSafeRelative(path) {
  return !path || path.startsWith("/") || path.includes("\\") || path.includes("\0") ? !1 : path.split("/").every((part) => part !== "" && part !== "." && part !== "..");
}

// src/apply.ts
var CLI_PATH = ".skillify/cli.mjs", HOOK_COMMAND = 'node "$CLAUDE_PROJECT_DIR/.skillify/cli.mjs" hook', ALL_TARGETS = ["agents", "claude"];
function writeSkill(root, targets, skill) {
  for (let target of targets) {
    let dir = skillDir(root, target, skill.slug);
    rmSync(dir, { recursive: !0, force: !0 });
    for (let file of skill.files)
      isSafeRelative(file.path) && writeText(join2(dir, file.path), file.content);
  }
}
function removeSkill(root, targets, slug) {
  for (let target of targets) rmSync(skillDir(root, target, slug), { recursive: !0, force: !0 });
}
function ensureUsageHook(root) {
  let path = join2(root, ".claude/settings.json"), settings = readJson(path) ?? {};
  settings.hooks ??= {};
  let post = settings.hooks.PostToolUse ??= [];
  return post.some((entry) => entry?.hooks?.some?.((hook2) => typeof hook2?.command == "string" && hook2.command.includes(".skillify/cli.mjs"))) ? !1 : (post.push({ matcher: "Skill", hooks: [{ type: "command", command: HOOK_COMMAND, timeout: 5 }] }), writeJson(path, settings), !0);
}
async function applyBundle(root, bundle, previous, options = {}) {
  let { force = !1, dryRun = !1 } = options, changes = [], wrote = [], skills = {}, targets = bundle.targets, droppedTargets = (previous?.targets ?? []).filter((t) => !targets.includes(t));
  for (let skill of bundle.skills) {
    let locked = previous?.skills[skill.slug], onDisk = await skillOnDisk(root, targets, skill.slug, locked?.hash ?? skill.hash), entry = { version: skill.version, versionId: skill.versionId, hash: skill.hash, files: skill.files.map((f) => f.path).sort() }, complete = targets.every((t) => existsSync2(skillDir(root, t, skill.slug)));
    if (locked && onDisk && onDisk !== locked.hash && !force) {
      changes.push({ slug: skill.slug, kind: "kept-modified", from: locked.version, to: skill.version }), skills[skill.slug] = locked;
      continue;
    }
    if (!locked && onDisk && onDisk !== skill.hash && !force) {
      changes.push({ slug: skill.slug, kind: "kept-unmanaged", to: skill.version });
      continue;
    }
    let same = onDisk === skill.hash && complete;
    !same && !dryRun && writeSkill(root, targets, skill);
    let kind = same ? "unchanged" : onDisk ? "updated" : "added";
    changes.push({ slug: skill.slug, kind, from: locked?.version, to: skill.version }), skills[skill.slug] = entry, !dryRun && droppedTargets.length && removeSkill(root, droppedTargets, skill.slug);
  }
  let assigned = new Set(bundle.skills.map((s) => s.slug));
  for (let [slug, locked] of Object.entries(previous?.skills ?? {})) {
    if (assigned.has(slug)) continue;
    let oldTargets = previous.targets, onDisk = await skillOnDisk(root, oldTargets, slug, locked.hash);
    if (onDisk && onDisk !== locked.hash && !force) {
      changes.push({ slug, kind: "kept-removed", from: locked.version });
      continue;
    }
    dryRun || removeSkill(root, ALL_TARGETS, slug), onDisk && changes.push({ slug, kind: "removed", from: locked.version });
  }
  let lock = {
    protocol: 1,
    repo: bundle.repo,
    syncedAt: bundle.generatedAt,
    targets,
    skills: Object.fromEntries(Object.entries(skills).sort(([a], [b]) => a.localeCompare(b)))
  };
  if (dryRun) return { changes, wrote, lock };
  let agentsPath = join2(root, "AGENTS.md"), existing = existsSync2(agentsPath) ? readFileSync2(agentsPath, "utf8") : null, merged = mergeAgentsMd(existing, bundle.agentsBlock);
  merged !== existing && (writeText(agentsPath, merged), wrote.push("AGENTS.md")), targets.includes("claude") && !existsSync2(join2(root, "CLAUDE.md")) && (writeText(join2(root, "CLAUDE.md"), `@AGENTS.md
`), wrote.push("CLAUDE.md"));
  let configPath = join2(root, CONFIG_PATH);
  JSON.stringify(readJson(configPath)) !== JSON.stringify(bundle.config) && (writeJson(configPath, bundle.config), wrote.push(CONFIG_PATH)), writeJson(join2(root, LOCK_PATH), lock), wrote.push(LOCK_PATH);
  let self = options.selfPath ?? fileURLToPath(import.meta.url), cliTarget = join2(root, CLI_PATH);
  return self !== cliTarget && existsSync2(self) && (existsSync2(cliTarget) ? readFileSync2(cliTarget, "utf8") : null) !== readFileSync2(self, "utf8") && (copyFileSync(self, cliTarget), wrote.push(CLI_PATH)), bundle.config.usage && targets.includes("claude") && ensureUsageHook(root) && wrote.push(".claude/settings.json"), { changes, wrote, lock };
}

// src/credentials.ts
import { chmodSync, mkdirSync as mkdirSync2, readFileSync as readFileSync3, writeFileSync as writeFileSync2 } from "node:fs";
import { homedir } from "node:os";
import { dirname as dirname2, join as join3 } from "node:path";
function credentialsPath() {
  let base = process.env.XDG_CONFIG_HOME || join3(homedir(), ".config");
  return join3(base, "skillify", "credentials.json");
}
function read() {
  try {
    let parsed = JSON.parse(readFileSync3(credentialsPath(), "utf8"));
    return parsed?.servers ? parsed : { servers: {} };
  } catch {
    return { servers: {} };
  }
}
var key = (server) => new URL(server).origin;
function tokenFor(server) {
  let origin = key(server), envToken = process.env.SKILLIFY_TOKEN;
  if (envToken && origin === trustedEnvOrigin()) return { token: envToken, source: "SKILLIFY_TOKEN" };
  let saved = read().servers[origin];
  return saved ? { token: saved.token, source: credentialsPath() } : null;
}
function trustedEnvOrigin() {
  let configured = process.env.SKILLIFY_SERVER;
  try {
    return new URL(configured || "https://skillify.yogan.dev").origin;
  } catch {
    return "https://skillify.yogan.dev";
  }
}
function saveToken(server, token, email) {
  let path = credentialsPath(), creds = read();
  creds.servers[key(server)] = { token, email }, mkdirSync2(dirname2(path), { recursive: !0, mode: 448 }), writeFileSync2(path, JSON.stringify(creds, null, 2) + `
`, { mode: 384 }), chmodSync(path, 384);
}

// src/http.ts
async function api(server, path, options = {}) {
  let headers = { Accept: "application/json", "User-Agent": `skillify-cli/${VERSION}` }, { auth = {} } = options;
  auth.token ? headers.Authorization = `Bearer ${auth.token}` : auth.installToken && (headers.Authorization = `Install ${auth.installToken}`), auth.ingestKey && (headers["X-Skillify-Key"] = auth.ingestKey), options.body !== void 0 && (headers["Content-Type"] = "application/json");
  let url = new URL(path, server.endsWith("/") ? server : server + "/"), response;
  try {
    response = await fetch(url, {
      method: options.method ?? (options.body === void 0 ? "GET" : "POST"),
      headers,
      body: options.body === void 0 ? void 0 : JSON.stringify(options.body),
      signal: AbortSignal.timeout(options.timeoutMs ?? 3e4)
    });
  } catch (error) {
    throw new CliError(`Couldn't reach ${url.origin} (${error.message}). Check the server address and your connection.`);
  }
  let text = await response.text(), data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
  }
  if (!response.ok) {
    let message = data?.message ?? `${response.status} ${response.statusText}`;
    throw new CliError(`${url.origin} said: ${message}`);
  }
  return data;
}

// src/commands/doctor.ts
async function doctor(_args) {
  let root = findRoot(), failed = 0, check = (ok, label, fix = "") => {
    ok === !0 ? console.log(`${green("\u2713")} ${label}`) : ok === "warn" ? console.log(`${yellow("!")} ${label}${fix ? dim(` \u2014 ${fix}`) : ""}`) : (failed++, console.log(`${red("\u2717")} ${label}${fix ? dim(` \u2014 ${fix}`) : ""}`));
  };
  console.log(bold(`Checking ${root}`));
  let [major] = process.versions.node.split(".").map(Number);
  check((major ?? 0) >= 20, `Node.js ${process.versions.node}`, "Skillify needs Node.js 20 or newer");
  let config = readConfig(root);
  if (check(!!config, CONFIG_PATH, "install the repo from Skillify \u2192 Repository \u2192 Install"), !config) throw new CliError("", 1);
  check(existsSync3(join4(root, CLI_PATH)), CLI_PATH, "run sync to restore it");
  let lock = readLock(root);
  check(lock ? !0 : "warn", `${LOCK_PATH}${lock ? ` (${Object.keys(lock.skills).length} skills)` : ""}`, "run sync");
  for (let target of lock?.targets ?? []) check(existsSync3(join4(root, TARGET_DIRS[target])), TARGET_DIRS[target], "run sync");
  let health = await api(config.server, "/api/v1/health", { timeoutMs: 8e3 }).catch((e) => e);
  check(!(health instanceof Error), `Server ${config.server}`, health instanceof Error ? health.message : "");
  let token = tokenFor(config.server);
  if (!token) check("warn", "No personal token", "sync and remote status need one: node .skillify/cli.mjs login");
  else {
    let me = await api(config.server, "/api/v1/me", { auth: { token: token.token }, timeoutMs: 8e3 }).catch((e) => e);
    check(!(me instanceof Error), me instanceof Error ? `Token from ${token.source}` : `Token for ${me.user.email} (${me.scope}) from ${token.source}`, me instanceof Error ? me.message : "");
  }
  let hooked = readJson(join4(root, ".claude/settings.json"))?.hooks?.PostToolUse?.some((e) => e.hooks?.some((h) => h.command?.includes(".skillify/cli.mjs"))) ?? !1;
  if (check(hooked || !config.usage ? !0 : "warn", config.usage ? "Usage hook in .claude/settings.json" : "Usage reporting is off", "run sync to add it"), failed) throw new CliError("", 1);
}

// src/commands/hook.ts
async function readStdin(limit = 256 * 1024) {
  if (process.stdin.isTTY) return "";
  let chunks = [], size = 0;
  for await (let chunk of process.stdin) {
    if (size += chunk.length, size > limit) break;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}
function skillFromHook(payload) {
  if (payload?.tool_name && payload.tool_name !== "Skill") return null;
  let input = payload?.tool_input ?? {}, raw = input.skill ?? input.command ?? input.name;
  return typeof raw != "string" ? null : raw.trim().replace(/^\//, "").split(/\s/)[0].toLowerCase() || null;
}
async function hook() {
  try {
    let payload = JSON.parse(await readStdin() || "{}"), skill = skillFromHook(payload);
    if (!skill) return;
    let root = findRoot(typeof payload.cwd == "string" ? payload.cwd : process.cwd()), config = readConfig(root);
    if (!config?.usage) return;
    let lock = readLock(root), slug = skill.includes(":") ? skill.split(":").pop() : skill;
    if (!lock?.skills[slug]) return;
    await fetch(new URL("/api/v1/usage", config.server), {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Skillify-Key": config.ingestKey, "User-Agent": `skillify-cli/${VERSION}` },
      body: JSON.stringify({ repo: config.repo, events: [{ skill: slug, at: (/* @__PURE__ */ new Date()).toISOString() }] }),
      signal: AbortSignal.timeout(1500)
    });
  } catch {
  }
}

// src/report.ts
async function buildReport(root, config, lock) {
  let skills = [];
  for (let [slug, locked] of Object.entries(lock?.skills ?? {})) {
    let hash = await skillOnDisk(root, lock.targets, slug, locked.hash);
    hash && skills.push({ slug, hash, syncedHash: locked.hash });
  }
  return { repo: config.repo, ...gitInfo(root), cliVersion: VERSION, skills };
}
async function sendReport(root, config, lock) {
  try {
    let report = await buildReport(root, config, lock);
    return await api(config.server, `/api/v1/repos/${config.repo}/report`, { auth: { ingestKey: config.ingestKey }, body: report, timeoutMs: 1e4 }), !0;
  } catch {
    return !1;
  }
}

// src/summary.ts
var LABEL = {
  added: (c) => `${green("+")} ${c.slug} ${dim(`v${c.to}`)}`,
  updated: (c) => `${green("~")} ${c.slug} ${dim(c.from && c.from !== c.to ? `v${c.from} \u2192 v${c.to}` : `v${c.to} (re-rendered)`)}`,
  unchanged: (c) => `  ${c.slug} ${dim(`v${c.to}`)}`,
  removed: (c) => `${red("-")} ${c.slug} ${dim("no longer assigned")}`,
  "kept-modified": (c) => `${yellow("!")} ${c.slug} ${yellow("edited locally, not overwritten")} ${dim("(--force to replace, or propose the edit in Skillify)")}`,
  "kept-unmanaged": (c) => `${yellow("!")} ${c.slug} ${yellow("a different copy is already here, not overwritten")} ${dim("(--force to replace)")}`,
  "kept-removed": (c) => `${yellow("!")} ${c.slug} ${yellow("unassigned but edited locally, left in place")}`
};
function printChanges(changes, { verbose = !1 } = {}) {
  let shown = verbose ? changes : changes.filter((c) => c.kind !== "unchanged");
  for (let change of shown) console.log(LABEL[change.kind](change));
  let unchanged = changes.filter((c) => c.kind === "unchanged").length;
  !verbose && unchanged && console.log(dim(`  ${unchanged} skill${unchanged === 1 ? "" : "s"} already up to date`));
}
var hasConflicts = (changes) => changes.some((c) => c.kind.startsWith("kept-"));
function commitHint(wrote, changes) {
  (changes.some((c) => c.kind === "added" || c.kind === "updated" || c.kind === "removed") || wrote.length > 1) && (console.log(`
${bold("Next:")} commit these files so everyone gets the same skills:`), console.log(dim('  git add AGENTS.md CLAUDE.md .skillify .agents .claude && git commit -m "Update agent skills"')));
}

// src/commands/install.ts
async function install({ flags }) {
  let server = str(flags, "server"), installToken = str(flags, "install-token");
  if (!server || !installToken) throw new CliError("Usage: skillify install --server <url> --install-token <token>. Get the command from Skillify \u2192 your repository \u2192 Install.");
  let root = findRoot(), bundle = await api(server, "/api/v1/install/bundle", { auth: { installToken } }), remote = remoteName(root);
  if (remote && remote !== bundle.repo && !flags.force)
    throw new CliError(`This checkout's origin is ${remote}, but the link installs ${bundle.repo}. Run it in the right repo, or pass --force.`);
  console.log(`${bold("Installing")} ${bundle.repo} ${dim(`from ${server}`)} ${dim(`into ${root}`)}`);
  let result = await applyBundle(root, bundle, readLock(root), { force: !!flags.force });
  printChanges(result.changes, { verbose: !0 }), result.wrote.length && console.log(dim(`
Also wrote: ${result.wrote.join(", ")}`)), await sendReport(root, bundle.config, result.lock), console.log(dim(`Skills are in ${bundle.targets.map((t) => TARGET_DIRS[t]).join(" and ")}. Agents pick them up the next time they start in this repo.`)), console.log(dim("Later: node .skillify/cli.mjs sync (needs a token: node .skillify/cli.mjs login)")), commitHint(result.wrote, result.changes);
}

// src/commands/login.ts
import { createInterface } from "node:readline/promises";
async function prompt(question) {
  if (!process.stdin.isTTY) {
    let chunks = [];
    for await (let chunk of process.stdin) chunks.push(chunk);
    return Buffer.concat(chunks).toString("utf8").trim();
  }
  let rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(question)).trim();
  } finally {
    rl.close();
  }
}
async function login({ flags }) {
  let server = str(flags, "server") ?? readConfig(findRoot())?.server ?? process.env.SKILLIFY_SERVER;
  if (!server) throw new CliError("Which Skillify? Run inside an installed repo, or pass --server https://skillify.example.com.");
  console.log(`Make a token at ${bold(`${new URL(server).origin}/app/settings/tokens`)} (write scope lets sync and MCP change things).`);
  let token = str(flags, "token") ?? await prompt("Paste the token: ");
  if (!token.startsWith("sk_")) throw new CliError("That doesn't look like a Skillify token (they start with sk_).");
  let me = await api(server, "/api/v1/me", { auth: { token } });
  saveToken(server, token, me.user.email), console.log(green(`Signed in as ${me.user.name ?? me.user.email}`) + dim(` (${me.scope} token, saved to ${credentialsPath()})`));
}

// src/commands/status.ts
var PAINT = {
  current: green,
  modified: yellow,
  missing: red,
  behind: yellow,
  new: yellow,
  removed: yellow
}, HINT = {
  current: "",
  modified: "edited here since the last sync; propose the change in Skillify or sync --force",
  missing: "deleted locally; sync restores it",
  behind: "a newer render is available; sync",
  new: "newly assigned; sync",
  removed: "no longer assigned; sync removes it"
};
async function status({ flags }) {
  let root = findRoot(), config = requireConfig(root), lock = readLock(root), token = tokenFor(config.server), bundle = null, remoteError = null;
  if (token && flags.remote !== !1)
    try {
      bundle = await api(config.server, `/api/v1/repos/${config.repo}/bundle`, { auth: { token: token.token }, timeoutMs: 15e3 });
    } catch (error) {
      remoteError = error.message;
    }
  let rows = [], remote = new Map(bundle?.skills.map((s) => [s.slug, s]));
  for (let [slug, locked] of Object.entries(lock?.skills ?? {})) {
    let onDisk = await skillOnDisk(root, lock.targets, slug, locked.hash), wanted = remote.get(slug), state = onDisk ? onDisk !== locked.hash ? "modified" : "current" : "missing";
    state === "current" && bundle && (state = wanted ? wanted.hash !== locked.hash ? "behind" : "current" : "removed"), rows.push({ slug, state, version: locked.version, latest: wanted?.latestVersion ?? null, pinned: wanted?.pinned ?? !1 });
  }
  for (let skill of bundle?.skills ?? [])
    lock?.skills[skill.slug] || rows.push({ slug: skill.slug, state: "new", version: null, latest: skill.latestVersion, pinned: skill.pinned });
  rows.sort((a, b) => a.slug.localeCompare(b.slug));
  let clean = rows.every((row) => row.state === "current"), reported = await sendReport(root, config, lock);
  if (flags.json ? console.log(JSON.stringify({ repo: config.repo, server: config.server, checkedRemote: !!bundle, clean, reported, skills: rows }, null, 2)) : (console.log(`${bold(config.repo)} ${dim(config.server)}`), rows.length === 0 ? console.log(dim("No skills installed yet. Run: node .skillify/cli.mjs sync")) : console.log(
    table(
      rows.map((row) => [
        PAINT[row.state](row.state),
        row.slug,
        dim(row.version ? `v${row.version}${row.pinned ? " pinned" : ""}${row.latest && row.latest !== row.version ? ` (v${row.latest} available)` : ""}` : ""),
        dim(HINT[row.state])
      ])
    )
  ), token || console.log(dim(`
Only local edits were checked. Log in (node .skillify/cli.mjs login) to compare with Skillify too.`)), remoteError && console.log(yellow(`
Couldn't compare with Skillify: ${remoteError}`)), clean && rows.length && console.log(green(`
Everything is current.`))), flags.check && !clean) throw new CliError("", 1);
}

// src/commands/sync.ts
function needToken(server) {
  let found = tokenFor(server);
  if (!found)
    throw new CliError(
      `No Skillify token for ${server}. Run \`node .skillify/cli.mjs login\` (make a token in Skillify \u2192 Settings \u2192 Tokens), or set SKILLIFY_TOKEN.`
    );
  return found.token;
}
async function sync({ flags, positionals, command }) {
  let root = findRoot(), config = readConfig(root), server = str(flags, "server") ?? config?.server ?? process.env.SKILLIFY_SERVER, repo = positionals[0] ?? config?.repo ?? remoteName(root);
  if (!server) throw new CliError("Which Skillify? Pass --server https://skillify.example.com (or set SKILLIFY_SERVER).");
  if (!repo) throw new CliError(`Which repository? Run \`skillify ${command} owner/name\`.`);
  let token = needToken(server), bundle = await api(server, `/api/v1/repos/${repo}/bundle`, { auth: { token } }), dryRun = !!flags["dry-run"], result = await applyBundle(root, bundle, readLock(root), { force: !!flags.force, dryRun });
  console.log(`${bold(dryRun ? "Would sync" : "Synced")} ${bundle.repo} ${dim(`(${bundle.skills.length} skills)`)}`), printChanges(result.changes, { verbose: !!flags.verbose }), !dryRun && (result.wrote.length > 1 && console.log(dim(`Also wrote: ${result.wrote.filter((w) => w !== ".skillify/lock.json").join(", ")}`)), await sendReport(root, bundle.config, result.lock), hasConflicts(result.changes) && console.log(yellow(`
Some skills were left alone because they were edited here. See above.`)), commitHint(result.wrote, result.changes));
}

// src/main.ts
var HELP = `${bold("skillify")} ${dim(VERSION)} \u2014 agent skills for this repository

${bold("Usage")}  node .skillify/cli.mjs <command> [options]

${bold("Commands")}
  sync [--dry-run] [--force]   Update skills, AGENTS.md and the lock to what Skillify says
  status [--check] [--json]    Show local edits and pending updates (--check exits 1 unless current)
  login [--token sk_\u2026]         Save a personal token for this repo's Skillify
  doctor                       Check config, token, server and hook
  init [owner/name] --server   Set up a repo that has no .skillify/ yet (needs a token)
  install --server --install-token
                               What the install link runs; you rarely call it yourself
  hook                         Claude Code usage hook (reads JSON on stdin)

${bold("Environment")}
  SKILLIFY_TOKEN   personal token (instead of login)   NO_COLOR   plain output
`, COMMANDS = {
  install,
  sync,
  init: sync,
  status,
  login,
  doctor,
  hook,
  version: async () => console.log(VERSION),
  help: async () => console.log(HELP)
};
process.stdout.on("error", (error) => {
  throw error.code === "EPIPE" && process.exit(process.exitCode ?? 0), error;
});
async function main() {
  let args = parseArgs(process.argv.slice(2), ["dry-run", "force", "check", "json", "verbose", "remote"]);
  args.flags.version && (args.command = "version");
  let run = COMMANDS[args.command];
  if (!run || args.flags.help) {
    console.log(HELP), run || (process.exitCode = 1);
    return;
  }
  await run(args);
}
main().catch((error) => {
  if (error instanceof CliError) {
    error.message && console.error(red(error.message)), process.exitCode = error.code;
    return;
  }
  console.error(red(`skillify: ${error?.stack ?? error}`)), process.exitCode = 1;
});
