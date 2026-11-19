// API types follow contracts/openapi.yaml.
export type { Role, SocialLinks, Me, MePatch, AuthSession } from "./learner-types";

// Homepage content managed by the board in Admin · "Nội dung trang chủ".
// GET /public/stats and GET /public/partners follow the API contract.

export type SiteStat = {
  id: string;
  /** Shown as typed in Admin, e.g. "120+". */
  value: string;
  label_vi: string;
  label_en: string;
  sort_order: number;
  visible: boolean;
};

export type Partner = {
  id: string;
  name: string;
  logo_url: string;
  url: string;
  sort_order: number;
  visible: boolean;
};
