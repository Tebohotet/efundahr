// Drivers, vehicles and trips. Pure rules, no database.
import { addDays } from '../hours/time';
import { paperState } from '../rules/papers';
import type { StatusOf } from '../status/statuses';

export interface FleetPaperKind {
  id: string;
  label: string;
  /** An administrator may say that it is not needed, with a reason. The others are always needed. */
  optional: boolean;
}
export type Area = 'drivers' | 'vehicles';
/** Keep in step with app/lib/models/transport.dart (a test compares them). */
export const FLEET_PAPERS: Record<Area, readonly FleetPaperKind[]> = {
  drivers: [
    { id: 'licence', label: 'Driving licence', optional: false },
    { id: 'pdp', label: 'Professional driving permit (PrDP)', optional: true },
  ],
  vehicles: [
    { id: 'disc', label: 'Licence disc', optional: false },
    { id: 'insurance', label: 'Insurance for passengers', optional: false },
    { id: 'roadworthy', label: 'Roadworthy certificate', optional: true },
    { id: 'operating', label: 'Operating licence', optional: true },
  ],
};
export interface FleetPaper {
  status: StatusOf<'document'>;
  expires: string | null;
  path: string | null;
  name: string | null;
  type: string | null;
  savedBy: string;
  note: string | null;
}
export interface FleetDoc {
  status: StatusOf<'fleet'>;
  papers: Record<string, FleetPaper>;
}

const WORDS = { missing: 'is missing', waiting: 'is waiting for a check', expired: 'is over', rejected: 'was not accepted' } as const;
/** Why this driver or vehicle cannot be used on that day. Empty: it can. */
export function fleetProblems(area: Area, d: FleetDoc, date: string): string[] {
  const out: string[] = d.status === 'blocked' ? [area === 'drivers' ? 'This driver is blocked.' : 'This vehicle is blocked.'] : [];
  for (const k of FLEET_PAPERS[area]) {
    const p = d.papers[k.id];
    const state = paperState(p?.status, p?.expires ?? undefined, date);
    if (state === 'verified' || state === 'not_needed') continue;
    out.push(`${k.label} ${state === 'expired' ? `is over on ${p.expires}` : WORDS[state]}.`);
  }
  return out;
}

/** Messages go out 30 and 7 days before the last day, and the day after it. */
export function wakeOn(papers: Record<string, FleetPaper>, today: string): string | null {
  const days = Object.values(papers).filter((p) => p.status === 'verified' && p.expires).flatMap((p) => [addDays(p.expires!, -30), addDays(p.expires!, -7), addDays(p.expires!, 1)]);
  return days.filter((d) => d > today).sort()[0] ?? null;
}
export function expiryLines(area: Area, papers: Record<string, FleetPaper>, today: string): string[] {
  const soon = addDays(today, 30);
  return FLEET_PAPERS[area].flatMap((k) => {
    const p = papers[k.id];
    if (p?.status !== 'verified' || !p.expires || p.expires > soon) return [];
    return [`${k.label}: ${p.expires < today ? `over since ${p.expires}` : `until ${p.expires}`}`];
  });
}

export interface Busy {
  id: string;
  from: number;
  to: number;
  status: StatusOf<'trip'>;
  driverId: string;
  vehicleId: string;
  riderIds: string[];
}
/** The driver, the vehicle or a passenger is somewhere else at that time. */
export function tripClash(t: Omit<Busy, 'status'>, others: Busy[], nameOf: (employeeId: string) => string): string | null {
  for (const o of others) {
    if (o.id === t.id || o.status === 'cancelled' || o.status === 'declined' || o.from >= t.to || o.to <= t.from) continue;
    if (o.driverId === t.driverId) return 'This driver has another trip at that time.';
    if (o.vehicleId === t.vehicleId) return 'This vehicle is on another trip at that time.';
    const twice = t.riderIds.find((r) => o.riderIds.includes(r));
    if (twice) return `${nameOf(twice)} is on another trip at that time.`;
  }
  return null;
}
