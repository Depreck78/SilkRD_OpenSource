# Security Policy

## Supported Versions

Security fixes target the current `main` branch and the latest public release,
if releases are published.

## Reporting a Vulnerability

Please do not open public issues for suspected vulnerabilities.

Use GitHub private vulnerability reporting if it is enabled for the repository,
or contact the maintainers through the private security channel listed by the
repository owner. Include:

- A short description of the issue
- Steps to reproduce or a proof of concept
- Affected versions or commits, if known
- Any known impact or workaround

Maintainers should acknowledge valid reports as soon as practical, investigate
privately, and publish a fix or advisory when appropriate.

## Secrets and Market Data

Never commit real Alpaca credentials, API keys, brokerage data, account IDs, or
other private financial information. If a secret is exposed, revoke and rotate it
immediately before continuing work.

The app's provider integrations depend on third-party services. Vulnerabilities
in those services should also be reported to the relevant provider.
