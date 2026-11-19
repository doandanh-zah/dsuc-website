import type { RouteHandler } from "./types.ts";

/** The owning module's worker replaces this placeholder without editing the router. */
export const handleBadges: RouteHandler = async () => false;
