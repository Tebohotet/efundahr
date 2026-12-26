// Makes the training courses from the help of the app (app/assets/help.json), in the shape of the eFundaSA LMS:
// courses with lessons in Markdown.
import { readFileSync } from 'node:fs';

export const DOCS_URL = 'https://efundahr-docs.web.app';
const help = JSON.parse(readFileSync(new URL('../app/assets/help.json', import.meta.url), 'utf8'));

const list = (title, items, mark) => (items?.length ? [`## ${title}`, items.map((t, i) => `${mark === '1' ? `${i + 1}.` : '-'} ${t}`).join('\n')] : []);

export function lessonBody(t) {
  return [
    t.summary,
    ...list('What to do', t.steps, '1'),
    ...list('Good to know', t.tips),
    ...list('Not possible', t.limits),
    '## Try it',
    'Open this page in eFundaHR on the test system and follow the steps. In the app, the same text is under **Help**.',
    ...(t.link ? [`[Read more](${DOCS_URL}${t.link})`] : []),
  ].join('\n\n') + '\n';
}

export const courses = help.courses.map((c) => ({
  id: `efundahr-${c.id}`,
  title: c.title,
  description: c.description,
  lessons: c.lessons.map((key, i) => {
    const t = help.topics[key];
    if (!t) throw new Error(`Course ${c.id}: there is no help called "${key}".`);
    return { id: key, order: i + 1, title: t.title, body: lessonBody(t) };
  }),
}));
