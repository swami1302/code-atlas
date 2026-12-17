from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Real environment variables win over .env (used in Docker/AWS later)
    model_config = SettingsConfigDict(env_file=".env")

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
    # Voyage AI key for the reranker. Optional: only the search benchmark uses it
    voyage_api_key: str = ""
    # The site allowed to call this API from a browser (CORS). Must match exactly:
    # http://127.0.0.1:3000 counts as a different site
    frontend_url: str = "http://localhost:3000"


settings = Settings()
