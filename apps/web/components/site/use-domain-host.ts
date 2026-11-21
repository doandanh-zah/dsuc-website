"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const browserHost = () => window.location.hostname;
const serverHost = () => "";

/** Host-dependent links change after hydration, keeping server and initial browser markup equal. */
export function useDomainHost(): string {
  return useSyncExternalStore(subscribe, browserHost, serverHost);
}


const browserPort = () => window.location.port;
export function useDomainPort(): string {
  return useSyncExternalStore(subscribe, browserPort, serverHost);
}
