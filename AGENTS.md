# AGENTS.md

<!-- void-machine:begin -->

## Void Machine (managed by `void-machine init`)

Shared doctrine active in this project:

- `void` — universal craftsman skills (TDD, TypeScript strict, hexagonal, DDD, ...)
- `harness-monorepo` — Turborepo monorepo conventions
- `harness-react` — React 19 + shadcn/Radix + accessibility
- `harness-nextjs` — Next.js 16 App Router conventions
- `harness-server` — Server Actions, webhooks, Drizzle, Zod boundaries

### Doctrine — read at the start of every session

@.void/PHILOSOPHY.md
@.void/PROJECT-DOCTRINE.md

`PHILOSOPHY.md` is the universal Void Machine doctrine (managed — overwritten on init). `PROJECT-DOCTRINE.md` holds project-specific rules: context, ADRs, in-flight decisions (yours; init never overwrites what you have written in it).

To capture a new rule, just say it ("ajoute la règle…", "always X here", "never Y"). The `void-learn` workflow classifies project-specific vs universal, proposes the wording, waits for your confirmation, then writes. Never silent.

Every skill is invoked by its name. Codex uses `$void-implement`, `$void-tdd`. Claude Code uses `/void-implement`, `/void-tdd` for local installs; marketplace plugins use `/harness:void-implement`, `/harness:void-tdd`. A skill that composes another names it the same way; use the syntax of the active runtime and installation channel.

### Resume and autonomous selection

Autonomous selection requires an explicit `.void/config.json` `autopilot` declaration with `schemaVersion: 3` and boolean `enabled`. `enabled: false`, an absent block, an older version, invalid or unreadable config refuses dependent autonomous actions. Historical programmes and checkpoint intentions grant no authority; never migrate consent automatically. On continue/start/resume, read the complete checkpoint and the approved plan linked by the native milestone located through `progress.provider/scope/states`. The scope is an opaque native project-and-milestone locator. Verify actual ticket membership, full criteria, blockers and human holds before selection. Reconcile all engaged tickets, PRs, Git and native workers; do not duplicate uncertain workers or stop independent authorized work merely because several tickets are engaged. Refresh affected observations and use the mutable planned list as intent within the authorized scope, preserving human priorities and assignments. The declared progress provider owns mutable execution state. If provider, scope or plan is unavailable, do not infer remote progress; stop only dependent selection. A specific user request governs its named unit. Human holds, protected paths and deployment promotion remain human. Fetch the complete unit before running `void-implement`. `ResumeBundle` composes checkpoint and Git offline; references and intentions are not authorization or fresh proof.

An authorized merge includes routine local synchronization by the coordinator without asking for confirmation again. Verify the branch, remote, and verified merged commit, then fetch and advance the clean local target branch with `git merge --ff-only` to that commit. Stop on local changes, divergence, or an unexpected remote tip; preserve the work. This does not authorize another remote merge, deployment, history rewrite, or changes to shared Git state by commit-only workers. Runtime sandbox and approval controls still apply; never bypass them.

Use `void-orchestrate` to delegate independent research and substantial implementation when native capabilities permit. Keep intent and decisions with the coordinator; an already delegated writer executes its unit once. Publish observed worker lifecycle events for external presentation tools. Preserve existing permissions, independent review and real invocation evidence.

Run `void-machine doctor` to verify the install.

<!-- void-machine:end -->

<!-- Your project-specific guidance goes below. -->

This is the void-starter repo. `CLAUDE.md` imports this file; Codex reads it directly. Keep shared guidance here, never in a second copy.

Read these files in order before writing code:

1. `docs/decisions-log/` -- non-obvious choices, alternatives rejected, do not re-litigate (one immutable record per decision; `docs/DECISIONS.md` is the frozen snapshot that the numbered "ADR NN" references point to)
2. `docs/PATTERNS.md` -- KISS / DRY / SoC + file naming + service layout
3. `docs/ARCHITECTURE.md` -- package boundaries + dependency direction

For specific tasks:

- Touching auth: read `docs/AUTH.md` + the canonical service `packages/auth/`
- Touching cache: read `docs/CACHING.md`
- Touching security: read `docs/SECURITY.md`
- Adding a module: read `docs/MODULES.md` + `_modules/README.md`
- Writing a component: read `apps/web/src/components/_examples/`
- Writing a service: read `packages/auth/` (canonical example)
- Writing or changing agent instructions (`AGENTS.md`, `CLAUDE.md`, skills) or the product foundation docs: read `docs/AGENT-INSTRUCTIONS.md`

## Hard rules

- Match file naming exactly (`Name.tsx`, `Name.helper.ts`, `Name.test.ts`, etc.)
- Service layer never touches DB directly -- always through repository
- Component layer never touches DB -- always through service
- Helpers are pure: no I/O, no side effects
- Use `@repo/core/logger`, never `console.log` in committed code
- Use `@repo/core/env`, never `process.env` directly in business code
- Use typed errors from `@repo/core/errors`, never throw strings
- Use `defineAction` or `defineFormAction` from `@repo/auth` for all Server Actions
- Server Actions live in `apps/<app>/src/actions/`, never in packages
- No em dashes anywhere; no emojis in code/docs/commits
- Read official documentation of any third-party tool before writing its config

## Meta-rules

- Any new convention must be added to the matching `docs/*.md` in the same commit
- Any non-obvious decision (where a credible alternative exists) must be recorded as a new file under `docs/decisions-log/` via `void-machine decisions new`; never edit `docs/DECISIONS.md` or an existing record (supersede it instead)
- Removed concepts must be removed from the docs at the same time
- Unit tests run through `bun run test` from the root (Turborepo fans out to each workspace's own vitest config); `bunx vitest run` only works from inside a package, never from the root, where it would collect the Playwright specs and the jsdom suites with no environment
- E2E tests run through `bun run test:e2e` from `apps/web`; do not skip TDD when adding business logic

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
