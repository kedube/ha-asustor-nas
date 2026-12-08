import { css, html, nothing, type TemplateResult } from "lit";
import {
  mdiAlert,
  mdiBatteryHigh,
  mdiCpu64Bit,
  mdiFan,
  mdiMemory,
  mdiNas,
  mdiOpenInNew,
  mdiPower,
  mdiPowerSleep,
  mdiRestart,
  mdiSwapVertical,
  mdiThermometer,
  mdiUpdate,
  mdiPowerPlug,
} from "@mdi/js";
import { navigate, showToast } from "../ha.ts";
import { DAY } from "../history.ts";
import {
  formatMebibytes,
  formatDateTime,
  formatDuration,
  formatNumber,
  formatPercent,
  formatTime,
} from "../format.ts";
import { formatList, type StringKey } from "../localize.ts";
import { entityState, firmwareUpdate, hasValue, numericState, uptimeSeconds, type Nas } from "../nas.ts";
import { badge, bar, fact, icon, ring, usageLevel } from "../components/parts.ts";
import "../components/chart.ts";
import { entityText, nasName, TEMPERATURE_COLORS, temperatureText } from "../views.ts";
import { PanelPage } from "./page.ts";

const TEMPERATURES = [
  ["cpu_temperature", "hardware.cpu_temperature", TEMPERATURE_COLORS.cpu_temperature],
  ["system_temperature", "hardware.system_temperature", TEMPERATURE_COLORS.system_temperature],
  ["lan_chip_temperature", "hardware.lan_chip_temperature", TEMPERATURE_COLORS.lan_chip_temperature],
] as const;

const POWER = [
  ["reboot", "power.restart", "power.restart_hint", mdiRestart, "power.confirm_restart"],
  ["shutdown", "power.shutdown", "power.shutdown_hint", mdiPower, "power.confirm_shutdown"],
  ["sleep", "power.sleep", "power.sleep_hint", mdiPowerSleep, "power.confirm_sleep"],
  ["wake", "power.wake", "power.wake_hint", mdiPowerPlug, null],
] as const;

/** The appliance: what it is, its hardware readings, and its power. */
export class SystemPage extends PanelPage {
  protected override render() {
    switch (this.sub) {
      case "hardware":
        return this.hardware(this.nas);
      case "power":
        return this.power(this.nas);
      default:
        return this.about(this.nas);
    }
  }

  // About this NAS

  private about(nas: Nas): TemplateResult {
    const system = nas.system;
    const uptime = uptimeSeconds(system.boot_time);
    const memory = system.memory_total_mb || nas.resources.memory_total_mb;
    const bootId = nas.entities.last_boot;
    return html`<div class="page">
      ${nas.snmp_standing_in.length
        ? html`<div class="banner" data-level="warning">
            ${icon(mdiAlert)}
            <span>
              ${this.t("about.snmp_warning", {
                sections: formatList(
                  this.hass,
                  nas.snmp_standing_in.map((section) => this.t(`about.section.${section}` as StringKey)),
                ),
              })}
            </span>
          </div>`
        : nothing}
      <div class="two">
        <section class="card">
          <div class="card-header">
            <span class="icon-tile">${icon(mdiNas)}</span>
            <h3>${this.t("about.title")}</h3>
          </div>
          <dl class="facts">
            ${fact(this.t("about.name"), nasName(this.hass, nas))}
            ${fact(this.t("about.model"), system.model)}
            ${fact(this.t("about.serial"), html`<span class="mono">${system.serial}</span>`)}
            ${fact(this.t("about.hostname"), system.hostname)}
            ${fact(this.t("about.cpu"), system.cpu_model)}
            ${fact(this.t("about.cores"), nas.cores.length ? String(nas.cores.length) : undefined)}
            ${fact(this.t("about.memory"), memory ? formatMebibytes(memory, this.hass.locale) : undefined)}
            ${fact(this.t("about.bios"), system.bios_version)}
            ${fact(this.t("about.adm"), system.adm_version)}
            ${fact(
              this.t("about.last_boot"),
              system.boot_time
                ? hasValue(entityState(this.hass, bootId))
                  ? html`<button class="state-link" @click=${() => this.moreInfo(bootId)}>
                      ${formatDateTime(entityState(this.hass, bootId)!.state, this.hass)}
                    </button>`
                  : formatDateTime(system.boot_time, this.hass)
                : undefined,
            )}
            ${fact(this.t("about.uptime"), uptime === undefined ? undefined : formatDuration(uptime, this.hass.locale))}
          </dl>
          <div class="actions">
            <a class="btn" href=${nas.configuration_url} target="_blank" rel="noreferrer">
              ${icon(mdiOpenInNew)}${this.t("panel.open_adm")}
            </a>
            ${nas.device_id && this.hass.user?.is_admin
              ? html`<a class="btn" href="/config/devices/device/${nas.device_id}" @click=${this.toHomeAssistant}>
                  ${this.t("panel.open_device")}
                </a>`
              : nothing}
          </div>
        </section>
        <div class="stack">${this.firmware(nas)} ${this.sources(nas)}</div>
      </div>
    </div>`;
  }

  private toHomeAssistant = (event: MouseEvent): void => {
    // Home Assistant's own device page, outside this panel.
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    navigate((event.currentTarget as HTMLAnchorElement).pathname);
  };

  private firmware(nas: Nas): TemplateResult {
    const id = nas.entities.firmware;
    const state = entityState(this.hass, id);
    const latest = firmwareUpdate(nas);
    const updating = nas.firmware?.updating || state?.attributes.in_progress === true;
    const progress = nas.firmware?.update_progress ?? state?.attributes.update_percentage;
    const level = updating ? "busy" : latest ? "info" : "ok";
    const text = updating
      ? this.t("about.updating", { progress: progress == null ? "" : formatPercent(progress, this.hass.locale) })
      : latest
        ? this.t("about.update_available", { version: latest })
        : this.t("about.up_to_date");
    return html`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${icon(mdiUpdate)}</span>
        <h3>${this.t("about.update")}</h3>
        ${badge(level, text)}
      </div>
      <dl class="facts">
        ${fact(this.t("about.adm"), nas.system.adm_version)}
      </dl>
      ${updating && progress != null ? html`<div class="spaced">${bar(progress, text, "busy")}</div>` : nothing}
      <div class="actions">
        ${latest && id && this.hass.states[id]
          ? html`<button class="btn filled" @click=${() => this.moreInfo(id)}>${this.t("about.install")}</button>`
          : nothing}
        ${nas.firmware?.release_url
          ? html`<a class="btn" href=${nas.firmware.release_url} target="_blank" rel="noreferrer">
              ${icon(mdiOpenInNew)}${this.t("about.release_notes")}
            </a>`
          : nothing}
      </div>
    </section>`;
  }

  private sources(nas: Nas): TemplateResult {
    const sections = Object.entries(nas.sources);
    return html`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${icon(mdiSwapVertical)}</span>
        <h3>${this.t("about.sources")}</h3>
      </div>
      <p class="muted hint">${this.t("about.sources_hint")}</p>
      <dl class="facts">
        ${sections.map(([section, source]) =>
          fact(
            this.t(`about.section.${section}` as StringKey),
            html`<span
              class="chip"
              data-level=${nas.snmp_standing_in.includes(section) ? "warning" : "ok"}
              >${this.t(`about.source.${source}` as StringKey)}</span
            >`,
          ),
        )}
      </dl>
    </section>`;
  }

  // Hardware monitor

  private hardware(nas: Nas): TemplateResult {
    const temps = TEMPERATURES.filter(
      ([key]) => nas.entities[key] || nas.resources[key] != null,
    );
    this.history.request(this.hass, temps.map(([key]) => nas.entities[key]), DAY);
    return html`<div class="page">
      <section class="card">
        <div class="card-header">
          <span class="icon-tile">${icon(mdiThermometer)}</span>
          <h3>${this.t("hardware.temperatures")}</h3>
          <span class="muted small">${this.t("hardware.history")}</span>
        </div>
        ${temps.length ? this.temperatures(nas, temps) : html`<div class="empty">${this.t("hardware.none")}</div>`}
      </section>
      <div class="two">${this.processor(nas)} ${this.memory(nas)}</div>
      ${nas.fans.length ? this.fans(nas) : nothing}
    </div>`;
  }

  private temperatures(nas: Nas, temps: (typeof TEMPERATURES)[number][]): TemplateResult {
    const unit: string =
      entityState(this.hass, nas.entities[temps[0][0]])?.attributes.unit_of_measurement ?? "°C";
    return html`
      <div class="legend">
        ${temps.map(
          ([key, label, color]) => html`<button class="legend-item" @click=${() => this.moreInfo(nas.entities[key])}>
            <span class="swatch" style="background: ${color}"></span>
            <span class="muted">${this.t(label)}</span>
            <span class="value num">${temperatureText(this.hass, nas.entities[key], nas.resources[key]) ?? "—"}</span>
          </button>`,
        )}
      </div>
      <asustor-chart
        variant="detail"
        .series=${temps.map(([key, label, color]) => ({
          points: this.history.points(nas.entities[key], DAY),
          color,
          label: this.t(label),
        }))}
        .span=${DAY}
        .minSpan=${10}
        .area=${false}
        .label=${this.t("hardware.temperatures")}
        .formatValue=${(value: number) =>
          `${formatNumber(value, this.hass.locale, { maximumFractionDigits: 1 })} ${unit}`}
        .formatTime=${(time: number) => formatTime(time, this.hass)}
      ></asustor-chart>
    `;
  }

  private processor(nas: Nas): TemplateResult {
    const usage = numericState(this.hass, nas.entities.cpu_usage) ?? nas.resources.cpu_usage;
    return html`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${icon(mdiCpu64Bit)}</span>
        <h3>${this.t("hardware.processor")}</h3>
        <button class="state-link big num" @click=${() => this.moreInfo(nas.entities.cpu_usage)}>
          ${entityText(this.hass, nas.entities.cpu_usage, usage == null ? null : formatPercent(usage, this.hass.locale))}
        </button>
      </div>
      ${nas.system.cpu_model ? html`<div class="muted small spaced">${nas.system.cpu_model}</div>` : nothing}
      ${nas.cores.length
        ? html`<div class="cores">
            ${nas.cores.map((core) => {
              const value = numericState(this.hass, core.entities.cpu_core_usage) ?? core.usage;
              const label = this.t("hardware.core", { core: core.key });
              return html`<div class="core">
                <span class="muted">${label}</span>
                ${bar(value, label, "ok")}
                <span class="num">${formatPercent(value, this.hass.locale)}</span>
              </div>`;
            })}
          </div>`
        : nothing}
    </section>`;
  }

  private memory(nas: Nas): TemplateResult {
    const percent = numericState(this.hass, nas.entities.memory_usage) ?? nas.resources.memory_used_percent;
    const total = nas.resources.memory_total_mb;
    const free = nas.resources.memory_free_mb;
    const bytes = (mb: number) => formatMebibytes(mb, this.hass.locale);
    return html`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${icon(mdiMemory)}</span>
        <h3>${this.t("hardware.memory")}</h3>
      </div>
      <div class="memory">
        ${ring(
          percent,
          this.t("hardware.memory"),
          percent == null ? "—" : formatPercent(percent, this.hass.locale),
          usageLevel(percent),
        )}
        <div class="muted">
          ${total && free != null
            ? this.t("hardware.memory_detail", {
                used: bytes(total - free),
                free: bytes(free),
                total: bytes(total),
              })
            : nothing}
        </div>
      </div>
    </section>`;
  }

  private fans(nas: Nas): TemplateResult {
    return html`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${icon(mdiFan)}</span>
        <h3>${this.t("hardware.fans")}</h3>
      </div>
      <div class="fans">
        ${nas.fans.map(
          (fan) => html`<button class="fan" @click=${() => this.moreInfo(fan.entities.fan_speed)}>
            <span class="spin" style="--rpm: ${fan.rpm}">${icon(mdiFan)}</span>
            <span class="muted">${this.t("hardware.fan", { fan: fan.key })}</span>
            <span class="num value">${entityText(this.hass, fan.entities.fan_speed, `${fan.rpm} rpm`)}</span>
          </button>`,
        )}
      </div>
    </section>`;
  }

  // Power

  private power(nas: Nas): TemplateResult {
    const name = nasName(this.hass, nas);
    const actions = POWER.filter(([key]) => nas.entities[key]);
    return html`<div class="page">
      <section class="card">
        <div class="card-header">
          <span class="icon-tile">${icon(mdiPower)}</span>
          <h3>${this.t("power.title")}</h3>
        </div>
        ${actions.map(([key, label, hint, path, question]) => {
          const id = nas.entities[key];
          const enabled = Boolean(this.hass.states[id]);
          const available = enabled && this.hass.states[id].state !== "unavailable";
          return html`<div class="power-row">
            <span class="power-icon ${key}">${icon(path)}</span>
            <div class="grow">
              <div class="strong">${this.t(label)}</div>
              <div class="muted small">
                ${enabled ? this.t(hint) : this.t("power.disabled", { name: this.t(label) })}
              </div>
            </div>
            ${enabled
              ? html`<button
                  class="btn ${key === "shutdown" ? "danger" : ""}"
                  ?disabled=${!available}
                  @click=${() => this.press(id, label, question, name)}
                >
                  ${this.t(label)}
                </button>`
              : html`<button class="btn" @click=${() => this.moreInfo(id)}>${this.t("power.enable")}</button>`}
          </div>`;
        })}
      </section>
      ${nas.ups ? this.ups(nas) : nothing}
    </div>`;
  }

  private async press(
    entityId: string,
    label: StringKey,
    question: StringKey | null,
    name: string,
  ): Promise<void> {
    if (question) {
      const confirmed = await this.confirm({
        title: this.t(question, { name }),
        text: this.t("power.confirm_text"),
        confirm: this.t(label),
        danger: true,
      });
      if (!confirmed) return;
    }
    if (await this.call("button", "press", entityId)) {
      showToast(this, this.t("power.sent", { name }));
    }
  }

  private ups(nas: Nas): TemplateResult {
    const ups = nas.ups!;
    const e = nas.entities;
    const charge = numericState(this.hass, e.ups_battery) ?? ups.battery_charge;
    const onBattery = entityState(this.hass, e.ups_on_battery);
    const battery = hasValue(onBattery) ? onBattery.state === "on" : ups.on_battery;
    return html`<section class="card">
      <div class="card-header">
        <span class="icon-tile">${icon(mdiBatteryHigh)}</span>
        <h3>${this.t("power.ups")}</h3>
        ${battery == null
          ? nothing
          : badge(battery ? "warning" : "ok", this.t(battery ? "power.ups_on_battery" : "power.ups_on_mains"))}
      </div>
      <div class="memory">
        ${charge == null
          ? nothing
          : ring(charge, this.t("power.ups_battery"), formatPercent(charge, this.hass.locale), charge < 30 ? "warning" : "ok")}
        <dl class="facts">
          ${fact(this.t("power.ups_battery"), entityText(this.hass, e.ups_battery, charge == null ? null : formatPercent(charge, this.hass.locale)))}
          ${fact(
            this.t("power.ups_runtime"),
            e.ups_runtime
              ? entityText(this.hass, e.ups_runtime)
              : ups.runtime_seconds == null
                ? undefined
                : formatDuration(ups.runtime_seconds, this.hass.locale),
          )}
          ${fact(this.t("power.ups_load"), ups.load_percent == null ? undefined : formatPercent(ups.load_percent, this.hass.locale))}
          ${fact(this.t("power.ups_status"), ups.status)}
          ${fact(this.t("drive.model"), [ups.manufacturer, ups.model].filter(Boolean).join(" ") || undefined)}
        </dl>
      </div>
    </section>`;
  }

  static override styles = [
    PanelPage.styles,
    css`
      .actions {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
        margin-top: 16px;
      }
      .hint {
        margin: 0 0 12px;
        font-size: 13px;
        line-height: 18px;
      }
      .small {
        font-size: 13px;
      }
      .spaced {
        margin: 0 0 12px;
      }
      .big {
        font-size: 20px;
      }
      .legend {
        display: flex;
        gap: 8px 24px;
        flex-wrap: wrap;
        margin-bottom: 12px;
      }
      .legend-item {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        border: none;
        background: none;
        padding: 4px 0;
        color: inherit;
        cursor: pointer;
        font-size: 14px;
      }
      .legend-item .value {
        font-size: 18px;
      }
      .swatch {
        width: 10px;
        height: 10px;
        border-radius: 3px;
      }
      .cores {
        display: grid;
        gap: 10px 20px;
        grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
      }
      .core {
        display: grid;
        grid-template-columns: 64px 1fr 48px;
        align-items: center;
        gap: 10px;
        font-size: 13px;
      }
      .core .num {
        text-align: end;
      }
      .memory {
        display: flex;
        align-items: center;
        gap: 24px;
        flex-wrap: wrap;
        --ring-size: 112px;
      }
      .fans {
        display: grid;
        gap: 12px;
        grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
      }
      .fan {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px;
        border-radius: 10px;
        border: 1px solid var(--nas-border-color);
        background: none;
        color: inherit;
        cursor: pointer;
        text-align: start;
        font-size: 14px;
      }
      .fan .value {
        margin-inline-start: auto;
      }
      .spin {
        display: inline-flex;
        color: var(--primary-color);
      }
      .power-row {
        display: flex;
        align-items: center;
        gap: 16px;
        padding: 14px 0;
      }
      .power-row + .power-row {
        border-top: 1px solid var(--nas-border-color);
      }
      .power-icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 40px;
        height: 40px;
        border-radius: 50%;
        background: var(--nas-subtle);
        color: var(--secondary-text-color);
        flex: none;
      }
      .power-icon.shutdown {
        color: var(--nas-error);
        background: color-mix(in srgb, var(--nas-error) 10%, transparent);
      }
      .grow {
        flex: 1;
        min-width: 0;
      }
      .strong {
        font-weight: 500;
      }
      .chip[data-level="warning"] {
        color: var(--nas-warning);
        border-color: color-mix(in srgb, var(--nas-warning) 50%, transparent);
      }
    `,
  ];
}

if (!customElements.get("asustor-page-system")) {
  customElements.define("asustor-page-system", SystemPage);
}
