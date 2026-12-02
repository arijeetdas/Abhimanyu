"""Shared route dependencies.

AUTH PLACEHOLDER (owner: auth). Every route depends on `current_user`, so wiring auth is a change
in this file only. Today it returns an anonymous user while AUTH_REQUIRED=false. To wire Firebase:
  1. `uv add firebase-admin` and initialise it with FIREBASE_CREDENTIALS_PATH.
  2. Read `Authorization: Bearer <id_token>`, verify it with `firebase_admin.auth.verify_id_token`.
  3. Return `User(uid=..., role=...)`; raise `ApiException(401, "UNAUTHENTICATED", ...)` when the
     token is missing or invalid.
The app sends the token once `setAuthTokenProvider` is called (frontend/src/lib/api.ts).
"""

from dataclasses import dataclass

from fastapi import Header

from app.api.errors import ApiException
from app.config import get_settings


@dataclass(frozen=True)
class User:
    uid: str
    role: str = "investor"
    anonymous: bool = False


ANONYMOUS = User(uid="anonymous", anonymous=True)


def current_user(authorization: str | None = Header(default=None)) -> User:
    if not get_settings().auth_required:
        return ANONYMOUS
    if not authorization or not authorization.lower().startswith("bearer "):
        raise ApiException(401, "UNAUTHENTICATED", "Sign in to use this endpoint.")
    # Token verification is not wired yet (see the module docstring).
    raise ApiException(
        503, "SERVICE_UNAVAILABLE", "Authentication is not configured on this server."
    )
