"use client";

import { useSyncExternalStore } from "react";
import { apiWarmth, type ApiWarmth } from "./client";

/** Shown in existing loading states while the hosted API is waking from sleep. */
export const API_WAKING_MESSAGE = "Máy chủ đang khởi động, có thể mất tới một phút…";

/** True while a request has waited at least 5 s for the API to start. */
export function useApiWaking(warmth: ApiWarmth = apiWarmth): boolean {
  return useSyncExternalStore(warmth.subscribe, warmth.waking, () => false);
}
