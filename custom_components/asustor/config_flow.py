"""Config flow for Asustor NAS."""

from __future__ import annotations

from collections.abc import Mapping
import logging
from typing import Any, override

import probatio
from yarl import URL

from homeassistant.config_entries import (
    SOURCE_IGNORE,
    SOURCE_REAUTH,
    SOURCE_RECONFIGURE,
    ConfigEntry,
    ConfigEntryState,
    ConfigFlow,
    ConfigFlowResult,
    OptionsFlowWithReload,
)
from homeassistant.const import (
    CONF_HOST,
    CONF_MAC,
    CONF_PASSWORD,
    CONF_PORT,
    CONF_SSL,
    CONF_USERNAME,
    CONF_VERIFY_SSL,
)
from homeassistant.core import callback
from homeassistant.data_entry_flow import section
from homeassistant.helpers.selector import (
    BooleanSelector,
    NumberSelector,
    NumberSelectorConfig,
    NumberSelectorMode,
    SelectSelector,
    SelectSelectorConfig,
    SelectSelectorMode,
    TextSelector,
    TextSelectorConfig,
    TextSelectorType,
)
from homeassistant.helpers.service_info.zeroconf import ZeroconfServiceInfo

from .aioasustor import (
    AsustorAuthenticationError,
    AsustorConnectionError,
    AsustorError,
    AsustorPermissionError,
    AsustorSnmpClient,
    AsustorTwoFactorInvalidError,
    AsustorTwoFactorRequiredError,
    SnmpAuthProtocol,
    SnmpPrivProtocol,
    SnmpVersion,
    SystemInfo,
    create_snmp_engine,
    parse_txt_records,
)
from .client import create_adm_client, is_ip_address, snmp_credentials
from .const import (
    CONF_OTP,
    CONF_PASSPORT,
    CONF_SIDEBAR_PANEL,
    CONF_SNMP_AUTH_KEY,
    CONF_SNMP_AUTH_PROTOCOL,
    CONF_SNMP_COMMUNITY,
    CONF_SNMP_ENABLED,
    CONF_SNMP_PORT,
    CONF_SNMP_PRIV_KEY,
    CONF_SNMP_PRIV_PROTOCOL,
    CONF_SNMP_USERNAME,
    CONF_SNMP_VERSION,
    DEFAULT_HTTPS_PORT,
    DEFAULT_SIDEBAR_PANEL,
    DEFAULT_SNMP_COMMUNITY,
    DEFAULT_SNMP_PORT,
    DOMAIN,
)

_LOGGER = logging.getLogger(__name__)

PORT_SELECTOR = NumberSelector(
    NumberSelectorConfig(min=1, max=65535, mode=NumberSelectorMode.BOX)
)
PASSWORD_SELECTOR = TextSelector(
    TextSelectorConfig(type=TextSelectorType.PASSWORD, autocomplete="current-password")
)
SECRET_SELECTOR = TextSelector(TextSelectorConfig(type=TextSelectorType.PASSWORD))

CONNECTION_FIELDS: dict[Any, Any] = {
    probatio.Required(CONF_HOST): TextSelector(),
    probatio.Required(CONF_PORT, default=DEFAULT_HTTPS_PORT): PORT_SELECTOR,
    probatio.Required(CONF_SSL, default=True): BooleanSelector(),
    probatio.Required(CONF_VERIFY_SSL, default=False): BooleanSelector(),
}
CREDENTIAL_FIELDS: dict[Any, Any] = {
    probatio.Required(CONF_USERNAME): TextSelector(
        TextSelectorConfig(autocomplete="username")
    ),
    probatio.Required(CONF_PASSWORD): PASSWORD_SELECTOR,
}
USER_SCHEMA = probatio.Schema({**CONNECTION_FIELDS, **CREDENTIAL_FIELDS})
CONNECTION_SCHEMA = probatio.Schema(CONNECTION_FIELDS)
CREDENTIALS_SCHEMA = probatio.Schema(CREDENTIAL_FIELDS)
OTP_SCHEMA = probatio.Schema(
    {
        probatio.Required(CONF_OTP): TextSelector(
            TextSelectorConfig(autocomplete="one-time-code")
        )
    }
)

SNMP_SCHEMA = probatio.Schema(
    {
        probatio.Required(CONF_SNMP_ENABLED, default=False): BooleanSelector(),
        probatio.Required(CONF_SNMP_VERSION, default=SnmpVersion.V2C): SelectSelector(
            SelectSelectorConfig(
                options=[version.value for version in SnmpVersion],
                translation_key="snmp_version",
                mode=SelectSelectorMode.DROPDOWN,
            )
        ),
        probatio.Required(CONF_SNMP_PORT, default=DEFAULT_SNMP_PORT): PORT_SELECTOR,
    }
)
# The options' first step: the panel, then SNMP in a section of its own. The
# options are stored flat, as if there were no section.
SECTION_SNMP = "snmp"
OPTIONS_SCHEMA = probatio.Schema(
    {
        probatio.Required(
            CONF_SIDEBAR_PANEL, default=DEFAULT_SIDEBAR_PANEL
        ): BooleanSelector(),
        probatio.Required(SECTION_SNMP): section(SNMP_SCHEMA),
    }
)
SNMP_COMMUNITY_SCHEMA = probatio.Schema(
    {
        probatio.Required(
            CONF_SNMP_COMMUNITY, default=DEFAULT_SNMP_COMMUNITY
        ): SECRET_SELECTOR
    }
)
SNMP_V3_SCHEMA = probatio.Schema(
    {
        probatio.Required(CONF_SNMP_USERNAME): TextSelector(),
        probatio.Required(
            CONF_SNMP_AUTH_PROTOCOL, default=SnmpAuthProtocol.SHA
        ): SelectSelector(
            SelectSelectorConfig(
                options=[protocol.value for protocol in SnmpAuthProtocol],
                translation_key="snmp_auth_protocol",
                mode=SelectSelectorMode.DROPDOWN,
            )
        ),
        probatio.Optional(CONF_SNMP_AUTH_KEY): SECRET_SELECTOR,
        probatio.Required(
            CONF_SNMP_PRIV_PROTOCOL, default=SnmpPrivProtocol.NONE
        ): SelectSelector(
            SelectSelectorConfig(
                options=[protocol.value for protocol in SnmpPrivProtocol],
                translation_key="snmp_priv_protocol",
                mode=SelectSelectorMode.DROPDOWN,
            )
        ),
        probatio.Optional(CONF_SNMP_PRIV_KEY): SECRET_SELECTOR,
    }
)

# What a config entry stores; anything else in the flow's data is dropped.
ENTRY_KEYS = (
    CONF_HOST,
    CONF_PORT,
    CONF_SSL,
    CONF_VERIFY_SSL,
    CONF_USERNAME,
    CONF_PASSWORD,
    CONF_PASSPORT,
    CONF_MAC,
)


def _clean_host(value: str) -> str:
    """Accept 'nas.local', '192.0.2.20' or a pasted 'https://nas:8001/'."""
    text = value.strip()
    if "://" in text:
        try:
            return URL(text).host or text
        except ValueError:
            return text
    return text.rstrip("/")


class AsustorConfigFlow(ConfigFlow, domain=DOMAIN):
    """Set up an ASUSTOR NAS."""

    VERSION = 1

    def __init__(self) -> None:
        """Start with nothing known about the NAS."""
        self._data: dict[str, Any] = {}
        self._name: str | None = None

    @staticmethod
    @callback
    @override
    def async_get_options_flow(config_entry: ConfigEntry) -> AsustorOptionsFlow:
        """Options: reading the NAS over SNMP as well."""
        return AsustorOptionsFlow()

    @override
    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Ask for the address and an administrator account."""
        errors: dict[str, str] = {}
        if user_input is not None:
            self._data = {
                **user_input,
                CONF_HOST: _clean_host(user_input[CONF_HOST]),
                CONF_PORT: int(user_input[CONF_PORT]),
            }
            if result := await self._async_log_in(errors):
                return result
        return self.async_show_form(
            step_id="user",
            data_schema=self.add_suggested_values_to_schema(
                USER_SCHEMA, user_input or {}
            ),
            errors=errors,
        )

    async def async_step_two_factor(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Ask for the one-time code of an account with 2-step verification."""
        errors: dict[str, str] = {}
        if user_input is not None:
            code = "".join(str(user_input[CONF_OTP]).split())
            if result := await self._async_log_in(errors, code):
                return result
        return self.async_show_form(
            step_id="two_factor", data_schema=OTP_SCHEMA, errors=errors
        )

    @override
    async def async_step_zeroconf(
        self, discovery_info: ZeroconfServiceInfo
    ) -> ConfigFlowResult:
        """A NAS announced itself on the network."""
        info = parse_txt_records(discovery_info.properties)
        if not info.serial:
            return self.async_abort(reason="not_asustor")
        host = discovery_info.host
        await self.async_set_unique_id(info.serial)
        entry = self.hass.config_entries.async_entry_for_domain_unique_id(
            DOMAIN, info.serial
        )
        if entry is not None and entry.source != SOURCE_IGNORE:
            self._abort_if_unique_id_configured(updates=_host_update(entry, host))
        self._abort_if_unique_id_configured()

        port, ssl = info.preferred_port or (DEFAULT_HTTPS_PORT, True)
        self._data = {
            CONF_HOST: host,
            CONF_PORT: port,
            CONF_SSL: ssl,
            CONF_VERIFY_SSL: False,
        }
        self._name = discovery_info.name.split(".")[0] or info.model or host
        url = URL.build(scheme="https" if ssl else "http", host=host, port=port)
        self.context.update(
            {
                "title_placeholders": {"name": self._name},
                "configuration_url": str(url),
            }
        )
        return await self.async_step_zeroconf_confirm()

    async def async_step_zeroconf_confirm(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Ask for an account on the discovered NAS."""
        errors: dict[str, str] = {}
        if user_input is not None:
            self._data.update(user_input)
            if result := await self._async_log_in(errors):
                return result
        return self.async_show_form(
            step_id="zeroconf_confirm",
            data_schema=self.add_suggested_values_to_schema(
                CREDENTIALS_SCHEMA, user_input or {}
            ),
            errors=errors,
            description_placeholders={
                "name": self._name or "",
                "host": self._data[CONF_HOST],
            },
        )

    async def async_step_reauth(
        self, entry_data: Mapping[str, Any]
    ) -> ConfigFlowResult:
        """ADM no longer accepts the saved login."""
        # The passport failed too, or ADM would not have asked.
        self._data = {
            key: value for key, value in entry_data.items() if key != CONF_PASSPORT
        }
        return await self.async_step_reauth_confirm()

    async def async_step_reauth_confirm(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Ask for the account again."""
        errors: dict[str, str] = {}
        if user_input is not None:
            self._data.update(user_input)
            if result := await self._async_log_in(errors):
                return result
        return self.async_show_form(
            step_id="reauth_confirm",
            data_schema=self.add_suggested_values_to_schema(
                CREDENTIALS_SCHEMA,
                {CONF_USERNAME: self._data.get(CONF_USERNAME)},
            ),
            errors=errors,
            description_placeholders={"name": self._get_reauth_entry().title},
        )

    async def async_step_reconfigure(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Change the address, port or HTTPS settings."""
        entry = self._get_reconfigure_entry()
        errors: dict[str, str] = {}
        if user_input is not None:
            self._data = {
                **entry.data,
                **user_input,
                CONF_HOST: _clean_host(user_input[CONF_HOST]),
                CONF_PORT: int(user_input[CONF_PORT]),
            }
            if result := await self._async_log_in(errors):
                return result
        return self.async_show_form(
            step_id="reconfigure",
            data_schema=self.add_suggested_values_to_schema(
                CONNECTION_SCHEMA, user_input or dict(entry.data)
            ),
            errors=errors,
        )

    async def _async_log_in(
        self, errors: dict[str, str], otp: str | None = None
    ) -> ConfigFlowResult | None:
        """Log in with the flow's data; finish, ask for a code, or set errors."""
        try:
            system = await self._async_identify(otp)
        except AsustorTwoFactorRequiredError:
            if otp is not None:
                errors["base"] = "invalid_code"
                return None
            return await self.async_step_two_factor()
        except AsustorTwoFactorInvalidError:
            errors["base"] = "invalid_code"
        except AsustorPermissionError:
            errors["base"] = "not_admin"
        except AsustorAuthenticationError:
            errors["base"] = "invalid_auth"
        except AsustorConnectionError:
            errors["base"] = "cannot_connect"
        except AsustorError:
            errors["base"] = "invalid_response"
        except Exception:
            _LOGGER.exception("Unexpected error while setting up the NAS")
            errors["base"] = "unknown"
        else:
            return await self._async_finish(system)
        return None

    async def _async_identify(self, otp: str | None) -> SystemInfo:
        client = create_adm_client(self.hass, self._data)
        await client.async_login(otp)
        system = await client.async_identify()
        self._data[CONF_PASSPORT] = client.passport
        self._data[CONF_MAC] = system.mac
        return system

    def _entry_data(self) -> dict[str, Any]:
        return {
            key: self._data[key]
            for key in ENTRY_KEYS
            if self._data.get(key) is not None
        }

    async def _async_finish(self, system: SystemInfo) -> ConfigFlowResult:
        await self.async_set_unique_id(system.serial, raise_on_progress=False)
        if self.source in (SOURCE_REAUTH, SOURCE_RECONFIGURE):
            self._abort_if_unique_id_mismatch(reason="wrong_device")
            entry = (
                self._get_reauth_entry()
                if self.source == SOURCE_REAUTH
                else self._get_reconfigure_entry()
            )
            return self.async_update_reload_and_abort(entry, data=self._entry_data())
        self._abort_if_unique_id_configured(updates={CONF_HOST: self._data[CONF_HOST]})
        return self.async_create_entry(
            title=system.hostname or self._data[CONF_HOST], data=self._entry_data()
        )


def _host_update(entry: ConfigEntry, host: str) -> dict[str, Any] | None:
    """Whether a discovered address should replace the configured one.

    A NAS with several ports announces several addresses, and a configured
    host name should stay a host name. So only a configured IP address that
    has stopped working is replaced.
    """
    current = entry.data.get(CONF_HOST)
    if current == host or not is_ip_address(current):
        return None
    coordinator = getattr(entry, "runtime_data", None)
    if (
        entry.state is ConfigEntryState.LOADED
        and coordinator is not None
        and coordinator.last_update_success
    ):
        return None
    return {CONF_HOST: host}


class AsustorOptionsFlow(OptionsFlowWithReload):
    """Show the NAS in the sidebar panel, and read it over SNMP too."""

    def __init__(self) -> None:
        """Collect options over up to two steps."""
        self._options: dict[str, Any] = {}

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Choose whether the NAS shows in the panel; turn SNMP on or off."""
        if user_input is not None:
            panel = user_input[CONF_SIDEBAR_PANEL]
            snmp = user_input[SECTION_SNMP]
            self._options = {
                CONF_SIDEBAR_PANEL: panel,
                **snmp,
                CONF_SNMP_PORT: int(snmp[CONF_SNMP_PORT]),
            }
            if not snmp[CONF_SNMP_ENABLED]:
                # Forget the SNMP settings with SNMP.
                return self.async_create_entry(
                    data={CONF_SIDEBAR_PANEL: panel, CONF_SNMP_ENABLED: False}
                )
            if snmp[CONF_SNMP_VERSION] == SnmpVersion.V3:
                return await self.async_step_snmp_v3()
            return await self.async_step_snmp_community()
        options = dict(self.config_entry.options)
        return self.async_show_form(
            step_id="init",
            data_schema=self.add_suggested_values_to_schema(
                OPTIONS_SCHEMA, {**options, SECTION_SNMP: options}
            ),
        )

    async def async_step_snmp_community(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """SNMPv1/v2c: the community string."""
        return await self._async_snmp_step(
            "snmp_community", SNMP_COMMUNITY_SCHEMA, user_input
        )

    async def async_step_snmp_v3(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """SNMPv3: user, authentication and privacy."""
        return await self._async_snmp_step("snmp_v3", SNMP_V3_SCHEMA, user_input)

    async def _async_snmp_step(
        self,
        step_id: str,
        schema: probatio.Schema,
        user_input: dict[str, Any] | None,
    ) -> ConfigFlowResult:
        errors: dict[str, str] = {}
        if user_input is not None:
            options = {**self._options, **user_input}
            if error := await self._async_test_snmp(options):
                errors["base"] = error
            else:
                return self.async_create_entry(data=options)
        return self.async_show_form(
            step_id=step_id,
            data_schema=self.add_suggested_values_to_schema(
                schema, user_input or dict(self.config_entry.options)
            ),
            errors=errors,
        )

    async def _async_test_snmp(self, options: Mapping[str, Any]) -> str | None:
        """Ask the NAS for its serial number over SNMP; None if all is well."""
        engine = await self.hass.async_add_executor_job(create_snmp_engine)
        client = AsustorSnmpClient(
            self.config_entry.data[CONF_HOST],
            snmp_credentials(options),
            engine,
            retries=1,
        )
        try:
            serial = await client.async_serial()
        except AsustorError as err:
            _LOGGER.debug("SNMP test failed: %s", err)
            return "snmp_cannot_connect"
        finally:
            client.close()
        if not serial:
            return "snmp_no_serial"
        if serial != self.config_entry.unique_id:
            return "snmp_wrong_device"
        return None
