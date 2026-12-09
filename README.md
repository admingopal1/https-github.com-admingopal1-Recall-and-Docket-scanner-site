# Docket Scanner

Integrated web app containing the Docket Scanner, Reports, and Recall Segregation experiences.

## Main files

- `index.html` — main integrated application. Reports and Recall Segregation are available inside the main page.
- `auth.js` — shared authentication helper used by the main app.
- `login.html` — sign-in page.
- `ORIGINALS/Reports.html` — original standalone RO & Recall Dispatch Report, retained as a backup.
- `ORIGINALS/Recall_Segregation_Dashboard.html` — original standalone Recall Segregation dashboard, retained as a backup.

## Deployment

Deploy the repository root as a static site (for example, with Vercel). Keep `index.html`, `auth.js`, and `login.html` together at the repository root.

## Important testing checklist

Before treating a deployment as production-ready, verify:

1. Email and mobile OTP sign-in flows.
2. Main Docket Scanner data loading and CSV import.
3. Reports tab loads its Google Apps Script data and refreshes correctly.
4. Recall Segregation tab requests camera permission and scans correctly.
5. Recall batch upload, scan logging, CSV export, and Firestore writes.
6. Sign-out and access restrictions for inactive/non-admin users.

The original standalone pages in `ORIGINALS/` are backup copies; the integrated main page is the intended entry point.

This README documents the source layout. It does not claim that a live deployment or device/browser test has been completed.
