"""Every translation of the integration matches its English source.

Home Assistant falls back to English for a missing string, and fills in
placeholders by name, so a translation with a missing key, a renamed
placeholder or broken syntax shows wrong text without any error. These
tests catch that, and keep the integration's and the panel's languages in
step.
"""

import json
from pathlib import Path
import re

import pytest

ROOT = Path(__file__).resolve().parent.parent
TRANSLATIONS = ROOT / "custom_components" / "asustor" / "translations"
PANEL_TRANSLATIONS = ROOT / "frontend" / "src" / "translations"
ENGLISH = json.loads((TRANSLATIONS / "en.json").read_text(encoding="utf-8"))
LANGUAGES = sorted(path.stem for path in TRANSLATIONS.glob("*.json"))

_VALUE = re.compile(r"\s*(\w+)\s*(?:,\s*(\w+)\s*,)?\s*")
_FORM = re.compile(r"\s*(=\d+|\w+)?\s*")


def flatten(node: object, path: str = "") -> dict[str, object]:
    """Map each string's dotted path to the string."""
    if not isinstance(node, dict):
        return {path: node}
    flat: dict[str, object] = {}
    for key, value in node.items():
        flat.update(flatten(value, f"{path}.{key}" if path else key))
    return flat


def placeholders(text: str) -> set[str]:
    """Names of the values an ICU message uses; raises ValueError if malformed."""
    names: set[str] = set()
    end = _parse(text, 0, names, in_plural=False)
    if end != len(text):
        msg = f"unmatched '}}' at {end}"
        raise ValueError(msg)
    return names


def _parse(text: str, at: int, names: set[str], *, in_plural: bool) -> int:
    """Read text up to an unmatched "}" (or the end), collecting value names."""
    while at < len(text) and text[at] != "}":
        if text[at] == "{":
            at = _value(text, at + 1, names)
        else:
            at += 1
    if in_plural and at >= len(text):
        msg = "plural form not closed"
        raise ValueError(msg)
    return at


def _value(text: str, at: int, names: set[str]) -> int:
    """Read what follows "{": "name}" or "name, plural, one {…} other {…}}"."""
    head = _VALUE.match(text, at)
    if not head or not head.group(1):
        msg = f"value without a name at {at}"
        raise ValueError(msg)
    names.add(head.group(1))
    at = head.end()
    if head.group(2) is None:
        if text[at : at + 1] != "}":
            msg = f"{{{head.group(1)}}} not closed"
            raise ValueError(msg)
        return at + 1
    if head.group(2) != "plural":
        msg = f"only plural is supported, not {head.group(2)}"
        raise ValueError(msg)
    forms: set[str] = set()
    while True:
        form = _FORM.match(text, at)
        assert form is not None  # the pattern matches the empty string
        at = form.end()
        if text[at : at + 1] == "}":
            break
        if not form.group(1) or text[at : at + 1] != "{":
            msg = f"bad plural form at {at}"
            raise ValueError(msg)
        forms.add(form.group(1))
        at = _parse(text, at + 1, names, in_plural=True) + 1
    if "other" not in forms:
        msg = "plural without an 'other' form"
        raise ValueError(msg)
    return at + 1


def test_strings_json_is_the_english_translation() -> None:
    strings = json.loads(
        (TRANSLATIONS.parent / "strings.json").read_text(encoding="utf-8")
    )
    assert strings == ENGLISH


def test_the_panel_speaks_the_same_languages() -> None:
    assert sorted(path.stem for path in PANEL_TRANSLATIONS.glob("*.json")) == (
        LANGUAGES
    )


@pytest.mark.parametrize("language", [code for code in LANGUAGES if code != "en"])
def test_translation_matches_english(language: str) -> None:
    english = flatten(ENGLISH)
    translated = flatten(
        json.loads((TRANSLATIONS / f"{language}.json").read_text(encoding="utf-8"))
    )
    assert list(translated) == list(english), "keys, in English's order"
    for key, text in translated.items():
        assert isinstance(text, str), key
        assert text.strip(), f"{key} is empty"
        source = english[key]
        assert isinstance(source, str)
        assert placeholders(text) == placeholders(source), f"{key}: {text}"
        # ICU reads an apostrophe before a brace as quoting the brace.
        assert not re.search(r"'[{}]", text), f"{key}: {text}"


@pytest.mark.parametrize(
    ("text", "names"),
    [
        ("{name}", {"name"}),
        ("{volume} status", {"volume"}),
        ("{count, plural, one {# app on {port}} other {# apps}}", {"count", "port"}),
        ("No values", set()),
    ],
)
def test_placeholders(text: str, names: set[str]) -> None:
    assert placeholders(text) == names


@pytest.mark.parametrize(
    "text",
    ["{", "}", "{a", "{a b}", "{n, select, a {x} other {y}}", "{n, plural, one {x}}"],
)
def test_malformed_placeholders(text: str) -> None:
    with pytest.raises(ValueError, match=r"."):
        placeholders(text)
