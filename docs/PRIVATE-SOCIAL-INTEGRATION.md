# Private Social Hub — integration and security notes

## Current implementation

The private social area is mounted inside the signed-in user's own profile. It reads only the owner's linked-account metadata from this UID-scoped path:

- privateSocialAccounts/{uid}/accounts/{accountId}
- privateSocialPosts/{uid}/posts/{postId}
- privateSocialMessages/{uid}/threads/{threadId}/messages/{messageId}

Firestore rules allow reads only when request.auth.uid == uid. Admin claims do not grant access. Client writes are denied so provider metadata and imported feed items must be written by trusted backend code.

OAuth credentials and transient authorization state are server-only:

- privateSocialTokens/{uid}/providers/{providerId}
- privateSocialOAuthSessions/{uid}/sessions/{sessionId}

Firestore rules deny all client access to these paths. Do not store access tokens, refresh tokens, client secrets, or authorization codes in browser storage, public app settings, or Git.

Private media belongs under private-social/{uid}/... in Firebase Storage. Storage rules allow access only to the matching owner UID; administrators are not granted read access.

The profile UI intentionally does not claim that an account is connected until a trusted OAuth integration writes a verified connection record. Until provider credentials, callbacks, and approvals are configured, provider buttons only open the platform's official site.

## Provider limitations and prerequisites

A single third-party API cannot provide unrestricted access to every personal feed and action across all providers. Implement and review each provider separately:

- **Facebook / Instagram:** Meta developer app, OAuth redirect URI, approved permissions and App Review. Instagram publishing and insights generally require eligible professional accounts; personal-feed access is not equivalent to full consumer-app browsing.
- **WhatsApp:** WhatsApp Business Platform / Cloud API is for business messaging and templates. It is not a personal WhatsApp social feed.
- **TikTok:** developer app, Login Kit and separately approved Content Posting/API products and scopes; publishing permissions are subject to review.
- **X:** developer project and API access plan with the required read/write scopes.
- **Snapchat:** Snap Kit / Public Profile capabilities are limited to the products and scopes approved for the app; they do not expose every personal account feed.

For every provider, use OAuth authorization code flow with state validation and PKCE where supported. Exchange codes on the server, validate callback state, encrypt tokens using managed server-side secrets/KMS, store refresh/access tokens only in server-only documents, rotate/revoke tokens, and never log secrets.

## Release gates

Do not mark the integration live until all of the following are complete:

1. Provider developer applications and callback URLs are configured.
2. Secrets are stored in Google Secret Manager / Firebase Functions secrets, not in GitHub source or frontend bundles.
3. Server-side OAuth start/callback, state/PKCE validation, token refresh, disconnect, and revocation are implemented.
4. Each provider's allowed feed, publishing, reaction, comment, and messaging scopes are documented and approved.
5. Firestore and Storage owner-only tests pass, including denial for another user and an admin-claimed account.
6. Provider-specific tests pass with consenting test accounts.
7. A review confirms no social tokens or private feed data are exposed in public collections, logs, analytics, or app settings.

The current profile section, local-first draft storage, explicit share confirmation, and owner-only account metadata are a foundation, not proof that provider OAuth or unified publishing is already live.


## Local-first media and unified sharing (approved product decision)

Firebase is not the media or post-content storage center for this feature.

### Storage architecture

- The user's device is the primary store for original photos, videos, drafts, and locally retained post content. Use the platform's durable app-private file storage (not browser localStorage or temporary cache) and a local metadata index.
- Firebase Authentication may identify the signed-in user. Firestore may hold only the minimum account-link metadata, permission state, provider IDs, and operational sync markers needed by the feature. Do not put post bodies, images, video, or message content in Firebase.
- OAuth access/refresh tokens remain server-side in a secrets-backed token vault; never store them in the app bundle, localStorage, Firestore-readable documents, or Git.
- When a user publishes, send media from the device directly to the selected provider's official API after explicit consent. Do not stage the media in Firebase Storage or an app-owned media bucket.
- A user may optionally choose an encrypted backup destination they control. It must be opt-in, clearly disclosed, and independently deletable. Without backup, uninstalling or losing the device may lose locally stored originals.
- Cross-device continuity is therefore optional and requires an explicitly selected backup/sync provider; do not silently copy media to Firebase.

### One-tap multi-platform share flow

1. A merchant or office owner selects an existing post or creates a draft.
2. The app lists only provider accounts that this user has explicitly connected and authorized.
3. The user selects one, several, or all eligible accounts.
4. Show a preview and per-provider eligibility/permission status before publishing.
5. Require a final explicit confirmation.
6. Publish directly from the device to each provider through its approved official API, where supported.
7. Show an independent result per provider; never report success until that provider confirms it. Retry only the failed destinations and avoid duplicate publishing with idempotency keys where supported.

If a provider does not expose the required publishing endpoint or permission, explain that limitation and offer its official app/site as a manual fallback. Do not claim that a share-sheet handoff equals a confirmed post.

### Data minimization and resilience

- Keep local drafts and media usable offline.
- Store only small operational metadata remotely; do not create public feeds from private social posts.
- Encrypt local sensitive metadata using OS-backed secure storage where available.
- Provide user-controlled export and deletion of local copies and optional backups.
- Explain that direct publishing APIs may require a server-side OAuth token exchange or provider-specific upload session. Any such backend must process the media transiently and must not persist it as app storage.
