from __future__ import annotations

import asyncio
import json
import re
from typing import Any

from .config import Settings


class LLMClient:
    def __init__(self, settings: Settings):
        self.settings = settings
        self._llm = None
        if settings.rca_llm_api_key:
            try:
                from langchain_google_genai import ChatGoogleGenerativeAI

                self._llm = ChatGoogleGenerativeAI(
                    model=settings.rca_llm_model,
                    google_api_key=settings.rca_llm_api_key,
                    temperature=0.2,
                )
            except Exception:
                self._llm = None

    async def summarize_json(self, prompt: str, payload: dict[str, Any]) -> str:
        if self._llm is None:
            return fallback_summary(payload)
        message = (
            f"{prompt}\n\nReturn concise RCA findings grounded only in this JSON:\n"
            f"{payload}"
        )
        result = await asyncio.wait_for(
            self._llm.ainvoke(message),
            timeout=self.settings.rca_llm_timeout_seconds,
        )
        return message_text(result.content)

    async def complete_json(self, prompt: str, payload: dict[str, Any]) -> dict[str, Any] | None:
        """Asks the model for one JSON object; returns None when there is no model or no valid JSON."""
        if self._llm is None:
            return None
        message = (
            f"{prompt}\n\nRespond with a single JSON object only, no markdown fences.\n\n"
            f"Input JSON:\n{json.dumps(payload, default=str)}"
        )
        result = await asyncio.wait_for(
            self._llm.ainvoke(message),
            timeout=self.settings.rca_llm_timeout_seconds,
        )
        return parse_json_object(message_text(result.content))


def message_text(content: Any) -> str:
    """Newer Gemini models return a list of content blocks instead of a string."""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for block in content:
            if isinstance(block, str):
                parts.append(block)
            elif isinstance(block, dict) and block.get("type", "text") == "text":
                parts.append(str(block.get("text", "")))
        return "".join(parts).strip()
    return str(content)


def parse_json_object(text: str) -> dict[str, Any] | None:
    match = re.search(r"\{.*\}", text, re.DOTALL)
    if not match:
        return None
    try:
        value = json.loads(match.group(0))
    except json.JSONDecodeError:
        return None
    return value if isinstance(value, dict) else None


def fallback_summary(payload: dict[str, Any]) -> str:
    summaries: list[str] = []
    for evidence in payload.get("evidence", []):
        if isinstance(evidence, dict) and evidence.get("summary"):
            summaries.append(str(evidence["summary"]))
    return " ".join(summaries[:4]) or "No strong evidence summary was available."
