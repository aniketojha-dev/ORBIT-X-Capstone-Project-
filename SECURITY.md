# Security

## Reporting a problem

Please report security issues privately through
[GitHub's private vulnerability reporting](https://github.com/aniketojha-dev/ORBIT-X-Capstone-Project-/security/advisories/new)
rather than in a public issue. Include the steps to reproduce and what you expected.

## How ORBIT-X protects users

| Area | Measure |
|---|---|
| Passwords | Hashed with bcrypt; at least 8 characters mixing letters with numbers or symbols |
| Sessions | Signed JWTs that expire after one day; changing the password or "sign out everywhere" revokes all existing tokens |
| Access control | Every analysis, area and image lookup is scoped to the signed-in user; other users' items return `404` |
| Abuse | Rate limits on sign-in, sign-up, demo sign-in, satellite search and new analyses |
| Input | Pydantic validation on every request; areas are checked for valid, non-self-intersecting polygons up to 100 km² |
| Database | SQLAlchemy ORM with bound parameters only; no raw SQL built from input |
| Browser | Content Security Policy, HSTS, `X-Frame-Options: DENY`, `nosniff`, strict referrer policy; React escapes all rendered text; sign-in redirects only to in-app paths |
| Secrets | Read from environment variables only; production refuses to start with a weak `SECRET_KEY`; the Supabase key stays on the server and images are served through the API |
| Errors | Users see plain messages; internal details stay in the server log |
| Demo | The shared demo account can't change its password, delete itself or delete analyses |

ORBIT-X uses bearer tokens in an `Authorization` header rather than cookies, so
cross-site request forgery does not apply to the API.

## Dependencies

CI runs `pip-audit` on the backend and `npm audit` on the code shipped to browsers for
every change. One advisory is accepted on purpose:

- **CVE-2026-137940 (Pillow):** a crash in `ImageMath` division on crafted TIFF files.
  No fixed release exists yet. ORBIT-X does not use `ImageMath` or accept uploads; it only
  writes PNGs from its own arrays.

## Known gaps

- The sign-in token is stored in browser `localStorage`; the CSP limits which scripts can
  run, which is the main defence against it being read.
- No password reset or email verification yet (they need an email service).
