# ASUSTOR NAS for Home Assistant

A Home Assistant integration for ASUSTOR NAS devices running ADM. It shows
the health and load of each NAS (CPU, memory, temperatures, fans, drives,
volumes, network ports, UPS), tells you when ADM has an update, and lets you
restart, shut down or wake the NAS from Home Assistant.

It was written from scratch for this project. It reads the NAS two ways:

- **The ADM web API**, the same JSON interface the ADM web desktop uses. It
  needs an ADM account and gives the most detail plus the actions.
- **SNMP**, using ASUSTOR's published MIB. It is optional, read-only and very
  stable across firmware updates.

You can use both. ADM is then the main source and SNMP fills any gaps; if an
ADM firmware update ever breaks a reading, SNMP keeps the sensors working.

<!-- ENTITIES -->

## Requirements

- An ASUSTOR NAS with ADM 4.0 or later (developed against ADM 5.1 on a
  FLASHSTOR 6 Gen2, FS6806X).
- Home Assistant 2026.10 or later.
- An ADM account in the **administrators** group, for the actions. A
  dedicated account for Home Assistant is the best choice: you can see in
  ADM what it did, and revoke it without touching your own login.

## Installation

### HACS (recommended)

1. In HACS, open the menu (three dots) and choose **Custom repositories**.
2. Add `https://github.com/kedube/ha-asustor-nas` with the type
   **Integration**.
3. Find **ASUSTOR NAS** in HACS, download it, and restart Home Assistant.

### Manual

1. Download `asustor.zip` from the
   [latest release](https://github.com/kedube/ha-asustor-nas/releases/latest).
2. Unzip it into `config/custom_components/asustor/`.
3. Restart Home Assistant.

## Setup

NAS devices on your network are found automatically: ADM announces itself
over mDNS (Bonjour). When Home Assistant shows **ASUSTOR NAS discovered**,
choose **Add** and enter the ADM user name and password.

To add one by hand: **Settings > Devices & services > Add integration >
ASUSTOR NAS**, then enter:

| Field | What to enter |
| --- | --- |
| Host | The NAS IP address or host name, for example `192.168.1.20` |
| Port | The ADM web port: `8001` for HTTPS (default) or `8000` for HTTP |
| Use HTTPS | On if ADM uses HTTPS (the default on current ADM) |
| Verify the certificate | Off for ADM's own self-signed certificate; on if you installed a trusted one |
| Username / Password | The ADM account Home Assistant should use |

Repeat for every NAS. Each one becomes its own device.

### Adding SNMP (optional)

1. In ADM, open **Services > SNMP**, turn SNMP on, and pick either SNMPv2c
   with a community name, or SNMPv3 with a user (SNMPv3 is more secure).
2. In Home Assistant, open the NAS under **Settings > Devices & services**,
   choose **Configure**, turn on SNMP and enter the same settings.

## Removal

1. Go to **Settings > Devices & services**, open **ASUSTOR NAS**, and choose
   **Delete** on each NAS.
2. If you installed it with HACS, remove the integration in HACS as well and
   restart Home Assistant.
3. Optionally delete the ADM account you made for Home Assistant, and turn
   SNMP off in ADM if nothing else uses it.

## How data is updated

The integration polls every NAS every 30 seconds. With both sources on, ADM
and SNMP are read at the same time. Network throughput is worked out from
the byte counters between two polls, so it shows after the second poll.

## Troubleshooting

- **"Invalid username or password"**: log in to ADM in a browser with the
  same account. Accounts with 2-step verification are not supported for
  now; use a dedicated account without it.
- **Cannot connect**: check the port and HTTPS settings match ADM's
  **Settings > General > Management connection** page.
- **The NAS at this address is a different NAS**: the address now belongs to
  another ASUSTOR NAS (for example after a DHCP change). Give the NAS a fixed
  address, then use **Reconfigure** on the integration.
- **SNMP readings missing**: check SNMP is on in ADM and the community or
  SNMPv3 settings match exactly.

Download diagnostics from the device page when you open an issue: they
leave out passwords, serial numbers, MAC and IP addresses.

## Releases and versions

Versions count up in steps of 0.01 with no leading "v": 0.01, 0.02, ...
0.99, 1.00, 1.01. Each release has an `asustor.zip` asset that HACS
installs.

To release: **Actions > Release > Run workflow** on `main`. Leave the
version empty for the next one, or type one. The workflow runs lint and
tests, records the version in `manifest.json`, tags it and publishes the
release with notes. Publishing a release in the GitHub UI with a tag such as
`0.02` works too.

## Development

```sh
uv venv --python 3.14 .venv
uv pip install --python .venv/bin/python -r requirements_test.txt
.venv/bin/pytest
.venv/bin/ruff check . && .venv/bin/ruff format --check . && .venv/bin/mypy
```

The client library lives in `custom_components/asustor/aioasustor/` and has
no Home Assistant imports, so it can be published to PyPI on its own later,
as Home Assistant core requires.

## License

GNU Affero General Public License v3.0. See [LICENSE](LICENSE).
