<script setup lang="ts">
/** User groups: sets of users that permissions can be granted to as one
 *  subject. Content admins and up; the member picker lists names only,
 *  which is all this role can read. */
import { onMounted, ref } from "vue";
import { toast } from "vue-sonner";
import SettingsSection from "./SettingsSection.vue";
import Button from "@/components/ui/Button.vue";
import Input from "@/components/ui/Input.vue";
import { api } from "@/api/client";
import { confirmDialog } from "@/lib/confirm";
import { sectionKey } from "@/lib/settingsSections";
import { toastApiError } from "@/lib/toastApiError";

interface UserGroupRow {
  id: string;
  name: string;
  memberIds: string[];
  /** "Members" list expanded — view state, not part of the draft. */
  _open?: boolean;
}

interface UserDirectoryRow {
  id: string;
  username: string;
  role: string;
}

const userGroups = ref<UserGroupRow[]>([]);
const newGroupName = ref("");
const users = ref<UserDirectoryRow[]>([]);

async function loadUserGroups(): Promise<void> {
  try {
    const res = await api<{ groups: UserGroupRow[] }>("/api/admin/user-groups");
    // Keep the open/closed state of lists across reloads.
    const wasOpen = new Map(userGroups.value.map((g) => [g.id, g._open]));
    userGroups.value = res.groups.map((g) => ({
      ...g,
      _open: wasOpen.get(g.id) ?? false,
    }));
  } catch (err) {
    toastApiError(err);
  }
}

async function loadUserDirectory(): Promise<void> {
  try {
    const res = await api<{ users: UserDirectoryRow[] }>(
      "/api/admin/users/directory",
    );
    users.value = res.users;
  } catch (err) {
    toastApiError(err);
  }
}

async function createUserGroup(): Promise<void> {
  const name = newGroupName.value.trim();
  if (!name) return;
  try {
    await api("/api/admin/user-groups", {
      method: "POST",
      body: JSON.stringify({ name }),
    });
    newGroupName.value = "";
    await loadUserGroups();
  } catch (err) {
    toastApiError(err);
  }
}

async function renameUserGroup(g: UserGroupRow): Promise<void> {
  try {
    await api(`/api/admin/user-groups/${g.id}`, {
      method: "PATCH",
      body: JSON.stringify({ name: g.name.trim() }),
    });
    await loadUserGroups();
  } catch (err) {
    toastApiError(err);
  }
}

async function deleteUserGroup(g: UserGroupRow): Promise<void> {
  const ok = await confirmDialog({
    title: `Delete user group "${g.name}"?`,
    description: "Permissions granted to it stop applying.",
    confirmText: "Delete",
    destructive: true,
  });
  if (!ok) return;
  try {
    await api(`/api/admin/user-groups/${g.id}`, { method: "DELETE" });
    await loadUserGroups();
  } catch (err) {
    toastApiError(err);
  }
}

async function toggleMember(g: UserGroupRow, userId: string): Promise<void> {
  const next = g.memberIds.includes(userId)
    ? g.memberIds.filter((id) => id !== userId)
    : [...g.memberIds, userId];
  g.memberIds = next;
  try {
    await api(`/api/admin/user-groups/${g.id}`, {
      method: "PATCH",
      body: JSON.stringify({ memberIds: next }),
    });
  } catch (err) {
    // The change did not stick: put the checkbox back.
    g.memberIds = g.memberIds.includes(userId)
      ? g.memberIds.filter((id) => id !== userId)
      : [...g.memberIds, userId];
    toastApiError(err);
  }
}

onMounted(() => {
  void loadUserGroups();
  void loadUserDirectory();
});
</script>

<template>
  <SettingsSection
    id="user-groups"
    :title-key="sectionKey('user-groups', 'title')"
    :description-key="sectionKey('user-groups', 'description')"
  >
    <div class="space-y-3">
      <div class="flex items-center gap-2">
        <Input
          v-model="newGroupName"
          placeholder="New group name"
          class="h-8 w-44"
          aria-label="New group name"
          @keydown.enter="createUserGroup"
        />
        <Button
          size="sm"
          :disabled="!newGroupName.trim()"
          @click="createUserGroup"
        >
          Create
        </Button>
      </div>
      <p v-if="userGroups.length === 0" class="text-sm text-muted-foreground">
        No user groups yet — create one, then grant it permissions on
        folders/files from the Library.
      </p>
      <div v-for="g in userGroups" :key="g.id" class="rounded-lg border p-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex min-w-0 items-center gap-2">
            <input
              v-model="g.name"
              class="h-8 min-w-0 rounded border border-input bg-background px-2 text-sm"
              :aria-label="`Name of group ${g.name}`"
              @change="renameUserGroup(g)"
            />
            <span class="shrink-0 text-xs text-muted-foreground">
              {{ g.memberIds.length }} member{{
                g.memberIds.length === 1 ? "" : "s"
              }}
            </span>
          </div>
          <div class="flex items-center gap-1">
            <Button size="sm" variant="ghost" @click="g._open = !g._open">
              {{ g._open ? "Hide members" : "Members" }}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              class="text-destructive"
              @click="deleteUserGroup(g)"
            >
              Delete
            </Button>
          </div>
        </div>
        <div v-if="g._open" class="mt-2 border-t pt-2">
          <p v-if="users.length === 0" class="text-xs text-muted-foreground">
            No users to add.
          </p>
          <label
            v-for="u in users"
            :key="u.id"
            class="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-accent/40"
          >
            <input
              type="checkbox"
              class="h-4 w-4"
              :checked="g.memberIds.includes(u.id)"
              @change="toggleMember(g, u.id)"
            />
            {{ u.username }}
            <span class="text-xs text-muted-foreground">{{ u.role }}</span>
          </label>
        </div>
      </div>
    </div>
  </SettingsSection>
</template>
