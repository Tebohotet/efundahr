// A small in-memory Firestore, only for tests. It lets `npm test` run the real functions without an emulator.
// It knows what our functions use, and like the real one it refuses a transaction that reads after writing.
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { outbox, type Notice } from '../chat/notices';
import { adminAuth, db } from '../lib/db';



/** Messages that eFundaHR would put in the chat. */
export const notices: Notice[] = [];

type Data = Record<string, any>;
const store = new Map<string, { data: Data; version: number }>();
export const files = new Map<string, Buffer>();
const users = new Map<string, { uid: string; email: string }>();
let counter = 0;
const autoId = () => `auto${String(++counter).padStart(16, '0')}`;

function resolve(v: any): any {
  if (v instanceof FieldValue) return v.isEqual(FieldValue.serverTimestamp()) ? Timestamp.now() : v;
  if (v instanceof Timestamp || v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(resolve);
  return Object.fromEntries(Object.entries(v).map(([k, x]) => {
    if (x === undefined) throw new Error(`undefined value for ${k}`);
    return [k, resolve(x)];
  }));
}

function put(path: string, data: Data) {
  store.set(path, { data, version: (store.get(path)?.version ?? 0) + 1 });
}
function write(kind: 'create' | 'set' | 'update', path: string, data: Data, merge = false) {
  const cur = store.get(path)?.data;
  if (kind === 'create' && cur) throw Object.assign(new Error(`exists: ${path}`), { code: 6 });
  if (kind === 'update' && !cur) throw Object.assign(new Error(`missing: ${path}`), { code: 5 });
  if (kind !== 'update') return put(path, merge ? { ...cur, ...resolve(data) } : resolve(data));
  const next = structuredCloneData(cur!);
  for (const [k, v] of Object.entries(data)) {
    const keys = k.split('.');
    let at = next;
    for (const x of keys.slice(0, -1)) at = at[x] ??= {};
    const last = keys[keys.length - 1];
    if (v instanceof FieldValue && v.isEqual(FieldValue.delete())) delete at[last];
    else at[last] = resolve(v);
  }
  put(path, next);
}
const structuredCloneData = (v: any): any =>
  v instanceof Timestamp || v === null || typeof v !== 'object' ? v : Array.isArray(v) ? v.map(structuredCloneData) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, structuredCloneData(x)]));

function snap(path: string) {
  const s = store.get(path);
  return {
    id: path.split('/').pop()!, ref: ref(path), exists: !!s,
    data: () => (s ? structuredCloneData(s.data) : undefined),
    updateTime: s ? Timestamp.fromMillis(s.version) : undefined,
  };
}
function ref(path: string): any {
  return {
    path, id: path.split('/').pop()!, get: async () => snap(path), collection: (c: string) => collection(`${path}/${c}`),
    set: async (d: Data, o?: { merge?: boolean }) => write('set', path, d, o?.merge),
    create: async (d: Data) => write('create', path, d),
    update: async (d: Data) => write('update', path, d),
  };
}
function collection(path: string, filters: ((d: Data) => boolean)[] = [], max = Infinity): any {
  const run = () => {
    const docs = [...store.keys()].filter((k) => k.startsWith(`${path}/`) && !k.slice(path.length + 1).includes('/')).map(snap)
      .filter((d) => filters.every((f) => f(d.data()!))).slice(0, max);
    return { docs, size: docs.length, empty: docs.length === 0 };
  };
  return {
    doc: (i?: string) => ref(`${path}/${i ?? autoId()}`), get: async () => run(), run,
    where: (f: string, op: string, v: any) => collection(path, [...filters, (d) => {
      const x = f.split('.').reduce((at: any, k) => at?.[k], d);
      return op === '==' ? x === v : op === '<=' ? x != null && x <= v : op === '>=' ? x != null && x >= v : (x ?? []).includes(v);
    }], max),
    limit: (n: number) => collection(path, filters, n),
  };
}
function writer(queue: (() => void)[]) {
  const w: any = {
    set: (r: any, d: Data, o?: { merge?: boolean }) => (queue.push(() => write('set', r.path, d, o?.merge)), w),
    create: (r: any, d: Data) => (queue.push(() => write('create', r.path, d)), w),
    update: (r: any, d: Data) => (queue.push(() => write('update', r.path, d)), w),
    delete: (r: any) => (queue.push(() => store.delete(r.path)), w),
  };
  return w;
}
/** All writes happen or none do. */
function commit(queue: (() => void)[]) {
  const before = new Map(store);
  try {
    queue.forEach((f) => f());
  } catch (e) {
    store.clear();
    before.forEach((v, k) => store.set(k, v));
    throw e;
  }
}

/** Points the real `db`, `adminAuth` and Storage objects at memory. */
export function useFakes(): void {
  outbox.post = async (n) => void notices.push(n);
  Object.assign(db, {
    doc: ref,
    collection,
    collectionGroup: (name: string) => {
      const group = (filters: ((d: Data) => boolean)[]): any => ({
        where: (f: string, op: string, v: any) => group([...filters, (d) => (op === '<=' ? d[f] != null && d[f] <= v : d[f] === v)]),
        limit: () => group(filters),
        get: async () => ({ docs: [...store.keys()].filter((k) => k.split('/').at(-2) === name).map(snap).filter((d) => filters.every((x) => x(d.data()!))) }),
      });
      return group([]);
    },
    batch: () => {
      const q: (() => void)[] = [];
      return Object.assign(writer(q), { commit: async () => commit(q) });
    },
    runTransaction: async (fn: (tx: any) => Promise<any>) => {
      const q: (() => void)[] = [];
      const out = await fn(Object.assign(writer(q), {
        get: async (r: any) => {
          if (q.length) throw new Error('Firestore transactions require all reads to be executed before all writes.');
          return r.get();
        },
      }));
      commit(q);
      return out;
    },
  });
  Object.assign(adminAuth, {
    getUser: async (uid: string) => ({ uid, customClaims: { platformAdmin: uid.startsWith('staff') } }),
    getUserByEmail: async (email: string) => users.get(email) ?? Promise.reject(Object.assign(new Error('no user'), { code: 'auth/user-not-found' })),
    createUser: async ({ email }: { email: string }) => {
      const u = { uid: `u_${email.split('@')[0]}`, email };
      users.set(email, u);
      return u;
    },
  });
  Object.assign(getStorage(), {
    bucket: () => ({
      deleteFiles: async () => files.clear(),
      file: (path: string) => ({
        exists: async () => [files.has(path)],
        getMetadata: async () => [{ size: files.get(path)!.length }],
        download: async (o?: { start: number; end: number }) => [o ? files.get(path)!.subarray(o.start, o.end + 1) : files.get(path)!],
        delete: async () => files.delete(path),
        save: async (b: Buffer) => void files.set(path, b),
      }),
    }),
  });
}

export function reset(): void {
  store.clear();
  files.clear();
  users.clear();
  notices.length = 0;
}
export const read = (path: string): Data | undefined => store.get(path)?.data;
export const seed = (path: string, data: Data): void => put(path, resolve(data));
export const list = (path: string): Data[] => collection(path).run().docs.map((d: any) => ({ id: d.id, ...d.data() }));

/** Calls a function the way the app does. */
export const call = (fn: any, uid: string | null, data: Data, token: Data = {}): Promise<any> =>
  Promise.resolve(fn.run({ data, auth: uid ? { uid, token } : undefined, rawRequest: {} }));
