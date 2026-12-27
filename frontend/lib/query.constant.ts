// Every TanStack Query key, in one place. A key names one piece of cached data: the
// code that fetches it and the code that refreshes it must use exactly the same key.

// account
export const QUERY_GET_ME = "get_me"; // null: not signed in
export const QUERY_GET_USAGE = "get_usage"; // of the daily limits

// repos
export const QUERY_GET_REPOS = "get_repos";
export const QUERY_GET_REPO = "get_repo"; // + owner, name
export const QUERY_GET_GITHUB_REPOS = "get_github_repos"; // the user's own, on GitHub

// chats
export const QUERY_GET_CONVERSATIONS = "get_conversations"; // + owner, name
export const QUERY_GET_MESSAGES = "get_messages"; // + owner, name, chat id (null: new chat)

// code viewer
export const QUERY_HIGHLIGHT = "highlight"; // + the citation's GitHub URL
