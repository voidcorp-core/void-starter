# Agent instructions and foundation docs

How a VoidCorp repository tells coding agents what to do, and how it keeps its
product foundation documents. One repository serves Claude Code and Codex at the
same time; this guide is written for that case.

**Verified on 2026-12-16** against the primary sources listed at the end. Agent
runtimes change fast: re-check a source before relying on a number from this
page, and update the date when you do.

---

## 1. One source of truth: `AGENTS.md`

- `AGENTS.md` at the repository root holds every instruction that applies to all
  agents. It is an open format (agents.md, now under the Linux Foundation's
  Agentic AI Foundation) and Codex reads it natively.
- `CLAUDE.md` holds only an import of `AGENTS.md`, plus the few lines that apply
  to Claude Code alone (slash commands, Claude-only tools).

```markdown
# CLAUDE.md

<!-- void-machine:begin -->

@AGENTS.md

<!-- void-machine:end -->

<!-- Shared guidance lives in AGENTS.md. Add here only Claude Code lines. -->
```

**Why the import, and not two files:**

1. **A `CLAUDE.md` turns off Claude Code's native `AGENTS.md` reading.** Since
   Claude Code 2.1.277 the default mode (`claude-md-or-agents-md`) reads
   `AGENTS.md` only when no `CLAUDE.md`, `.claude/CLAUDE.md` or `CLAUDE.local.md`
   exists. Any repository with a `CLAUDE.md` must import `AGENTS.md` explicitly.
2. **Two copies drift.** A rule fixed in one file and not the other is half
   fixed. In this repository, before 2026-12-16, every hard rule lived in
   `CLAUDE.md`, so Codex never saw them.
3. **Do not also switch Claude Code to `claude-md-and-agents-md`** while
   importing: the content would load twice.

The `void-machine:begin` / `end` markers belong to `void-machine init`. Never
edit inside them; write project guidance below the
`<!-- Your project-specific guidance goes below. -->` marker of `AGENTS.md`.

---

## 2. What goes in the root file

Put only what an agent cannot work out by reading the code:

| Keep in `AGENTS.md`                                          | Example                                                                                     |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| Exact commands, including one test and one file              | `bun run test`, `pnpm test -t "name"`                                                       |
| What "done" means, and how to verify it                      | "`pnpm verify` is green; UI checked at 390 px and desktop"                                  |
| Places where the code misleads, with the cost that taught it | "`import.meta.env.X` is replaced at build time; a key leaked on 2026-08-21"                 |
| Decisions that are not visible in the code                   | "Registry pinned by a constant, not an env var, because..."                                 |
| Where the authority documents are, and their order           | "Read `docs/VISION.md` before any product decision"                                         |
| A transition note when the code lags the docs                | "The docs describe the new product; the code still serves the old one until the plan lands" |

Move everything else out:

| Content                                         | Where it goes                                                                                 |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Architecture and file layout the agent can read | Nowhere, or `docs/ARCHITECTURE.md` for what the code does not show                            |
| A rule that must always hold                    | A hook, a lint rule or CI. Instructions are guidance, not enforcement                         |
| A repeated procedure                            | A skill                                                                                       |
| A rule for one part of the tree                 | A nested `AGENTS.md` in that folder (Codex); `.claude/rules/*.md` with `paths:` (Claude Code) |
| Style the formatter already enforces            | The formatter config                                                                          |
| Project rules with their reason                 | `.void/PROJECT-DOCTRINE.md`                                                                   |

**Add a rule only after the same mistake happened twice.** Both vendors give this
advice. A rule nobody needed is context that every session pays for.

---

## 3. Size

- **Claude Code** recommends under 200 lines per `CLAUDE.md`, and warns at
  40,000 characters. Imports do not save context: an imported file costs the
  same as inline text.
- **Codex** joins every `AGENTS.md` from the Git root down to the working
  directory and stops at `project_doc_max_bytes`, 32 KiB by default. Content past
  the limit is dropped silently.

Measure before committing:

```bash
wc -l AGENTS.md CLAUDE.md && wc -c AGENTS.md
```

---

## 4. Writing style

1. **Imperative and checkable.** "Run `bun run test` from the root", not "make
   sure tests pass".
2. **No emphasis by capitals.** `IMPORTANT`, `NEVER` in capitals and similar
   devices make current models over-apply a rule. Say the rule plainly, and give
   its reason.
3. **One rule, one reason.** A rule without its reason gets broken at the first
   edge case, or followed where it no longer applies.
4. **One term per concept**, the same in the code, the docs and the
   instructions.
5. **No contradictions.** When two rules collide, say which one wins.
6. **No dates that rot.** "Since 2026-12-16" is a fact; "recently" is not.

---

## 5. Layers in a VoidCorp repository

```
AGENTS.md                     managed block (void-machine) + project guidance
CLAUDE.md                     @AGENTS.md + Claude-only lines
.void/PHILOSOPHY.md           universal doctrine, managed by void-machine
.void/PROJECT-DOCTRINE.md     project rules: context, vocabulary, rule + why + enforced by
docs/ARCHITECTURE.md          what the code does not show at a glance
docs/                         foundation docs, specs, plans, audits (section 7)
.agents/skills/, .claude/skills/   skills (section 6)
```

Each fact has one owner. The other files point to it.

**Known gap, to verify per runtime:** the managed block imports doctrine with
`@path` lines. Claude Code expands them. Codex documents no import syntax, so it
may see only the bare path. Until void-machine settles this, a rule that Codex
must follow cannot live only in an imported file.

---

## 6. Skills

A skill is a folder with a `SKILL.md`, an open format read by Claude Code, Codex
and ChatGPT.

- **Frontmatter for portability:** `name` (1 to 64 characters, lowercase letters,
  digits and hyphens, identical to the folder name) and `description` (up to
  1,024 characters, third person, saying what the skill does and when to use
  it). Runtime-specific fields are allowed, but a shared skill must work without
  them.
- **Name the task.** Codex now lists skills by name only in its initial context,
  so the name must say what the skill does.
- **Progressive disclosure.** The description is always loaded, the body when the
  skill triggers, references only when the body points to them. Keep the body
  under 500 lines; keep references one level deep; give a reference over 100
  lines a table of contents.
- **One job per skill**, with explicit inputs, outputs and a check.
- **Folders differ by runtime.** Claude Code reads `.claude/skills/`, Codex
  reads `.agents/skills/`. Keep one source and let `void-machine` link it; never
  maintain two copies.
- **Test it.** Write a few evaluation prompts before the skill, and run them
  after each change.

---

## 7. Foundation docs

Instruction files tell an agent how to work. Foundation docs tell it what the
product is. Without them, an agent fills the gap with generic assumptions.

| Document                         | Holds                                                                                                  | Lifecycle                                                                   |
| -------------------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| `docs/VISION.md`                 | What the product is, for whom, its non-goals, its principles, the decisions taken (dated, with reason) | Revised in place, with a dated revision log                                 |
| `docs/DISTRIBUTION.md`           | How users arrive, the funnel, the channels, what is measured                                           | Revised in place, with a dated revision log                                 |
| `docs/specs/<topic>.md`          | What is built and why, the alternatives rejected, the exit criterion                                   | Durable, revised in place                                                   |
| `docs/plans/YYYY-MM-<topic>.md`  | How and in what order                                                                                  | Dated, never rewritten: a new plan replaces it                              |
| `docs/audits/YYYY-MM-<topic>.md` | Facts observed at a date                                                                               | Dated, never rewritten                                                      |
| `.agents/product-marketing.md`   | Brief derived from the foundation, read first by marketing skills                                      | Updated in the same commit as any positioning change, with a changelog line |

Rules:

1. **The foundation outranks the session.** A decision taken in conversation is
   not real until it is written here.
2. **A revision is explicit.** Date it, give its reason, and replace the passage
   it contradicts. The previous version stays in Git history.
3. **No invented numbers.** A threshold or a duration that was not measured is
   not written. Write "set after 30 days of measurement" instead.
4. **Say when the code lags.** During a transition, the root `AGENTS.md` says so
   in one paragraph, so an agent neither "fixes" the code outside the plan nor
   rewrites the docs to match the old code.
5. **A derived brief never leads.** When it disagrees with the foundation, the
   foundation wins and the brief is corrected.

---

## 8. Migrating an existing repository

1. Measure the current files (`wc -l`, `wc -c`).
2. Run `void-machine init` (or `update`) so the managed blocks are current.
3. Move every shared line from `CLAUDE.md` to `AGENTS.md`, below the project
   marker. Leave in `CLAUDE.md` only the import and Claude-only lines.
4. Delete what the agent can read from the code. Move the non-obvious
   architecture to `docs/ARCHITECTURE.md`, procedures to skills, always-hold
   rules to hooks or CI.
5. Deduplicate against `.void/PROJECT-DOCTRINE.md` and `.void/PHILOSOPHY.md`:
   one owner per rule.
6. Check the result: under 200 lines, under 32 KiB for the whole Codex chain,
   and every path it cites exists.
7. Start a fresh session in each runtime and ask it what the project's verify
   command is. A wrong answer means the file did not load.

---

## Sources

Read on 2026-12-16.

- Claude Code, memory and `AGENTS.md`: https://code.claude.com/docs/en/memory
- Claude Code, best practices: https://code.claude.com/docs/en/best-practices
- Claude Code, skills: https://code.claude.com/docs/en/skills
- Anthropic, skill authoring best practices: https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices
- Agent Skills specification: https://agentskills.io/specification
- Codex, `AGENTS.md`: https://learn.chatgpt.com/docs/agent-configuration/agents-md
- Codex, best practices: https://learn.chatgpt.com/guides/best-practices
- Codex, skills: https://learn.chatgpt.com/docs/build-skills
- OpenAI Academy, skills: https://academy.openai.com/public/resources/skills
- The `AGENTS.md` format: https://agents.md
