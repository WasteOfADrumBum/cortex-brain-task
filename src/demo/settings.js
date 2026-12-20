// Sample Settings tab for /demo: every required setting set privately, the optional ones not set. No real names
// of anyone's values, only states.
import { SETTINGS } from "../settings-lib.js";
/** @typedef {import("../types").SettingsResponse} SettingsResponse */

/** @returns {SettingsResponse} */
export function settings() {
  return { flags: Object.fromEntries(SETTINGS.map((s) => [s.name, /** @type {import("../types").SettingFlag} */ (s.required ? "set" : "unset")])) };
}
