// npm run build: writes every course to training/out, as Markdown files (to paste into any LMS) and as courses.json.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { courses } from './courses.mjs';

const out = new URL('./out/', import.meta.url);
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
writeFileSync(new URL('courses.json', out), `${JSON.stringify(courses, null, 2)}\n`);
for (const c of courses) {
  const dir = new URL(`${c.id}/`, out);
  mkdirSync(dir);
  for (const l of c.lessons) writeFileSync(new URL(`${String(l.order).padStart(2, '0')}-${l.id}.md`, dir), `# ${l.title}\n\n${l.body}`);
  console.log(`${c.title}: ${c.lessons.length} lessons`);
}
