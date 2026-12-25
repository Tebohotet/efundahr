// Checks both documentation sites before every build. Run by `npm run build` in docs-site and developer-site.
//  - every link in the menus opens a page, and every page can be reached from the side menu
//  - logos, icon and the setup checklist are the same everywhere they are copied
//  - the colours are the same as in the app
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

if (problems.length) {
  console.error(`Documentation check failed:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  process.exit(1);
}
console.log('Documentation check passed.');
