import { HttpsError } from 'firebase-functions/v2/https';
import { db } from './db';

/** The parts of the platform that a business can switch on. A business from before there were modules has HR. */
export const MODULES = ['hr', 'procurement', 'payments', 'transport'] as const;
export type Module = (typeof MODULES)[number];
export const MODULE_NAMES: Record<Module, string> = { hr: 'People and pay', procurement: 'Tenders', payments: 'Suppliers and refunds', transport: 'Staff transport' };

export const modulesOf = (tenant: { modules?: unknown } | undefined): Module[] => (Array.isArray(tenant?.modules) ? MODULES.filter((m) => (tenant.modules as unknown[]).includes(m)) : ['hr']);

export function cleanModules(v: unknown): Module[] | string {
  const list = Array.isArray(v) ? MODULES.filter((m) => v.includes(m)) : [];
  return list.length ? list : 'Choose at least one part.';
}

/** For everything that starts something new. What exists can still be finished and read after a module is switched off. */
export async function requireModule(tenantId: string, m: Module): Promise<void> {
  if (!modulesOf((await db.doc(`tenants/${tenantId}`).get()).data()).includes(m)) {
    throw new HttpsError('failed-precondition', `"${MODULE_NAMES[m]}" is switched off. An administrator can switch it on under Company.`);
  }
}
