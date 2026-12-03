import type { NotificationPreference } from "../../database/database.types";
export const NOTIFICATION_PREFERENCES = ["sound", "vibration", "sound_and_vibration", "disabled"] as const satisfies readonly NotificationPreference[];
