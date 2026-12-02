import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  canonicalManifest,
  clerkManifest,
  expoManifest,
  minimalManifest,
  mobileOnlyManifest,
} from './__fixtures__/manifest.fixture';
import {
  authProductionPlanDigest,
  createAuthProductionPlan,
  parseAuthProductionContext,
} from './auth-production.service';
import { authProductionStateSchema } from './auth-production.types';
import { createDeliveryPlan, deliveryPlanDigest } from './delivery.service';
import { deliveryStateSchema } from './delivery.types';
import { doctorProject } from './doctor.service';
import {
  createEasProjectPlan,
  easProjectPlanDigest,
  parseEasProjectContext,
} from './eas-project.service';
import { easProjectStateSchema } from './eas-project.types';
import { parseBuildManifest } from './factory.service';
import type { BuildManifest } from './factory.types';
import { renderProject } from './generation.service';
import { serializeCanonicalJson, sha256 } from './integrity.service';
import { createMigrationPlan, migrationPlanDigest } from './migration.service';
import { migrationStateSchema } from './migration.types';
import { applyProvisioning, SimulatedProvisioningAdapter } from './provisioning-apply.service';
import { parseProvisioningHandoffContext } from './provisioning-handoff.service';
import { createProvisioningPlan, parseProvisioningContext } from './provisioning-plan.service';
import { createSourcePublicationPlan } from './source-publication.service';

const temporaryRoots: string[] = [];

const minimalHandoffContext = parseProvisioningHandoffContext({
  schema_version: 1,
  github: {
    owner: 'voidcorp-core',
    owner_kind: 'organization',
    visibility: 'private',
  },
  vercel: {
    team_id: 'team_example',
    region: 'fra1',
  },
});

async function renderTestProject(input: {
  manifest: BuildManifest;
  sourceRoot: string;
  targetRoot: string;
}) {
  return renderProject({
    ...input,
    provisioningContext: minimalHandoffContext,
  });
}

async function writeJson(path: string, value: unknown) {
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

async function createBaseline() {
  const temporaryRoot = await mkdtemp(join(tmpdir(), 'void-starter-generation-test-'));
  temporaryRoots.push(temporaryRoot);

  const sourceRoot = join(temporaryRoot, 'source');
  const targetRoot = join(temporaryRoot, 'generated');
  await mkdir(join(sourceRoot, 'apps/web'), { recursive: true });
  await mkdir(join(sourceRoot, 'tooling/factory'), { recursive: true });
  await mkdir(join(sourceRoot, 'docs'), { recursive: true });
  await mkdir(join(sourceRoot, 'docs/discovery'), { recursive: true });
  await mkdir(join(sourceRoot, 'docs/superpowers/plans'), { recursive: true });
  await mkdir(join(sourceRoot, '.agents'), { recursive: true });
  await mkdir(join(sourceRoot, '.git'), { recursive: true });
  await mkdir(join(sourceRoot, '.void'), { recursive: true });

  await writeJson(join(sourceRoot, 'package.json'), {
    name: 'void-starter',
    private: true,
    workspaces: ['apps/*', 'packages/*', '_modules/*', 'tooling/*'],
  });
  await writeJson(join(sourceRoot, 'knip.json'), {
    workspaces: {
      'packages/config': {
        ignoreDependencies: ['next'],
      },
      'packages/*': {
        project: 'src/**/*.ts',
      },
      'packages/core': {
        ignoreDependencies: ['pino-pretty'],
      },
      'packages/ui': {
        project: 'src/**/*.{ts,tsx,css}',
      },
      'apps/*': {
        entry: ['src/app/**/page.tsx', 'src/app/**/layout.tsx', 'tests/e2e/**/*.spec.ts'],
        project: ['src/**/*.{ts,tsx,css}', 'tests/e2e/**/*.ts'],
      },
      'tooling/*': {
        project: 'src/**/*.ts',
      },
    },
  });
  await writeFile(
    join(sourceRoot, 'biome.json'),
    '{\n  "$schema": "https://biomejs.dev/schemas/2.5.5/schema.json",\n  "extends": ["./packages/config/biome.base.json"]\n}\n',
    'utf8',
  );
  await writeJson(join(sourceRoot, 'apps/web/package.json'), {
    name: '@repo/web',
    private: true,
  });
  for (const [path, name] of [
    ['packages/auth', '@repo/auth'],
    ['packages/core', '@repo/core'],
    ['packages/db', '@repo/db'],
    ['packages/notes', '@repo/notes'],
    ['packages/ui', '@repo/ui'],
    ['_modules/analytics-posthog', '@repo/posthog'],
    ['_modules/email-resend', '@repo/email-resend'],
    ['_modules/observability-sentry', '@repo/sentry'],
    ['_modules/jobs-vercel-workflow', '@repo/jobs-vercel-workflow'],
    ['_modules/storage-r2', '@repo/storage-r2'],
  ]) {
    await mkdir(join(sourceRoot, path), { recursive: true });
    await writeJson(join(sourceRoot, path, 'package.json'), {
      name,
      private: true,
    });
  }
  await writeFile(
    join(sourceRoot, 'packages/core/index.ts'),
    'export const core = true;\n',
    'utf8',
  );
  // The documents surface, so a render can be checked for its presence when R2
  // is selected and its absence when it is not.
  await mkdir(join(sourceRoot, 'apps/web/src/app/documents'), { recursive: true });
  await writeFile(
    join(sourceRoot, 'apps/web/src/app/documents/page.tsx'),
    'export default function DocumentsPage() {\n  return null;\n}\n',
    'utf8',
  );
  await mkdir(join(sourceRoot, 'packages/db/migrations/meta'), { recursive: true });
  await writeFile(
    join(sourceRoot, 'packages/db/migrations/0000_initial_schema.sql'),
    'CREATE TABLE users (id text PRIMARY KEY);\n',
    'utf8',
  );
  await writeJson(join(sourceRoot, 'packages/db/migrations/meta/_journal.json'), {
    version: '7',
    dialect: 'postgresql',
    entries: [
      {
        idx: 0,
        version: '7',
        when: 1_750_000_000_000,
        tag: '0000_initial_schema',
        breakpoints: true,
      },
    ],
  });
  await mkdir(join(sourceRoot, 'apps/web/src'), { recursive: true });
  await writeFile(
    join(sourceRoot, 'apps/web/src/instrumentation.ts'),
    'export async function register() {}\n',
    'utf8',
  );
  await writeFile(
    join(sourceRoot, 'apps/web/src/instrumentation-client.ts'),
    'export {};\n',
    'utf8',
  );
  await writeFile(
    join(sourceRoot, 'tooling/factory/package.json'),
    '{"name":"forbidden"}\n',
    'utf8',
  );
  await writeFile(join(sourceRoot, 'docs/FACTORY.md'), '# Factory control plane\n', 'utf8');
  await writeFile(
    join(sourceRoot, 'docs/discovery/internal-handoff.md'),
    '# Internal handoff\n',
    'utf8',
  );
  await writeFile(
    join(sourceRoot, 'docs/superpowers/plans/legacy-plan.md'),
    '# Internal implementation plan\n',
    'utf8',
  );
  await writeFile(join(sourceRoot, '.agents/skill.md'), '# External governance\n', 'utf8');
  await writeFile(join(sourceRoot, '.git/config'), '[core]\nrepositoryformatversion = 0\n', 'utf8');
  await writeFile(join(sourceRoot, '.void/usage.log'), 'external usage\n', 'utf8');
  await writeFile(join(sourceRoot, '.env.local'), 'SECRET=must-not-copy\n', 'utf8');
  await writeFile(join(sourceRoot, '.env.example'), 'PUBLIC_VALUE=\n', 'utf8');
  await writeFile(
    join(sourceRoot, '.gitignore'),
    '.void-starter/apply-state.json\n.void-starter/apply.lock\n.void-starter/source-state.json\n.void-starter/source.lock\n.void-starter/migration-state.json\n.void-starter/migration.lock\n.void-starter/delivery-state.json\n.void-starter/delivery.lock\n.void-starter/auth-state.json\n.void-starter/auth.lock\n.void-starter/eas-state.json\n.void-starter/eas.lock\n.void-starter/eas-build-state.json\n.void-starter/eas-build.lock\n',
    'utf8',
  );
  await writeFile(join(sourceRoot, 'bun.lock'), '"@repo/factory"\n', 'utf8');
  await writeFile(
    join(sourceRoot, 'README.md'),
    '# Void Factory Starter\n\n`-- tooling/\n    `-- factory/ # control plane\n\n- [`docs/FACTORY.md`](./docs/FACTORY.md)\n',
    'utf8',
  );

  return {
    sourceRoot,
    targetRoot,
    temporaryRoot,
  };
}

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { force: true, recursive: true })),
  );
});

describe('renderProject', () => {
  it('renders a web + Expo repository without factory, Harness, secrets, or stale lock data', async () => {
    const { sourceRoot, targetRoot } = await createBaseline();
    const manifest = parseBuildManifest(expoManifest);

    const receipt = await renderTestProject({
      manifest,
      sourceRoot,
      targetRoot,
    });

    expect(receipt.project).toEqual(manifest.project);
    expect(receipt.generated_files.map((file) => file.path)).toEqual(
      expect.arrayContaining([
        '.env.example',
        'apps/mobile/app.config.ts',
        'apps/mobile/app.json',
        'apps/mobile/package.json',
        'apps/web/next.config.ts',
        'apps/web/package.json',
        'apps/web/src/app/layout.tsx',
        'apps/web/src/app/page.tsx',
        'apps/web/vercel.json',
      ]),
    );
    expect(receipt.removed_paths).toContain('apps/worker');

    await expect(readFile(join(targetRoot, 'apps/web/package.json'), 'utf8')).resolves.toContain(
      '@repo/web',
    );
    await expect(readFile(join(targetRoot, 'apps/mobile/app.json'), 'utf8')).resolves.toContain(
      'com.example.examplesaas',
    );
    await expect(
      readFile(join(targetRoot, 'apps/mobile/app/index.tsx'), 'utf8'),
    ).resolves.toContain("const projectName = 'example-saas';");
    await expect(readFile(join(targetRoot, '.env.example'), 'utf8')).resolves.toContain(
      'DATABASE_URL',
    );

    const rootPackage = JSON.parse(await readFile(join(targetRoot, 'package.json'), 'utf8'));
    expect(rootPackage.name).toBe('example-saas');
    expect(rootPackage.workspaces).not.toContain('tooling/*');
    expect(rootPackage.scripts['hooks:install']).toBe('lefthook install');

    const rootGitignore = await readFile(join(targetRoot, '.gitignore'), 'utf8');
    expect(rootGitignore).toContain('.void-starter/apply-state.json');
    expect(rootGitignore).toContain('.void-starter/source-state.json');
    expect(rootGitignore).toContain('.void-starter/migration-state.json');
    expect(rootGitignore).toContain('.void-starter/delivery-state.json');
    expect(rootGitignore).toContain('.void-starter/auth-state.json');
    expect(rootGitignore).toContain('.void-starter/auth.lock');
    expect(rootGitignore).toContain('.void-starter/eas-state.json');
    expect(rootGitignore).toContain('.void-starter/eas.lock');
    expect(rootGitignore).toContain('.void-starter/eas-build-state.json');
    expect(rootGitignore).toContain('.void-starter/eas-build.lock');

    const rootKnip = JSON.parse(await readFile(join(targetRoot, 'knip.json'), 'utf8'));
    expect(rootKnip.workspaces).not.toHaveProperty('tooling/*');
    expect(rootKnip.workspaces['apps/mobile']).toEqual({
      entry: ['app/**/*.tsx'],
      project: ['app/**/*.{ts,tsx}', '*.ts'],
      ignoreDependencies: ['expo-updates'],
    });

    const rootBiome = JSON.parse(await readFile(join(targetRoot, 'biome.json'), 'utf8'));
    expect(rootBiome.overrides).toContainEqual({
      includes: ['.void-starter/**/*.json', 'apps/mobile/*.json', 'knip.json'],
      formatter: {
        enabled: false,
      },
    });

    for (const forbiddenPath of [
      'tooling/factory/package.json',
      'docs/FACTORY.md',
      'docs/discovery/internal-handoff.md',
      'docs/superpowers/plans/legacy-plan.md',
      '.agents/skill.md',
      '.git/config',
      '.void/usage.log',
      '.env.local',
      'bun.lock',
    ]) {
      await expect(readFile(join(targetRoot, forbiddenPath), 'utf8')).rejects.toThrow();
    }
  });

  // void-machine 7 keeps project declarations under .void/ that a fresh clone
  // needs (.claude/settings.json names .void/hooks). The generated .gitignore is
  // the source one, so a blanket `.void/` rule would hide them in every project.
  it('ignores only void-machine observed and derived state in the generated .gitignore', async () => {
    const { sourceRoot, targetRoot } = await createBaseline();
    await writeFile(
      join(sourceRoot, '.gitignore'),
      await readFile(new URL('../../../.gitignore', import.meta.url), 'utf8'),
      'utf8',
    );

    await renderTestProject({
      manifest: parseBuildManifest(minimalManifest),
      sourceRoot,
      targetRoot,
    });

    execFileSync('git', ['init', '--quiet'], { cwd: targetRoot });
    const isIgnored = (path: string): boolean => {
      const outcome = spawnSync(
        'git',
        ['-c', 'core.excludesFile=/dev/null', 'check-ignore', '--quiet', '--no-index', path],
        { cwd: targetRoot },
      );
      if (outcome.status !== 0 && outcome.status !== 1) {
        throw new Error(`git check-ignore failed for ${path}: ${String(outcome.stderr)}`);
      }
      return outcome.status === 0;
    };

    const declarations = [
      '.void/config.json',
      '.void/PROJECT-DOCTRINE.md',
      '.void/hooks/_void-hook.mjs',
      '.void/install-manifest.json',
    ];
    const untrackedState = [
      '.void/machine/state.json',
      '.void/installed/PHILOSOPHY.md',
      '.void/local/cache',
      '.void/runs/run.json',
    ];
    expect(declarations.filter(isIgnored)).toEqual([]);
    expect(untrackedState.filter((path) => !isIgnored(path))).toEqual([]);
  });

  it('renders minimal public and Clerk repositories with only their selected capability graph', async () => {
    const minimal = await createBaseline();
    const clerk = await createBaseline();

    await renderTestProject({
      manifest: parseBuildManifest(minimalManifest),
      sourceRoot: minimal.sourceRoot,
      targetRoot: minimal.targetRoot,
    });
    await renderTestProject({
      manifest: parseBuildManifest(clerkManifest),
      sourceRoot: clerk.sourceRoot,
      targetRoot: clerk.targetRoot,
    });

    const minimalPackage = JSON.parse(
      await readFile(join(minimal.targetRoot, 'apps/web/package.json'), 'utf8'),
    );
    expect(minimalPackage.dependencies).toEqual({
      '@repo/core': 'workspace:*',
      '@repo/ui': 'workspace:*',
      next: '^16.2.11',
      react: '^19.2.8',
      'react-dom': '^19.2.8',
    });
    await expect(
      readFile(join(minimal.targetRoot, 'packages/auth/package.json'), 'utf8'),
    ).rejects.toThrow();
    expect(
      JSON.parse(await readFile(join(minimal.targetRoot, 'package.json'), 'utf8')).workspaces,
    ).not.toContain('_modules/*');
    expect(
      JSON.parse(await readFile(join(minimal.targetRoot, 'knip.json'), 'utf8')).workspaces['apps/*']
        .entry,
    ).toEqual(['src/app/**/page.tsx', 'src/app/**/layout.tsx']);

    const clerkPackage = JSON.parse(
      await readFile(join(clerk.targetRoot, 'apps/web/package.json'), 'utf8'),
    );
    expect(clerkPackage.dependencies).toHaveProperty('@clerk/nextjs');
    expect(clerkPackage.dependencies).not.toHaveProperty('@repo/auth');
    await expect(
      readFile(join(clerk.targetRoot, 'apps/web/src/app/sign-in/[[...sign-in]]/page.tsx'), 'utf8'),
    ).resolves.toContain('<SignIn />');
    expect((await doctorProject(minimal.targetRoot)).ok).toBe(true);
    expect((await doctorProject(clerk.targetRoot)).ok).toBe(true);
  });

  it('writes a deterministic minimal handoff and records its exact digest', async () => {
    const first = await createBaseline();
    const second = await createBaseline();
    const manifest = parseBuildManifest(minimalManifest);

    const firstReceipt = await renderTestProject({
      manifest,
      sourceRoot: first.sourceRoot,
      targetRoot: first.targetRoot,
    });
    const secondReceipt = await renderTestProject({
      manifest,
      sourceRoot: second.sourceRoot,
      targetRoot: second.targetRoot,
    });
    const firstPlanSource = await readFile(
      join(first.targetRoot, '.void-starter/provisioning-plan.json'),
      'utf8',
    );
    const secondPlanSource = await readFile(
      join(second.targetRoot, '.void-starter/provisioning-plan.json'),
      'utf8',
    );
    const firstRunbookSource = await readFile(
      join(first.targetRoot, 'docs/PROVISIONING.md'),
      'utf8',
    );
    const secondRunbookSource = await readFile(
      join(second.targetRoot, 'docs/PROVISIONING.md'),
      'utf8',
    );

    expect(secondPlanSource).toBe(firstPlanSource);
    expect(secondRunbookSource).toBe(firstRunbookSource);
    expect(firstReceipt.schema_version).toBe(2);
    expect(firstReceipt.provisioning_plan_sha256).toBe(sha256(firstPlanSource));
    expect(secondReceipt.provisioning_plan_sha256).toBe(firstReceipt.provisioning_plan_sha256);
  });

  it('removes unselected surfaces and emits byte-for-byte deterministic metadata', async () => {
    const first = await createBaseline();
    const second = await createBaseline();
    const manifest = parseBuildManifest(mobileOnlyManifest);

    const firstReceipt = await renderTestProject({
      manifest,
      sourceRoot: first.sourceRoot,
      targetRoot: first.targetRoot,
    });
    const secondReceipt = await renderTestProject({
      manifest,
      sourceRoot: second.sourceRoot,
      targetRoot: second.targetRoot,
    });

    expect(secondReceipt).toEqual(firstReceipt);
    await expect(
      readFile(join(first.targetRoot, 'apps/web/package.json'), 'utf8'),
    ).rejects.toThrow();
    await expect(
      readFile(join(first.targetRoot, 'apps/mobile/package.json'), 'utf8'),
    ).resolves.toContain('mobile-only-mobile');
    expect(await readFile(join(first.targetRoot, '.void-starter/receipt.json'), 'utf8')).toBe(
      await readFile(join(second.targetRoot, '.void-starter/receipt.json'), 'utf8'),
    );
  });

  // Generation must not copy this repository's MCP configuration, but a living
  // generated project is allowed to add its own configuration later.
  it('excludes the project MCP configuration from generated output', async () => {
    const { sourceRoot, targetRoot } = await createBaseline();
    await writeFile(
      join(sourceRoot, '.mcp.json'),
      '{"mcpServers":{"linear":{"type":"http","url":"https://mcp.linear.app/mcp"}}}',
      'utf8',
    );

    const receipt = await renderTestProject({
      manifest: parseBuildManifest(expoManifest),
      sourceRoot,
      targetRoot,
    });

    expect(receipt.generated_files.map((file) => file.path)).not.toContain('.mcp.json');
    await expect(readFile(join(targetRoot, '.mcp.json'))).rejects.toThrow();

    // Doctor judges leaked Factory internals, not project-owned governance.
    await writeFile(join(targetRoot, '.mcp.json'), '{}', 'utf8');
    const report = await doctorProject(targetRoot);
    const artifactCheck = report.checks.find((check) => check.id === 'development-artifacts');
    expect(artifactCheck?.status).toBe('pass');
  });

  it('excludes contributor Claude hooks and skills from generated output', async () => {
    const { sourceRoot, targetRoot } = await createBaseline();
    await mkdir(join(sourceRoot, '.claude/skills/contributor'), { recursive: true });
    await writeFile(
      join(sourceRoot, '.claude/settings.json'),
      JSON.stringify({
        hooks: {
          PreToolUse: [
            { hooks: [{ type: 'command', command: 'node .void/hooks/_void-hook.mjs' }] },
          ],
        },
      }),
    );
    await writeFile(join(sourceRoot, '.claude/skills/contributor/SKILL.md'), '# Contributor skill');

    const receipt = await renderTestProject({
      manifest: parseBuildManifest(expoManifest),
      sourceRoot,
      targetRoot,
    });

    expect(receipt.generated_files.some((file) => file.path.startsWith('.claude/'))).toBe(false);
    await expect(readFile(join(targetRoot, '.claude/settings.json'))).rejects.toThrow();
    await expect(
      readFile(join(targetRoot, '.claude/skills/contributor/SKILL.md')),
    ).rejects.toThrow();

    // Generated projects can install their own governance independently.
    await mkdir(join(targetRoot, '.claude'), { recursive: true });
    await writeFile(join(targetRoot, '.claude/settings.json'), '{}');
    const report = await doctorProject(targetRoot);
    expect(report.checks.find((check) => check.id === 'development-artifacts')?.status).toBe(
      'pass',
    );
  });

  // `.claude/settings.local.json` accumulates the permissions one contributor
  // granted while developing the starter. Same family as `.mcp.json`, and just
  // as meaningless in someone else's project.
  it('excludes the local agent permissions from generated output', async () => {
    const { sourceRoot, targetRoot } = await createBaseline();
    await mkdir(join(sourceRoot, '.claude'), { recursive: true });
    await writeFile(
      join(sourceRoot, '.claude/settings.local.json'),
      '{"permissions":{"allow":["WebFetch(domain:orm.drizzle.team)"]}}',
      'utf8',
    );

    const receipt = await renderTestProject({
      manifest: parseBuildManifest(expoManifest),
      sourceRoot,
      targetRoot,
    });

    expect(receipt.generated_files.map((file) => file.path)).not.toContain(
      '.claude/settings.local.json',
    );
    await expect(readFile(join(targetRoot, '.claude/settings.local.json'))).rejects.toThrow();

    // The copy exclusion remains strict, while doctor permits project-local state.
    await mkdir(join(targetRoot, '.claude'), { recursive: true });
    await writeFile(join(targetRoot, '.claude/settings.local.json'), '{}', 'utf8');
    const report = await doctorProject(targetRoot);
    const artifactCheck = report.checks.find((check) => check.id === 'development-artifacts');
    expect(artifactCheck?.status).toBe('pass');
  });

  // The Workflow SDK writes its route handlers into the SOURCE tree during a build
  // and drops a `.gitignore` containing `*` next to them. Copying those artifacts
  // produces a snapshot git then refuses to stage, which fails source publication.
  it('excludes build artifacts the Workflow SDK writes into the source tree', async () => {
    const { sourceRoot, targetRoot } = await createBaseline();
    const workflowRoot = join(sourceRoot, 'apps/web/src/app/.well-known/workflow/v1');
    await mkdir(join(workflowRoot, 'flow'), { recursive: true });
    await mkdir(join(sourceRoot, 'apps/web/.swc/plugins'), { recursive: true });
    await writeFile(join(workflowRoot, '.gitignore'), '*');
    await writeFile(join(workflowRoot, 'manifest.json'), '{}');
    await writeFile(join(workflowRoot, 'flow/route.js'), 'export {};');
    await writeFile(join(sourceRoot, 'apps/web/.swc/plugins/cache.wasmer'), 'binary');

    const receipt = await renderTestProject({
      manifest: parseBuildManifest(expoManifest),
      sourceRoot,
      targetRoot,
    });

    expect(receipt.generated_files.map((file) => file.path)).not.toEqual(
      expect.arrayContaining([expect.stringContaining('.well-known/workflow')]),
    );
    await expect(
      readFile(join(targetRoot, 'apps/web/.swc/plugins/cache.wasmer')),
    ).rejects.toThrow();
    await expect(
      readFile(join(targetRoot, 'apps/web/src/app/.well-known/workflow/v1/manifest.json')),
    ).rejects.toThrow();

    // Those same paths are legitimate once the generated project builds itself, so
    // doctor must not report them as leftover development artifacts.
    await mkdir(join(targetRoot, 'apps/web/src/app/.well-known/workflow/v1'), { recursive: true });
    await writeFile(
      join(targetRoot, 'apps/web/src/app/.well-known/workflow/v1/manifest.json'),
      '{}',
    );
    const report = await doctorProject(targetRoot);
    const artifactCheck = report.checks.find((check) => check.id === 'development-artifacts');
    expect(artifactCheck?.status).toBe('pass');
  });

  it('refuses existing, nested, and symlinked targets without leaving partial output', async () => {
    const existing = await createBaseline();
    await mkdir(existing.targetRoot);

    await expect(
      renderTestProject({
        manifest: parseBuildManifest(canonicalManifest),
        sourceRoot: existing.sourceRoot,
        targetRoot: existing.targetRoot,
      }),
    ).rejects.toThrow(/exist/i);

    const nested = await createBaseline();
    await expect(
      renderTestProject({
        manifest: parseBuildManifest(canonicalManifest),
        sourceRoot: nested.sourceRoot,
        targetRoot: join(nested.sourceRoot, 'generated'),
      }),
    ).rejects.toThrow(/inside|source/i);

    const linked = await createBaseline();
    await symlink(linked.temporaryRoot, join(linked.sourceRoot, 'external-link'));
    await expect(
      renderTestProject({
        manifest: parseBuildManifest(canonicalManifest),
        sourceRoot: linked.sourceRoot,
        targetRoot: linked.targetRoot,
      }),
    ).rejects.toThrow(/symbolic link/i);
    await expect(readFile(join(linked.targetRoot, 'package.json'), 'utf8')).rejects.toThrow();
  });

  it('validates handoff coordinates before writing any target artifact', async () => {
    const missingCoordinates = await createBaseline();
    const contextWithoutVercel = parseProvisioningHandoffContext({
      schema_version: 1,
      github: {
        owner: 'voidcorp-core',
        owner_kind: 'organization',
        visibility: 'private',
      },
    });

    await expect(
      renderProject({
        manifest: parseBuildManifest(minimalManifest),
        provisioningContext: contextWithoutVercel,
        sourceRoot: missingCoordinates.sourceRoot,
        targetRoot: missingCoordinates.targetRoot,
      }),
    ).rejects.toThrow(/Vercel settings.*selected web surface/i);
    await expect(
      readFile(join(missingCoordinates.targetRoot, '.void-starter/provisioning-plan.json'), 'utf8'),
    ).rejects.toThrow();
    await expect(
      readFile(join(missingCoordinates.targetRoot, 'docs/PROVISIONING.md'), 'utf8'),
    ).rejects.toThrow();
  });

  it('rejects an invalid baseline and supports optional repository metadata', async () => {
    const invalid = await createBaseline();
    await writeJson(join(invalid.sourceRoot, 'package.json'), {
      name: 'invalid-baseline',
    });
    await expect(
      renderTestProject({
        manifest: parseBuildManifest(canonicalManifest),
        sourceRoot: invalid.sourceRoot,
        targetRoot: invalid.targetRoot,
      }),
    ).rejects.toThrow(/workspaces/i);
    await expect(readFile(join(invalid.targetRoot, 'package.json'), 'utf8')).rejects.toThrow();

    const minimal = await createBaseline();
    await rm(join(minimal.sourceRoot, 'knip.json'));
    await rm(join(minimal.sourceRoot, 'biome.json'));
    await rm(join(minimal.sourceRoot, 'README.md'));
    const receipt = await renderTestProject({
      manifest: parseBuildManifest(canonicalManifest),
      sourceRoot: minimal.sourceRoot,
      targetRoot: minimal.targetRoot,
    });

    expect(receipt.generated_files.map((file) => file.path)).toEqual([
      '.env.example',
      'apps/web/next.config.ts',
      'apps/web/package.json',
      'apps/web/src/app/layout.tsx',
      'apps/web/src/app/page.tsx',
      'apps/web/vercel.json',
      // Every Better Auth project carries its access mode as generated code, so
      // the invite-only restriction cannot be lifted without a redeploy (ADR 63).
      'packages/auth/src/access-mode.ts',
    ]);
    await expect(
      readFile(join(minimal.targetRoot, '.void-starter/receipt.json'), 'utf8'),
    ).resolves.toContain('"schema_version": 2');
  });
});

describe('doctorProject', () => {
  it('passes a fresh render and detects generated-file tampering and forbidden artifacts', async () => {
    const { sourceRoot, targetRoot } = await createBaseline();
    await renderTestProject({
      manifest: parseBuildManifest(expoManifest),
      sourceRoot,
      targetRoot,
    });
    await writeFile(join(targetRoot, 'bun.lock'), '"next"\n', 'utf8');

    const healthyReport = await doctorProject(targetRoot);
    expect(healthyReport.ok).toBe(true);

    await writeFile(join(targetRoot, 'apps/mobile/app/index.tsx'), '\n// tampered\n', {
      encoding: 'utf8',
      flag: 'a',
    });
    await mkdir(join(targetRoot, '.agents'));
    const rootPackagePath = join(targetRoot, 'package.json');
    const rootPackage = JSON.parse(await readFile(rootPackagePath, 'utf8'));
    rootPackage.devDependencies = {
      voidharness: '2.0.2',
    };
    await writeJson(rootPackagePath, rootPackage);

    const unhealthyReport = await doctorProject(targetRoot);
    expect(unhealthyReport.ok).toBe(false);
    expect(unhealthyReport.checks).toContainEqual(
      expect.objectContaining({
        id: 'generated-files',
        status: 'fail',
      }),
    );
    expect(unhealthyReport.checks).toContainEqual(
      expect.objectContaining({
        id: 'development-artifacts',
        status: 'fail',
      }),
    );
    expect(unhealthyReport.checks).toContainEqual(
      expect.objectContaining({
        id: 'dependencies',
        status: 'fail',
      }),
    );
  });

  it('fails closed for missing metadata and receipt paths that escape the project root', async () => {
    const missingMetadata = await mkdtemp(join(tmpdir(), 'void-starter-doctor-test-'));
    temporaryRoots.push(missingMetadata);
    const metadataReport = await doctorProject(missingMetadata);
    expect(metadataReport).toEqual({
      ok: false,
      checks: [
        expect.objectContaining({
          id: 'metadata',
          status: 'fail',
        }),
      ],
    });

    const { sourceRoot, targetRoot, temporaryRoot } = await createBaseline();
    await renderTestProject({
      manifest: parseBuildManifest(expoManifest),
      sourceRoot,
      targetRoot,
    });

    const outsideContent = 'outside project\n';
    await writeFile(join(temporaryRoot, 'outside.txt'), outsideContent, 'utf8');
    const receiptPath = join(targetRoot, '.void-starter/receipt.json');
    const receipt = JSON.parse(await readFile(receiptPath, 'utf8'));
    receipt.generated_files[0] = {
      path: '../outside.txt',
      sha256: sha256(outsideContent),
    };
    await writeJson(receiptPath, receipt);

    const traversalReport = await doctorProject(targetRoot);
    expect(traversalReport.ok).toBe(false);
    expect(traversalReport.checks).toContainEqual(
      expect.objectContaining({
        id: 'receipt-plan',
        status: 'fail',
      }),
    );
    expect(traversalReport.checks).toContainEqual(
      expect.objectContaining({
        id: 'generated-files',
        status: 'fail',
      }),
    );
  });

  it('accepts a receipt-owned EAS link and rejects an unowned or corrupted link', async () => {
    const { sourceRoot, targetRoot } = await createBaseline();
    await renderTestProject({
      manifest: parseBuildManifest(expoManifest),
      sourceRoot,
      targetRoot,
    });
    const link = {
      schema_version: 1,
      owner: 'void-sandbox',
      slug: 'example-saas',
      project_id: '123e4567-e89b-42d3-a456-426614174000',
    } as const;
    const linkSource = serializeCanonicalJson(link);
    const linkPath = join(targetRoot, 'apps/mobile/eas-project.json');
    await writeFile(linkPath, linkSource, 'utf8');

    const unownedReport = await doctorProject(targetRoot);
    expect(unownedReport.checks).toContainEqual(
      expect.objectContaining({ id: 'eas-project-state', status: 'fail' }),
    );

    const plan = await createEasProjectPlan(
      targetRoot,
      parseEasProjectContext({ schema_version: 1, account: 'void-sandbox' }),
    );
    const state = easProjectStateSchema.parse({
      schema_version: 1,
      mode: 'live',
      status: 'succeeded',
      plan_sha256: easProjectPlanDigest(plan),
      plan,
      attempts: 1,
      observation: {
        project_id: link.project_id,
        owner: link.owner,
        slug: link.slug,
        full_name: plan.application.full_name,
        link_sha256: sha256(linkSource),
        linked_at: '2026-07-26T12:00:00.000Z',
      },
      error: null,
    });
    await writeJson(join(targetRoot, '.void-starter/eas-state.json'), state);
    const ownedReport = await doctorProject(targetRoot);
    expect(ownedReport.checks).toContainEqual({
      id: 'eas-project-state',
      status: 'pass',
      message: 'EAS project state is structurally valid and succeeded',
    });

    await writeFile(linkPath, '{}\n', 'utf8');
    const corruptedReport = await doctorProject(targetRoot);
    expect(corruptedReport.checks).toContainEqual(
      expect.objectContaining({ id: 'eas-project-state', status: 'fail' }),
    );
  });

  it('accepts completed simulated provisioning state and fails closed on state corruption', async () => {
    const { sourceRoot, targetRoot } = await createBaseline();
    const manifest = parseBuildManifest(expoManifest);
    await renderTestProject({
      manifest,
      sourceRoot,
      targetRoot,
    });
    const context = parseProvisioningContext({
      schema_version: 1,
      github: {
        owner: 'voidcorp-core',
        owner_kind: 'organization',
        visibility: 'private',
      },
      vercel: {
        team_id: 'team_example',
        region: 'fra1',
      },
      neon: {
        org_id: 'org-example',
        region_id: 'aws-eu-central-1',
      },
      cloudflare: {
        account_id: '0123456789abcdef0123456789abcdef',
      },
      sentry: {
        organization_slug: 'void-sandbox',
        team_slug: 'platform',
        region: 'de',
      },
      posthog: {
        organization_id: '123e4567-e89b-42d3-a456-426614174000',
        region: 'eu',
      },
    });
    await applyProvisioning({
      projectRoot: targetRoot,
      plan: createProvisioningPlan(manifest, context),
      adapter: new SimulatedProvisioningAdapter(),
    });
    const applyStatePath = join(targetRoot, '.void-starter/apply-state.json');
    const applyState = JSON.parse(await readFile(applyStatePath, 'utf8'));
    applyState.mode = 'live';
    const neonAction = applyState.actions.find(
      (action: { action_id: string }) => action.action_id === 'neon.project',
    );
    if (!neonAction?.resource) throw new Error('Expected simulated Neon resource');
    neonAction.resource.resource_id = 'neon-example';
    await writeJson(applyStatePath, applyState);
    await writeFile(join(targetRoot, 'bun.lock'), 'lockfileVersion = 1\n', 'utf8');
    const sourcePlan = await createSourcePublicationPlan(targetRoot, context);
    await writeJson(join(targetRoot, '.void-starter/source-state.json'), {
      schema_version: 1,
      mode: 'live',
      status: 'succeeded',
      plan_sha256: sha256(serializeCanonicalJson(sourcePlan)),
      plan: sourcePlan,
      attempts: 1,
      commit_sha: 'a'.repeat(40),
      error: null,
    });
    const migrationPlan = await createMigrationPlan(targetRoot, context);
    const latestMigration = migrationPlan.migrations.entries.at(-1);
    if (!latestMigration) throw new Error('Expected migration entry');
    const migrationState = migrationStateSchema.parse({
      schema_version: 1,
      mode: 'live',
      status: 'succeeded',
      plan_sha256: migrationPlanDigest(migrationPlan),
      plan: migrationPlan,
      attempts: 1,
      observation: {
        database_project_id: migrationPlan.database.project_id,
        database_name: migrationPlan.database.database_name,
        migration_schema: 'drizzle',
        migration_table: '__drizzle_migrations',
        applied_before: 0,
        applied_during_attempt: migrationPlan.migrations.entries.length,
        applied_migrations: migrationPlan.migrations.entries.length,
        latest_migration_tag: latestMigration.tag,
        latest_migration_sha256: latestMigration.sha256,
        latest_migration_created_at: latestMigration.created_at,
        verified_at: '2026-07-26T10:00:00.000Z',
      },
      error: null,
    });
    const migrationStatePath = join(targetRoot, '.void-starter/migration-state.json');
    await writeJson(migrationStatePath, migrationState);
    const deliveryPlan = await createDeliveryPlan(targetRoot, context);
    const deliveryState = deliveryStateSchema.parse({
      schema_version: 1,
      mode: 'live',
      status: 'succeeded',
      plan_sha256: deliveryPlanDigest(deliveryPlan),
      plan: deliveryPlan,
      attempts: 1,
      observation: {
        deployment_id: 'dpl_example',
        url: 'https://example-saas-abc.vercel.app',
        ready_state: 'READY',
        target: 'production',
        source_commit_sha: 'a'.repeat(40),
        created_at: 1_760_000_000_000,
        ready_at: 1_760_000_005_000,
        observed_at: '2026-07-26T08:00:00.000Z',
        smoke: {
          status: 200,
          content_type: 'text/html; charset=utf-8',
          body_sha256: 'b'.repeat(64),
          body_bytes: 128,
          bypass_used: true,
          final_url: 'https://example-saas-abc.vercel.app/',
          checked_at: '2026-07-26T08:00:01.000Z',
        },
      },
      error: null,
    });
    const deliveryStatePath = join(targetRoot, '.void-starter/delivery-state.json');
    await writeJson(deliveryStatePath, deliveryState);
    const authPlan = await createAuthProductionPlan(
      targetRoot,
      context,
      parseAuthProductionContext({
        schema_version: 1,
        canonical_url: 'https://example-saas.example.com',
        email: { from: 'Example SaaS <auth@mail.example.com>' },
        bootstrap: { administrator_email: 'owner@example.com' },
      }),
    );
    const authState = authProductionStateSchema.parse({
      schema_version: 1,
      mode: 'live',
      status: 'succeeded',
      plan_sha256: authProductionPlanDigest(authPlan),
      plan: authPlan,
      attempts: 1,
      observation: {
        project_id: authPlan.application.project_id,
        binding_marker_id: 'env_auth_marker',
        bound_keys: authPlan.bindings.map((binding) => binding.key),
        email_id: 'email_example',
        sender_domain: authPlan.email.sender_domain,
        administrator_email: authPlan.bootstrap.administrator_email,
        bootstrap_strategy: 'exact-email-on-user-create',
        requires_redeployment: true,
        configured_at: '2026-07-26T10:05:00.000Z',
      },
      error: null,
    });
    const authStatePath = join(targetRoot, '.void-starter/auth-state.json');
    await writeJson(authStatePath, authState);
    await mkdir(join(targetRoot, '.git'));

    const healthyReport = await doctorProject(targetRoot);
    expect(healthyReport.checks).toContainEqual({
      id: 'provisioning-state',
      status: 'pass',
      message: 'Provisioning state is structurally valid and succeeded',
    });
    expect(healthyReport.checks).toContainEqual({
      id: 'development-artifacts',
      status: 'pass',
      message: 'Factory internals are absent',
    });
    expect(healthyReport.checks).toContainEqual({
      id: 'source-publication-state',
      status: 'pass',
      message: 'Source publication state is structurally valid and succeeded',
    });
    expect(healthyReport.checks).toContainEqual({
      id: 'migration-state',
      status: 'pass',
      message: 'Migration state is structurally valid and succeeded',
    });
    expect(healthyReport.checks).toContainEqual({
      id: 'delivery-state',
      status: 'pass',
      message: 'Delivery state is structurally valid and succeeded',
    });
    expect(healthyReport.checks).toContainEqual({
      id: 'auth-production-state',
      status: 'pass',
      message: 'Production auth state is structurally valid and succeeded',
    });

    await writeFile(authStatePath, '{}\n', 'utf8');
    const corruptAuthReport = await doctorProject(targetRoot);
    expect(corruptAuthReport.ok).toBe(false);
    expect(corruptAuthReport.checks).toContainEqual(
      expect.objectContaining({
        id: 'auth-production-state',
        status: 'fail',
      }),
    );
    await writeJson(authStatePath, authState);

    await writeFile(deliveryStatePath, '{}\n', 'utf8');
    const corruptDeliveryReport = await doctorProject(targetRoot);
    expect(corruptDeliveryReport.ok).toBe(false);
    expect(corruptDeliveryReport.checks).toContainEqual(
      expect.objectContaining({
        id: 'delivery-state',
        status: 'fail',
      }),
    );
    await writeJson(deliveryStatePath, deliveryState);

    await writeFile(migrationStatePath, '{}\n', 'utf8');
    const corruptMigrationReport = await doctorProject(targetRoot);
    expect(corruptMigrationReport.ok).toBe(false);
    expect(corruptMigrationReport.checks).toContainEqual(
      expect.objectContaining({
        id: 'migration-state',
        status: 'fail',
      }),
    );
    await writeJson(migrationStatePath, migrationState);

    await writeFile(applyStatePath, '{}\n', 'utf8');
    const corruptReport = await doctorProject(targetRoot);
    expect(corruptReport.ok).toBe(false);
    expect(corruptReport.checks).toContainEqual(
      expect.objectContaining({
        id: 'provisioning-state',
        status: 'fail',
      }),
    );
  });
});
