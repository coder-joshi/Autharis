# Token Policy

| Item | Value | Config |
| --- | --- | --- |
| Access token | 10 minutes, opaque | `ACCESS_TOKEN_TTL_SECONDS` (default `600`) |
| ID token | 10 minutes | `ID_TOKEN_TTL_SECONDS` (default `600`) |
| Refresh token | Only with `offline_access`. 14 days from each use, never past the family's absolute limit | `REFRESH_TOKEN_TTL_SECONDS` (default `1209600`) |
| Refresh family absolute limit | 30 days from the original login | `REFRESH_ABSOLUTE_TTL_SECONDS` (default `2592000`) |
| Rotation | Every refresh returns a new refresh token and marks the old one used | fixed |
| Reuse of a rotated token | Revokes the whole family: all its refresh tokens and access tokens | fixed |
| Replay of an authorization code | Revokes tokens already issued from that code | fixed |
| Session | Idle 2 h, absolute 12 h | `SESSION_IDLE_TTL_SECONDS` (default `7200`), `SESSION_ABSOLUTE_TTL_SECONDS` (default `43200`) |
| Logout | Ends the Autharis session only. Offline refresh tokens survive, by design | fixed |
| Disabled user, password reset | All sessions, access tokens and refresh tokens revoked | fixed |
| Revocation limit | Access tokens are opaque and checked in the database, so revocation is immediate at Autharis. A separate resource server would need an introspection endpoint, which is not implemented. | fixed |

Strict rotation has one consequence: if a client sends the same refresh token twice at once, the second request is indistinguishable from theft and the family is revoked. That is the intended safe default.
