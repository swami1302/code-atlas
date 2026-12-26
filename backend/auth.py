import hashlib
import logging
import secrets
from datetime import UTC, datetime, timedelta
from typing import Annotated
from urllib.parse import urlencode
from uuid import UUID

import jwt
from fastapi import APIRouter, Cookie, Depends, HTTPException, Response, status
from fastapi.responses import RedirectResponse
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert

from config import settings
from db import Session
from github import GitHubUser, fetch_signed_in_user
from models import RefreshToken, User
from schemas import ApiResponse, UserResponse

# Sign in with GitHub. GitHub says who the user is, once; after that our own two tokens
# do, both in cookies that JavaScript can't read (HttpOnly):
#
#   access_token   a JWT: the user's id and an expiry, signed by us. Checked on every
#                  request, without the database. Short-lived, as it can't be taken back.
#   refresh_token  random. Only gets new access tokens, at /auth/refresh, and works once:
#                  each use replaces it. Its hash is in Postgres, so deleting the rows
#                  ends the sign-in.

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth")

ACCESS_LIFETIME = timedelta(minutes=15)
REFRESH_LIFETIME = timedelta(days=30)  # from the sign-in; replacing it adds no time
# Two tabs can refresh with the same token at the same moment. Later than this, a used
# token means that someone has a copy.
REUSE_LEEWAY = timedelta(seconds=10)
STATE_LIFETIME = timedelta(minutes=10)  # to finish signing in on GitHub's page
JWT_ALGORITHM = "HS256"


def set_cookie(
    response: Response, name: str, value: str, lifetime: timedelta, path: str
) -> None:
    response.set_cookie(
        name,
        value,
        max_age=int(lifetime.total_seconds()),
        path=path,
        httponly=True,
        # Other sites can link to us, but their forms and scripts can't send our cookies
        samesite="lax",
        # HTTPS only, except in development, where the site is http://localhost
        secure=settings.frontend_url.startswith("https://"),
    )


def hash_token(token: str) -> str:
    # A fast hash is enough: unlike a password, the token is random and can't be guessed
    return hashlib.sha256(token.encode()).hexdigest()


def create_access_token(user_id: UUID, lifetime: timedelta = ACCESS_LIFETIME) -> str:
    payload = {"sub": str(user_id), "exp": datetime.now(UTC) + lifetime}
    return jwt.encode(payload, settings.jwt_secret, algorithm=JWT_ALGORITHM)


async def current_user_id(access_token: Annotated[str, Cookie()] = "") -> UUID:
    """Who is asking. A dependency: a route that uses it answers 401 to anyone not
    signed in."""
    try:
        # algorithms is fixed: the token must not choose how it is checked
        payload = jwt.decode(
            access_token,
            settings.jwt_secret,
            algorithms=[JWT_ALGORITHM],
            options={"require": ["sub", "exp"]},
        )
    except jwt.InvalidTokenError:  # missing, expired, altered or signed by someone else
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in") from None
    return UUID(payload["sub"])


CurrentUserId = Annotated[UUID, Depends(current_user_id)]


# Step 1: off to GitHub. No scope is asked for, so we only get the public profile.
@router.get("/github")
async def sign_in() -> RedirectResponse:
    # A random value that GitHub hands back to the callback. It must match the cookie,
    # which proves that the sign-in was started in this browser. Without it, an attacker
    # could send someone a callback link that signs them in to the attacker's account.
    state = secrets.token_urlsafe(32)
    query = urlencode({"client_id": settings.github_client_id, "state": state})
    response = RedirectResponse(f"https://github.com/login/oauth/authorize?{query}")
    set_cookie(response, "oauth_state", state, STATE_LIFETIME, "/auth")
    return response


def add_refresh_token(session: Session, **columns) -> str:
    """Add a new refresh token's row, and return the token for the cookie."""
    refresh_token = secrets.token_urlsafe(32)
    session.add(RefreshToken(token_hash=hash_token(refresh_token), **columns))
    return refresh_token


async def load_refresh_token(
    session: Session, refresh_token: str
) -> RefreshToken | None:
    """The row of a token that hasn't expired. Locks the user's row until the commit, so
    that a user's refreshes and sign-outs run one after the other: none of them can miss
    a token that another one is just adding."""
    token_hash = hash_token(refresh_token)
    await session.execute(
        select(User.id)
        .join(RefreshToken)
        .where(RefreshToken.token_hash == token_hash)
        .with_for_update(of=User)
    )
    # A second query, to see what changed while the first one waited for the lock
    return await session.scalar(
        select(RefreshToken).where(
            RefreshToken.token_hash == token_hash, RefreshToken.expires_at > func.now()
        )
    )


async def end_sign_in(session: Session, sign_in_id: UUID) -> None:
    await session.execute(
        delete(RefreshToken).where(RefreshToken.sign_in_id == sign_in_id)
    )
    await session.commit()


async def save_sign_in(session: Session, github_user: GitHubUser) -> tuple[UUID, str]:
    """Create or update the user, and start a new sign-in. Returns the user's id and
    the refresh token."""
    profile = {"username": github_user.username, "avatar_url": github_user.avatar_url}
    # One statement, so two first sign-ins at the same moment can't clash
    user_id = await session.scalar(
        insert(User)
        .values(github_id=github_user.id, **profile)
        .on_conflict_do_update(index_elements=[User.github_id], set_=profile)
        .returning(User.id)
    )
    # Clean up here, instead of in a scheduled job
    await session.execute(
        delete(RefreshToken).where(RefreshToken.expires_at < func.now())
    )
    refresh_token = add_refresh_token(
        session, user_id=user_id, expires_at=datetime.now(UTC) + REFRESH_LIFETIME
    )
    await session.commit()
    return user_id, refresh_token


# Step 2: GitHub sends the browser back here. Always answers with a redirect to the
# frontend: this is a page visit, so nobody would read a JSON error.
@router.get("/github/callback")
async def sign_in_callback(
    session: Session,
    code: str = "",  # missing when the user clicked Cancel
    state: str = "",
    oauth_state: Annotated[str, Cookie()] = "",
) -> RedirectResponse:
    failed = RedirectResponse(f"{settings.frontend_url}/?sign_in=failed")
    failed.delete_cookie("oauth_state", path="/auth")
    # Compared as bytes: compare_digest refuses text that isn't ASCII
    same_browser = secrets.compare_digest(state.encode(), oauth_state.encode())
    if not (code and state and same_browser):
        return failed
    try:
        github_user = await fetch_signed_in_user(code)
        user_id, refresh_token = await save_sign_in(session, github_user)
    except Exception:
        # Anything: a refused code, an unreadable reply, a database error. The user goes
        # back to the app either way.
        logger.exception("GitHub sign-in failed")
        return failed

    response = RedirectResponse(f"{settings.frontend_url}/repos")
    response.delete_cookie("oauth_state", path="/auth")
    access_token = create_access_token(user_id)
    set_cookie(response, "access_token", access_token, ACCESS_LIFETIME, "/")
    # Only sent to /auth: no other route has a use for it
    set_cookie(response, "refresh_token", refresh_token, REFRESH_LIFETIME, "/auth")
    return response


# The frontend calls this when a request gets a 401, then tries that request again
@router.post("/refresh")
async def refresh(
    response: Response,
    session: Session,
    refresh_token: Annotated[str, Cookie()] = "",
) -> ApiResponse[None]:
    token = await load_refresh_token(session, refresh_token)
    if token is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in")

    now = datetime.now(UTC)
    if token.updated_at is None:  # still in use: replace it
        token.updated_at = now
        new_token = add_refresh_token(
            session,
            user_id=token.user_id,
            sign_in_id=token.sign_in_id,
            expires_at=token.expires_at,
        )
        await session.commit()
        set_cookie(
            response, "refresh_token", new_token, token.expires_at - now, "/auth"
        )
    elif now - token.updated_at > REUSE_LEEWAY:
        # Two people have this token, and we can't tell which one is the user. End the
        # sign-in for both; the user can sign in again.
        logger.warning("Used refresh token came back, user %s", token.user_id)
        await end_sign_in(session, token.sign_in_id)
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in")
    # Else another tab replaced it a moment ago: the browser already has the new one

    access_token = create_access_token(token.user_id)
    set_cookie(response, "access_token", access_token, ACCESS_LIFETIME, "/")
    return ApiResponse(message="Access token renewed")


# Works without a valid access token, so an expired one can't stop anyone signing out
@router.post("/sign-out")
async def sign_out(
    response: Response,
    session: Session,
    refresh_token: Annotated[str, Cookie()] = "",
) -> ApiResponse[None]:
    token = await load_refresh_token(session, refresh_token)
    if token:
        await end_sign_in(session, token.sign_in_id)
    response.delete_cookie("access_token", path="/")
    response.delete_cookie("refresh_token", path="/auth")
    return ApiResponse(message="Signed out")


# Who is signed in: the frontend can't read the cookies, so it asks
@router.get("/me")
async def me(session: Session, user_id: CurrentUserId) -> ApiResponse[UserResponse]:
    user = await session.get(User, user_id)
    if user is None:  # deleted while the access token was still valid
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Please sign in")
    return ApiResponse(message="Signed in", data=UserResponse.model_validate(user))
