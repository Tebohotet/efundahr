import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { statusesJson, statusesMarkdown } from './generate';

const root = join(__dirname, '..', '..', '..');
for (const [file, text] of [['app/assets/statuses.json', statusesJson()], ['developer-site/reference/statuses.md', statusesMarkdown()]] as const) {
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), text);
  console.log(`Wrote ${file}`);
}
