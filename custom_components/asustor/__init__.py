"""The ASUSTOR NAS integration."""

from __future__ import annotations

from homeassistant.const import CONF_HOST, CONF_MAC, Platform
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import device_registry as dr

from .aioasustor import AsustorNas, AsustorSnmpClient, create_snmp_engine
from .client import create_adm_client, snmp_credentials
from .const import CONF_PASSPORT, CONF_SNMP_ENABLED, DOMAIN, MANUFACTURER
from .coordinator import AsustorConfigEntry, AsustorCoordinator
from .entity import async_sync_disk_devices, disk_device_id

PLATFORMS: list[Platform] = [
    Platform.BINARY_SENSOR,
    Platform.BUTTON,
    Platform.SENSOR,
    Platform.SWITCH,
    Platform.UPDATE,
]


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
    await coordinator.async_config_entry_first_refresh()
    entry.runtime_data = coordinator

    _async_register_nas(hass, entry, coordinator)

    @callback
    def _on_update() -> None:
        _async_update_nas_device(hass, coordinator)
        async_sync_disk_devices(hass, coordinator)

    entry.async_on_unload(coordinator.async_add_listener(_on_update))
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: AsustorConfigEntry) -> bool:
    """Unload the entities and end the ADM session."""
    unloaded = await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
    if unloaded and (adm := entry.runtime_data.adm) is not None:
        await adm.async_logout()
    return unloaded


async def async_remove_config_entry_device(
    hass: HomeAssistant, entry: AsustorConfigEntry, device: dr.DeviceEntry
) -> bool:
    """Allow removing a drive that is no longer in the NAS, nothing else."""
    coordinator = entry.runtime_data
    keep = {coordinator.serial} | {
        disk_device_id(coordinator.serial, key) for key in coordinator.data.disks
    }
    return not any(
        domain == DOMAIN and identifier in keep
        for domain, identifier in device.identifiers
    )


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
