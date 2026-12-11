# Security baseline — كلشي يمك

## Protections implemented in this branch

- Firestore rules use the Firebase Auth admin custom claim for privileged writes; the catch-all Firestore rule denies unmatched access.
- Storage writes are scoped to authenticated owners or admins, with MIME-type and file-size checks.
- Subscription payment evidence is private, owner-readable, create-only for the submitter, and deletable only by an admin.
- Generic private uploads are owner-only and limited to 10 MiB.
- Friday Market media uploads are capped at 25 MiB and restricted to the documented media types.
- Emulator regression tests cover private payment proofs, ownership, upload limits, and unauthenticated access.
- Callable wallet functions require authentication; administrative wallet operations check the admin custom claim. Function instance fan-out is capped.

## Required production hardening before public launch

These items require Firebase / Google Play Console owner actions or platform-specific configuration; they are not enabled merely by merging this branch:

1. Require multi-factor authentication for every administrator account. Keep at least two trusted recovery methods and never share administrator credentials.
2. Configure Firebase App Check separately for Android (Play Integrity), iOS (App Attest / DeviceCheck), and web (reCAPTCHA Enterprise where applicable). Ship the matching SDK/provider integration, monitor valid traffic, then enable enforcement service-by-service. Do not enforce before valid clients have been tested.
3. Review Firebase Authentication authorized domains and enabled sign-in providers; disable providers the app does not use.
4. Review IAM roles and service-account keys. Use least privilege, rotate exposed keys, and never put Admin SDK credentials in the app or repository.
5. Enable budget alerts, Firebase/Google Cloud audit logging, and alerts for unusual authentication, Storage, and Functions activity.
6. Keep production Firestore and Storage rules deployed from reviewed commits only. Do not use public read/write rules as a workaround.

## Security limitations

- No client-side rule can protect a privileged account if its administrator credentials or custom claims are compromised.
- App Check is not a substitute for authentication or authorization.
- File MIME metadata is checked by Storage rules; high-risk workflows may additionally require server-side file signature / malware scanning.
- This document is a hardening baseline, not a claim that a formal penetration test or independent security audit has been completed.
