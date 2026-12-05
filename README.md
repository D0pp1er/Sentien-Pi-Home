# Sentien Pi Home

Local Phase 1 account verification for the Sentien Pi desktop product.

## Run locally

Use Node.js 22.19 or newer in the 22.x line. Run the following commands in this repository:

    npm test
    npm start

Open [Sentien Pi Home](http://127.0.0.1:4173) in your browser. The server listens on the local computer. Set SENTIEN_HOME_PORT to select a different port.

## Verify the account reset

1. Register with an email, an international WhatsApp phone number, and a test password of at least 12 characters.
2. Sign in. Confirm the email and saved phone number displayed on the account page.
3. Under **Erase test account**, enter the same email and current password, then click **Delete test account**.
4. Confirm the app signs you out. Register again using the same email and phone number. Sign in with the newly chosen password.

Deletion removes the signed-in account record and its sessions from the local database. It frees both identifiers for registration in one database operation. The confirmation form accepts only the email and password of the currently signed-in account.

## AWS handoff

This slice uses a local SQLite account store. Cloud sign-in will use the AWS resources the project owner creates manually. Before enabling this reset against staging accounts, connect it to the staging identity store and profile data, and verify that identity removal, session invalidation, and phone-number release can safely be retried. WhatsApp pairing is a later integration.
