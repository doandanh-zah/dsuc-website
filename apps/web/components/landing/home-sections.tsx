"use client";

import { useHomeContent } from "@/components/landing/home-content";
import { PartnersSection } from "@/components/landing/partners-section";
import { StatsSection } from "@/components/landing/stats-section";

export function HomeStats({ id }: { id: string }) {
  return <StatsSection id={id} stats={useHomeContent().stats} />;
}

export function HomePartners({ id }: { id: string }) {
  return <PartnersSection id={id} partners={useHomeContent().partners} />;
}
