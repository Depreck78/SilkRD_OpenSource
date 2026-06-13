# Open Source Checklist

Use this before making the repository public.

## Required

- Confirm the GNU Affero General Public License v3.0 only (AGPL-3.0-only) in
  LICENSE is the intended project license.
- Confirm the copyright holder in LICENSE and NOTICE is correct.
- Run `npm run check`.
- Review `.env.local` and any local notes for secrets before initializing or
  pushing a Git repository.
- Rotate any credentials that were ever committed, copied into issues, or shared
  in logs.
- Do not commit `.env.local`, hosted proxy URLs, private server code, deploy
  blueprints, or packaged release artifacts.
- Update README.md with the public repository URL after the remote exists.

## Recommended GitHub Settings

- Enable private vulnerability reporting.
- Enable Dependabot alerts and security updates.
- Require the CI workflow before merging pull requests.
- Protect the default branch.
- Add repository topics such as `finance`, `react`, `vite`, `typescript`, and
  `portfolio`.

## Release Hygiene

- Update CHANGELOG.md before tagging releases.
- Re-run `npm run license:check` after dependency changes.
- Rebuild from a clean checkout before publishing release assets.
