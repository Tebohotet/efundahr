// Puts the courses into an organisation of the eFundaSA LMS, as drafts. A teacher reads them there and publishes them.
//
//   npm run import -- --project <Firebase project of the LMS> --org <organisation id> --teacher <uid of the teacher>
//
// Add --dry-run to see what would happen. Running it again updates the text of the lessons and keeps their status, so
// do not change these lessons in the LMS: change app/assets/help.json and import again.
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { courses } from './courses.mjs';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const [project, org, teacher] = ['project', 'org', 'teacher'].map(arg);
const dry = process.argv.includes('--dry-run');
if (!project || !org || !teacher || [project, org, teacher].some((v) => v.startsWith('--') || v.includes('/'))) {
  console.error('Usage: npm run import -- --project <id> --org <id> --teacher <uid> [--dry-run]');
  process.exit(1);
}

initializeApp({ projectId: project, ...(process.env.FIRESTORE_EMULATOR_HOST ? {} : { credential: applicationDefault() }) });
const db = getFirestore();
const orgRef = db.doc(`orgs/${org}`);
if (!(await orgRef.get()).exists) {
  console.error(`There is no organisation "${org}" in ${project}. Nothing was changed.`);
  process.exit(1);
}
for (const c of courses) {
  const ref = orgRef.collection('courses').doc(c.id);
  const lessons = await Promise.all(c.lessons.map((l) => ref.collection('lessons').doc(l.id).get()));
  const old = (await ref.get()).exists;
  console.log(`${dry ? 'Would ' : ''}${old ? 'update' : 'add'}: ${c.title} (${c.lessons.length} lessons)`);
  if (dry) continue;
  const now = FieldValue.serverTimestamp();
  const batch = db.batch();
  const text = { title: c.title, description: c.description, updatedAt: now };
  if (old) batch.update(ref, text);
  else batch.set(ref, { ...text, status: 'draft', teacherIds: [teacher], createdBy: teacher, createdAt: now });
  c.lessons.forEach((l, i) => {
    const body = { title: l.title, order: l.order, body: l.body, updatedAt: now };
    const lref = ref.collection('lessons').doc(l.id);
    if (lessons[i].exists) batch.update(lref, body);
    else batch.set(lref, { ...body, type: 'text', downloadable: false, status: 'draft', createdAt: now });
  });
  await batch.commit();
}
console.log(dry ? 'Nothing was changed.' : 'Done. The courses are drafts: a teacher must publish them.');
