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
