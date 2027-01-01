import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { validate } from './validate.mjs';
import { isDeepStrictEqual } from 'node:util';

const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH));
const api = (path, ...args) =>
  JSON.parse(
    execFileSync('gh', ['api', 'repos/' + process.env.GITHUB_REPOSITORY + '/' + path, ...args], {
      maxBuffer: 48 * 1024 * 1024,
    }),
  );
const live = await fetch(
  'https://vtkndrew.github.io/dune-observatory/stats.json?build=' + process.env.GITHUB_RUN_ID,
);
if (!live.ok && live.status !== 404) throw Error('Cannot verify current version');
const current = live.ok ? await live.json() : null;
let stats = current;
if (process.env.GITHUB_EVENT_NAME === 'repository_dispatch') {
  const { draft, version } = event.client_payload;
  if (!Number.isSafeInteger(draft) || !Number.isSafeInteger(version)) throw Error('Invalid dispatch');
  const release = api('releases/' + draft);
  const [asset] = release.assets;
  if (
    !release.draft ||
    release.tag_name !== 'observatory-data-' + version ||
    release.assets.length !== 1 ||
    asset.name !== 'stats.json' ||
    asset.state !== 'uploaded'
  )
    throw Error('Unknown statistics draft');
  stats = api('releases/assets/' + asset.id, '-H', 'Accept: application/octet-stream');
  if (
    stats.version !== version ||
    (current &&
      (version < current.version || (version === current.version && !isDeepStrictEqual(stats, current))))
  )
    throw Error('Stale or conflicting revision');
  appendFileSync(process.env.GITHUB_OUTPUT, 'draft=' + draft + '\n');
}
validate(stats);
writeFileSync('site/stats.json', JSON.stringify(stats) + '\n', { flag: 'wx' });
console.log('Validated revision', stats.version);
