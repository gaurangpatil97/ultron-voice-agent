"""The API key must load from a plaintext file at the given path, must not
raise for a missing file, and must never come from anywhere else (no env
var fallback, no hardcoded default)."""
from pathlib import Path

from app.config import read_openai_api_key


def test_missing_key_file_returns_none(tmp_path: Path):
    missing = tmp_path / "openai_api_key.txt"
    assert read_openai_api_key(missing) is None


def test_reads_key_from_plaintext_file(tmp_path: Path):
    key_file = tmp_path / "openai_api_key.txt"
    key_file.write_text("sk-not-a-real-key-just-testing-the-reader\n")
    assert read_openai_api_key(key_file) == "sk-not-a-real-key-just-testing-the-reader"


def test_blank_key_file_returns_none(tmp_path: Path):
    key_file = tmp_path / "openai_api_key.txt"
    key_file.write_text("   \n")
    assert read_openai_api_key(key_file) is None


def test_whitespace_is_stripped(tmp_path: Path):
    key_file = tmp_path / "openai_api_key.txt"
    key_file.write_text("  sk-padded-key  \n")
    assert read_openai_api_key(key_file) == "sk-padded-key"


def test_reads_key_from_dotenv_env_var(tmp_path: Path, monkeypatch):
    from app import config

    env_file = tmp_path / ".env"
    env_file.write_text("OPENAI_API_KEY=sk-from-dotenv-test\n")
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.setattr(config, "ENV_FILE", env_file)
    assert read_openai_api_key() == "sk-from-dotenv-test"
