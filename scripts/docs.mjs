import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const run = (name, ...args) => execFileSync(name, args, { encoding: 'utf8' }).trim();
const read = name => JSON.parse(readFileSync(name, 'utf8'));
const revision = run('git', 'rev-parse', 'HEAD');
const api = read('backend/build/openapi.json');
if (!api.paths || !api.openapi) throw Error('Invalid OpenAPI export');
api.servers = [{ url: '/' }];
api.info = { ...api.info, title: 'MakerShop API', version: revision.slice(0, 7) };

const schema = read('backend/build/schema.json');
const { services } = JSON.parse(run('docker', 'compose', 'config', '--format', 'json'));
// Only serialize names and edges, never resolved environment or credentials.
const graph = Object.entries(services).map(([name, service]) => ({
  name, dependencies: Object.keys(service.depends_on ?? {})
}));
const history = run('git', 'log', '--first-parent', '-25', '--format=%H%x09%cs%x09%s')
  .split('\n').map(line => {
    const [sha, date, ...subject] = line.split('\t');
    const files = run('git', 'diff-tree', '--root', '--no-commit-id', '--first-parent',
      '-m', '--no-renames', '-r', '--name-status', sha).split('\n').filter(Boolean);
    const counts = ['A','M','D'].map(status => files.filter(f => f.startsWith(status+'\t')).length);
    return { sha, date, title: subject.join(' '), counts };
  });

const decisions = read('docs/adr.json').map(({ evidence, ...record }) => ({
  ...record, sources: Object.keys(evidence),
  verified: Object.entries(evidence).every(([file, phrase]) => {
    try { return readFileSync(file,'utf8').includes(phrase); } catch { return false; }
  })
}));
// Explicit decision trailers let feature commits carry an ADR without editing the site.
const trailers = run('git', 'log', '--reverse', '--format=%H%x09%(trailers:key=ADR,valueonly,separator=%x09)');
for (const line of trailers.split('\n')) {
  const [sha, ...records] = line.split('\t');
  for (const record of records.filter(Boolean)) {
    const fields = record.split('|').map(v => v.trim());
    if (fields.length !== 4 || fields.some(v => !v)) throw Error('ADR trailer: title | context | decision | tradeoff');
    const [title, context, decision, tradeoff] = fields;
    decisions.push({id: sha.slice(0,7)+'-'+decisions.length, title, context, decision, tradeoff, sources: [], commit: sha});
  }
}
const pages = run('git','ls-files','--cached','--others','--exclude-standard','frontend/src/app').split('\n')
  .filter(path => /\/page\.[jt]sx?$/.test(path))
  .map(path => path.replace('frontend/src/app','').replace(/\/page\.[jt]sx?$/, '')
    .replace(/\/\([^/]+\)/g, '') || '/');

mkdirSync('frontend/public', { recursive: true });
const save = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2)+'\n');
save('frontend/public/openapi.json', api);
save('frontend/src/generated.json', { revision, graph, pages, schema, decisions, history });
