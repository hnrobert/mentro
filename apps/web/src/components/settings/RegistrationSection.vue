<script setup lang="ts">
/** Registration: who may sign up, and whether an admin approves each
 *  account. The mail that verification codes go out through is its own
 *  section. Super admin only. One draft, committed by the page's save
 *  bar. */
import { computed, onMounted, onUnmounted, ref } from "vue";
import { RouterLink } from "vue-router";
import { toast } from "vue-sonner";
import SettingsSection from "./SettingsSection.vue";
import { api } from "@/api/client";
import { sectionKey } from "@/lib/settingsSections";
import { toastApiError } from "@/lib/toastApiError";
import {
  registerSettingsDraft,
  unregisterSettingsDraft,
} from "@/composables/useSettingsDrafts";

interface RegistrationSettings {
  allowRegistration: boolean;
  requireApproval: boolean;
}

const allowRegistration = ref(true);
const requireApproval = ref(false);
/** Pristine copy the draft is diffed against. */
const saved = ref<RegistrationSettings>(snapshot());

function snapshot(): RegistrationSettings {
  return {
    allowRegistration: allowRegistration.value,
    requireApproval: requireApproval.value,
  };
}

function adopt(s: Partial<RegistrationSettings>): RegistrationSettings {
  return {
    allowRegistration: s.allowRegistration ?? true,
    requireApproval: s.requireApproval ?? false,
  };
}

function apply(next: RegistrationSettings): void {
  allowRegistration.value = next.allowRegistration;
  requireApproval.value = next.requireApproval;
}

const dirty = computed(
  () => JSON.stringify(snapshot()) !== JSON.stringify(saved.value),
);

async function load(): Promise<void> {
  try {
    const s = await api<Partial<RegistrationSettings>>("/api/admin/settings");
    apply(adopt(s));
    saved.value = snapshot();
  } catch (err) {
    toastApiError(err);
  }
}

async function save(): Promise<boolean> {
  try {
    const after = await api<Partial<RegistrationSettings>>(
      "/api/admin/settings",
      { method: "PATCH", body: JSON.stringify(snapshot()) },
    );
    apply(adopt(after));
    saved.value = snapshot();
    toast.success("Registration settings saved");
    return true;
  } catch (err) {
    toastApiError(err);
    return false;
  }
}

function discard(): void {
  apply(saved.value);
}

registerSettingsDraft("registration", { dirty, save, discard });
onUnmounted(() => unregisterSettingsDraft("registration"));
onMounted(() => void load());
</script>

<template>
  <SettingsSection
    id="registration"
    :title-key="sectionKey('registration', 'title')"
    :description-key="sectionKey('registration', 'description')"
  >
    <p class="mb-5 text-xs text-muted-foreground">
      Email verification runs when
      <RouterLink
        :to="{ hash: '#email' }"
        class="underline underline-offset-2 hover:text-foreground"
      >
        outgoing mail
      </RouterLink>
      is configured; the approval workflow applies after verification (or
      immediately when mail is off).
    </p>

    <div class="mb-5">
      <h3 class="mb-2 text-sm font-semibold">Registration Policy</h3>
      <label class="mb-2 flex items-center gap-2 text-sm">
        <input v-model="allowRegistration" type="checkbox" class="h-4 w-4" />
        Allow new user registration
      </label>
      <label
        class="flex items-center gap-2 pl-6 text-sm"
        :class="allowRegistration ? '' : 'pointer-events-none opacity-40'"
      >
        <input v-model="requireApproval" type="checkbox" class="h-4 w-4" />
        Require admin approval after registration
      </label>
    </div>
  </SettingsSection>
</template>
