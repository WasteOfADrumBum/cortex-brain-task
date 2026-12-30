# Security policy

Cortex is a personal dashboard. Its live site, [cortex.onesmall.company](https://cortex.onesmall.company), reads and changes the owner's own Todoist, Google Calendar and Google Drive, so reports about it are welcome.

## Supported versions

Only what is deployed to production (the `main` branch, live at cortex.onesmall.company) is supported. Older commits, preview deployments and forks are not.

## Reporting a vulnerability

Please report privately through GitHub: [open a private security advisory](https://github.com/WasteOfADrumBum/cortex-brain-task/security/advisories/new). Do not open a public issue or pull request for a security problem.

Helpful details: what is affected (page, `/api` route or file), how to reproduce it, and what an attacker could do with it. Please don't access, change or keep anyone's data beyond what you need to show the problem, and don't run tests that could disrupt the live site.

## What to expect

- This is a one-person project, so replies are best effort, usually within about 7 days.
- You'll hear whether the report is accepted, and when a fix ships.
- There is no bug bounty.
- Credit in the fix's changelog entry if you'd like it.
