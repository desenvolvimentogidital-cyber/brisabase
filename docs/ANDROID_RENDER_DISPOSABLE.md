# Android physical qualification — disposable Render service

Dedicated branch from the E02-V green SHA, not a release of BrisaBase Cloud.
One free web service runs the real auth router and repository against fresh
PostgreSQL 16 and Redis on loopback. No production data, admin panel, signup,
REST, external provider, Functions or Storage routes are exposed. Runtime
role is restricted and migrations use a distinct role. HTTPS terminates at
Render; origin and host must match, and the RP ID is the assigned hostname.
Only the fixture account is available; the test password is configured in
the service environment, never in Git. Every cold boot clears the disposable
database and sessions, so perform the six-step test in one active session.

This is a narrowly scoped lab, not a qualified independent production
deployment. The Render free plan is selected explicitly. No persistent disk,
managed database, managed cache, paid plan or upgrade is authorized. Stop
the service after the test and do not use production credentials.
