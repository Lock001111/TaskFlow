/**
 * Security Rules Verification Specification for TaskFlow Pro
 * Validates the "Dirty Dozen" adversarial payloads against firestore.rules invariants.
 */

export interface DirtyDozenCase {
  name: string;
  path: string;
  operation: 'create' | 'update' | 'get' | 'list' | 'delete';
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    name: '1. Unauthenticated Write',
    path: '/users/user1/tasks/task_1',
    operation: 'create',
    auth: null,
    payload: { id: 'task_1', ownerId: 'user1', title: 'Test' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    name: '2. Unverified Email Write',
    path: '/users/user1/tasks/task_1',
    operation: 'create',
    auth: { uid: 'user1', email_verified: false },
    payload: { id: 'task_1', ownerId: 'user1', title: 'Test' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    name: '3. Cross-User Read',
    path: '/users/user1/tasks/task_1',
    operation: 'get',
    auth: { uid: 'user2', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    name: '4. Identity Spoofing on Create',
    path: '/users/user1/tasks/task_1',
    operation: 'create',
    auth: { uid: 'user1', email_verified: true },
    payload: { id: 'task_1', ownerId: 'user2', title: 'Spoofed' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    name: '5. Shadow / Ghost Field Injection',
    path: '/users/user1/tasks/task_1',
    operation: 'create',
    auth: { uid: 'user1', email_verified: true },
    payload: {
      id: 'task_1',
      ownerId: 'user1',
      title: 'Valid',
      category: 'Kerja',
      priority: 'high',
      hasDeadline: false,
      recurrence: 'none',
      status: 'active',
      cycleCount: 1,
      isAdmin: true,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    name: '6. Oversized String Poisoning',
    path: '/users/user1/tasks/task_1',
    operation: 'create',
    auth: { uid: 'user1', email_verified: true },
    payload: {
      id: 'task_1',
      ownerId: 'user1',
      title: 'A'.repeat(301),
      category: 'Kerja',
      priority: 'medium',
      hasDeadline: false,
      recurrence: 'none',
      status: 'active',
      cycleCount: 1,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    name: '7. ID Path Poisoning',
    path: '/users/user1/tasks/bad$id!@#',
    operation: 'create',
    auth: { uid: 'user1', email_verified: true },
    payload: { id: 'bad$id!@#', ownerId: 'user1', title: 'Bad ID' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    name: '8. Invalid Priority Enum',
    path: '/users/user1/tasks/task_1',
    operation: 'create',
    auth: { uid: 'user1', email_verified: true },
    payload: {
      id: 'task_1',
      ownerId: 'user1',
      title: 'Test',
      category: 'Kerja',
      priority: 'super_urgent',
      hasDeadline: false,
      recurrence: 'none',
      status: 'active',
      cycleCount: 1,
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    name: '9. Client Timestamp Forgery',
    path: '/users/user1/tasks/task_1',
    operation: 'create',
    auth: { uid: 'user1', email_verified: true },
    payload: {
      id: 'task_1',
      ownerId: 'user1',
      title: 'Test',
      category: 'Kerja',
      priority: 'low',
      hasDeadline: false,
      recurrence: 'none',
      status: 'active',
      cycleCount: 1,
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    name: '10. Immutable Owner Mutation',
    path: '/users/user1/tasks/task_1',
    operation: 'update',
    auth: { uid: 'user1', email_verified: true },
    payload: { ownerId: 'user2' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    name: '11. Unbounded Array Exhaustion',
    path: '/users/user1/tasks/task_1',
    operation: 'create',
    auth: { uid: 'user1', email_verified: true },
    payload: {
      id: 'task_1',
      ownerId: 'user1',
      title: 'Too many subtasks',
      category: 'Kerja',
      priority: 'medium',
      hasDeadline: false,
      recurrence: 'none',
      status: 'active',
      cycleCount: 1,
      subtasks: Array.from({ length: 105 }, (_, i) => ({ id: `s_${i}`, title: 'x', done: false })),
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    name: '12. Unauthorized List Query',
    path: '/users/user1/tasks',
    operation: 'list',
    auth: { uid: 'user2', email_verified: true },
    expectedResult: 'PERMISSION_DENIED',
  },
];
