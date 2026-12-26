import re
from dataclasses import dataclass
from pathlib import Path

import httpx

from config import settings

GITHUB_API = "https://api.github.com"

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
    """A repository URL we can't index (bad URL, not found, private, rate limited)."""


@dataclass(frozen=True)
class RepoRef:
    owner: str
    name: str
    default_branch: str
    commit_sha: str


def parse_github_url(url: str) -> tuple[str, str]:
    match = GITHUB_URL.match(url.strip())
    if not match:
        raise RepoError("That's not a repository URL. Use github.com/owner/repo.")
    return match.group(1), match.group(2)


async def resolve_repo(url: str) -> RepoRef:
    """Turn a public GitHub URL into owner, name, default branch and the latest commit SHA."""
    owner, name = parse_github_url(url)

    async with httpx.AsyncClient(
        base_url=GITHUB_API,
        headers={"Accept": "application/vnd.github+json"},
        timeout=10,
    ) as client:
        repo = await _get(client, f"/repos/{owner}/{name}")
        branch = repo["default_branch"]
        commit = await _get(client, f"/repos/{owner}/{name}/commits/{branch}")

    # Use GitHub's spelling of owner/name (the URL may differ in case)
    return RepoRef(repo["owner"]["login"], repo["name"], branch, commit["sha"])


async def download_tarball(owner: str, name: str, sha: str, dest: Path) -> int:
    """Stream the repository at one commit (.tar.gz) into dest; returns its size in
    bytes. Raises RepoError when retrying can't help (repo gone/private, too large);
    network and other HTTP errors pass through, so the job is retried."""
    url = f"{GITHUB_API}/repos/{owner}/{name}/tarball/{sha}"
    size = 0
    # follow_redirects: GitHub answers 302 to codeload.github.com, which serves the file
    async with (
        httpx.AsyncClient(follow_redirects=True, timeout=60) as client,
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


async def _get(client: httpx.AsyncClient, path: str) -> dict:
    response = await client.get(path)
    # Without a token, private repos look exactly like missing ones
    if response.status_code == 404:
        raise RepoError("Repository not found, or it is private")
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
