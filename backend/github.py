import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import httpx

from config import settings

GITHUB_API = "https://api.github.com"
# Our OAuth App's own name and password, sent with every request for public data. It is
# not a user's token and shows nothing private. It only raises GitHub's limit for our
# server: 5,000 requests an hour instead of 60.
APP_AUTH = (settings.github_client_id, settings.github_client_secret)

# Protects the worker's disk and memory from huge repositories
MAX_TARBALL_BYTES = 200_000_000

# owner/repo, alone or after https://github.com/ (www. and the scheme optional) or
# git@github.com: (SSH, as `git remote get-url origin` prints it); .git and a
# trailing slash optional. Owners can't contain dots, so gitlab.com/a/b never matches.
GITHUB_URL = re.compile(
    r"^(?:(?:https?://)?(?:www\.)?github\.com/|git@github\.com:)?"
    r"([A-Za-z0-9-]+)/([A-Za-z0-9._-]+?)(?:\.git)?/?$"
)


class RepoError(Exception):
    """Something we can't get from GitHub (bad URL, not found, private, empty, rate
    limited, GitHub down). The message is shown to the user."""


@dataclass(frozen=True)
class RepoRef:
    owner: str
    name: str
    default_branch: str
    commit_sha: str


@dataclass(frozen=True)
class GitHubRepo:
    """A repo in a user's list on GitHub, as the API sends it to the frontend."""

    owner: str
    name: str
    description: str | None
    language: str | None  # the main one, e.g. "Python"
    pushed_at: str | None  # the last push, e.g. "2026-12-27T18:55:07Z"


def parse_github_url(url: str) -> tuple[str, str]:
    match = GITHUB_URL.match(url.strip())
    if not match:
        raise RepoError("That's not a repository URL. Use github.com/owner/repo.")
    return match.group(1), match.group(2)


async def resolve_repo(url: str) -> RepoRef:
    """Turn a public GitHub URL into owner, name, default branch and the latest commit SHA."""
    owner, name = parse_github_url(url)
    missing = "Repository not found, or it is private"

    async with _api_client() as client:
        repo = await _get(client, f"/repos/{owner}/{name}", missing)
        branch = repo["default_branch"]
        commit = await _get(client, f"/repos/{owner}/{name}/commits/{branch}", missing)

    # Use GitHub's spelling of owner/name (the URL may differ in case)
    return RepoRef(repo["owner"]["login"], repo["name"], branch, commit["sha"])


async def list_public_repos(username: str) -> list[GitHubRepo]:
    """The user's own public repos, last pushed first."""
    # ponytail: one page, GitHub's maximum. Older repos can still be added by URL; read
    # the next pages if people miss them.
    path = f"/users/{username}/repos?sort=pushed&per_page=100"
    async with _api_client() as client:
        repos = await _get(client, path, f"GitHub user {username} not found")
    return [
        GitHubRepo(
            owner=repo["owner"]["login"],
            name=repo["name"],
            description=repo["description"],
            language=repo["language"],
            pushed_at=repo["pushed_at"],
        )
        for repo in repos
    ]


async def download_tarball(owner: str, name: str, sha: str, dest: Path) -> int:
    """Stream the repository at one commit (.tar.gz) into dest; returns its size in
    bytes. Raises RepoError when retrying can't help (repo gone/private, too large);
    network and other HTTP errors pass through, so the job is retried."""
    url = f"{GITHUB_API}/repos/{owner}/{name}/tarball/{sha}"
    size = 0
    # follow_redirects: GitHub answers 302 to codeload.github.com, which serves the file.
    # httpx sends auth only to the first address, not to the one it is redirected to.
    async with (
        httpx.AsyncClient(auth=APP_AUTH, follow_redirects=True, timeout=60) as client,
        client.stream("GET", url) as response,
    ):
        if response.status_code == 404:
            raise RepoError("Repository not found, or it is private")
        response.raise_for_status()
        # Written chunk by chunk: the archive never sits in memory as a whole
        with dest.open("wb") as file:
            async for chunk in response.aiter_bytes():
                size += len(chunk)
                if size > MAX_TARBALL_BYTES:
                    raise RepoError(
                        f"Repository is larger than {MAX_TARBALL_BYTES // 1_000_000} MB"
                    )
                file.write(chunk)
    return size


def _api_client() -> httpx.AsyncClient:
    return httpx.AsyncClient(
        base_url=GITHUB_API,
        headers={"Accept": "application/vnd.github+json"},
        auth=APP_AUTH,
        timeout=10,
    )


async def _get(client: httpx.AsyncClient, path: str, missing: str) -> Any:
    """GitHub's JSON answer. `missing` is the message for a 404: without a user's token,
    private repos look exactly like missing ones."""
    unreachable = "Can't reach GitHub. Try again in a minute."
    try:
        response = await client.get(path)
    except httpx.TransportError as e:  # no connection, or no answer in time
        raise RepoError(unreachable) from e
    if response.is_server_error:
        raise RepoError(unreachable)
    if response.status_code == 404:
        raise RepoError(missing)
    if response.status_code == 409:  # asked for the latest commit, and there is none
        raise RepoError("This repository is empty.")
    if response.status_code in (403, 429):
        raise RepoError("GitHub API rate limit hit; try again later")
    response.raise_for_status()
    return response.json()


@dataclass(frozen=True)
class GitHubUser:
    id: int
    username: str
    avatar_url: str


async def fetch_signed_in_user(code: str) -> GitHubUser:
    """Swap the one-time code from a sign-in for the user it belongs to. The GitHub
    token is used for one request and never saved."""
    async with httpx.AsyncClient(
        headers={"Accept": "application/json"}, timeout=10
    ) as client:
        response = await client.post(
            "https://github.com/login/oauth/access_token",
            data={
                "client_id": settings.github_client_id,
                # Proves it is us: the code alone, if stolen, is worth nothing
                "client_secret": settings.github_client_secret,
                "code": code,
            },
        )
        response.raise_for_status()
        # A bad code (used before, expired, made up) also gets status 200, with an
        # "error" instead of a token
        body = response.json()
        if "access_token" not in body:
            raise RuntimeError(f"GitHub refused the code: {body.get('error')}")
        response = await client.get(
            f"{GITHUB_API}/user",
            headers={"Authorization": f"Bearer {body['access_token']}"},
        )
        response.raise_for_status()
        user = response.json()
    return GitHubUser(user["id"], user["login"], user["avatar_url"])


if __name__ == "__main__":
    import asyncio

    assert parse_github_url("https://github.com/swami1302/code-atlas") == (
        "swami1302",
        "code-atlas",
    )
    assert parse_github_url("https://github.com/a-b/my.repo.git/") == ("a-b", "my.repo")
    for url in ["a/b", "github.com/a/b", "git@github.com:a/b.git"]:
        assert parse_github_url(url) == ("a", "b"), url
    for bad in [
        "https://gitlab.com/a/b",
        "gitlab.com/a/b",
        "https://github.com/a",
        "a/b/c",
    ]:
        try:
            parse_github_url(bad)
            raise AssertionError(f"accepted {bad}")
        except RepoError:
            pass
    print("URL parsing: ok")
    print(asyncio.run(resolve_repo("https://github.com/swami1302/code-atlas")))
