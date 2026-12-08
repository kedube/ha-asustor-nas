import { css, html, type TemplateResult } from "lit";
import { mdiBackupRestore, mdiCloudOutline, mdiCloudSync, mdiFolderSyncOutline } from "@mdi/js";
import { formatRelative } from "../format.ts";
import { hasString } from "../localize.ts";
import {
  backupLevel,
  entityState,
  hasValue,
  sortByName,
  syncLevel,
  type BackupJob,
  type SyncConnection,
} from "../nas.ts";
import { badge, icon } from "../components/parts.ts";
import { entityText, levelText } from "../views.ts";
import { PanelPage } from "./page.ts";

/** ADM's backup jobs and DataSync Center's cloud connections. */
export class BackupPage extends PanelPage {
  protected override render() {
    const jobs = sortByName(this.nas.backups);
    const syncs = sortByName(this.nas.sync_connections);
    return html`<div class="page">
      <section class="card">
        <div class="card-header">
          <span class="icon-tile">${icon(mdiBackupRestore)}</span>
          <h3>${this.t("backup.jobs")}</h3>
        </div>
        ${jobs.length ? jobs.map((job) => this.job(job)) : html`<div class="empty">${this.t("backup.none")}</div>`}
      </section>
      <section class="card">
        <div class="card-header">
          <span class="icon-tile">${icon(mdiCloudSync)}</span>
          <h3>${this.t("backup.sync")}</h3>
        </div>
        ${syncs.length
          ? syncs.map((sync) => this.sync(sync))
          : html`<div class="empty">${this.t("backup.sync_none")}</div>`}
      </section>
    </div>`;
  }

  /** A time an entity shows (else a reading), said relative to now. */
  private when(entityId: string | undefined, raw: string | null): string | undefined {
    const state = entityState(this.hass, entityId);
    const time = hasValue(state) ? state.state : raw;
    return time ? formatRelative(time, this.hass.locale) : undefined;
  }

  private job(job: BackupJob): TemplateResult {
    const e = job.entities;
    const level = backupLevel(job);
    const kind = `backup.kind.${job.kind}`;
    const last = this.when(e.backup_last_run, job.last_run);
    const next = this.when(e.backup_next_run, job.next_run);
    return html`<button class="row item" @click=${() => this.moreInfo(e.backup_status)}>
      <span class="avatar">${icon(mdiFolderSyncOutline)}</span>
      <span class="main">
        <span class="name">${job.name}</span>
        <span class="muted small">
          ${[
            hasString(kind) ? this.t(kind) : job.kind,
            this.t("format.label_value", { label: this.t("backup.last_run"), value: last ?? this.t("backup.never") }),
            next ? this.t("format.label_value", { label: this.t("backup.next_run"), value: next }) : undefined,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </span>
      ${badge(level, entityText(this.hass, e.backup_status, job.status ?? levelText(this.hass, level)))}
    </button>`;
  }

  private sync(sync: SyncConnection): TemplateResult {
    const e = sync.entities;
    const level = syncLevel(sync);
    const service = `backup.service.${sync.service}`;
    const unsynced = sync.unsynced_files;
    const next = this.when(e.datasync_next_sync, sync.next_sync);
    return html`<button class="row item" @click=${() => this.moreInfo(e.datasync_status)}>
      <span class="avatar">${icon(mdiCloudOutline)}</span>
      <span class="main">
        <span class="name">${sync.name}</span>
        <span class="muted small">
          ${[
            sync.service ? (hasString(service) ? this.t(service) : sync.service) : undefined,
            unsynced ? this.t("backup.unsynced", { count: unsynced }) : undefined,
            next ? this.t("backup.next_sync", { time: next }) : undefined,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </span>
      ${badge(level, entityText(this.hass, e.datasync_status, sync.status ?? levelText(this.hass, level)))}
    </button>`;
  }

  static override styles = [
    PanelPage.styles,
    css`
      /* A long status moves under the job rather than squeezing its text. */
      .item {
        padding: 12px 8px;
        flex-wrap: wrap;
      }
      .item .badge {
        margin-inline-start: auto;
      }
      .avatar {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 40px;
        height: 40px;
        border-radius: 10px;
        background: var(--nas-subtle);
        color: var(--secondary-text-color);
        flex: none;
        --icon-size: 22px;
      }
      .main {
        display: flex;
        flex-direction: column;
        flex: 1 1 180px;
        min-width: 0;
        gap: 2px;
      }
      .name {
        font-weight: 500;
        font-size: 14px;
      }
      .small {
        font-size: 13px;
      }
    `,
  ];
}

if (!customElements.get("asustor-page-backup")) {
  customElements.define("asustor-page-backup", BackupPage);
}
