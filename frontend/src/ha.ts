/**
 * The parts of Home Assistant's frontend the panel and card use: the `hass`
 * object every panel and card is given, and the events the frontend acts on.
 */

export interface HassEntity {
  entity_id: string;
  state: string;
  attributes: Record<string, any>;
  last_changed: string;
  last_updated: string;
}

export interface EntityRegistryDisplayEntry {
  entity_id: string;
  name?: string | null;
  device_id?: string;
  hidden?: boolean;
  entity_category?: "config" | "diagnostic";
  translation_key?: string;
  platform?: string;
  display_precision?: number;
}

export interface DeviceRegistryEntry {
  id: string;
  name: string | null;
  name_by_user: string | null;
  manufacturer: string | null;
  model: string | null;
  sw_version: string | null;
  serial_number?: string | null;
  via_device_id: string | null;
  identifiers: [string, string][];
  config_entries: string[];
}

export interface FrontendLocaleData {
  language: string;
  number_format?: string;
  time_format?: string;
  time_zone?: string;
}

export type Unsubscribe = () => Promise<void> | void;

export interface Connection {
  subscribeMessage<T>(
    callback: (message: T) => void,
    message: Record<string, unknown>,
  ): Promise<Unsubscribe>;
}

export interface ValuePart {
  type: string;
  value: string;
}

export interface HomeAssistant {
  states: Record<string, HassEntity>;
  entities: Record<string, EntityRegistryDisplayEntry>;
  devices: Record<string, DeviceRegistryEntry>;
  language: string;
  locale: FrontendLocaleData;
  themes?: { darkMode?: boolean };
  user?: { id: string; name: string; is_admin: boolean };
  config: { time_zone: string };
  connection: Connection;
  callService(
    domain: string,
    service: string,
    data?: Record<string, unknown>,
    target?: { entity_id?: string | string[] },
  ): Promise<unknown>;
  callWS<T>(message: Record<string, unknown>): Promise<T>;
  formatEntityState?(stateObj: HassEntity, state?: string): string;
  formatEntityStateToParts?(stateObj: HassEntity, state?: string): ValuePart[];
}

/** The fields Home Assistant gives a custom panel. */
export interface PanelInfo {
  url_path: string;
  title: string | null;
  config: Record<string, unknown>;
}

export interface Route {
  prefix: string;
  path: string;
}

export function fireEvent(
  node: EventTarget,
  type: string,
  detail?: unknown,
): void {
  node.dispatchEvent(
    new CustomEvent(type, { detail, bubbles: true, composed: true }),
  );
}

/** Go to another page of Home Assistant, as its own links do. */
export function navigate(path: string, replace = false): void {
  if (replace) {
    history.replaceState(null, "", path);
  } else {
    history.pushState(null, "", path);
  }
  fireEvent(window, "location-changed", { replace });
}

/** Open Home Assistant's dialog of an entity. */
export function showMoreInfo(node: HTMLElement, entityId: string): void {
  fireEvent(node, "hass-more-info", { entityId });
}

/** Show a short message at the bottom of the screen. */
export function showToast(node: HTMLElement, message: string): void {
  fireEvent(node, "hass-notification", { message });
}

/** Open or close Home Assistant's sidebar (the menu button on phones). */
export function toggleMenu(node: HTMLElement): void {
  fireEvent(node, "hass-toggle-menu");
}

/** Whether the state of any of these entities changed between two `hass`. */
export function statesChanged(
  previous: HomeAssistant | undefined,
  next: HomeAssistant,
  entityIds: Iterable<string>,
): boolean {
  if (!previous) return true;
  if (
    previous.locale !== next.locale ||
    previous.language !== next.language ||
    previous.themes !== next.themes ||
    previous.entities !== next.entities ||
    previous.devices !== next.devices
  ) {
    return true;
  }
  for (const id of entityIds) {
    if (previous.states[id] !== next.states[id]) return true;
  }
  return false;
}
