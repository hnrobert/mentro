/** The settings page is one long page; this is its table of contents.
 *  Order is display order, `minRole` decides who gets a section, and the
 *  i18n keys `settings.sections.<id>.{title,description,keywords}` hold
 *  its text. Kept free of Vue reactivity so the matching is testable. */

import type { Component } from "vue";
import {
  Bot,
  HardDrive,
  Languages,
  Settings2,
  ShieldCheck,
  UserPlus,
  Users,
  UsersRound,
} from "lucide-vue-next";

export type SettingsSectionId =
  | "preferences"
  | "account-security"
  | "sources"
  | "user-groups"
  | "users"
  | "registration"
  | "translation"
  | "models";

export type SettingsGroup = "account" | "admin";

/** Lowest server role that may open a section. */
type Role = "user" | "admin" | "super_admin";

export interface SettingsSectionDef {
  id: SettingsSectionId;
  group: SettingsGroup;
  minRole: Role;
  icon: Component;
}

const ROLE_RANK: Record<Role, number> = {
  user: 0,
  admin: 1,
  super_admin: 2,
};

export const SETTINGS_SECTIONS: readonly SettingsSectionDef[] = [
  { id: "preferences", group: "account", minRole: "user", icon: Settings2 },
  {
    id: "account-security",
    group: "account",
    minRole: "user",
    icon: ShieldCheck,
  },
  { id: "sources", group: "admin", minRole: "admin", icon: HardDrive },
  { id: "user-groups", group: "admin", minRole: "admin", icon: UsersRound },
  { id: "users", group: "admin", minRole: "super_admin", icon: Users },
  {
    id: "registration",
    group: "admin",
    minRole: "super_admin",
    icon: UserPlus,
  },
  {
    id: "translation",
    group: "admin",
    minRole: "super_admin",
    icon: Languages,
  },
  { id: "models", group: "admin", minRole: "super_admin", icon: Bot },
];

/** The sections `role` may open. A role that is unknown or still
 *  loading gets the account ones only — never an administration one. */
export function sectionsForRole(
  role: string | undefined,
): SettingsSectionDef[] {
  const rank =
    role === "admin" || role === "super_admin"
      ? ROLE_RANK[role]
      : ROLE_RANK.user;
  return SETTINGS_SECTIONS.filter((s) => ROLE_RANK[s.minRole] <= rank);
}

/** i18n key of one of a section's texts. */
export function sectionKey(
  id: SettingsSectionId,
  field: "title" | "description" | "keywords",
): string {
  return `settings.sections.${id}.${field}`;
}

/** Does a section match a search? Every whitespace-separated term has
 *  to occur in the title, description or keywords (either language is
 *  listed, so a Chinese query finds an English section too). An empty
 *  query matches everything. */
export function sectionMatches(
  section: SettingsSectionDef,
  query: string,
  text: (key: string) => string,
): boolean {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return true;
  const haystack = (["title", "description", "keywords"] as const)
    .map((field) => text(sectionKey(section.id, field)))
    .join("\n")
    .toLowerCase();
  return terms.every((term) => haystack.includes(term));
}
