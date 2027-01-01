/** What a user may do. An admin manages people and every course, so that role stands alone. */
export type Role = "student" | "instructor" | "admin";

/** The combinations that a user can have. */
export const ROLES = {
  student: { label: "Student", roles: ["student"] },
  instructor: { label: "Instructor", roles: ["instructor"] },
  both: { label: "Student and instructor", roles: ["student", "instructor"] },
  admin: { label: "Admin", roles: ["admin"] },
} satisfies Record<string, { label: string; roles: Role[] }>;
export type RoleChoice = keyof typeof ROLES;

export const isAdminRole = (roles: Role[]) => roles.includes("admin");
/** May make courses. */
export const canTeach = (roles: Role[]) => roles.includes("instructor") || isAdminRole(roles);
/** May join courses. */
export const canLearn = (roles: Role[]) => roles.includes("student");

export const roleChoiceOf = (roles: Role[]): RoleChoice =>
  isAdminRole(roles) ? "admin" : roles.includes("instructor") ? (roles.includes("student") ? "both" : "instructor") : "student";

/** What an organisation is for, which decides what it can use. */
export const ORGANISATION_TYPES = {
  general: { label: "General", description: "An office or team" },
  education: { label: "Educational", description: "A university or school. Its cohorts can have streams, each with a tutor" },
} as const;
export type OrganisationType = keyof typeof ORGANISATION_TYPES;

/** What someone is in one organisation. An owner can do all that an admin can, and make others owners. */
export type OrganisationRole = "owner" | "admin" | "instructor" | "student";
export const ORGANISATION_ROLES = {
  student: { label: "Student", roles: ["student"] },
  instructor: { label: "Instructor", roles: ["instructor"] },
  both: { label: "Student and instructor", roles: ["student", "instructor"] },
  admin: { label: "Admin", roles: ["admin"] },
  owner: { label: "Owner", roles: ["owner"] },
} satisfies Record<string, { label: string; roles: OrganisationRole[] }>;
export type OrganisationRoleChoice = keyof typeof ORGANISATION_ROLES;

export const organisationRoleOf = (roles: OrganisationRole[]): OrganisationRoleChoice =>
  roles.includes("owner") ? "owner" : roles.includes("admin") ? "admin" : roles.includes("instructor") ? (roles.includes("student") ? "both" : "instructor") : "student";
