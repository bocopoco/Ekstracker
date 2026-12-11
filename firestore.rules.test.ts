/**
 * Phase 0 Dirty Dozen Security Rule Verification Spec for Extracker.
 * Validates the 12 adversarial cases against structural invariants declared
 * in firebase-blueprint.json and firestore.rules without external emulator packages.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  path: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; emailVerified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated read',
    path: '/users/userA/schools/sch-1',
    operation: 'get',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-tenant write',
    path: '/users/userA/members/m-1',
    operation: 'update',
    auth: { uid: 'userB', emailVerified: true },
    payload: { name: 'Tampered' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified email write',
    path: '/users/userA',
    operation: 'create',
    auth: { uid: 'userA', emailVerified: false },
    payload: { ownerId: 'userA' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Identity spoofing (ownerId mismatch)',
    path: '/users/userA/schools/sch-1',
    operation: 'create',
    auth: { uid: 'userA', emailVerified: true },
    payload: { id: 'sch-1', ownerId: 'userB', name: 'Fake' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Document ID mismatch',
    path: '/users/userA/schools/sch-1',
    operation: 'create',
    auth: { uid: 'userA', emailVerified: true },
    payload: { id: 'sch-999', ownerId: 'userA', name: 'School' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'ID poisoning (path traversal / oversize ID)',
    path: '/users/userA/schools/' + 'x'.repeat(200),
    operation: 'create',
    auth: { uid: 'userA', emailVerified: true },
    payload: { id: 'x'.repeat(200), ownerId: 'userA' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Ghost field injection on create',
    path: '/users/userA',
    operation: 'create',
    auth: { uid: 'userA', emailVerified: true },
    payload: { ownerId: 'userA', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Ghost field injection on update',
    path: '/users/userA/members/m-1',
    operation: 'update',
    auth: { uid: 'userA', emailVerified: true },
    payload: { ghostFlag: 'injected' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Immutable ownerId/createdAt mutation',
    path: '/users/userA/schools/sch-1',
    operation: 'update',
    auth: { uid: 'userA', emailVerified: true },
    payload: { ownerId: 'userB', createdAt: '1999-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Client-forged server timestamp',
    path: '/users/userA/periods/2026-2027',
    operation: 'create',
    auth: { uid: 'userA', emailVerified: true },
    payload: { id: '2026-2027', ownerId: 'userA', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'String size exhaustion (> maxLength)',
    path: '/users/userA/members/m-1',
    operation: 'update',
    auth: { uid: 'userA', emailVerified: true },
    payload: { name: 'A'.repeat(500) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Orphaned subcollection create without parent user workspace',
    path: '/users/missingUser/sessions/s-1',
    operation: 'create',
    auth: { uid: 'missingUser', emailVerified: true },
    payload: { id: 's-1', ownerId: 'missingUser' },
    expected: 'PERMISSION_DENIED',
  },
];
