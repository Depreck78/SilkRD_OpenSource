# Contributing

Thanks for helping improve Silk Road AI Research.

## Development Setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

Real provider credentials are optional for most frontend work. Keep local
secrets in `.env.local`; do not commit real keys, tokens, account IDs, or
private brokerage data.

## Before Opening a Pull Request

Run:

```bash
npm run check
```

For dependency changes, also review THIRD_PARTY_NOTICES.md and make sure
`npm run license:check` still passes.

## Pull Request Guidelines

- Keep changes focused and explain user-facing behavior clearly.
- Include screenshots or short recordings for meaningful UI changes.
- Prefer small, testable changes over broad rewrites.
- Document new environment variables in `.env.example` and README.md.
- Avoid committing generated build output, local config, logs, or credentials.

## Issues

Use bug reports for reproducible problems and feature requests for proposed
product changes. For security issues, follow SECURITY.md instead of opening a
public issue.

## Coding Style

- TypeScript and React are the default for application code.
- Keep components and helpers readable before adding abstractions.
- Prefer existing app patterns for state, styling, and data loading.
- Run the production build before requesting review.
