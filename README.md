# Asustor NAS for Home Assistant

A Home Assistant integration for ASUSTOR NAS devices running ADM. It shows
the health and load of each NAS (CPU, memory, temperatures, fans, drives,
volumes, network ports, UPS), the state of its apps, backup jobs and
DataSync Center syncs, and tells you when ADM or an app has an update. From Home Assistant you can
restart, shut down, sleep or wake the NAS, turn apps on and off, and install
updates.

It was written from scratch for this project and is not made or endorsed by
ASUSTOR. It reads the NAS two ways:

- **The ADM web API**, the same JSON interface the ADM web desktop uses. It
  needs an ADM administrator account and gives the most detail plus the
  actions.
- **SNMP**, using ASUSTOR's published MIB. It is optional, read-only and very
  stable across firmware updates.

You can use both. ADM is then the main source and SNMP fills any gaps; if
ADM stops answering, or an ADM update breaks a reading, SNMP keeps the
sensors working.

## What you get

Each NAS becomes a device named after its host name, and each drive
becomes a device of its own, linked to the NAS. Entities marked *disabled
by default* are created disabled: enable them on the device page if you
want them.

Version 0.01 could not read host names, so a NAS added with it is named
after its address. When the integration next starts, it renames such a NAS
after its host name and moves the entity IDs that start with the address,
for example from `sensor.192_168_1_50_cpu_usage` to `sensor.mynas_cpu_usage`.
Update automations and dashboards that use the old IDs. Names you chose
yourself are kept.

### NAS

| Entity | Notes |
| --- | --- |
| CPU usage | A usage sensor per CPU core too, disabled by default |
| Memory usage | |
| Installed memory | Diagnostic, disabled by default |
| CPU temperature, System temperature | Diagnostic |
| Network chip temperature | Diagnostic, on models that report it |
| Fan *N* speed | One per fan |
| Last boot | Diagnostic |
| UPS battery, UPS runtime, UPS on battery | Only when the NAS has a UPS set up |

Temperatures, the drives' too, are diagnostic entities, so Home Assistant
does not expose them to voice assistants. Versions up to 0.03 did not mark
them, so Home Assistant exposed them as it does any temperature sensor. If
yours were exposed, turn that off under **Settings > Voice assistants >
Expose**: Home Assistant keeps an entity's exposure once set.

### Volumes

Each volume gets these, named after it, for example *Volume 1 usage*.

| Entity | Notes |
| --- | --- |
| *Volume* usage | Percentage used |
| *Volume* used space | |
| *Volume* free space | Disabled by default |
| *Volume* capacity | Diagnostic, disabled by default |
| *Volume* status | Healthy, syncing, rebuilding, degraded and so on |
| *Volume* problem | On when the volume is degraded, failed, inactive, corrupted or removed |
| *Volume* RAID level | Diagnostic |
| *Volume* file system | Diagnostic, disabled by default |
| *Volume* sync progress | While the volume is synced, rebuilt, checked, expanded or migrated. Disabled by default |

### Drives

Each drive is its own device, named the way ADM's Storage Manager names
it: *Disk 1*, *M.2-1*, or with the expansion unit in brackets. It has these
entities:

| Entity | Notes |
| --- | --- |
| Temperature | Diagnostic |
| Status | |
| S.M.A.R.T. status | Only for drives that report a S.M.A.R.T. verdict to ADM |
| Drive problem | On for a failed S.M.A.R.T. check, an NVMe drive's critical warning, a faulty drive, bad blocks or a drive error |
| Life remaining | NVMe drives, from their S.M.A.R.T. log, and other drives that report their wear to ADM |
| Data written | Diagnostic. The same drives as Life remaining |
| Capacity | Diagnostic, disabled by default |

### Network ports

| Entity | Notes |
| --- | --- |
| *Port* download, *Port* upload | Throughput |
| *Port* data received, *Port* data sent | Totals since the NAS started, for long-term statistics such as monthly traffic. Need SNMP: ADM only reports throughput |
| *Port* link | Diagnostic |
| *Port* link speed | Diagnostic, disabled by default |

### Apps, backup jobs and DataSync Center

| Entity | Notes |
| --- | --- |
| *App* | A switch that turns an App Central app on or off. Disabled by default |
| *App* update | Shows and installs updates from App Central, with their release notes |
| Backup *job* | Finished, finished with warnings, failed, running, aborted or never run |
| Backup *job* last run | |
| Backup *job* next run | Disabled by default |
| DataSync *connection* | Up to date, syncing, paused, scheduled, or what stops it: disconnected, authorization revoked or expired, a folder missing, storage full |
| DataSync *connection* problem | On when the sync cannot go on, when a task did not complete, or when files failed to sync. For a scheduled sync, it follows the last run |
| DataSync *connection* files not synced | |
| DataSync *connection* next sync | Scheduled syncs only. Disabled by default |

Backup jobs are the NAS's internal backup, remote sync (Rsync) and USB
backup jobs. DataSync Center is ASUSTOR's app for syncing folders with
cloud services such as Google Drive, Dropbox and OneDrive. While it is
installed and on, each of its connections (one per linked cloud account)
gets the DataSync entities.

### Controls

| Entity | Notes |
| --- | --- |
| Restart, Shut down | |
| Sleep | Only on models that can sleep. Disabled by default |
| Wake | Sends a Wake-on-LAN packet. Only on models that support Wake-on-LAN, see [Wake-on-LAN](#wake-on-lan) |
| ADM | Shows the newest ADM and installs it with progress. The NAS restarts at the end |

Home Assistant does not restart, shut down, sleep or update ADM while the
NAS runs a volume task that must not be interrupted, such as a RAID rebuild;
it tells you what the NAS is busy with instead.

If ADM stops answering and SNMP is on, the system, drive, volume, network
and UPS readings keep updating over SNMP. Apps, backup jobs, updates and
all controls except Wake need ADM. SNMP only stands in for the drives,
volumes and ports ADM has reported since Home Assistant started: it names
them differently, and ADM's answer is how it knows which is which. When SNMP
has stood in for ADM, or for part of it, for more than 5 minutes, a repair
under **Settings > System > Repairs** says so. It goes away by itself once
ADM answers again.

## Requirements

- An ASUSTOR NAS with ADM 4.0 or later (developed against ADM 5.1 on a
  FLASHSTOR 6 Gen2, FS6806X).
- Home Assistant 2026.10 or later.
- An ADM account in the **administrators** group; setup refuses other
  accounts. A dedicated account for Home Assistant is the best choice: you
  can see in ADM what it did, and revoke it without touching your own
  login. 2-step verification on the account is supported.

## Installation

### HACS (recommended)

1. In HACS, open the menu (three dots) and choose **Custom repositories**.
2. Add `https://github.com/kedube/ha-asustor-nas` with the type
   **Integration**.
3. Find **Asustor NAS** in HACS, download it, and restart Home Assistant.

### Manual

1. Download `asustor.zip` from the
   [latest release](https://github.com/kedube/ha-asustor-nas/releases/latest).
2. Unzip it into `config/custom_components/asustor/`.
3. Restart Home Assistant.

## Setup

NAS devices on your network are found automatically: ADM announces itself
over mDNS (Bonjour). When Home Assistant shows **Asustor NAS discovered**,
choose **Add** and enter the ADM user name and password.

To add one by hand: **Settings > Devices & services > Add integration >
Asustor NAS**, then enter:

| Field | What to enter |
| --- | --- |
| Host | The NAS IP address or host name, for example `192.168.1.50` or `nas.local` |
| Port | The ADM web port: `8001` for HTTPS (default) or `8000` for HTTP |
| Use HTTPS | On if ADM uses HTTPS (the default on current ADM) |
| Verify the TLS certificate | Off for ADM's own self-signed certificate; on if you installed a trusted one |
| Username / Password | The ADM account Home Assistant should use |

Repeat for every NAS. Each one becomes its own device.

### 2-step verification

If the account uses 2-step verification, Home Assistant asks for the current
code from your authenticator app once. It then keeps the sign-in token ADM
hands out, the same way the ADM web desktop stays signed in, so it does not
need a code again after a restart. If ADM stops accepting the token, Home
Assistant asks you to sign in again, with a new code.

### Wake-on-LAN

The **Wake** button is only created for models that support Wake-on-LAN:
ADM tells Home Assistant at sign-in, and offers the setting only on those
models. To use it, turn on Wake-on-LAN in ADM under **Settings > Hardware >
Power**. Wake-on-LAN packets are broadcast on the local network,
so Home Assistant must be on the same network as the NAS; they do not cross
routers or VLANs.

The button needs the integration to be set up, and setting up needs the NAS
to answer. If the NAS is already off when Home Assistant starts, the
integration retries in the background and the Wake button stays unavailable
until the NAS is back. To wake it in that case, use the
[Wake on LAN](https://www.home-assistant.io/integrations/wake_on_lan)
integration's `wake_on_lan.send_magic_packet` action with the NAS's MAC
address.

### Adding SNMP (optional)

1. In ADM, open **Services > SNMP**, turn SNMP on, and pick either SNMPv2c
   with a community name, or SNMPv3 with a user (SNMPv3 is more secure).
   ADM also requires a trap level and a trap address, but the integration
   does not use traps: tick only **Critical** and enter the NAS's own IP
   address, so the traps never leave the NAS.
2. In Home Assistant, open the NAS under **Settings > Devices & services**,
   choose **Configure**, turn on **Also read the NAS over SNMP**, and enter
   the same settings:
   - **SNMP version**: SNMPv1, SNMPv2c or SNMPv3, and the **SNMP port**
     (161 unless you changed it).
   - SNMPv1 and v2c: the **Community**.
   - SNMPv3: the **Username**, the **Authentication protocol** (MD5, SHA or
     SHA-256) and password, and the **Privacy protocol** (DES or AES) and
     password.

Home Assistant checks the settings by reading the NAS's serial number over
SNMP before it saves them.

## Docker containers

Docker Engine is an App Central app, so it gets an app switch and an update
entity like any other app. ADM has no interface for the containers
themselves. To see and control containers, run Portainer for the NAS's
Docker Engine and add Home Assistant's
[Portainer](https://www.home-assistant.io/integrations/portainer)
integration.

## Removal

1. Go to **Settings > Devices & services**, open **Asustor NAS**, and choose
   **Delete** on each NAS.
2. If you installed it with HACS, remove the integration in HACS as well and
   restart Home Assistant.
3. Optionally delete the ADM account you made for Home Assistant, and turn
   SNMP off in ADM if nothing else uses it.

## How data is updated

The integration polls every NAS every 30 seconds. With both sources on, ADM
and SNMP are read at the same time.

- Apps and backup jobs are read every 5 minutes, and on every poll while an
  app installs or a backup job runs.
- DataSync Center is read on every poll.
- The S.M.A.R.T. logs of NVMe drives, which hold their wear, data written
  and critical warning, are read every 5 minutes. Other drives' logs are
  not read, because reading S.M.A.R.T. can wake a hard disk that has spun
  down.
- The NAS asks ASUSTOR for a new ADM every 6 hours.
- ADM reports network throughput directly. Over SNMP alone it is worked out
  from the byte counters between two polls, so it shows after the second
  poll.
- The data received and sent totals are SNMP's byte counters, which start
  again from zero when the NAS restarts. Home Assistant's long-term
  statistics allow for that.

## Known limitations

- ASUSTOR does not document the ADM web API. This integration uses it the
  way ADM's own web desktop does, so a future ADM release could change it.
  SNMP keeps the main readings going if that happens.
- The Wake button is unavailable while the integration waits for a NAS that
  was off when Home Assistant started, see [Wake-on-LAN](#wake-on-lan).
- Containers are not shown, see [Docker containers](#docker-containers).

## Troubleshooting

- **"Invalid username or password"**: log in to ADM in a browser with the
  same account.
- **"The account is not in ADM's administrators group"**: add the account
  to the administrators group in ADM's **Access Control**, or use another
  account.
- **"ADM did not accept the verification code"**: codes change every 30
  seconds; enter the one your authenticator app shows now. If codes are
  always refused, check the time on the NAS and on your phone.
- **Cannot connect**: check the port and HTTPS settings match ADM's
  **Settings > General > Management connection** page. After several failed
  sign-ins, ADM Defender can block Home Assistant's address for a while;
  remove the address from ADM Defender's block list.
- **Asked to sign in again**: ADM no longer accepts the saved sign-in, for
  example after a password change. Enter the password (and a 2-step code)
  again.
- **"The NAS is busy"**: the NAS is running a volume task, such as a RAID
  rebuild, that a restart or update would interrupt. Try again when it
  finishes; Storage Manager in ADM shows its progress.
- **The NAS at this address is a different NAS**: the address now belongs to
  another ASUSTOR NAS (for example after a DHCP change). Give the NAS a fixed
  address, then use **Reconfigure** on the integration.
- **SNMP readings missing**: check SNMP is on in ADM and the community or
  SNMPv3 settings match exactly.
- **Repair "read over SNMP because ADM is not answering"**: open ADM in a
  browser at the address and port the integration uses. If ADM works there
  and the repair started after an ADM update, the update may have changed
  ADM's web interface: look for a newer version of this integration, or
  open an issue with the diagnostics. Home Assistant's log names the
  readings SNMP stands in for and ADM's last error.

Download diagnostics from the device page when you open an issue: they
leave out passwords, the sign-in token, serial numbers, MAC and IP
addresses.

## Releases and versions

Versions are a whole number and two digits, with no leading "v", such as
0.01 or 1.00. Each release has an `asustor.zip` asset that HACS installs.

To release: **Actions > Release > Run workflow** on `main`, and pick the
kind of release:

- **minor** adds 0.01: 0.01, 0.02, ... 0.99, 1.00, 1.01.
- **major** goes to the next whole number: 0.01 to 1.00, 1.00 to 2.00,
  1.37 to 2.00.

The first release is 0.01 (minor) or 1.00 (major). The workflow runs lint
and tests, records the version in `manifest.json`, tags it and publishes the
release with notes. For any other version, publish a release in the GitHub
UI with that tag, such as `0.10`.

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

The icon and logo in `custom_components/asustor/brand/` are drawn by
`scripts/brand_images.py`. To change them, edit the script and run
`.venv/bin/python scripts/brand_images.py`; it needs the
[Overpass](https://overpassfont.org) font installed.

## License

GNU Affero General Public License v3.0. See [LICENSE](LICENSE).
