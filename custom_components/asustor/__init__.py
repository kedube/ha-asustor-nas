"""The Asustor NAS integration."""

from __future__ import annotations

from homeassistant.const import CONF_HOST, CONF_MAC, Platform
from homeassistant.core import HomeAssistant, callback, split_entity_id, valid_entity_id
from homeassistant.helpers import (
    config_validation as cv,
    device_registry as dr,
    entity_registry as er,
    issue_registry as ir,
)
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.typing import ConfigType
from homeassistant.util import slugify

from .aioasustor import AsustorNas, AsustorSnmpClient, create_snmp_engine
from .client import create_adm_client, is_ip_address, snmp_credentials
from .const import (
    CONF_PASSPORT,
    CONF_SNMP_ENABLED,
    DOMAIN,
    MANUFACTURER,
    SIGNAL_NAS_UPDATED,
)
from .coordinator import AsustorConfigEntry, AsustorCoordinator
from .entity import async_sync_disk_devices, disk_device_id
from .panel import async_setup_card, async_setup_frontend, async_unload_frontend
from .websocket import async_register_websocket_commands

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

PLATFORMS: list[Platform] = [
    Platform.BINARY_SENSOR,
    Platform.BUTTON,
    Platform.SENSOR,
    Platform.SWITCH,
    Platform.UPDATE,
]


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Set up what all NAS share: the API of the panel and card."""
    async_register_websocket_commands(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: AsustorConfigEntry) -> bool:
    """Connect to the NAS and set up its entities."""
    adm = create_adm_client(hass, entry.data)

    @callback
    def _save_passport(passport: str | None) -> None:
        """Keep ADM's newest passport, so a restart needs no 2-step code."""
        data = {key: value for key, value in entry.data.items() if key != CONF_PASSPORT}
        if passport:
            data[CONF_PASSPORT] = passport
        hass.config_entries.async_update_entry(entry, data=data)

    adm.on_passport = _save_passport

    snmp: AsustorSnmpClient | None = None
    if entry.options.get(CONF_SNMP_ENABLED):
        # Creating the engine reads MIB files, so keep it off the event loop.
        engine = await hass.async_add_executor_job(create_snmp_engine)
        snmp = AsustorSnmpClient(
            entry.data[CONF_HOST], snmp_credentials(entry.options), engine
        )
        entry.async_on_unload(snmp.close)

    coordinator = AsustorCoordinator(hass, entry, AsustorNas(adm=adm, snmp=snmp), adm)
    # Before the first poll, which fails while the NAS is off.
    await async_setup_card(hass)
    await coordinator.async_config_entry_first_refresh()
    entry.runtime_data = coordinator

    _async_name_after_host_name(hass, entry, coordinator.data.system.hostname)
    _async_register_nas(hass, entry, coordinator)

    @callback
    def _on_update() -> None:
        _async_update_nas_device(hass, coordinator)
        async_sync_disk_devices(hass, coordinator)
        async_dispatcher_send(hass, SIGNAL_NAS_UPDATED)

    entry.async_on_unload(coordinator.async_add_listener(_on_update))
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    await async_setup_frontend(hass, entry)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: AsustorConfigEntry) -> bool:
    """Unload the entities and end the ADM session."""
    unloaded = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unloaded and (adm := entry.runtime_data.adm) is not None:
        await adm.async_logout()
    if unloaded:
        async_unload_frontend(hass)
    return unloaded


async def async_remove_entry(hass: HomeAssistant, entry: AsustorConfigEntry) -> None:
    """Clear up after a NAS, whether or not it ever loaded.

    Home Assistant only unloads a loaded entry, so for a NAS that was off or
    answered as another NAS, this is where its card and issues go.
    """
    for issue in ("wrong_device", "snmp_fallback"):  # see coordinator.py
        ir.async_delete_issue(hass, DOMAIN, f"{issue}_{entry.entry_id}")
    async_unload_frontend(hass)


async def async_remove_config_entry_device(
    hass: HomeAssistant, entry: AsustorConfigEntry, device: dr.DeviceEntry
) -> bool:
    """Allow removing a drive that is no longer in the NAS, nothing else."""
    serial = entry.unique_id or ""
    keep = {serial}
    # Home Assistant asks in any state. While the NAS is not loaded (it was
    # off at start-up), nothing says which drives are in it; a drive removed
    # now comes back when the NAS sets up.
    if (coordinator := getattr(entry, "runtime_data", None)) is not None:
        keep |= {disk_device_id(serial, key) for key in coordinator.data.disks}
    return not any(
        domain == DOMAIN and identifier in keep
        for domain, identifier in device.identifiers
    )


@callback
def _async_name_after_host_name(
    hass: HomeAssistant, entry: AsustorConfigEntry, hostname: str | None
) -> None:
    """Rename a NAS that is still named after its address.

    A NAS is named after its host name, or after its address when ADM gave
    no host name; before version 0.02 this integration read the host name
    from the wrong field. Entity IDs were made from that name, so those
    still starting with the address move to the host name as well. Names
    the user chose are left alone.
    """
    old = entry.title
    named_after_address = old == entry.data.get(CONF_HOST) or is_ip_address(old)
    if not hostname or hostname == old or not named_after_address:
        return
    hass.config_entries.async_update_entry(entry, title=hostname)

    registry = er.async_get(hass)
    old_prefix, new_prefix = f"{slugify(old)}_", f"{slugify(hostname)}_"
    for entity in er.async_entries_for_config_entry(registry, entry.entry_id):
        domain, object_id = split_entity_id(entity.entity_id)
        if not object_id.startswith(old_prefix):
            continue
        new_id = f"{domain}.{new_prefix}{object_id.removeprefix(old_prefix)}"
        if (
            valid_entity_id(new_id)
            and not registry.async_is_registered(new_id)
            and hass.states.async_available(new_id)
        ):
            registry.async_update_entity(entity.entity_id, new_entity_id=new_id)


@callback
def _async_register_nas(
    hass: HomeAssistant, entry: AsustorConfigEntry, coordinator: AsustorCoordinator
) -> None:
    """Create the NAS device, which drives and entities hang off."""
    system = coordinator.data.system
    macs = {port.mac for port in coordinator.data.interfaces.values() if port.mac}
    if mac := system.mac or entry.data.get(CONF_MAC):
        macs.add(mac)
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers={(DOMAIN, coordinator.serial)},
        connections={(dr.CONNECTION_NETWORK_MAC, mac) for mac in macs},
        manufacturer=MANUFACTURER,
        model=system.model,
        name=entry.title,
        serial_number=system.serial,
        sw_version=system.adm_version,
        configuration_url=coordinator.configuration_url,
    )
    coordinator.device_id = device.id


@callback
def _async_update_nas_device(
    hass: HomeAssistant, coordinator: AsustorCoordinator
) -> None:
    """Follow ADM updates in the device's firmware version."""
    if coordinator.device_id is None:
        return
    registry = dr.async_get(hass)
    device = registry.async_get(coordinator.device_id)
    version = coordinator.data.system.adm_version
    if isinstance(device, dr.DeviceEntry) and version and device.sw_version != version:
        registry.async_update_device(device.id, sw_version=version)
