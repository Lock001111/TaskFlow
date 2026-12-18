# Security Specification: TaskFlow Pro Firestore Rules

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections (`tasks`, `trashedTasks`, `completedHistory`, `archivedHistory`, `activityLogs`, `pushDevices`) belongs strictly to the authenticated, email-verified user matching `userId == request.auth.uid` and `ownerId == request.auth.uid`.
2. A subcollection document (`tasks`, `trashedTasks`, `completedHistory`, `archivedHistory`, `activityLogs`, `pushDevices`) cannot be created or updated unless the parent `/users/{userId}` workspace document exists and is owned by `request.auth.uid`.
3. `createdAt` and `ownerId` are immutable once created, and timestamps (`createdAt`, `updatedAt`) must strictly equal `request.time`.
4. All document IDs (`userId`, `taskId`, `historyId`, `logId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
5. No shadow/ghost keys are permitted on create (`hasOnly`) or update (`affectedKeys().hasOnly()`).
6. List queries enforce `resource.data.ownerId == request.auth.uid` without `get()`/`exists()` inside `allow list`.
7. Completed history, archived history, trashed tasks, and activity logs are immutable/append-only or deletable by owner (restore/unarchive/purge) and cannot be modified in place after creation.
8. Task hashtags (`tags`) are bounded to at most 20 string entries, `quickAddPresets` to at most 40 entries, and reminder-only schedules (`hasReminder`, `reminderDate`, `reminderTime`) obey the same length and key allowlists as deadlines.
9. Cross-device notification center sync fields on `/users/{userId}` (`syncedNotifications` max 40 maps, `notificationsClearedAt` max 40 chars, `syncedSentNotifKeys` max 100 strings, `activeSnoozes` max 40 maps) are strictly bounded and updatable only by the verified owner via a dedicated action branch.
10. Registered workspace hashtags (`managedTags`) on `/users/{userId}` are strictly bounded to at most 100 string entries and modifiable only by the verified owner.
11. Per-task (`snoozeMinutes`), per-category (`categories[].snoozeMinutes`), and per-subcategory (`categories[].subcategorySnoozeMinutes`) snooze durations are strictly bounded (`1..10080` minutes), quick-add default time settings (`quickAddDefaultTimeMode` enum, `quickAddDefaultTimeFixed` max 10 chars, `quickAddDefaultTimeOffsetMinutes` `1..1440`) and collapsible view booleans (`tasksCollapse*`) are validated on `/users/{userId}`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Write**: Create `/users/u1/tasks/t1` with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email**: Create `/users/u1/tasks/t1` with `email_verified: false` -> `PERMISSION_DENIED`.
3. **Cross-User Read/Write**: Authenticated as `u2`, read/write `/users/u1/tasks/t1` -> `PERMISSION_DENIED`.
4. **Identity Spoofing**: Authenticated as `u1`, create task with `ownerId: "u2"` -> `PERMISSION_DENIED`.
5. **Shadow / Ghost Field Injection**: Create task with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
6. **Oversized String Poisoning**: Create task with `title` of 500 chars (> 300 maxLength) -> `PERMISSION_DENIED`.
7. **ID Path Poisoning**: Create task with `taskId` containing spaces/slashes or >128 chars -> `PERMISSION_DENIED`.
8. **Invalid Enum Value**: Create task with `priority: "urgent_fake"` -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: Create task with `createdAt: "2020-01-01"` instead of `request.time` -> `PERMISSION_DENIED`.
10. **Immutable Owner Mutation**: Update task trying to change `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
11. **Unbounded Array Exhaustion**: Create task with 150 subtasks (> 100 max) -> `PERMISSION_DENIED`.
12. **Blanket List Query**: List `/users/u1/tasks` as `u2` -> `PERMISSION_DENIED`.
