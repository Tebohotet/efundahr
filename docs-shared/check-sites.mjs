// Checks both documentation sites before every build. Run by `npm run build` in docs-site and developer-site.
//  - every link in the menus opens a page, and every page can be reached from the side menu
//  - logos, icon and the setup checklist are the same everywhere they are copied
//  - the colours are the same as in the app
//  - every page of the app has help, all help is used, and its links open a page
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');
// Tools may add a hidden <metadata> stamp to a picture; only the drawing itself is compared.
const drawing = (p) => read(p).replace(/<metadata>[\s\S]*?<\/metadata>/g, '').replace(/ xmlns:\w+="[^"]*"/g, '').replace(/\s+/g, ' ').replace(/> </g, '><').trim();
const problems = [];

function pages(dir, base = dir) {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((f) => {
    if (f.name.startsWith('.') || ['node_modules', 'public'].includes(f.name)) return [];
    const p = `${dir}/${f.name}`;
    if (f.isDirectory()) return pages(p, base);
    return f.name.endsWith('.md') && f.name !== 'index.md' ? [`/${relative(base, p).replace(/\\/g, '/').slice(0, -3)}`] : [];
  });
}

for (const site of ['docs-site', 'developer-site']) {
  const config = read(`${site}/.vitepress/config.mts`);
  const [nav, sidebar] = config.split('sidebar: [');
  const entries = (nav.split('nav: [')[1].match(/^ {6}\{/gm) ?? []).length;
  if (entries > 7) problems.push(`${site}: ${entries} entries in the top menu do not fit on a laptop. Use at most 7 and put the rest in a group.`);
  const links = (s) => [...s.matchAll(/link: '(\/[^']+)'/g)].map((m) => m[1]);
  for (const l of [...links(nav), ...links(sidebar), ...links(read(`${site}/index.md`).replace(/link: (\/\S+)/g, "link: '$1'"))]) {
    if (!existsSync(join(root, site, `${l}.md`))) problems.push(`${site}: the menu links to ${l}, but there is no such page.`);
  }
  for (const p of pages(site)) if (!links(sidebar).includes(p)) problems.push(`${site}: ${p} is not in the side menu.`);
  for (const f of ['logo-light.svg', 'logo-dark.svg', 'favicon.svg']) {
    if (drawing(`${site}/public/${f}`) !== drawing(`docs-shared/theme/${f}`)) problems.push(`${site}/public/${f} differs from docs-shared/theme/${f}.`);
  }
}

if (!read('developer-site/setup/firebase-project-setup.md').endsWith(read('FIREBASE_SETUP_CHECKLIST.md'))) {
  problems.push('developer-site/setup/firebase-project-setup.md differs from FIREBASE_SETUP_CHECKLIST.md.');
}

const dart = read('packages/efunda_style/lib/src/theme.dart');
const css = read('docs-shared/theme/custom.css');
for (const [name, token] of [['ink', 'ink'], ['paper', 'paper'], ['paperDark', 'paper-dark'], ['stone', 'stone'], ['stoneDark', 'stone-dark'], ['brass', 'brass'], ['sage', 'sage']]) {
  const inApp = new RegExp(`\\b${name} = Color\\(0xFF([0-9A-F]{6})\\)`, 'i').exec(dart)?.[1].toLowerCase();
  const inCss = new RegExp(`--csa-${token}: #([0-9a-f]{6})`, 'i').exec(css)?.[1].toLowerCase();
  if (!inApp || inApp !== inCss) problems.push(`Colour ${name}: app #${inApp}, sites #${inCss}.`);
}

// The help of the app (app/assets/help.json).
const { topics, courses } = JSON.parse(read('app/assets/help.json'));
const dartFiles = (dir) => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? dartFiles(`${dir}/${f.name}`) : f.name.endsWith('.dart') ? [`${dir}/${f.name}`] : []));
const used = new Set();
for (const file of dartFiles('app/lib')) {
  const code = read(file);
  for (const m of code.matchAll(/\b(AdminSectionHost|FrameTab|SidePanels)\(\s*([^;]{0,160})/g)) if (!/\bhelp:/.test(m[2])) problems.push(`${file}: ${m[1]} has no help.`);
  for (const m of code.matchAll(/\bhelp: '(\w+)'/g)) used.add(m[1]);
  if (file.endsWith('chat_setup.dart')) for (const m of code.matchAll(/=> '(\w+)',/g)) used.add(m[1]);
}
for (const k of used) if (!topics[k]) problems.push(`The app asks for help "${k}", but it is not in help.json.`);
for (const [k, t] of Object.entries(topics)) {
  if (!used.has(k)) problems.push(`help.json: no page uses "${k}".`);
  if (t.link && !existsSync(join(root, 'docs-site', `${t.link}.md`))) problems.push(`help.json: "${k}" links to ${t.link}, but there is no such page.`);
}
// The links in the help panel are places of the app (app/lib/features/home/places.dart).
const places = new Set([...read('app/lib/features/home/places.dart').matchAll(/\bPlace(?:\.tab)?\('(\w+)'/g)].map((m) => m[1]));
for (const [k, t] of Object.entries(topics)) {
  if (!t.go?.length) problems.push(`help.json: "${k}" has no "go", the links to other pages.`);
  for (const id of t.go ?? []) if (!places.has(id)) problems.push(`help.json: "${k}" goes to "${id}", but there is no such place in places.dart.`);
}
for (const c of courses) for (const k of c.lessons) if (!topics[k]) problems.push(`help.json: course "${c.id}" has a lesson "${k}" that does not exist.`);

if (problems.length) {
  console.error(`Documentation check failed:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  process.exit(1);
}
console.log('Documentation check passed.');
