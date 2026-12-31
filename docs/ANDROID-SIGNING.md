# Android signing continuity

The Android package ID is `com.alamaldaf3.electronic`. Android will reject an in-place APK update when the new APK is signed by a different certificate, even when the package ID and version are correct.

Three published artifacts were inspected and have different certificate fingerprints:

- `android-build-2003`: `EE0800F0488B10451699C74EAB501453EEDCDDD72522F0D1290CCB7B5CDECBFF`
- `android-build-2018`: `AFBE01B071BE4EEB919B5E2423D5477596FCFD0A02E416E41C8458DE8B7C2413`
- `latest-apk`: `A1085F2985E6612A2BDF1FC5DB3C50A66377B92D61C79BDCE4F6D184281AAF71`

These fingerprints are not interchangeable. The correct secret must match the APK actually installed on the user's device, which may be an earlier build not listed above.

## Required repository Actions secrets

Never commit a keystore or password to the repository.

1. Recover the original keystore that signed the APK already installed on the target devices. A certificate inside an APK is public and cannot be used to reconstruct its private key.
2. Confirm the keystore uses the default debug alias and credentials expected by the generated Capacitor debug build:
   - Alias: `androiddebugkey`
   - Store password: `android`
   - Key password: `android`
3. Encode the recovered keystore as one base64 line:
   ```bash
   base64 -w0 ~/.android/debug.keystore
   ```
4. In GitHub, open the repository Settings → Secrets and variables → Actions and add:
   - `ANDROID_DEBUG_KEYSTORE_BASE64`: the one-line base64 keystore content.
   - `ANDROID_RELEASE_CERT_SHA256`: the SHA-256 certificate fingerprint from the APK currently installed on the devices, with or without colons.

## Verify the installed APK

Use Android Build Tools on a trusted machine:

```bash
apksigner verify --print-certs app-currently-installed.apk
```

Copy the `Signer #1 certificate SHA-256 digest` value into `ANDROID_RELEASE_CERT_SHA256`.

The workflow compares the certificate of every candidate APK with that configured fingerprint. It publishes an APK release only when the keystore is present and the certificate matches. If either secret is missing or the fingerprints differ, CI can still build a test artifact, but it will not publish a distributable APK release.

## Important

- Do not replace the original key with a newly generated key to try to fix an update. That creates another incompatible signature.
- Do not uninstall the installed app or clear its data as a workaround.
- If the original private key cannot be recovered, a native APK update signed by a new key cannot update existing installations. The remaining no-reinstall path is a compatible OTA web update, which must stay disabled until tested on a real device with the installed app version.
