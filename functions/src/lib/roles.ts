// The roles inside one business. A person may hold more than one.
export const ROLES = ['admin', 'payroll', 'approver', 'buyer', 'employee', 'viewer'] as const;
export type Role = (typeof ROLES)[number];

export const isRole = (v: unknown): v is Role => (ROLES as readonly unknown[]).includes(v);

/** Cleans a list of roles from the app, or says what is wrong. */
export function cleanRoles(v: unknown): Role[] | string {
  if (!Array.isArray(v) || v.length === 0) return 'Choose at least one role.';
  if (!v.every(isRole)) return `Roles are: ${ROLES.join(', ')}.`;
  return ROLES.filter((r) => v.includes(r));
}
