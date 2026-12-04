"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useMe } from "@/lib/api/use-me";
import { canAccessMeet } from "@/lib/auth/roles";
import { useLocale } from "@/lib/i18n";
import { getMemberNav } from "@/lib/i18n/common";
import { EMPTY_HOME_CONTENT, loadHomeContent, type HomeContent } from "@/lib/landing/home-content";
import { sectionLinks, type SectionLink } from "@/lib/landing/nav";

const HomeContentContext = createContext<HomeContent>(EMPTY_HOME_CONTENT);

/**
 * Loads the optional homepage sections (stats, partners) once and shares them with
 * the sections themselves and with every nav that links to them. Until the data
 * arrives, or when the API fails, both lists are empty and nothing is shown.
 */
export function HomeContentProvider({ children }: { children: ReactNode }) {
  const [content, setContent] = useState<HomeContent>(EMPTY_HOME_CONTENT);

  useEffect(() => {
    let cancelled = false;
    void loadHomeContent().then((loaded) => {
      if (!cancelled) setContent(loaded);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return <HomeContentContext.Provider value={content}>{children}</HomeContentContext.Provider>;
}

export function useHomeContent(): HomeContent {
  return useContext(HomeContentContext);
}

/** Member-home anchors are available only while their optional content is visible. */
export function useMemberHomeNav() {
  const { stats, partners } = useHomeContent();
  const { locale } = useLocale();
  const { me } = useMe();
  return getMemberNav(locale, {
    stats: stats.length > 0,
    partners: partners.length > 0,
    meet: canAccessMeet(me),
  });
}

/** In-page links, including "Tác động" / "Đối tác" only while those sections are shown. */
export function useSectionLinks(): SectionLink[] {
  const { stats, partners } = useHomeContent();
  const { locale } = useLocale();
  return sectionLinks({ stats: stats.length > 0, partners: partners.length > 0 }, locale);
}
