# Security Summary

**Reviewed Files**: 12
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Cross-Account Data Leakage | `src/App.tsx` | 473 | Signing out or switching Google accounts on a shared browser left previous tasks, history, backups, and widget snapshots in IndexedDB/`localStorage`. | High | Fixed | Added `resetWorkspaceForAccountSwitch` and `clearNativeBridgeData` to wipe local workspace state, internal backups, timers, sync session caches, and widget snapshots on sign-out or cross-account login, and tagged payloads with `lastOwnerUid`. |
| Prototype Pollution & Unvalidated JSON Restore | `src/lib/storage.ts` | 99 | Imported JSON backup payloads were merged into React state and synced without stripping `__proto__`/`constructor`/`prototype` keys, checking file size, or validating field schemas/owner IDs. | High | Fixed | Added `stripUnsafeKeys` and `sanitizeImportedPayload` (with a 10 MB file check and confirmation prompt in `src/App.tsx:5460`) to strip dangerous keys, enforce field caps/enums/dates, and bind records strictly to the active account UID. |
| Unsafe External Event Links | `src/lib/googleCalendar.ts`, `src/components/CalendarView.tsx` | 92, 998 | External `htmlLink` URLs from synced calendar events were rendered directly into `<a href>` without protocol validation. | Medium | Fixed | Added `isSafeHttpUrl` in `src/lib/utils.ts` and enforced `https:`/`http:` protocol filtering before storing or rendering event links. |
| Spreadsheet Formula Injection | `src/lib/exportImport.ts` | 29 | User-supplied task titles, descriptions, categories, and history titles starting with `=`, `+`, `-`, `@`, tab, or carriage return could be interpreted as formulas when opened in Excel. | Medium | Fixed | Added `escapeSpreadsheetCell` to prefix formula-triggering characters with `'`, and bounded Excel imports to 10 MB / 1,000 rows with strict date, time, and string-length validation. |
| Weak Identifier Generation | `src/lib/utils.ts`, `src/lib/nativeBridge.ts` | 1, 186 | Task, log, notification, and quick-capture identifiers relied on `Math.random()` rather than cryptographic randomness. | Low | Fixed | Switched `uid()` to `crypto.randomUUID()` / `crypto.getRandomValues()` and routed native quick-capture ID generation through `uid()`. |
| Legacy Unauthenticated Prototype Files | `public/assets/aistudio/` | — | Unused static HTML, SVG, manifest, and service-worker prototype files remained in `public/assets/aistudio/`. | Low | Fixed | Removed all four unused legacy files so only the active application bundle and service worker are served. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Firestore Database Rules | `firestore.rules` | Denies all access by default (`allow read, write: if false`), requires verified email (`request.auth.token.email_verified == true`), enforces per-user `ownerId == request.auth.uid` ownership, validates strict field allowlists (`hasOnly`), and bounds array/string sizes across `users`, `tasks`, `trashedTasks`, `completedHistory`, `archivedHistory`, `activityLogs`, and `pushDevices`. Audited with `@firebase/eslint-plugin-security-rules` (`npx eslint firestore.rules` exited with 0 issues). |
| Secrets & OAuth Handling | `src/lib/firebase.ts`, `src/lib/googleCalendar.ts` | Contains no hardcoded private server secrets or client secrets; Firebase client configuration uses public web app config and Google Calendar integration runs client-side with user-consented OAuth Bearer tokens. |
| Safe Rendering | `src/App.tsx`, `src/components/*` | Uses React JSX text bindings exclusively across components with no `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `new Function`. |
| State Consistency & Race Conditions | `src/App.tsx`, `src/lib/firestoreSync.ts` | Eliminated deferred side effects inside React functional state updaters, synced category edits/trash purges/restores cleanly to Cloud Firestore, and surfaced Firestore write failures clearly to the user. |
| Dependency Audit | `package.json`, `bun.lock` | `bun audit` surfaced 10 transitive advisories in `firebase` (`@grpc/grpc-js`, `websocket-driver`), `exceljs` (`unzipper`, `archiver`, `glob`, `uuid`), and build/lint dev dependencies (`vite-plugin-pwa`, `eslint`). None run as exposed server handlers in this client-side Vite SPA, and local file import parsing is guarded by strict size, row, schema, and URL/formula sanitization checks. |

## PoC Verification

### Cross-Account Local Workspace Isolation

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Account Switch & Sign-Out Local Data Cleanup |
| Impact | High |
| Affected File | `src/App.tsx:473`, `src/App.tsx:528`, `src/App.tsx:853` |
| Test Scenario | User A signs in and stores tasks/backups locally; later User B signs into Google on the same browser or User A signs out. |

#### How It Was Fixed
Added `resetWorkspaceForAccountSwitch` and `clearNativeBridgeData` to clear React state, IndexedDB workspace data, internal backups, snooze timers, sync session caches, and native widget storage whenever a user signs out or a different UID authenticates.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | User A clicks Sign Out (`handleGoogleSignOut` at `src/App.tsx:853`) or User B authenticates while `lastOwnerUidRef.current` holds User A's UID (`src/App.tsx:528`). | Sign-out or account mismatch detected |
| 2 | `resetWorkspaceForAccountSwitch` (`src/App.tsx:473`) clears snooze timers, calls `clearNativeBridgeData()` and `resetFirestoreSyncSessionCache()`, resets React state to `createCleanGuestPayload()`, and overwrites IndexedDB workspace + internal backups. | Previous account's tasks, logs, and backups erased from client storage |
| 3 | Cloud migration runs only with empty arrays on account switch (`src/App.tsx:544`), then subscribes strictly to `/users/${userB.uid}` in Firestore. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Neither sign-out nor switching Google accounts on a shared browser can leak User A's local tasks, history, backups, or widget snapshots into User B's workspace or Firestore account.

---

### Malicious JSON Backup Import & Prototype Pollution

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated JSON Restore / Prototype Pollution |
| Impact | High |
| Affected File | `src/lib/storage.ts:99`, `src/lib/storage.ts:412`, `src/App.tsx:5459` |
| Test Scenario | Uploading a crafted backup `.json` file containing `{"__proto__": {"isAdmin": true}, "tasks": [{"title": "<img src=x onerror=alert(1)>", "ownerId": "victim_uid", "dueDate": "invalid-date", "priority": "superuser"}]}` or oversized >10 MB payload. |

#### How It Was Fixed
Added `stripUnsafeKeys` and `sanitizeImportedPayload` in `src/lib/storage.ts` paired with a 10 MB file size guard and user confirmation modal in `src/App.tsx`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | File arrives at `onImportJsonBackup` (`src/App.tsx:5459`). Files over 10 MB throw immediately at line 5461. | Oversized payloads rejected |
| 2 | Parsed JSON enters `sanitizeImportedPayload` (`src/lib/storage.ts:412`) and `stripUnsafeKeys` (`src/lib/storage.ts:99`). | `__proto__`, `constructor`, and `prototype` keys are dropped |
| 3 | Each task passes through `sanitizeTaskRecord` (`src/lib/storage.ts:121`): `ownerId` is overridden with `currentUid`, `priority` defaults to `'medium'`, invalid `dueDate` forces `hasDeadline = false`, and JSX renders `title` strictly as plain text. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Crafted JSON backups cannot pollute object prototypes, forge another user's `ownerId`, inject executable HTML, or corrupt task scheduling state.

---

### Unsafe External Calendar Event Links

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe URL Scheme in Anchor Link |
| Impact | Medium |
| Affected File | `src/lib/googleCalendar.ts:92`, `src/components/CalendarView.tsx:998` |
| Test Scenario | A synced calendar event supplies `htmlLink: "javascript:alert(document.domain)"`. |

#### How It Was Fixed
Added `isSafeHttpUrl()` in `src/lib/utils.ts` and validated `htmlLink` both during event mapping in `src/lib/googleCalendar.ts` and prior to rendering `<a href>` in `src/components/CalendarView.tsx`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Event payload containing `htmlLink: "javascript:alert(...)"` enters `fetchGoogleCalendarEvents` (`src/lib/googleCalendar.ts:92`). | `isSafeHttpUrl` parses URL and checks `protocol === 'https:' || protocol === 'http:'`, returning `false` |
| 2 | `htmlLink` is set to `undefined` on the event object. | Unsafe URL stripped at ingestion |
| 3 | At render time (`src/components/CalendarView.tsx:998`), `{ev.htmlLink && isSafeHttpUrl(ev.htmlLink) && (...)}` omits the anchor element altogether. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Non-HTTP(S) URL schemes (`javascript:`, `data:`) are stripped on ingest and blocked at render time.

---

### Spreadsheet Formula Injection on Excel Export

#### Summary
| Field | Value |
|---|---|
| Issue Type | CSV / Excel Formula Injection |
| Impact | Medium |
| Affected File | `src/lib/exportImport.ts:29`, `src/lib/exportImport.ts:116` |
| Test Scenario | A task titled `=HYPERLINK("https://example.com","Click")` is exported to `.xlsx`. |

#### How It Was Fixed
Added `escapeSpreadsheetCell()` in `src/lib/exportImport.ts` and applied it across all user-controlled text cells in both active task and history worksheets.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Task title `=HYPERLINK(...)` is passed to `escapeSpreadsheetCell` (`src/lib/exportImport.ts:29`) during Excel row generation (`src/lib/exportImport.ts:116`). | Leading trigger character `=` matches `/^[=+\-@\t\r]/` |
| 2 | Function returns `'=HYPERLINK(...)` so spreadsheet software treats the cell strictly as literal text. | Formula execution neutralized |
| 3 | When re-imported later via `parseExcelImportFile`, leading `'` is trimmed cleanly while `MAX_EXCEL_IMPORT_ROWS` (1,000) and field validators guard ingestion. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Exported `.xlsx` files safely neutralize leading formula characters while keeping round-trip Excel imports consistent.
