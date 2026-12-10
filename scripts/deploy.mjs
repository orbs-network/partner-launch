import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseEnv } from 'node:util';
import { isAddress, zeroAddress } from 'viem';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const sourcePaths = [
  'package.json', 'package-lock.json', 'vercel.json',
  'next.config.mjs', 'postcss.config.mjs', 'tsconfig.json', 'eslint.config.js', 'components.json',
  'server', 'src', 'public', 'vendor',
];

function pageTitle(html) {
  return html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1].replace(/\s+/g, ' ').trim() ?? '';
}

async function readPortalEnv(root) {
  const template = parseEnv(await readFile(path.join(root, '.env.example'), 'utf8'));
  const local = parseEnv(await readFile(path.join(root, '.env.local'), 'utf8'));
  // Older local files may still contain retired admin lists. Neither is deployed.
  delete local.PORTAL_ADMIN_EMAILS;
  delete local.PORTAL_ADMIN_WALLETS;
  const unknown = Object.keys(local).filter(key => !Object.hasOwn(template, key));
  if (unknown.length) throw new Error(`Undeclared settings in .env.local: ${unknown.join(', ')}. Declare portal settings in .env.example before publishing them.`);
  if (!URL.canParse(local.RPC_URL) || !['http:', 'https:'].includes(new URL(local.RPC_URL).protocol))
    throw new Error('Set RPC_URL to an HTTP(S) gateway URL in .env.local before building.');
  const recipient = local.SPOT_DEPLOYMENT_FEE_RECIPIENT?.trim();
  if (recipient !== undefined && (!isAddress(recipient) || recipient.toLowerCase() === zeroAddress ||
    recipient.toLowerCase() === '0xaf88d065e77c8cc2239327c5edb3a432268e5831'))
    throw new Error('Set SPOT_DEPLOYMENT_FEE_RECIPIENT to a valid recipient or omit it to use the documented default.');
  if (!/^[a-f\d]{64}$/i.test(local.SPOT_PAYMENT_RECEIPT_KEY ?? ''))
    throw new Error('Set a stable 64-character hexadecimal SPOT_PAYMENT_RECEIPT_KEY in .env.local before building.');

  if (!/^[a-f\d]{64}$/i.test(local.ADMIN_SESSION_SIGNING_KEY ?? ''))
    throw new Error('Set ADMIN_SESSION_SIGNING_KEY to 64 hexadecimal characters before deploying.');
  if (!URL.canParse(local.PORTAL_DATABASE_URL) || !['postgres:', 'postgresql:'].includes(new URL(local.PORTAL_DATABASE_URL).protocol))
    throw new Error('Set PORTAL_DATABASE_URL to the portal PostgreSQL connection URL before deploying.');
  if (!/^\d+:[A-Za-z0-9_-]+$/.test(local.SPOT_TELEGRAM_BOT_TOKEN?.trim() ?? ''))
    throw new Error('Set SPOT_TELEGRAM_BOT_TOKEN before deploying.');
  if (!/^-?[1-9]\d*$/.test(local.SPOT_TELEGRAM_CHAT_ID?.trim() ?? ''))
    throw new Error('Set SPOT_TELEGRAM_CHAT_ID before deploying.');
  if (!local.VITE_WALLETCONNECT_PROJECT_ID?.trim())
    throw new Error('Set VITE_WALLETCONNECT_PROJECT_ID before deploying.');

  // An omitted optional setting must use the app default even if Vercel has an older value.
  return Object.fromEntries(Object.keys(template).map(key => [key, local[key] ?? '']));
}

async function confirmProduction(target) {
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw new Error('Production deployment requires an interactive terminal; use --dry-run or --build-only without publishing.');
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    prompt.once('close', () => resolve(false));
    prompt.once('SIGINT', () => prompt.close());
    prompt.question(`Configure Partner Portal build settings and deploy to PRODUCTION (${target.vercelProjectId})? (yes/no) [no]: `, (answer) => {
      resolve(['yes', 'y'].includes(answer.trim().toLowerCase()));
      prompt.close();
    });
  });
}

export function deploymentErrorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

export async function deployPartnerPortal(argv, {
  root = repoRoot, env = process.env, run = execFileSync,
  confirm = confirmProduction, log = console.log,
} = {}) {
  if (argv.length === 1 && argv[0] === '--help') {
    log('Run from the standalone partner-portal project:\nUsage: npm run deploy -- [--dry-run|--build-only]\nDefault: confirm, configure the project root/Next.js preset if needed, build and publish to production, verify it, then log out.');
    return;
  }
  if (argv.length > 1 || argv.some((flag) => !['--dry-run', '--build-only'].includes(flag)))
    throw new Error('Use only --dry-run or --build-only; see --help.');
  const target = JSON.parse(await readFile(path.join(root, 'ops/deploy/partner-portal-deploy-target.json'), 'utf8'));
  if (target.name !== 'partner-portal' || !/^prj_\w+$/.test(target.vercelProjectId) || !/^team_\w+$/.test(target.vercelOrgId))
    throw new Error('Invalid Partner Portal deployment target.');
  log(`Target: Partner Portal production | Project: ${target.vercelProjectId} | Org: ${target.vercelOrgId}`);
  log(`Plan: load portal settings from .env.local → production pull → ${argv.includes('--build-only') ? 'check' : 'configure and verify'} project root/Next.js preset → isolated Next.js build → ${argv.includes('--build-only') ? 'save local output' : 'prebuilt deploy with the same settings → verify READY and deployed HTML → cleanup → logout'}.`);
  const portalEnv = await readPortalEnv(root);
  if (argv.includes('--dry-run')) return;
  const buildOnly = argv.includes('--build-only');
  if (!buildOnly && !await confirm(target)) { log('Deployment cancelled.'); return; }

  const commandEnv = { ...env };
  for (const key of Object.keys(commandEnv)) {
    if (key === 'VERCEL_TOKEN' || key.startsWith('VERCEL_TOKEN_')) delete commandEnv[key];
  }
  commandEnv.VERCEL_PROJECT_ID = target.vercelProjectId;
  commandEnv.VERCEL_ORG_ID = target.vercelOrgId;
  let failed = false;
  try {
    const appCommandEnv = { ...commandEnv, ...portalEnv };
    try {
      run('vercel', ['whoami', '--non-interactive'], { cwd: root, env: commandEnv, stdio: 'inherit' });
    } catch (error) {
      if (error.code === 'ENOENT') throw new Error('Vercel CLI is not installed; install it with npm install --global vercel.');
      log('Starting Vercel login…');
      run('vercel', ['login'], { cwd: root, env: commandEnv, stdio: 'inherit' });
      run('vercel', ['whoami', '--non-interactive'], { cwd: root, env: commandEnv, stdio: 'inherit' });
    }
    const files = run('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', ...sourcePaths], {
      cwd: root, encoding: 'utf8',
    }).split('\0').filter(Boolean);
    const stage = await mkdtemp(path.join(tmpdir(), 'partner-portal-'));
    try {
      for (const file of new Set(files)) {
        if (file.split('/').some((part) => ['node_modules', '.vercel', '.next', 'dist', 'coverage'].includes(part)) ||
            path.basename(file).startsWith('.env') || file.endsWith('.tsbuildinfo')) continue;
        await mkdir(path.dirname(path.join(stage, file)), { recursive: true });
        try { await cp(path.join(root, file), path.join(stage, file)); }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
      }
      const vercel = (args, capture = false, childEnv = commandEnv) => {
        try {
          return run('vercel', args, {
            cwd: stage, env: childEnv,
            ...(capture ? { encoding: 'utf8', stdio: ['inherit', 'pipe', 'inherit'] } : { stdio: 'inherit' }),
          });
        } catch (error) {
          let detail;
          if (capture && error.stdout) {
            try {
              const result = JSON.parse(error.stdout);
              if (typeof result.error?.message === 'string') detail = result.error.message;
            } catch { /* Vercel also prints diagnostics directly to stderr. */ }
          }
          for (const value of Object.values(portalEnv)) {
            if (detail && value) detail = detail.replaceAll(value, '[redacted]');
          }
          const reason = error.signal ?? error.code ?? `exit ${error.status}`;
          throw new Error(`vercel ${args[0]} failed (${reason}). ${detail || 'See the command output above.'}`);
        }
      };
      const pullProject = async () => {
        vercel(['pull', '--yes', '--environment=production']);
        const project = JSON.parse(await readFile(path.join(stage, '.vercel/project.json'), 'utf8'));
        if (project.projectId !== target.vercelProjectId || project.orgId !== target.vercelOrgId)
          throw new Error(`Pulled Vercel project/org mismatch: expected ${target.vercelProjectId}/${target.vercelOrgId}, got ${project.projectId}/${project.orgId}.`);
        return project;
      };
      const hasPortalSettings = (project) => (project.settings?.rootDirectory ?? null) === null && project.settings?.framework === 'nextjs';
      const describeSettings = (project) => `rootDirectory=${JSON.stringify(project.settings?.rootDirectory ?? null)}, framework=${JSON.stringify(project.settings?.framework ?? null)}`;
      let project = await pullProject();
      if (!hasPortalSettings(project)) {
        if (buildOnly)
          throw new Error(`Partner Portal build settings mismatch: ${describeSettings(project)}. Build-only does not change remote settings. Set rootDirectory=null and framework=nextjs, or run npm run deploy to configure and publish.`);
        log(`Current Vercel settings: ${describeSettings(project)}. Configuring the Partner Portal root and Next.js preset…`);
        vercel(['project', 'update', target.vercelProjectId, '--auto-detect', 'root-directory', '--framework', 'nextjs', '--scope', target.vercelOrgId, '--non-interactive']);
        project = await pullProject();
        if (!hasPortalSettings(project))
          throw new Error(`Partner Portal settings readback failed: expected rootDirectory=null and framework=nextjs, got ${describeSettings(project)}.`);
      }
      const { homeTitle: expectedTitle } = JSON.parse(await readFile(path.join(stage, 'src/config/portal-metadata.json'), 'utf8'));
      if (!expectedTitle) throw new Error('Partner Portal metadata is missing its home page title.');
      vercel(['build', '--prod'], false, appCommandEnv);
      const output = path.join(stage, '.vercel/output');
      const config = JSON.parse(await readFile(path.join(output, 'config.json'), 'utf8'));
      const html = await readFile(path.join(stage, '.next/server/pages/index.html'), 'utf8');
      const scripts = [...html.matchAll(/<script\b[^>]*\bsrc=["'](\/_next\/static\/[^"']+\.js)["']/g)].map((match) => match[1]);
      if (config.version !== 3 || pageTitle(html) !== expectedTitle || !scripts.length)
        throw new Error(`Partner Portal build did not produce valid Next.js/Vercel build output (expected title ${JSON.stringify(expectedTitle)}, received ${JSON.stringify(pageTitle(html))}, output version ${JSON.stringify(config.version)}, entry scripts ${scripts.length}).`);
      for (const script of scripts) await readFile(path.join(output, 'static', script));
      if (buildOnly) {
        const destination = path.join(root, '.vercel/local-builds/partner-portal');
        await rm(destination, { recursive: true, force: true });
        await cp(output, destination, { recursive: true });
        log(`Build saved to ${destination}; no deployment created.`);
      } else {
        // With --env NAME, Vercel reads the value from the child environment.
        const runtimeFlags = Object.keys(portalEnv).flatMap(key => ['--env', key]);
        const published = JSON.parse(vercel(['deploy', '--prebuilt', '--prod', '--archive=tgz', '--yes', '--json', ...runtimeFlags], true, appCommandEnv));
        // Current CLI interactive and agent modes return different JSON envelopes.
        const deployment = published.deployment ?? published;
        if (typeof deployment.url !== 'string' || !/^dpl_\w+$/.test(deployment.id))
          throw new Error('Vercel did not return a deployment ID and URL.');
        const url = new URL(deployment.url);
        if (url.protocol !== 'https:' || !url.hostname.endsWith('.vercel.app') || url.username || url.password || url.port || url.pathname !== '/' || url.search || url.hash)
          throw new Error('Vercel did not return a valid deployment URL.');
        log(`Deployment: ${url.origin}`);
        const inspected = JSON.parse(vercel(['inspect', url.origin, '--wait', '--timeout', '3m', '--format=json'], true));
        if (inspected.id !== deployment.id || inspected.readyState !== 'READY' || inspected.target !== 'production')
          throw new Error('Partner Portal deployment verification failed: expected the published production deployment to be READY.');
        const liveHtml = vercel(['curl', '/', '--deployment', url.origin, '--', '--fail', '--silent', '--show-error', '--max-time', '30'], true);
        if (pageTitle(liveHtml) !== expectedTitle || scripts.some((script) => !liveHtml.includes(script)))
          throw new Error('Partner Portal deployment verification failed: the live HTML does not match the new build.');
        log(`Verified Partner Portal: ${url.origin}`);
      }
    } finally {
      await rm(stage, { recursive: true, force: true });
    }
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    if (!buildOnly) {
      try { run('vercel', ['logout'], { cwd: root, env: commandEnv, stdio: 'inherit' }); }
      catch {
        const message = 'Vercel logout failed; run vercel logout manually.';
        if (failed) log(message);
        else throw new Error(message);
      }
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await deployPartnerPortal(process.argv.slice(2)); }
  catch (error) { console.error(`Partner Portal deployment failed: ${deploymentErrorMessage(error)}`); process.exitCode = 1; }
}
