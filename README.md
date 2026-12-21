# Asustor NAS for Home Assistant

[![HACS Custom](https://img.shields.io/badge/HACS-Custom-41BDF5.svg)](https://hacs.xyz)
[![GitHub release](https://img.shields.io/github/v/release/kedube/ha-asustor-nas)](https://github.com/kedube/ha-asustor-nas/releases)
[![CI](https://github.com/kedube/ha-asustor-nas/actions/workflows/ci.yml/badge.svg)](https://github.com/kedube/ha-asustor-nas/actions/workflows/ci.yml)
![Home Assistant 2026.10+](https://img.shields.io/badge/Home%20Assistant-2026.10%2B-41BDF5.svg)
[![License](https://img.shields.io/github/license/kedube/ha-asustor-nas)](https://github.com/kedube/ha-asustor-nas/blob/main/LICENSE)

![The Asustor NAS panel in Home Assistant, on a desktop in the light theme and on a phone in the dark theme](https://raw.githubusercontent.com/kedube/ha-asustor-nas/main/docs/images/hero.png)

A Home Assistant integration for ASUSTOR NAS devices running ADM. It shows
the health and load of each NAS (CPU, memory, temperatures, fans, drives,
volumes, network ports, UPS), the state of its apps, backup jobs and
DataSync Center syncs, and tells you when ADM or an app has an update. From Home Assistant you can
restart, shut down, sleep or wake the NAS, turn apps on and off, and install
updates. A [sidebar panel](#sidebar-panel) shows all of it page by page,
the way ADM lays it out, and a [dashboard card](#dashboard-card) shows a
NAS and its drive bays at a glance.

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

## Sidebar panel

The integration adds an **Asustor NAS** panel to the sidebar of
administrators. With more than one NAS, pick one at the top. The panel has
a page for each part of the NAS:

- **Overview**: the NAS drawn as its model looks (a tower with its trays, a
  Flashstor from above, or a rackmount), with a light for each drive, its
  empty bays, and each expansion unit beside it; the NAS's health; CPU,
  memory, network and temperature over the last hour; volumes, drives, and
  what needs your attention.
- **Storage**: each volume's RAID level, use and sync progress, and a table
  of the drives. Select a drive, in the picture or the table, for its
  health, temperature over the last 24 hours, wear (NVMe drives) and
  entities.
- **Network**: each port's link, addresses and throughput over the last
  hour.
- **System**: about the NAS, its ADM update and where each reading comes
  from (ADM or SNMP); a hardware monitor with temperatures, processor cores,
  memory and fans; and the power buttons and UPS.
- **Apps**: installed apps and their updates. Start and stop apps here.
- **Backup and sync**: backup jobs and DataSync Center connections.

![The panel's Storage page, a drive's page, the hardware monitor and the Apps page, in the light and dark themes](https://raw.githubusercontent.com/kedube/ha-asustor-nas/main/docs/images/panel.png)

The panel shows entity states, so units and number formats follow your
settings, and it acts through the entities. App switches and the Sleep
button are disabled at first: select one in the panel to open its entity,
where you can enable it. Restart, shut down and sleep ask before they act.
The panel follows your theme, light or dark, and fits a phone.

Every NAS shows in the panel at first. To leave one out, open it under
**Settings > Devices & services**, choose **Configure**, and turn off
**Show in the sidebar panel**. When no NAS shows in it, the panel leaves
the sidebar for everyone; the dashboard card works either way. To hide the
panel from your own sidebar only, edit the sidebar, as for any panel.

Users who are not administrators do not get the panel. The dashboard card
works for them: it opens an entity's dialog where it would open the panel.

## Dashboard card

The **Asustor NAS** card shows a NAS at a glance: its health, drive bays,
load over the last hour, volumes and network throughput, and the most
pressing issue. It loads with the integration, so there is no resource to
add: pick it in a dashboard's card picker. Select a part of the card to
open the matching page of the panel, or the entity's dialog when the panel
does not show the NAS.

![The card for a healthy NAS in the light theme and for a NAS with problems in the dark theme, each also with only its drive bays](https://raw.githubusercontent.com/kedube/ha-asustor-nas/main/docs/images/card.png)

The card's editor has these options; in YAML:

```yaml
type: custom:asustor-nas-card
device_id: 0123456789abcdef0123456789abcdef # optional
show_network: false
```

| Option | Default | Notes |
| --- | --- | --- |
| `device_id` | The first NAS | The NAS's device, or one of its drives' |
| `name` | The NAS's name | |
| `show_drives` | `true` | The drive bays |
| `show_resources` | `true` | CPU, memory and temperature |
| `show_volumes` | `true` | Each volume's use |
| `show_network` | `true` | Throughput of the first connected port |

With only `show_drives` on, the card is just the drive bays and their
lights.

## Languages

The integration, the sidebar panel and the card speak English, Chinese
(Simplified and Traditional), Czech, Danish, Dutch, Finnish, French,
German, Hungarian, Italian, Norwegian Bokmål, Polish, Portuguese (Brazil
and Portugal), Romanian, Russian, Spanish, Swedish and Ukrainian: the
languages of most Home Assistant installations. They follow the language
in your Home Assistant profile, and show English for any other. Names you
gave things in ADM, such as volumes, apps and backup jobs, appear as ADM
reports them, as do messages from the NAS itself.

The translations were drafted with the help of AI, using Home Assistant's
own wording for its menus and terms. If something reads wrong in your
language, please open an issue or a pull request.

To correct or add a language, edit or add both files, named with Home
Assistant's code for the language (`de`, `pt-BR`, `zh-Hant`):

- `custom_components/asustor/translations/<code>.json`, for setup, options,
  entities and messages, translated from `en.json` beside it;
- `frontend/src/translations/<code>.json`, for the panel and card,
  translated from `en.json` beside it. A new language also needs a line in
  `LOADERS` in `frontend/src/localize.ts`, then `npm run build` (see
  [Development](#development)).

Keep placeholders such as `{volume}` as they are. Words that change with a
number use the plural syntax Home Assistant's own translations use:
`{count, plural, one {# app} other {# apps}}`. The tests check that every
translation has all of English's strings, with the same placeholders.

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

1. In Home Assistant, open **HACS**.
2. Search for **Asustor NAS**, open it and select **Download**. If HACS
   doesn't find it, add it as a [custom repository](#hacs-custom-repository)
   first.
3. Restart Home Assistant.
4. [Add the integration](#setup).

Or use this button to open Asustor NAS in HACS on your Home Assistant. If
HACS doesn't know it yet, it offers to add it for you:

[![Open your Home Assistant instance and open this repository inside HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=kedube&repository=ha-asustor-nas&category=integration)

### HACS custom repository

Until Asustor NAS is in the HACS default list, HACS finds it only after you
add this repository:

1. In HACS, open the menu (⋮) in the top right corner and choose **Custom
   repositories**.
2. Enter `https://github.com/kedube/ha-asustor-nas` as the repository, choose
   **Integration** as the type, and select **Add**.
3. Close the dialog, then search for **Asustor NAS** and download it as
   above.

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
   choose **Configure**, turn on **Also read the NAS over SNMP** in the
   **SNMP** section, and enter the same settings:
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

1. Remove any Asustor NAS cards from your dashboards.
2. Go to **Settings > Devices & services**, open **Asustor NAS**, and choose
   **Delete** on each NAS. The panel leaves the sidebar with the last NAS.
3. If you installed it with HACS, remove the integration in HACS as well and
   restart Home Assistant.
4. Optionally delete the ADM account you made for Home Assistant, and turn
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
uv pip install --python .venv/bin/python -r requirements_test.txt \
  -c .venv/lib/python3.14/site-packages/homeassistant/package_constraints.txt
.venv/bin/pytest
.venv/bin/ruff check . && .venv/bin/ruff format --check . && .venv/bin/mypy
```

The second install applies the library versions Home Assistant pins, which
the first one gets with Home Assistant itself. CI does the same with
`scripts/install_test_requirements.sh`.

The panel and card are written in TypeScript with
[Lit](https://lit.dev) in `frontend/`. Their built files in
`custom_components/asustor/frontend/` are committed, so the integration
needs no build step; CI checks they match the sources. With
[Node.js](https://nodejs.org) 24 or later:

```sh
cd frontend
npm ci
npm run check   # type check
npm test        # unit tests
npm run build   # build into custom_components/asustor/frontend
npm run demo    # demo page: http://127.0.0.1:5173
```

The demo page runs the panel and card against a stand-in for Home
Assistant with two made-up NAS, and rebuilds as you edit. Add to its
address `?theme=light` or `?theme=dark`, `&issues` for a NAS with
problems, `&narrow` for the phone layout, `&user` to see it as a user who
is not an administrator, `&still` to hold the readings still, and
`&lang=de` (or another language's code) to see it in another language.

The images in this README, in `docs/images/`, are screenshots of the demo
page. After changing the panel or card, make them again with
`npm run readme-images` in `frontend/`. It needs Google Chrome or
Chromium (set `CHROME` to its path if it is not found) and the
[Overpass](https://overpassfont.org) font. The README links the images
by their full address on GitHub, because HACS shows the README without
the files beside it, so a new image shows once it is on `main`.

The client library lives in `custom_components/asustor/aioasustor/` and has
no Home Assistant imports, so it can be published to PyPI on its own later,
as Home Assistant core requires.

The icon and logo in `custom_components/asustor/brand/` are drawn by
`scripts/brand_images.py`. To change them, edit the script and run
`.venv/bin/python scripts/brand_images.py`; it needs the
[Overpass](https://overpassfont.org) font installed.

## License

GNU Affero General Public License v3.0. See [LICENSE](LICENSE).
