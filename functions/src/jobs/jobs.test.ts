// From advert to employee. Runs the real functions in memory.
process.env.GCLOUD_PROJECT ??= 'demo-efundahr';
process.env.FIREBASE_CONFIG ??= JSON.stringify({ projectId: 'demo-efundahr', storageBucket: 'demo-efundahr.appspot.com' });
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import * as f from '../index';
import { chatOptions } from '../chat/chat';
import { momentOf } from '../hours/time';
import { call, files, list, notices, read, reset, seed, useFakes } from '../testing/fakeDb';
import { tidyJobs } from './apply';
import { average, criteriaFrom, scoresFrom, validApplicationPath } from './rules';

const T = 't1';
const code = (c: string) => (e: { code?: string }) => e.code === c;
const as = (uid: string | null, fn: unknown, data = {}) => call(fn, uid, { tenantId: T, ...data }, uid ? { email: `${uid}@x.test` } : {});
const member = (uid: string, roles: string[], extra = {}) => seed(`tenants/${T}/members/${uid}`, { uid, displayName: `${uid} Demo`, roles, status: 'active', ...extra });
const advert = {
  title: 'Teacher', location: 'Vredenburg', contract: 'permanent', workerType: 'employee', description: 'Teach grade 7 and 8.', requirements: 'A teaching degree.', closes: '2026-12-10',
  positions: '1', papers: ['cv'], criteria: 'Experience\n- Works well with children', panel: ['boss', 'pay'],
};
useFakes();
beforeEach(() => {
  reset();
  mock.timers.enable({ apis: ['Date'], now: momentOf('2026-12-01', '09:00') });
  seed(`tenants/${T}`, { name: 'Sunrise', status: 'active' });
  member('hr', ['admin']);
  member('boss', ['admin', 'approver']);
  member('pay', ['payroll']);
});
afterEach(() => mock.timers.reset());

async function openJob(over = {}): Promise<string> {
  const { jobId } = await as('hr', f.saveJob, { ...advert, ...over });
  await as('hr', f.setJobStatus, { jobId, status: 'open' });
  return jobId;
}
async function apply(uid: string, jobId: string, over = {}): Promise<string> {
  const path = `applications/${jobId}/${uid}/cv-1765000000000.pdf`;
  files.set(path, Buffer.from('%PDF-1.7 cv'));
  return (await as(uid, f.saveApplication, { jobId, firstName: uid, lastName: 'Applicant', phone: '0821234567', why: 'I love to teach children every day.', mayWork: 'yes', consent: true, submit: true, newPapers: { cv: { path, name: 'cv.pdf' } }, ...over })).applicationId;
}
const review = (uid: string, jobId: string) => as(uid, f.jobReview, { jobId });
const status = (a: string) => read(`applications/${a}`)!.status;

test('rules: points, scores, average and file names', () => {
  assert.deepEqual(criteriaFrom('Experience\n\n • Languages '), ['Experience', 'Languages']);
  assert.equal(typeof criteriaFrom('Same\nsame'), 'string');
  assert.equal(typeof scoresFrom([5, 6], 2), 'string');
  assert.equal(average([{ conflict: false, scores: [4, 5] }, { conflict: true, scores: [] }, { conflict: false, scores: [3, 3] }]), 3.8);
  assert.equal(average([]), null);
  assert.ok(validApplicationPath('applications/j/u/cv-1765000000000.pdf', 'j', 'u', 'cv') && !validApplicationPath('applications/j/x/cv-1765000000000.pdf', 'j', 'u', 'cv'));
});

test('an advert: only administrators, public while it is open, and the points stay the same', async () => {
  await assert.rejects(as('pay', f.saveJob, advert), code('permission-denied'));
  await assert.rejects(as('hr', f.saveJob, { ...advert, closes: '2026-11-30' }), /closing date/);
  await assert.rejects(as('hr', f.saveJob, { ...advert, panel: ['nobody'] }), /no access/);
  const { jobId } = await as('hr', f.saveJob, advert);
  assert.equal(read(`publicJobs/${jobId}`), undefined);
  await as('hr', f.setJobStatus, { jobId, status: 'open' });
  const pub = read(`publicJobs/${jobId}`)!;
  assert.deepEqual([pub.business, pub.number, 'panel' in pub, 'criteria' in pub], ['Sunrise', 'J0001', false, false]);
  await assert.rejects(as('hr', f.saveJob, { ...advert, jobId, criteria: 'Is my cousin' }), /cannot change/);
  await as('hr', f.saveJob, { ...advert, jobId, location: 'Saldanha' });
  assert.equal(read(`publicJobs/${jobId}`)!.location, 'Saldanha');
  await as('hr', f.setJobStatus, { jobId, status: 'cancelled' });
  assert.equal(read(`publicJobs/${jobId}`), undefined);
});

test('anybody can get an account, and the answer never says whether one existed', async () => {
  assert.deepEqual(await as(null, f.makeAccount, { email: 'Zandi@x.test' }), await as(null, f.makeAccount, { email: 'zandi@x.test' }));
  await assert.rejects(as(null, f.makeAccount, { email: 'nonsense' }), code('invalid-argument'));
  for (let i = 0; i < 18; i++) await as(null, f.makeAccount, { email: `p${i}@x.test` });
  await assert.rejects(as(null, f.makeAccount, { email: 'more@x.test' }), code('resource-exhausted'));
});

test('applying: papers, consent, once, and not after the closing date', async () => {
  const jobId = await openJob();
  await assert.rejects(apply('zandi', jobId, { consent: false }), /Agree/);
  await assert.rejects(as('zandi', f.saveApplication, { jobId, firstName: 'Z', lastName: 'A', why: 'I love to teach children every day.', consent: true, submit: true }), /Add first: CV/);
  await assert.rejects(apply('zandi', jobId, { newPapers: { cv: { path: `applications/${jobId}/thabo/cv-1765000000000.pdf` } } }), /right folder/);
  await as('zandi', f.saveApplication, { jobId, firstName: 'Zandi', lastName: 'A', why: '' });
  assert.equal((await review('hr', jobId)).applications.length, 0, 'a draft is not seen');
  const a = await apply('zandi', jobId);
  await assert.rejects(apply('zandi', jobId), /already applied/);
  assert.deepEqual([status(a), notices.length, notices[0].members.sort().join()], ['submitted', 1, 'boss,hr,zandi']);
  mock.timers.setTime(momentOf('2026-12-11', '08:00'));
  await assert.rejects(apply('thabo', jobId), /closed/);
});

test('the panel: alone first, a conflict is out, and nobody else looks', async () => {
  const jobId = await openJob();
  const a = await apply('zandi', jobId);
  await assert.rejects(review('zandi', jobId), code('permission-denied'));
  member('viewer', ['viewer']);
  await assert.rejects(review('viewer', jobId), code('permission-denied'));
  await as('boss', f.saveReview, { applicationId: a, scores: [4, 5], note: 'Strong' });
  let seen = (await review('pay', jobId)).applications[0];
  assert.deepEqual([seen.scored, seen.average, seen.reviews], [1, null, []], 'not before your own scores');
  await as('pay', f.saveReview, { applicationId: a, scores: [3, 4] });
  seen = (await review('pay', jobId)).applications[0];
  assert.deepEqual([seen.average, seen.reviews.length], [4, 2]);
  await assert.rejects(as('hr', f.saveReview, { applicationId: a, scores: [1, 1] }), /Only the panel/);
  await as('pay', f.openApplicationPaper, { applicationId: a, kind: 'cv' });
  assert.ok(list(`tenants/${T}/auditLog`).some((l) => l.action === 'application.view' && l.actorUid === 'pay'));

  const b = await apply('cousin', jobId);
  await as('boss', f.saveReview, { applicationId: b, conflict: 'yes' });
  const hidden = (await review('boss', jobId)).applications.find((x: { applicationId: string }) => x.applicationId === b);
  assert.deepEqual([hidden.conflict, 'why' in hidden], [true, false]);
  await assert.rejects(as('boss', f.openApplicationPaper, { applicationId: b, kind: 'cv' }), code('permission-denied'));
  await assert.rejects(as('boss', f.decideApplications, { applicationIds: [b], status: 'shortlisted' }), /You know this applicant/);
  await assert.rejects(as('boss', f.saveReview, { applicationId: b, scores: [5, 5] }), /know this applicant/);
});

test('from interview to employee: nobody appoints alone, and the person goes on with their own record', async () => {
  const jobId = await openJob();
  const a = await apply('zandi', jobId);
  const b = await apply('thabo', jobId);
  const when = { applicationId: a, date: '2026-12-14', time: '9:30', minutes: '45' };
  await assert.rejects(as('hr', f.planInterview, { ...when, how: 'online', where: 'http://meet.test/x' }), /https/);
  await as('hr', f.planInterview, { ...when, how: 'online', where: 'https://meet.test/x' });
  await as('zandi', f.answerInterview, { applicationId: a, answer: 'other', note: 'After 14:00 please' });
  await assert.rejects(as('thabo', f.answerInterview, { applicationId: a, answer: 'accepted' }), code('not-found'));
  await as('hr', f.planInterview, { ...when, time: '14:30', how: 'inPerson', where: '1 Demo Street' });
  assert.equal(read(`applications/${a}`)!.interview.answer, 'asked');
  const offer = { applicationId: a, startDate: '2027-01-11', answerBy: '2026-12-18', pay: 'R 18 500 a month', contract: 'permanent' };
  await assert.rejects(as('hr', f.makeOffer, offer), /Somebody else on the panel/);
  await as('boss', f.saveReview, { applicationId: a, scores: [5, 5] });
  await as('hr', f.makeOffer, offer);
  await as('zandi', f.answerOffer, { applicationId: a, answer: 'accepted' });
  const [e] = list(`tenants/${T}/employees`);
  assert.deepEqual([e.firstName, e.occupation, e.startDate, e.status, e.loginUid], ['zandi', 'Teacher', '2027-01-11', 'onboarding', 'zandi']);
  assert.deepEqual([read(`tenants/${T}/members/zandi`)!.roles, read(`tenants/${T}/members/zandi`)!.employeeId], [['employee'], e.id]);
  assert.deepEqual([read(`tenants/${T}/jobs/${jobId}`)!.status, read(`publicJobs/${jobId}`), status(a)], ['filled', undefined, 'hired']);
  await assert.rejects(as('hr', f.decideApplications, { applicationIds: [b], status: 'unsuccessful' }), /reason/);
  await as('hr', f.decideApplications, { applicationIds: [b], status: 'unsuccessful', reason: 'Less experience', message: 'We wish you well.' });
  assert.ok(!JSON.stringify([read(`applications/${b}`), notices]).includes('Less experience'), 'the reason stays inside');
});

test('somebody who already works here keeps one record, and lost access does not come back', async () => {
  const jobId = await openJob({ positions: '3' });
  const win = async (uid: string) => {
    const a = await apply(uid, jobId);
    await as('hr', f.decideApplications, { applicationIds: [a], status: 'shortlisted' });
    await as('boss', f.saveReview, { applicationId: a, scores: [5, 5] });
    await as('hr', f.makeOffer, { applicationId: a, startDate: '2027-01-11', answerBy: '2026-12-18', pay: 'R 18 500', contract: 'fixed' });
    await as(uid, f.answerOffer, { applicationId: a, answer: 'accepted' });
  };
  member('ann', ['employee'], { employeeId: 'e1' });
  member('gone', ['viewer'], { status: 'suspended' });
  await win('ann');
  assert.equal(list(`tenants/${T}/employees`).length, 0);
  await win('gone');
  assert.deepEqual([list(`tenants/${T}/employees`)[0].loginUid, read(`tenants/${T}/members/gone`)!.status], [undefined, 'suspended']);
  await win('pay');
  assert.deepEqual([read(`tenants/${T}/members/pay`)!.roles, read(`tenants/${T}/jobs/${jobId}`)!.status], [['payroll', 'employee'], 'filled']);
});

test('stopping deletes the files at once, and everything is forgotten in time', async () => {
  const jobId = await openJob();
  const [a, b] = [await apply('zandi', jobId), await apply('thabo', jobId)];
  await as('boss', f.saveReview, { applicationId: b, scores: [2, 2], note: 'Private note' });
  await as('zandi', f.withdrawApplication, { applicationId: a });
  assert.deepEqual([files.size, read(`applications/${a}`)!.why, read(`applications/${a}`)!.phone], [1, '', null]);
  await as('hr', f.decideApplications, { applicationIds: [b], status: 'unsuccessful', reason: 'Less experience' });
  assert.deepEqual(await tidyJobs('2026-12-12'), { forgotten: 0, closed: 1 });
  assert.equal(read(`tenants/${T}/jobs/${jobId}`)!.status, 'closed');
  assert.equal((await tidyJobs('2027-12-02')).forgotten, 2);
  assert.deepEqual([files.size, list('applications').length, list(`tenants/${T}/jobs/${jobId}/reviews`).length, list(`tenants/${T}/jobs/${jobId}/decisions`).length], [0, 0, 0, 0]);
});

test('the chat of an application: the applicant and the business, nobody else', async () => {
  const a = await apply('zandi', await openJob());
  const conversation = { context: { kind: 'application', id: `${T}/${a}` } };
  const may = async (from: string) => (await chatOptions.canSend!({ db: undefined as never, from, conversation })).ok;
  assert.deepEqual([await may('zandi'), await may('hr'), await may('thabo')], [true, true, false]);
  assert.equal(await chatOptions.displayName!(undefined as never, 'zandi'), 'zandi Applicant');
});
