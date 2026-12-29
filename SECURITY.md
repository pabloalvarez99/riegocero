# Security and Agronomic Safety Policy

## Supported versions

riegocero is a static web application and Rust/WebAssembly workspace in early
development. Security and safety fixes are applied exclusively to the latest
`main` branch.

| Version | Supported |
| --- | --- |
| `main` (latest commit) | Yes |
| Older commits / snapshots | No |

## Reporting a software vulnerability privately

Do **not** open a public issue for exploitable software vulnerabilities or
privacy leaks (for example, cross-site scripting, WebAssembly memory-safety bugs
in `crates/bindings`, or unintended transmission of exact farm coordinates).

Report them privately through **GitHub Private Vulnerability Reporting**:

1. Go to the **Security** tab of this repository on GitHub.
2. Click **Report a vulnerability**
   (`https://github.com/pabloalvarez99/riegocero/security/advisories/new`).
3. Include the commit hash, steps or input payload to reproduce the problem, and
   what data or browser boundary is affected.

No email addresses are used; all coordination happens inside the private GitHub
security advisory.

## Reporting dangerous irrigation or frost advice

A calculation error in an agricultural tool can harm a grower's crop, waste
scarce water, or give false confidence during a freeze. Treat any of the
following as a high-priority safety bug:

- The card recommends an irrigation duration that could severely under-water or
  waterlog a crop without displaying its warning, pulse split, or hand-feel soil
  check.
- Stale, cached, cross-comuna, or missing-rain forecast data is silently turned
  into today's watering order without stating what is missing.
- Frost warnings or sub-zero temperature promises appear on screen while frost
  alerts are meant to be disabled or unvalidated.

How to report dangerous advice:

- **Publicly (preferred when no personal or farm-identifying data is involved):**
  open an issue using the **Wrong or dangerous advice** template so growers and
  reviewers can see the warning immediately.
- **Privately (if the report involves a real farm's private details or could be
  abused before a fix lands):** use the same **Security → Report a
  vulnerability** form on GitHub.

Include the comuna (not exact farm coordinates), crop, growth stage, dripper
numbers, the date/time shown on the card, and a screenshot or copied SMS text if
available.

## Security and privacy architecture

- **Zero accounts, cookies, or tracking:** user entries stay in `localStorage`
  on the device (or in memory when storage is blocked).
- **Coarse weather queries:** Open-Meteo requests round coordinates to `0.1°`
  (about 11 km). Optional EOX 2016 satellite tiles are fetched only after an
  explicit tap with a clear on-screen notice.
- **Zero runtime JS/WASM third-party packages:** `crates/water` and
  `crates/bindings` link zero external crates, and the browser bundle ships zero
  third-party JavaScript libraries (`THIRD_PARTY.md`, enforced in `./ci.sh`).
