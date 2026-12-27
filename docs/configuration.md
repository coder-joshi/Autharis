# Configuration

Reference of all environment variables used by Autharis. Never commit real values or secrets to Git.

| Variable                         | Default                         | Required   | Meaning                                                                             |
| -------------------------------- | ------------------------------- | ---------- | ----------------------------------------------------------------------------------- |
| `NODE_ENV`                       | `development`                   | no         | `production` enables `Secure` and `__Host-` cookies and the `https://` issuer check |
| `PORT`                           | `3000`                          | no         | Listen port                                                                         |
| `AUTHARIS_ISSUER`                | none                            | yes        | Public origin, no trailing slash, `https://` in production                          |
| `DATABASE_URL`                   | none                            | yes        | PostgreSQL connection string                                                        |
| `DB_POOL_MAX`                    | `10`                            | no         | Connection pool size                                                                |
| `TRUST_PROXY`                    | `false`                         | no         | Proxy hop count (e.g. `1`); never `true`                                            |
| `REQUIRE_EMAIL_VERIFICATION`     | `true`                          | no         | Block login until the email is verified                                             |
| `SESSION_IDLE_TTL_SECONDS`       | `7200`                          | no         | Idle session limit (2 hours)                                                        |
| `SESSION_ABSOLUTE_TTL_SECONDS`   | `43200`                         | no         | Absolute session limit (12 hours)                                                   |
| `AUTH_CODE_TTL_SECONDS`          | `60`                            | no         | Authorization code life (10 to 600)                                                 |
| `ACCESS_TOKEN_TTL_SECONDS`       | `600`                           | no         | Access token life (60 to 3600)                                                      |
| `ID_TOKEN_TTL_SECONDS`           | `600`                           | no         | ID token life (60 to 3600)                                                          |
| `REFRESH_TOKEN_TTL_SECONDS`      | `1209600`                       | no         | Refresh token life from each use (14 days)                                          |
| `REFRESH_ABSOLUTE_TTL_SECONDS`   | `2592000`                       | no         | Refresh family absolute limit (30 days)                                             |
| `AUTHARIS_SIGNING_KEY_PATH`      | none                            | yes        | PEM private key path (RSA, 2048 bits or more)                                       |
| `AUTHARIS_EXTRA_PUBLIC_KEYS_DIR` | none                            | no         | Directory of public PEMs published in the JWKS                                      |
| `DASHBOARD_DIR`                  | auto                            | no         | Built dashboard directory (set to `/app/dashboard/dist` in the Docker image)        |
| `SMTP_URL`                       | none                            | production | Mail server URL (e.g. `smtp://...` or `smtps://...`)                                |
| `MAIL_FROM`                      | `Autharis <no-reply@localhost>` | production | `From` address for verification and password-reset emails                           |
| `POSTGRES_PASSWORD`              | none                            | compose    | Database password used by Docker Compose                                            |
| `TEST_DATABASE_URL`              | none                            | tests      | Must name a database ending in `_test`                                              |
