import { LitElement, css, html, svg } from "lit";

/** A Material Design icon, drawn from its path so it needs nothing loaded. */
export class AsustorIcon extends LitElement {
  static override properties = { path: {} };

  declare path: string;

  static override styles = css`
    :host {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: var(--icon-size, 24px);
      height: var(--icon-size, 24px);
      flex: none;
      vertical-align: middle;
    }
    svg {
      width: 100%;
      height: 100%;
      fill: currentColor;
    }
  `;

  constructor() {
    super();
    this.path = "";
  }

  protected override render() {
    return html`<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      ${svg`<path d=${this.path}></path>`}
    </svg>`;
  }
}

if (!customElements.get("asustor-icon")) {
  customElements.define("asustor-icon", AsustorIcon);
}
