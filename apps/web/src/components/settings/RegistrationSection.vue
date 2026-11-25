<script setup lang="ts">
/** Registration: who may sign up, whether an admin approves each
 *  account, and the mail relay used for verification codes. Super admin
 *  only. One draft, committed by the page's save bar. */
import { computed, onMounted, onUnmounted, ref } from "vue";
import { toast } from "vue-sonner";
import SettingsSection from "./SettingsSection.vue";
import Button from "@/components/ui/Button.vue";
import Input from "@/components/ui/Input.vue";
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
  mailWebhookUrl: string;
  mailFromAddress: string;
  mailPreset: string;
}

const allowRegistration = ref(true);
const requireApproval = ref(false);
const mailWebhookUrl = ref("");
const mailFromAddress = ref("");
const mailPreset = ref("generic");
/** Pristine copy the draft is diffed against. */
const saved = ref<RegistrationSettings>(snapshot());

function snapshot(): RegistrationSettings {
  return {
    allowRegistration: allowRegistration.value,
    requireApproval: requireApproval.value,
    mailWebhookUrl: mailWebhookUrl.value,
    mailFromAddress: mailFromAddress.value,
    mailPreset: mailPreset.value,
  };
}

function adopt(s: Partial<RegistrationSettings>): RegistrationSettings {
  return {
    allowRegistration: s.allowRegistration ?? true,
    requireApproval: s.requireApproval ?? false,
    mailWebhookUrl: s.mailWebhookUrl ?? "",
    mailFromAddress: s.mailFromAddress ?? "",
    mailPreset: s.mailPreset ?? "generic",
  };
}

function apply(next: RegistrationSettings): void {
  allowRegistration.value = next.allowRegistration;
  requireApproval.value = next.requireApproval;
  mailWebhookUrl.value = next.mailWebhookUrl;
  mailFromAddress.value = next.mailFromAddress;
  mailPreset.value = next.mailPreset;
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

async function sendTestEmail(): Promise<void> {
  if (!mailFromAddress.value.trim()) {
    toast.error("Set a from-address first (save if needed)");
    return;
  }
  try {
    await api("/api/admin/mail-test", {
      method: "POST",
      body: JSON.stringify({}),
    });
    toast.success("Test email sent");
  } catch (err) {
    toastApiError(err);
  }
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
      Email verification is active when a webhook URL and from-address are set;
      the approval workflow applies after verification (or immediately when
      email is disabled).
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

    <div class="mb-5">
      <h3 class="mb-2 text-sm font-semibold">Email Verification</h3>
      <div class="grid grid-cols-1 gap-3">
        <label class="text-xs text-muted-foreground">
          Mail Webhook URL
          <Input
            v-model="mailWebhookUrl"
            class="mt-1 h-8"
            placeholder="https://smtogo.example.com/api/mail"
            type="url"
          />
        </label>
        <label class="text-xs text-muted-foreground">
          From Address
          <Input
            v-model="mailFromAddress"
            class="mt-1 h-8"
            placeholder="noreply@example.com"
            type="email"
          />
        </label>
        <label class="text-xs text-muted-foreground">
          Preset (webhook format)
          <select
            v-model="mailPreset"
            class="mt-1 block h-8 w-full max-w-72 rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="generic">generic (from/to/subject/html)</option>
            <option value="smtogo">smtogo (from/to/subject/html)</option>
          </select>
        </label>
      </div>
      <div class="mt-3 flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          size="sm"
          :disabled="!mailWebhookUrl.trim() || !mailFromAddress.trim()"
          @click="sendTestEmail"
        >
          Send Test Email
        </Button>
        <span class="text-[11px] text-muted-foreground">
          {{
            mailWebhookUrl && mailFromAddress
              ? "Verification active"
              : "Verification disabled"
          }}
        </span>
      </div>
    </div>
  </SettingsSection>
</template>
