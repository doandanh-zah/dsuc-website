/** Legacy mock seeds for admin fixtures. Public options come from GET /departments. */
export const DEPARTMENTS = [
  { value: "Technical", label: "Technical" },
  { value: "Business", label: "Business" },
  { value: "Media", label: "Media" },
  { value: "Other", label: "Khác" },
] as const;

export type Department = string;
