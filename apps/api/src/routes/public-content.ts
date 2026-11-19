import type { RouteHandler } from "./types.ts";

/** The owning module's worker replaces this placeholder without editing the router. */
export const handlePublicContent: RouteHandler = async () => false;
