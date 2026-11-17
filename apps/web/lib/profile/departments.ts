/** Departments a user can pick on "Sửa hồ sơ". Edit this list to add or rename one. */
export const DEPARTMENTS = [
  { value: "Technical", label: "Technical" },
  { value: "Business", label: "Business" },
  { value: "Media", label: "Media" },
  { value: "Other", label: "Khác" },
] as const;

export type Department = (typeof DEPARTMENTS)[number]["value"];
