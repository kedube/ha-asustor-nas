import { LitElement, css, html } from "lit";
import { shared, tokens } from "../styles.ts";

export interface ConfirmOptions {
  title: string;
  text: string;
  confirm: string;
  cancel: string;
  danger?: boolean;
}

/** A modal question with Cancel and a confirm button. */
export class AsustorConfirm extends LitElement {
  static override properties = { options: { attribute: false } };

  declare options: ConfirmOptions;
  private resolve?: (confirmed: boolean) => void;

  /** Ask; resolves true if the user confirmed. */
  ask(options: ConfirmOptions): Promise<boolean> {
    this.options = options;
    return new Promise((resolve) => {
      this.resolve = resolve;
      this.updateComplete.then(() => {
        const dialog = this.renderRoot.querySelector("dialog");
        dialog?.showModal();
        (this.renderRoot.querySelector(".cancel") as HTMLElement | null)?.focus();
      });
    });
  }

  private close(confirmed: boolean): void {
    this.renderRoot.querySelector("dialog")?.close();
    this.resolve?.(confirmed);
    this.resolve = undefined;
  }

  protected override render() {
    const options = this.options;
    if (!options) return html``;
    return html`<dialog
      aria-labelledby="title"
      aria-describedby="text"
      @cancel=${(event: Event) => {
        event.preventDefault();
        this.close(false);
      }}
      @click=${(event: MouseEvent) => {
        if (event.target === event.currentTarget) this.close(false);
      }}
    >
      <div class="content">
        <h2 id="title">${options.title}</h2>
        <p id="text">${options.text}</p>
        <div class="actions">
          <button class="btn cancel" @click=${() => this.close(false)}>${options.cancel}</button>
          <button
            class="btn filled ${options.danger ? "danger" : ""}"
            @click=${() => this.close(true)}
          >
            ${options.confirm}
          </button>
        </div>
      </div>
    </dialog>`;
  }

  static override styles = [
    tokens,
    shared,
    css`
      dialog {
        border: none;
        padding: 0;
        border-radius: var(--ha-dialog-border-radius, 24px);
        background: var(--mdc-theme-surface, var(--nas-surface));
        color: var(--primary-text-color);
        width: min(420px, calc(100vw - 32px));
        box-shadow: 0 12px 40px rgba(0, 0, 0, 0.3);
      }
      dialog::backdrop {
        background: rgba(0, 0, 0, 0.45);
      }
      .content {
        padding: 24px;
      }
      h2 {
        margin: 0 0 12px;
        font-size: 22px;
        font-weight: 400;
        line-height: 28px;
      }
      p {
        margin: 0;
        color: var(--secondary-text-color);
        font-size: 14px;
        line-height: 20px;
      }
      .actions {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
        margin-top: 24px;
      }
    `,
  ];
}

if (!customElements.get("asustor-confirm")) {
  customElements.define("asustor-confirm", AsustorConfirm);
}

/** Ask the user to confirm, with a dialog placed in `host`'s own DOM. */
export async function confirmAction(host: HTMLElement, options: ConfirmOptions): Promise<boolean> {
  const root = host.shadowRoot ?? host;
  let dialog = root.querySelector("asustor-confirm") as AsustorConfirm | null;
  if (!dialog) {
    dialog = document.createElement("asustor-confirm") as AsustorConfirm;
    root.appendChild(dialog);
  }
  return dialog.ask(options);
}
