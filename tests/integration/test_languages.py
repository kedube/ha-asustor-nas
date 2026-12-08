"""Home Assistant finds the integration's translations under its language codes."""

import json
from pathlib import Path

import pytest

from custom_components.asustor.const import DOMAIN
from homeassistant.core import HomeAssistant
from homeassistant.helpers.translation import async_get_translations

TRANSLATIONS = (
    Path(__file__).resolve().parents[2]
    / "custom_components"
    / "asustor"
    / "translations"
)
LANGUAGES = sorted(path.stem for path in TRANSLATIONS.glob("*.json"))


@pytest.mark.parametrize("language", LANGUAGES)
async def test_home_assistant_loads_each_language(
    hass: HomeAssistant, language: str
) -> None:
    strings = json.loads((TRANSLATIONS / f"{language}.json").read_text("utf-8"))
    entities = await async_get_translations(hass, language, "entity", {DOMAIN})
    assert (
        entities[f"component.{DOMAIN}.entity.sensor.cpu_temperature.name"]
        == strings["entity"]["sensor"]["cpu_temperature"]["name"]
    )
    flow = await async_get_translations(hass, language, "config", {DOMAIN})
    assert (
        flow[f"component.{DOMAIN}.config.step.user.data.password"]
        == strings["config"]["step"]["user"]["data"]["password"]
    )
