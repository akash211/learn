"""Request headers and payload of the LLM client. No model calls."""
from __future__ import annotations

import pytest

from backend.app import ai


def test_opencode_gets_the_conversation_id(monkeypatch):
    monkeypatch.setattr(ai.settings, "ai_base_url", "https://opencode.ai/zen/go/v1")
    assert ai._headers("learn-chat-7")["x-opencode-session"] == "learn-chat-7"


def test_opencode_gets_a_new_id_without_a_conversation(monkeypatch):
    monkeypatch.setattr(ai.settings, "ai_base_url", "https://opencode.ai/zen/go/v1")
    first, second = (ai._headers()["x-opencode-session"] for _ in range(2))
    assert first.startswith("learn-")
    assert first != second


@pytest.mark.parametrize("url", ["https://openrouter.ai/api/v1", "https://notopencode.ai/v1"])
def test_other_providers_get_no_session_header(monkeypatch, url):
    monkeypatch.setattr(ai.settings, "ai_base_url", url)
    assert "x-opencode-session" not in ai._headers("learn-chat-7")


def test_reasoning_effort_is_only_sent_when_set(monkeypatch):
    monkeypatch.setattr(ai.settings, "ai_reasoning_effort", "")
    assert "reasoning_effort" not in ai._payload([], None, 0.4, 100)
    monkeypatch.setattr(ai.settings, "ai_reasoning_effort", "none")
    assert ai._payload([], None, 0.4, 100)["reasoning_effort"] == "none"
