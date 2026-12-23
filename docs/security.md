# Security

What the code does today, each with the test that checks it (`apps/api/test/`, run by `npm test`).
A passing test is not an independent security review; that is E15.2.

| Claim | Test file |
|---|---|
| Staff patient, form, concept, terminology and export paths refuse a caller without a staff sign-in | `security` |
| A patient token does not work as a staff sign-in | `security` |
| The front desk role cannot read records, forms filled, offers, reported values or assignments, or export | `security` |
| A nurse cannot assign fields; a nurse cannot export | `assignments`, `export-routes` |
| Five wrong passwords lock a staff account, or a patient account | `auth`, `security` |
| Staff and patient sessions stop working once expired | `security` |
| The staff cookie is HttpOnly and SameSite=Strict, and Secure when `EMR_SECURE_COOKIE=on` | `auth`, `security` |
| Patient passwords, invite codes and session tokens are not stored as sent | `patient-join`, `security` |
| An invite works once, expires, and is replaced by a newer one | `patient-join` |
| A patient cannot use another patient's task or see their history | `patient-data` |
| Rule wording is not sent to the patient app | `patient-data` |
| The audit log cannot be deleted from through the application's connection | `auth` |
| Exports hold no name, identifier, free text or full birth date | `export-deidentify` |
| Each export is logged with who, scope and patient count | `export-routes` |
| Only admin and doctor can merge or undo; a merged-away record refuses reads, writes and patient sign-in | `merge` |
| Attached files open only for doctor and nurse, only under their own patient, and each read is logged; the type is read from the content (PDF, PNG, JPEG) | `documents` |
| Orders, lab worklist and critical results are for doctor and nurse only; only a doctor orders, verifies and acknowledges; order history and critical alerts cannot be removed | `orders`, `worklist`, `results`, `critical`, `imaging` |
| A server error does not send database details | `security` |
| Terminology files are read only from the terminology folder | `load-file` |
| A Marketplace form whose checksum differs is refused | `marketplace` |

## The installer must do

None of this is done or checked by the code.

- Put HTTPS in front, keep the API on 127.0.0.1 and set `EMR_SECURE_COOKIE=on`.
- Encrypt the disk and the backups. Limit who can reach the database and the server.
- A database administrator can change anything, including the audit log.
