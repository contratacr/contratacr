// Copies the files of Supabase Storage to the private R2 bucket of the site, and compares both (docs/infra/archivos-r2.md).
// WITHOUT --apply it only compares: quantity, size and MD5 of every file, from the two listings, downloading nothing.
//
//   node scripts/storage/copy-files-to-r2.mjs --project=<ref> --buckets=support-attachments,professional-cvs [options]
//     --buckets=todos  every bucket that moves (BUCKETS, below)
//     --apply          copy what is missing or different; each copy is read back and its SHA-256 compared
//     --delete-extra   with --apply: delete from R2 what Supabase no longer has (asked again file by file)
//     --full           compare by SHA-256 of the bytes of both sides (downloads everything)
//     --limit=N        at most N copies in this run
//     --target-dir=DIR a folder instead of R2, to rehearse
//     --production     needed when the project is the production one
//
// Stopping it at any point is safe: the next run compares again and goes on with what is left.
// Env: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and, without --target-dir, R2_ENDPOINT, R2_ACCESS_KEY_ID,
// R2_SECRET_ACCESS_KEY and R2_FILES_BUCKET. In test, without R2_ACCESS_KEY_ID, CLOUDFLARE_ACCOUNT_ID and a CLOUDFLARE_API_TOKEN that may
// write in R2 are enough: its S3 key comes from it, as Cloudflare documents. Prints quantities, never file names (they carry ids of people).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const PRODUCTION = 'kskueodxaksxvjrysouw';
/** Every bucket that moves, in the order of docs/infra/archivos-r2.md. */
export const BUCKETS = ['dir-logos', 'direct-message-attachments', 'support-attachments', 'professional-cvs', 'dir-claim-documents', 'dir-listing-photos', 'pro-work-files', 'pro-company-files', 'pro-work-delivery',
  'pro-team-task-files', 'pro-daily-log-files', 'pro-expense-receipts', 'pro-bid-portal-files', 'pro-catalog-images', 'pro-work-message-files', 'pro-sub-comment-files', 'pro-document-logos', 'pro-selection-catalog-images', 'pro-lead-files'];
const hash = (algorithm, bytes) => crypto.createHash(algorithm).update(bytes).digest('hex');
const md5Of = etag => /^"?([a-f0-9]{32})"?$/i.exec(etag ?? '')?.[1].toLowerCase() ?? null;

/** What to do with two listings (Map path → {size, md5}); `unsure` = same size but no MD5 to compare. */
export function difference(source, target) {
  const out = { same: [], missing: [], different: [], unsure: [], extra: [] };
  for (const [name, a] of source) {
    const b = target.get(name);
    if (!b) out.missing.push(name);
    else if (a.size !== b.size || (a.md5 && b.md5 && a.md5 !== b.md5)) out.different.push(name);
    else (a.md5 && b.md5 ? out.same : out.unsure).push(name);
  }
  for (const name of target.keys()) if (!source.has(name)) out.extra.push(name);
  return out;
}

/** One bucket. `source`: list, read, exists. `target`: list, read, write, remove. */
export async function syncBucket(source, target, { apply = false, deleteExtra = false, full = false, limit = Infinity, workers = 4 } = {}) {
  // R2 first: an upload writes in Supabase before R2, so a new file never looks like one that Supabase does not have.
  const there = await target.list(), here = await source.list();
  const plan = difference(here, there);
  const report = { files: here.size, bytes: [...here.values()].reduce((n, f) => n + f.size, 0), inR2: there.size, same: plan.same.length, missing: plan.missing.length, different: plan.different.length, extra: plan.extra.length, copied: 0, copiedBytes: 0, deleted: 0, gone: 0, errors: 0 };
  const each = async (names, work) => {
    const queue = [...names];
    await Promise.all(Array.from({ length: workers }, async () => { while (queue.length) { try { await work(queue.shift()); } catch { report.errors += 1; } } }));
  };
  await each(full ? [...plan.same, ...plan.unsure] : plan.unsure, async name => {
    const [a, b] = await Promise.all([source.read(name), target.read(name)]);
    if (a && b && hash('sha256', a.bytes) === hash('sha256', b.bytes)) { if (!plan.same.includes(name)) report.same += 1; return; }
    if (plan.same.includes(name)) report.same -= 1;
    report.different += 1; plan.different.push(name);
  });
  if (!apply) return report;
  await each([...plan.missing, ...plan.different].slice(0, limit), async name => {
    const file = await source.read(name);
    if (!file) { report.gone += 1; return; }
    await target.write(name, file.bytes, file.type);
    const back = await target.read(name);
    if (!back || hash('sha256', back.bytes) !== hash('sha256', file.bytes)) throw new Error('read-back mismatch');
    // Deleted by its owner while it was being copied: the copy goes too.
    if (!(await source.exists(name))) { await target.remove(name); report.gone += 1; return; }
    report.copied += 1; report.copiedBytes += file.bytes.length;
  });
  if (deleteExtra) await each(plan.extra, async name => { if (!(await source.exists(name))) { await target.remove(name); report.deleted += 1; } });
  return report;
}

export function supabaseSource(db, bucket) {
  const store = db.storage.from(bucket);
  return {
    async list() {
      const files = new Map(), folders = [''];
      while (folders.length) {
        const folder = folders.pop();
        for (let offset = 0; ; offset += 1000) {
          const { data, error } = await store.list(folder, { limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } });
          if (error) throw new Error(`list failed: ${error.message}`);
          for (const item of data) {
            const name = folder ? `${folder}/${item.name}` : item.name;
            if (item.id === null) folders.push(name);
            else files.set(name, { size: Number(item.metadata?.size ?? 0), md5: md5Of(item.metadata?.eTag) });
          }
          if (data.length < 1000) break;
        }
      }
      return files;
    },
    async read(name) {
      const { data, error } = await store.download(name);
      if (data) return { bytes: Buffer.from(await data.arrayBuffer()), type: data.type || 'application/octet-stream' };
      if (await this.exists(name)) throw new Error(`download failed: ${error?.message}`);
      return null;
    },
    /** Only a clear "it is not there" counts as gone. */
    async exists(name) {
      const cut = name.lastIndexOf('/'), base = name.slice(cut + 1);
      const { data, error } = await store.list(cut < 0 ? '' : name.slice(0, cut), { limit: 100, search: base });
      if (error) throw new Error(`list failed: ${error.message}`);
      return data.some(item => item.name === base && item.id !== null);
    },
  };
}

/** The S3 key of an API token: its id, and the SHA-256 of its value (developers.cloudflare.com/r2/api/tokens). Only for test: production uses a key of that bucket alone. */
export async function keyFromToken({ token, account }, ask = fetch) {
  if (!/^[a-f0-9]{32}$/.test(account)) throw new Error('CLOUDFLARE_ACCOUNT_ID is not valid');
  for (const owner of ['user', `accounts/${account}`]) {
    const r = await ask(`https://api.cloudflare.com/client/v4/${owner}/tokens/verify`, { headers: { authorization: `Bearer ${token}` } }), body = await r.json().catch(() => null);
    if (r.ok && body?.result?.status === 'active') return { R2_ENDPOINT: `https://${account}.r2.cloudflarestorage.com`, R2_ACCESS_KEY_ID: body.result.id, R2_SECRET_ACCESS_KEY: hash('sha256', token), R2_FILES_BUCKET: 'contratacr-archivos-test' };
  }
  throw new Error('CLOUDFLARE_API_TOKEN is not active');
}

export async function r2Target(host, bucket, env) {
  const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, ListObjectsV2Command } = await import('@aws-sdk/client-s3');
  const s3 = new S3Client({ region: 'auto', endpoint: env('R2_ENDPOINT'), credentials: { accessKeyId: env('R2_ACCESS_KEY_ID'), secretAccessKey: env('R2_SECRET_ACCESS_KEY') } });
  // Same keys as r2FileKey (src/lib/files/mirror.ts).
  const Bucket = env('R2_FILES_BUCKET'), prefix = `${host}/${bucket}/`;
  return {
    async list() {
      const files = new Map();
      for (let token; ;) {
        const page = await s3.send(new ListObjectsV2Command({ Bucket, Prefix: prefix, ContinuationToken: token }));
        for (const o of page.Contents ?? []) files.set(o.Key.slice(prefix.length), { size: o.Size, md5: md5Of(o.ETag) });
        if (!page.IsTruncated) return files;
        token = page.NextContinuationToken;
      }
    },
    async read(name) {
      try { return { bytes: Buffer.from(await (await s3.send(new GetObjectCommand({ Bucket, Key: prefix + name }))).Body.transformToByteArray()) }; }
      catch (e) { if (e.name === 'NoSuchKey' || e.$metadata?.httpStatusCode === 404) return null; throw e; }
    },
    write: (name, bytes, type) => s3.send(new PutObjectCommand({ Bucket, Key: prefix + name, Body: bytes, ContentType: type, CacheControl: 'private, no-store' })),
    remove: name => s3.send(new DeleteObjectCommand({ Bucket, Key: prefix + name })),
  };
}

export function folderTarget(dir, host, bucket) {
  const root = path.resolve(dir, host, bucket);
  const at = name => { const file = path.resolve(root, name); if (!file.startsWith(root + path.sep)) throw new Error('unsafe name'); return file; };
  return {
    async list() {
      if (!fs.existsSync(root)) return new Map();
      return new Map(fs.readdirSync(root, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => {
        const file = path.join(e.parentPath, e.name), bytes = fs.readFileSync(file);
        return [path.relative(root, file).split(path.sep).join('/'), { size: bytes.length, md5: hash('md5', bytes) }];
      }));
    },
    async read(name) { return fs.existsSync(at(name)) ? { bytes: fs.readFileSync(at(name)) } : null; },
    async write(name, bytes) { fs.mkdirSync(path.dirname(at(name)), { recursive: true, mode: 0o700 }); fs.writeFileSync(at(name), bytes, { mode: 0o600 }); },
    async remove(name) { fs.rmSync(at(name), { force: true }); },
  };
}

async function main() {
  const flag = name => process.argv.includes(`--${name}`);
  const value = name => process.argv.find(a => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  let derived = {};
  const env = name => { const v = process.env[name]?.trim() || derived[name]; if (!v) throw new Error(`Missing env ${name}`); return v; };
  const url = new URL(env('NEXT_PUBLIC_SUPABASE_URL')), project = url.hostname.split('.')[0];
  if (value('project') !== project) throw new Error(`--project does not match NEXT_PUBLIC_SUPABASE_URL (${project})`);
  if (project === PRODUCTION && !flag('production')) throw new Error('This is the production project: add --production');
  const buckets = value('buckets') === 'todos' ? BUCKETS : (value('buckets') ?? '').split(',').filter(Boolean);
  if (!buckets.length || buckets.some(b => !/^[a-z0-9-]+$/.test(b))) throw new Error('--buckets=a,b is required');
  if (!value('target-dir') && project !== PRODUCTION && !process.env.R2_ACCESS_KEY_ID?.trim()) derived = await keyFromToken({ token: env('CLOUDFLARE_API_TOKEN'), account: env('CLOUDFLARE_ACCOUNT_ID') });
  const { createClient } = await import('@supabase/supabase-js');
  const db = createClient(url.origin, env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
  let pending = 0;
  for (const bucket of buckets) {
    const dir = value('target-dir'), target = dir ? folderTarget(dir, url.hostname, bucket) : await r2Target(url.hostname, bucket, env);
    const report = await syncBucket(supabaseSource(db, bucket), target, { apply: flag('apply'), deleteExtra: flag('delete-extra'), full: flag('full'), limit: Number(value('limit') ?? Infinity) });
    console.log(JSON.stringify({ bucket, ...report }));
    pending += report.errors + (flag('apply') ? 0 : report.missing + report.different);
  }
  if (pending) process.exitCode = 1;
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await main().catch(e => { console.error(e.message); process.exitCode = 1; });
