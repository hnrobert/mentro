<script setup lang="ts">
/** Account security: change the password, change the email (a code
 *  mailed to the new address confirms it), and sign out every other
 *  device. Each block acts immediately — there is no draft to save. */
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";
import SettingsSection from "./SettingsSection.vue";
import SettingsCard from "./SettingsCard.vue";
import Button from "@/components/ui/Button.vue";
import Input from "@/components/ui/Input.vue";
import Label from "@/components/ui/Label.vue";
import { mailStatus } from "@/api/client";
import {
  changePassword,
  confirmEmailChange,
  requestEmailChange,
  signOutOtherDevices,
} from "@/api/account";
import { useAuthStore } from "@/stores/auth";
import { confirmDialog } from "@/lib/confirm";
import { sectionKey } from "@/lib/settingsSections";
import { toastApiError } from "@/lib/toastApiError";

const { t } = useI18n();
const auth = useAuthStore();
const email = computed(() => auth.user?.email ?? null);

// --- password --------------------------------------------------------------

const currentPassword = ref("");
const newPassword = ref("");
const confirmPassword = ref("");
const savingPassword = ref(false);
const passwordValid = computed(
  () =>
    currentPassword.value !== "" &&
    newPassword.value.length >= 8 &&
    newPassword.value === confirmPassword.value,
);

async function updatePassword(): Promise<void> {
  savingPassword.value = true;
  try {
    await changePassword(currentPassword.value, newPassword.value);
    toast.success(t("security.passwordUpdated"));
    currentPassword.value = "";
    newPassword.value = "";
    confirmPassword.value = "";
  } catch (err) {
    toastApiError(err);
  } finally {
    savingPassword.value = false;
  }
}

// --- email -----------------------------------------------------------------

const mailEnabled = ref(false);
const newEmail = ref("");
const code = ref("");
/** A code is out: the form switches from "address" to "code". */
const codeSent = ref(false);
const emailBusy = ref(false);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const addressValid = computed(() => EMAIL_RE.test(newEmail.value.trim()));

async function sendCode(): Promise<void> {
  emailBusy.value = true;
  try {
    await requestEmailChange(newEmail.value.trim());
    toast.success(t("security.codeSent", { email: newEmail.value.trim() }));
    codeSent.value = true;
  } catch (err) {
    toastApiError(err);
  } finally {
    emailBusy.value = false;
  }
}

async function confirmCode(): Promise<void> {
  emailBusy.value = true;
  try {
    const next = await confirmEmailChange(code.value.trim());
    auth.patchUser({ email: next, emailVerified: true });
    toast.success(t("security.emailUpdated"));
    resetEmailForm();
  } catch (err) {
    toastApiError(err);
  } finally {
    emailBusy.value = false;
  }
}

function resetEmailForm(): void {
  newEmail.value = "";
  code.value = "";
  codeSent.value = false;
}

// --- devices ---------------------------------------------------------------

const signingOutOthers = ref(false);

async function signOutOthers(): Promise<void> {
  const ok = await confirmDialog({
    title: t("security.signOutOthersTitle"),
    description: t("security.signOutOthersBody"),
    confirmText: t("actions.confirm"),
  });
  if (!ok) return;
  signingOutOthers.value = true;
  try {
    const count = await signOutOtherDevices();
    toast.success(
      count === 0
        ? t("security.onlyDevice")
        : t("security.signedOutOthers", count),
    );
  } catch (err) {
    toastApiError(err);
  } finally {
    signingOutOthers.value = false;
  }
}

// Email change needs the mail relay; say so instead of failing on send.
onMounted(async () => {
  try {
    mailEnabled.value = (await mailStatus()).mailEnabled;
  } catch {
    /* stays disabled */
  }
});
</script>

<template>
  <SettingsSection
    id="account-security"
    :title-key="sectionKey('account-security', 'title')"
    :description-key="sectionKey('account-security', 'description')"
  >
    <div class="space-y-4">
      <SettingsCard
        :title="t('security.password')"
        :description="t('security.passwordDesc')"
      >
        <form
          class="grid gap-4 sm:grid-cols-3"
          @submit.prevent="updatePassword"
        >
          <div class="flex flex-col gap-1.5">
            <Label for="sec-password-current">
              {{ t("security.currentPassword") }}
            </Label>
            <Input
              id="sec-password-current"
              v-model="currentPassword"
              type="password"
              autocomplete="current-password"
            />
          </div>
          <div class="flex flex-col gap-1.5">
            <Label for="sec-password-new">{{
              t("security.newPassword")
            }}</Label>
            <Input
              id="sec-password-new"
              v-model="newPassword"
              type="password"
              autocomplete="new-password"
            />
          </div>
          <div class="flex flex-col gap-1.5">
            <Label for="sec-password-confirm">
              {{ t("security.confirmPassword") }}
            </Label>
            <Input
              id="sec-password-confirm"
              v-model="confirmPassword"
              type="password"
              autocomplete="new-password"
            />
          </div>
          <p
            v-if="confirmPassword && newPassword !== confirmPassword"
            class="text-xs text-destructive sm:col-span-3"
          >
            {{ t("security.passwordMismatch") }}
          </p>
          <div class="sm:col-span-3">
            <Button
              type="submit"
              size="sm"
              :disabled="!passwordValid || savingPassword"
            >
              {{ t("security.updatePassword") }}
            </Button>
          </div>
        </form>
      </SettingsCard>

      <SettingsCard
        :title="t('security.email')"
        :description="t('security.emailDesc')"
      >
        <p class="mb-3 text-sm">
          {{ t("security.currentEmail") }}:
          <strong class="font-medium">{{
            email ?? t("security.noEmail")
          }}</strong>
          <span
            v-if="email"
            class="ml-1.5 rounded-full px-1.5 py-0.5 text-xs font-medium"
            :class="
              auth.user?.emailVerified
                ? 'bg-primary/10 text-foreground'
                : 'bg-muted text-muted-foreground'
            "
          >
            {{
              auth.user?.emailVerified
                ? t("security.verified")
                : t("security.unverified")
            }}
          </span>
        </p>

        <p v-if="!mailEnabled" class="text-sm text-muted-foreground">
          {{ t("security.mailOff") }}
        </p>
        <form
          v-else-if="!codeSent"
          class="flex flex-col gap-2 sm:flex-row sm:items-end"
          @submit.prevent="sendCode"
        >
          <div class="flex flex-1 flex-col gap-1.5">
            <Label for="sec-email-new">{{ t("security.newEmail") }}</Label>
            <Input
              id="sec-email-new"
              v-model="newEmail"
              type="email"
              autocomplete="email"
            />
          </div>
          <Button
            type="submit"
            variant="outline"
            size="sm"
            :disabled="!addressValid || emailBusy"
          >
            {{ t("security.sendCode") }}
          </Button>
        </form>
        <form
          v-else
          class="flex flex-col gap-2 sm:flex-row sm:items-end"
          @submit.prevent="confirmCode"
        >
          <div class="flex flex-1 flex-col gap-1.5">
            <Label for="sec-email-code">{{ t("security.code") }}</Label>
            <Input
              id="sec-email-code"
              v-model="code"
              inputmode="numeric"
              maxlength="6"
              class="font-mono tracking-[0.5em]"
            />
          </div>
          <Button
            type="submit"
            size="sm"
            :disabled="code.trim().length !== 6 || emailBusy"
          >
            {{ t("security.confirmEmail") }}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            type="button"
            @click="resetEmailForm"
          >
            {{ t("security.useOtherAddress") }}
          </Button>
        </form>
      </SettingsCard>

      <SettingsCard
        :title="t('security.devices')"
        :description="t('security.devicesDesc')"
      >
        <Button
          variant="outline"
          size="sm"
          :disabled="signingOutOthers"
          @click="signOutOthers"
        >
          {{ t("security.signOutOthers") }}
        </Button>
      </SettingsCard>
    </div>
  </SettingsSection>
</template>
