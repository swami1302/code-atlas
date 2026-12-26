from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Real environment variables win over .env (used in Docker/AWS later)
    # hide_input_in_errors: an invalid secret must not be printed in the logs
    model_config = SettingsConfigDict(env_file=".env", hide_input_in_errors=True)

    database_url: str
    redis_url: str
    # DEBUG, INFO, WARNING, ERROR; optional, defaults to INFO
    log_level: str = "INFO"
    # Google AI Studio key for the Gemini embedding API
    gemini_api_key: str
    # The chat LLM behind the agent, through any OpenAI-compatible API. Default:
    # Gemini's own (free tier); OpenRouter is https://openrouter.ai/api/v1
    llm_base_url: str = "https://generativelanguage.googleapis.com/v1beta/openai/"
    llm_api_key: str
    llm_model: str
    # Voyage AI key for the search reranker. Optional: without it, search uses RRF order
    voyage_api_key: str = ""
    # The site allowed to call this API from a browser (CORS). Must match exactly:
    # http://127.0.0.1:3000 counts as a different site
    frontend_url: str = "http://localhost:3000"
    # The GitHub OAuth App behind "Sign in with GitHub"
    github_client_id: str
    github_client_secret: str
    # Signs the access tokens (JWT). Whoever knows it can sign in as anyone, so it has
    # no default, and a short, guessable one stops the app from starting.
    jwt_secret: str = Field(min_length=32)
    # Limits per user, over the last 24 hours (limits.py)
    questions_per_day: int = 20
    repos_per_day: int = 3
    # Serve the search tools at /mcp. Off unless asked for: it has no sign-in, so anyone
    # who can reach it uses our embedding quota and Voyage credit, without limits.
    mcp_enabled: bool = False


settings = Settings()
