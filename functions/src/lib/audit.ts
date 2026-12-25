// Same pattern as the eFundaSA LMS (firebase/functions/src/lib/audit.ts): only the server writes the audit log,
// and the entry is saved in the same transaction or batch as the change, so one never exists without the other.
import { FieldValue, type Transaction, type WriteBatch } from 'firebase-admin/firestore';
import { db } from './db';

export interface AuditEntry {
  /** What happened, e.g. 'employee.create'. See developer-site/reference/logs.md. */
  action: string;
  /** uid of the person, or 'api:<keyId>' when another app did it. */
  actorUid: string;
  targetId?: string;
  /** Short facts only. Never an ID number, tax number, full account number or file contents. */
  details?: Record<string, unknown>;
}

function newEntry(tenantId: string, entry: AuditEntry) {
  return {
    ref: db.collection(`tenants/${tenantId}/auditLog`).doc(),
    data: { ...entry, at: FieldValue.serverTimestamp() },
  };
}

/** Adds the audit entry to a transaction or batch. */
export function auditIn(w: Transaction | WriteBatch, tenantId: string, entry: AuditEntry): void {
  const { ref, data } = newEntry(tenantId, entry);
  (w as WriteBatch).set(ref, data);
}

/** Writes the audit entry on its own. Always await it. */
export async function audit(tenantId: string, entry: AuditEntry): Promise<void> {
  const { ref, data } = newEntry(tenantId, entry);
  await ref.set(data);
}
