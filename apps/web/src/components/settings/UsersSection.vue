<script setup lang="ts">
/** Users: every account with its role and state. Super admin only. The
 *  table is one draft — role and enabled changes are collected locally
 *  and committed together by the page's save bar; role changes apply to
 *  the affected user without a re-login. */
import { computed, onMounted, onUnmounted, ref } from "vue";
import { toast } from "vue-sonner";
import SettingsSection from "./SettingsSection.vue";
import Button from "@/components/ui/Button.vue";
import { api } from "@/api/client";
import { confirmDialog } from "@/lib/confirm";
import { useAuthStore } from "@/stores/auth";
import { sectionKey } from "@/lib/settingsSections";
import { toastApiError } from "@/lib/toastApiError";
import {
  registerSettingsDraft,
  unregisterSettingsDraft,
} from "@/composables/useSettingsDrafts";

interface UserRow {
  id: string;
  username: string;
  role: string;
  enabled: boolean;
  createdAt: string;
  email?: string | null;
  emailVerified?: boolean;
  approvalStatus?: string | null;
}

const auth = useAuthStore();
const users = ref<UserRow[]>([]);
/** Pristine copy the draft is diffed against. */
const usersSaved = ref<UserRow[]>([]);

const dirty = computed(() =>
  users.value.some((u, i) => {
    const snap = usersSaved.value[i];
    return snap && (snap.role !== u.role || snap.enabled !== u.enabled);
  }),
);

async function loadUsers(): Promise<void> {
  try {
    const res = await api<{ users: UserRow[] }>("/api/admin/users");
    users.value = res.users;
    usersSaved.value = JSON.parse(JSON.stringify(res.users));
  } catch (err) {
    users.value = [];
    toastApiError(err);
  }
}

async function save(): Promise<boolean> {
  try {
    for (let i = 0; i < users.value.length; i++) {
      const u = users.value[i]!;
      const snap = usersSaved.value[i];
      if (!snap || (snap.role === u.role && snap.enabled === u.enabled)) {
        continue;
      }
      await api(`/api/admin/users/${u.id}`, {
        method: "PATCH",
        body: JSON.stringify({ role: u.role, enabled: u.enabled }),
      });
    }
    usersSaved.value = JSON.parse(JSON.stringify(users.value));
    toast.success("Account settings saved");
    return true;
  } catch (err) {
    toastApiError(err);
    return false;
  }
}

function discard(): void {
  users.value = JSON.parse(JSON.stringify(usersSaved.value));
}

async function resetPassword(u: UserRow): Promise<void> {
  const pw = prompt(`Set a new password for "${u.username}" (min 8 chars):`);
  if (!pw) return;
  try {
    await api(`/api/admin/users/${u.id}/reset-password`, {
      method: "POST",
      body: JSON.stringify({ newPassword: pw }),
    });
    toast.success(`Password updated for ${u.username}`);
  } catch (err) {
    toastApiError(err);
  }
}

async function approveUserRow(u: UserRow, approve: boolean): Promise<void> {
  try {
    await api(`/api/admin/users/${u.id}/approve`, {
      method: "POST",
      body: JSON.stringify({ approve }),
    });
    u.approvalStatus = approve ? "approved" : "rejected";
    toast.success(
      approve ? `${u.username} approved` : `${u.username} rejected`,
    );
  } catch (err) {
    toastApiError(err);
  }
}

async function removeUser(u: UserRow): Promise<void> {
  if (u.id === auth.user?.id) {
    toast.error("Cannot delete yourself");
    return;
  }
  const ok = await confirmDialog({
    title: `Delete user "${u.username}"?`,
    confirmText: "Delete",
    destructive: true,
  });
  if (!ok) return;
  try {
    await api(`/api/admin/users/${u.id}`, { method: "DELETE" });
    await loadUsers();
  } catch (err) {
    toastApiError(err);
  }
}

registerSettingsDraft("users", { dirty, save, discard });
onUnmounted(() => unregisterSettingsDraft("users"));
onMounted(() => void loadUsers());
</script>

<template>
  <SettingsSection
    id="users"
    :title-key="sectionKey('users', 'title')"
    :description-key="sectionKey('users', 'description')"
  >
    <div class="space-y-2">
      <p v-if="users.length === 0" class="text-sm text-muted-foreground">
        No users yet.
      </p>
      <div
        v-for="u in users"
        :key="u.id"
        class="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-lg border p-3 text-sm"
      >
        <div class="min-w-0">
          <p class="font-medium">{{ u.username }}</p>
          <p class="truncate text-xs text-muted-foreground">
            {{ u.role }} · {{ u.enabled ? "enabled" : "disabled" }}
            <span v-if="u.email" class="ml-1">· {{ u.email }}</span>
            <span
              v-if="u.approvalStatus === 'pending'"
              class="ml-1 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-600"
              >pending</span
            >
            <span
              v-else-if="u.approvalStatus === 'rejected'"
              class="ml-1 rounded-full bg-destructive/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-destructive"
              >rejected</span
            >
            <span
              v-if="u.email && !u.emailVerified"
              class="ml-1 rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground"
              >unverified</span
            >
          </p>
        </div>
        <div class="flex shrink-0 items-center gap-4">
          <label
            class="flex items-center gap-1.5 text-xs text-muted-foreground"
          >
            Role
            <select
              class="h-7 rounded border border-input bg-background px-1.5 text-xs"
              :value="u.role"
              :disabled="u.id === auth.user?.id"
              :aria-label="`Role of ${u.username}`"
              @change="u.role = ($event.target as HTMLSelectElement).value"
            >
              <option value="user">user</option>
              <option value="admin">admin</option>
              <option value="super_admin">super_admin</option>
            </select>
          </label>
          <label
            class="flex items-center gap-1.5 text-xs text-muted-foreground"
          >
            Enabled
            <input
              type="checkbox"
              class="h-4 w-4"
              :disabled="u.role === 'super_admin'"
              :checked="u.enabled"
              @change="u.enabled = ($event.target as HTMLInputElement).checked"
            />
          </label>
        </div>
        <div class="flex shrink-0 gap-1">
          <Button
            v-if="u.approvalStatus === 'pending'"
            variant="ghost"
            size="sm"
            class="text-emerald-600 hover:text-emerald-700"
            @click="approveUserRow(u, true)"
          >
            Approve
          </Button>
          <Button
            v-if="u.approvalStatus === 'pending'"
            variant="ghost"
            size="sm"
            class="text-destructive"
            @click="approveUserRow(u, false)"
          >
            Reject
          </Button>
          <Button variant="ghost" size="sm" @click="resetPassword(u)">
            Reset Password
          </Button>
          <Button
            variant="ghost"
            size="sm"
            class="text-destructive"
            @click="removeUser(u)"
          >
            Delete
          </Button>
        </div>
      </div>
    </div>
  </SettingsSection>
</template>
