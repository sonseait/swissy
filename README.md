# Swissy

A self-hosted workspace for debugging webhooks, testing email, and getting everyday developer chores done in one tab.

Point an integration at a Swissy webhook to see what it actually sent. Give your app a test inbox to check its emails. Then format the payload, share a snippet, or preview a Markdown draft without leaving the workspace. Swissy runs as one Go binary with an embedded web UI and SQLite storage.

![Swissy workspace overview with recent activity and shortcuts to developer tools](docs/screenshots/overview.webp)

## What you can do

- **Debug integrations.** Capture HTTP requests at unique webhook URLs and inspect methods, paths, headers, query strings, and bodies as they arrive.
- **Test outgoing email.** Set up SMTP test mailboxes and watch messages arrive live. Connect S3-compatible storage to keep raw messages.
- **Work with text and code.** Format JSON and SQL, convert JSON/YAML/TOML/CSV/XML, generate Go structs or TypeScript types, and encode, decode, hash, or manipulate text. Share syntax-highlighted pastes with raw links and optional expiration.
- **Make and preview assets.** Edit Markdown side by side with a live preview and print to PDF, crop and resize images in the browser, and download QR codes for URLs, Wi-Fi, or text.
- **Work across time zones.** Pin world clocks, convert timestamps, and [copy period boundaries](docs/time.md) as JSON strings or Unix epoch milliseconds.
- **Manage DNS and test credentials.** Edit DNS records across Cloudflare accounts and preview batch changes with a dry run. Store login details and generate time-based one-time passwords (TOTPs).

## Screenshots

### Inspect a webhook

![Webhook inspector showing captured requests and the JSON body of a sample order event](docs/screenshots/webhooks.webp)

### Write Markdown with a live preview

![Markdown source and rendered preview side by side in Swissy's light theme](docs/screenshots/markdown.webp)

## Quick start

With Go 1.26+, Node.js 24+, and pnpm installed, run from the repository root:

```sh
make web-install
make run
```

Open <http://localhost:8080>. See [development and build instructions](docs/development.md), [runtime configuration](docs/configuration.md), or [container build instructions](docs/containers.md).

**Before hosting:** Swissy has no built-in HTTP authentication. Keep it on a trusted network or behind an authenticated access layer. Login passwords, TOTP secrets, and Cloudflare API credentials are stored unencrypted in SQLite; restrict access to the database and its backups.
