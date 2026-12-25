import { FieldValue, type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import { auditIn } from '../lib/audit';
import { db } from '../lib/db';
import { oneOf, optDate, optEmail, optPhone, optStr, str } from '../lib/validate';
import { WORKER_TYPES } from '../rules/employee';

/** The ordinary details of an employee. ID, tax and bank numbers are never among them. */
export function employeeFields(p: Record<string, unknown>) {
  return {
    firstName: str(p.firstName, 'First name', 1, 60),
    lastName: str(p.lastName, 'Surname', 1, 60),
    workerType: oneOf(p.workerType, 'Worker type', WORKER_TYPES),
    email: optEmail(p.email),
    phone: optPhone(p.phone),
    occupation: optStr(p.occupation, 'Occupation', 80),
    department: optStr(p.department, 'Department', 80),
    startDate: optDate(p.startDate, 'Start date'),
  };
}

export interface Source {
  app: string;
  externalRef: string | null;
}

export const counterRef = (tenantId: string) => db.doc(`tenants/${tenantId}/system/counters`);

/**
 * Adds a draft employee with the next number (E0001, E0002, ...). Used by the app and by the API.
 * Do every other read of the transaction before calling this: it reads the counter, then only writes.
 */
export async function createEmployeeIn(
  tx: Transaction, tenantId: string, fields: ReturnType<typeof employeeFields>, source: Source, by: string,
): Promise<{ ref: DocumentReference; employeeNumber: string }> {
  const next = Number((await tx.get(counterRef(tenantId))).data()?.employees ?? 0) + 1;
  const employeeNumber = `E${String(next).padStart(4, '0')}`;
  const ref = db.collection(`tenants/${tenantId}/employees`).doc();
  tx.set(counterRef(tenantId), { employees: next }, { merge: true });
  tx.create(ref, {
    ...fields, employeeNumber, status: 'draft', source, hasTaxNumber: false, bank: { status: 'missing' },
    checks: {}, checkExpires: {}, checkNotes: {}, docs: {},
    createdBy: by, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
  });
  auditIn(tx, tenantId, { action: 'employee.create', actorUid: by, targetId: ref.id, details: { employeeNumber, app: source.app } });
  return { ref, employeeNumber };
}
