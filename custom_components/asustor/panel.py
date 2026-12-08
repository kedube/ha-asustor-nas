"""The sidebar panel and the dashboard card, served by the integration.

Both are built from frontend/ in this repository into the frontend folder
next to this file. The card is loaded on every page of Home Assistant, so
dashboards can use it without adding a resource; the panel only loads when
it is opened. Each NAS's options say whether it shows in the panel, and the
panel is in the sidebar while at least one does.
"""

from __future__ import annotations

from dataclasses import dataclass
import hashlib
import logging
from pathlib import Path
from typing import Final

from homeassistant.components import frontend, panel_custom
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.util.hass_dict import HassKey

from .const import CONF_SIDEBAR_PANEL, DEFAULT_SIDEBAR_PANEL, DOMAIN

_LOGGER = logging.getLogger(__name__)

FRONTEND_DIR: Final = Path(__file__).parent / "frontend"
STATIC_URL: Final = f"/{DOMAIN}_frontend"
PANEL_URL_PATH: Final = DOMAIN
PANEL_TITLE: Final = "Asustor NAS"
PANEL_ICON: Final = "mdi:nas"
PANEL_ELEMENT: Final = "asustor-panel"
PANEL_FILE: Final = "asustor-panel.js"
CARD_FILE: Final = "asustor-card.js"

DATA_FRONTEND: HassKey[FrontendUrls] = HassKey(f"{DOMAIN}_frontend")


@dataclass(slots=True)
class FrontendUrls:
    """Where the panel and card are served, and whether the card is loaded."""

    panel: str
    card: str
    card_loaded: bool = False


def show_in_panel(entry: ConfigEntry) -> bool:
    """Whether a NAS shows in the sidebar panel, as its options say."""
    return bool(entry.options.get(CONF_SIDEBAR_PANEL, DEFAULT_SIDEBAR_PANEL))


def _panel_wanted(hass: HomeAssistant, entry: ConfigEntry | None = None) -> bool:
    """Whether a loaded NAS, or `entry` as it sets up, shows in the panel."""
    entries = list(hass.config_entries.async_loaded_entries(DOMAIN))
    if entry is not None:
        entries.append(entry)
    return any(show_in_panel(item) for item in entries)


async def async_setup_card(hass: HomeAssistant) -> None:
    """Serve the panel's and card's files, and load the card on every page.

    Called before a NAS's first poll: pages only load the card as they open,
    so dashboards need it even while the NAS is off.
    """
    if "frontend" not in hass.config.components:
        return
    urls = hass.data.get(DATA_FRONTEND)
    if urls is None:
        versions = await hass.async_add_executor_job(_versions)
        if versions is None:
            _LOGGER.warning(
                "The panel and card are missing from %s; reinstall the"
                " integration to get them back",
                FRONTEND_DIR,
            )
            return
        await hass.http.async_register_static_paths(
            [StaticPathConfig(STATIC_URL, str(FRONTEND_DIR), cache_headers=True)]
        )
        # The version in the address makes browsers fetch a changed file,
        # since served files may be cached for a month.
        urls = hass.data[DATA_FRONTEND] = FrontendUrls(
            panel=f"{STATIC_URL}/{PANEL_FILE}?v={versions[PANEL_FILE]}",
            card=f"{STATIC_URL}/{CARD_FILE}?v={versions[CARD_FILE]}",
        )
    if not urls.card_loaded:
        frontend.add_extra_js_url(hass, urls.card)
        urls.card_loaded = True


async def async_setup_frontend(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Show the panel while a NAS shows in it.

    Called as each NAS finishes setting up, after `async_setup_card`;
    `entry` is not loaded yet.
    """
    if (urls := hass.data.get(DATA_FRONTEND)) is None:
        return  # no frontend, or its files are missing
    if not _panel_wanted(hass, entry):
        frontend.async_remove_panel(hass, PANEL_URL_PATH, warn_if_unknown=False)
    elif not frontend.async_panel_exists(hass, PANEL_URL_PATH):
        await panel_custom.async_register_panel(
            hass,
            frontend_url_path=PANEL_URL_PATH,
            webcomponent_name=PANEL_ELEMENT,
            sidebar_title=PANEL_TITLE,
            sidebar_icon=PANEL_ICON,
            module_url=urls.panel,
            # The panel restarts and shuts down the NAS, among other things.
            require_admin=True,
        )


@callback
def async_unload_frontend(hass: HomeAssistant) -> None:
    """Drop the panel when no loaded NAS shows in it, the card with the last NAS."""
    if not _panel_wanted(hass):
        frontend.async_remove_panel(hass, PANEL_URL_PATH, warn_if_unknown=False)
    urls = hass.data.get(DATA_FRONTEND)
    if (
        urls is not None
        and urls.card_loaded
        and not hass.config_entries.async_loaded_entries(DOMAIN)
    ):
        frontend.remove_extra_js_url(hass, urls.card)
        urls.card_loaded = False


def _versions() -> dict[str, str] | None:
    """A short hash of each file the frontend loads first."""
    versions: dict[str, str] = {}
    for name in (PANEL_FILE, CARD_FILE):
        try:
            content = (FRONTEND_DIR / name).read_bytes()
        except OSError:
            return None
        versions[name] = hashlib.sha256(content).hexdigest()[:12]
    return versions
