# WhatsApp Cloud API webhook setup

This repository contains a first, isolated webhook endpoint for the WhatsApp Cloud API.
It is not deployed by this commit and does not send OTP messages yet.

## Required secrets

Set these with Firebase Secret Manager (never add them to source files or client apps):

- `WHATSAPP_VERIFY_TOKEN`: a long random string you choose. Enter the exact same value in Meta's **Verify token** field.
- `META_APP_SECRET`: the App Secret from Meta Developers for the **كلشي يمك** Meta app.

Using Firebase CLI from the repository root:

```sh
firebase functions:secrets:set WHATSAPP_VERIFY_TOKEN
firebase functions:secrets:set META_APP_SECRET
```

The CLI prompts for each value. Do not paste either value into GitHub, issue comments, or chat.

## Deployment prerequisite

The Firebase project is currently on the Spark plan. Firebase requires the Blaze pay-as-you-go plan to deploy Cloud Functions. Do not upgrade until the project owner has reviewed billing and enabled budget alerts.

After the owner approves billing and the two secrets have been set:

```sh
firebase deploy --only functions:whatsappWebhook
```

The expected callback URL for this function is:

```
https://us-central1-alam-aldaf3-electronic-922f5.cloudfunctions.net/whatsappWebhook
```

In Meta App Dashboard > WhatsApp > Configuration (or the Webhooks configuration for the WhatsApp use case):

- Callback URL: the URL above
- Verify token: the exact value stored as `WHATSAPP_VERIFY_TOKEN`

Subscribe to the WhatsApp Business Account `messages` field after verification.

## Production OTP is a separate step

Before enabling sign-up OTP, the owner must register the real business phone number, create/obtain a permanent system-user token with the required WhatsApp permissions, and have an **AUTHENTICATION** message template approved by Meta. The temporary test token and test sender number are not production credentials.

The OTP sender and Firebase account-linking flow must be implemented and tested separately before the WhatsApp sign-up button is enabled in the app.
