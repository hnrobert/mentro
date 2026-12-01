<script setup lang="ts">
/** Email: how Mentro sends mail — straight to an SMTP server, or as a
 *  POST to a webhook relay — and the sender it goes out as. One draft,
 *  committed by the page's save bar. "Send test" goes through what is
 *  saved, as a real mail would. Super admin only. */
import { computed, onMounted, onUnmounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { toast } from "vue-sonner";
import SettingsSection from "./SettingsSection.vue";
import Button from "@/components/ui/Button.vue";
import Input from "@/components/ui/Input.vue";
import Segmented from "@/components/ui/Segmented.vue";
import { api } from "@/api/client";
import { sectionKey } from "@/lib/settingsSections";
import { toastApiError } from "@/lib/toastApiError";
import {
  registerSettingsDraft,
  unregisterSettingsDraft,
} from "@/composables/useSettingsDrafts";
import { useAuthStore } from "@/stores/auth";

type Provider = "smtp" | "post";

interface MailForm {
  mailProvider: Provider;
  /** Webhook relay. `mailPostToken` is a secret: the server hands out a
   *  marker when one is stored, and takes the marker back as "unchanged". */
  mailWebhookUrl: string;
  mailPreset: string;
  mailPostToken: string;
  /** SMTP server. `mailSmtpPassword` is a secret, marked like the token;
   *  the port is kept as typed until it is saved. */
  mailSmtpServer: string;
  mailSmtpPort: string;
  mailSmtpSsl: boolean;
  mailSmtpTls: boolean;
  mailSmtpAuth: boolean;
  mailSmtpPassword: string;
  /** Sender. */
  mailFromAddress: string;
  mailFromDisplay: string;
  mailSenderDomain: string;
}

/** The JSON formats a webhook may speak, by the sending library's names.
 *  `from` says whether the payload carries the sender — otherwise the
 *  relay picks its own, and there is no sender to configure. The first
 *  is what a webhook uses until another is chosen. */
const PRESETS = [
  { value: "custom_example", from: false },
  { value: "smtogo", from: true },
  { value: "generic", from: true },
] as const;

/** This section's keys — and nothing else: the settings record also
 *  holds what other sections save. */
const MAIL_KEYS = [
  "mailProvider",
  "mailWebhookUrl",
  "mailPreset",
  "mailPostToken",
  "mailSmtpServer",
  "mailSmtpPort",
  "mailSmtpSsl",
  "mailSmtpTls",
  "mailSmtpAuth",
  "mailSmtpPassword",
  "mailFromAddress",
  "mailFromDisplay",
  "mailSenderDomain",
] as const satisfies readonly (keyof MailForm)[];

const { t } = useI18n();
const auth = useAuthStore();

/** A stored format the page does not list counts as the first one, which
 *  is also what the server sends with. */
function presetOf(stored: unknown): string {
  return PRESETS.find((p) => p.value === stored)?.value ?? PRESETS[0].value;
}

function carriesSender(preset: string): boolean {
  return PRESETS.find((p) => p.value === preset)?.from ?? false;
}

function form(s: Record<string, unknown>): MailForm {
  return {
    mailProvider: s.mailProvider === "smtp" ? "smtp" : "post",
    mailWebhookUrl: String(s.mailWebhookUrl ?? ""),
    mailPreset: presetOf(s.mailPreset),
    mailPostToken: String(s.mailPostToken ?? ""),
    mailSmtpServer: String(s.mailSmtpServer ?? ""),
    mailSmtpPort: String(s.mailSmtpPort ?? 587),
    mailSmtpSsl: s.mailSmtpSsl === true,
    mailSmtpTls: s.mailSmtpTls === true,
    mailSmtpAuth: s.mailSmtpAuth === true,
    mailSmtpPassword: String(s.mailSmtpPassword ?? ""),
    mailFromAddress: String(s.mailFromAddress ?? ""),
    mailFromDisplay: String(s.mailFromDisplay ?? ""),
    mailSenderDomain: String(s.mailSenderDomain ?? ""),
  };
}

// Both forms are always present, so the template never has to prove it;
// they hold nothing until `loaded`.
const mail = ref<MailForm>(form({}));
/** Pristine copy the draft is diffed against. */
const saved = ref<MailForm>(form({}));
const loaded = ref(false);
/** Secrets typed in this visit. Empty leaves the stored one as it is. */
const smtpPassword = ref("");
const postToken = ref("");
const testRecipient = ref(auth.user?.email ?? "");
const testing = ref(false);

// Computed, not constants: the labels have to follow a language switch
// made while this section is on screen.
const providerOptions = computed(() => [
  { value: "smtp", label: t("mail.smtp") },
  { value: "post", label: t("mail.webhook") },
]);
const provider = computed<string>({
  get: () => mail.value.mailProvider,
  set: (value) => {
    mail.value.mailProvider = value === "smtp" ? "smtp" : "post";
  },
});

/** The sender is part of the configuration only where it is sent. */
const needsSender = computed(
  () =>
    mail.value.mailProvider === "smtp" || carriesSender(mail.value.mailPreset),
);

/** Whether mail can go out with these settings — the server's own rule. */
function configured(s: MailForm): boolean {
  if (s.mailProvider === "smtp") {
    return (
      !!s.mailFromAddress.trim() &&
      !!s.mailSmtpServer.trim() &&
      (!s.mailSmtpAuth || !!s.mailSmtpPassword)
    );
  }
  return (
    !!s.mailWebhookUrl.trim() &&
    (!carriesSender(s.mailPreset) || !!s.mailFromAddress.trim())
  );
}

const dirty = computed(
  () =>
    loaded.value &&
    (JSON.stringify(mail.value) !== JSON.stringify(saved.value) ||
      smtpPassword.value !== "" ||
      postToken.value !== ""),
);

/** With what is saved, as a real mail would be sent — which also says
 *  whether mail is on. */
const on = computed(() => loaded.value && configured(saved.value));
const stateText = computed(() => {
  if (!loaded.value) return "";
  if (!on.value) return t("mail.state.offHint");
  return t(
    saved.value.mailProvider === "smtp"
      ? "mail.state.onSmtp"
      : "mail.state.onWebhook",
  );
});

async function load(): Promise<void> {
  try {
    const s = await api<Record<string, unknown>>("/api/admin/settings");
    mail.value = form(s);
    saved.value = form(s);
    loaded.value = true;
  } catch (err) {
    toastApiError(err);
  }
}

function adopt(s: Record<string, unknown>): void {
  mail.value = form(s);
  saved.value = form(s);
  loaded.value = true;
  smtpPassword.value = "";
  postToken.value = "";
}

async function save(): Promise<boolean> {
  if (!loaded.value) return false;
  const draft = mail.value;
  const pristine = saved.value;
  try {
    const body: Record<string, string | boolean> = Object.fromEntries(
      MAIL_KEYS.map((key) => [key, draft[key]]),
    );
    // A secret left empty keeps the stored one: the marker goes back.
    body.mailSmtpPassword = smtpPassword.value || pristine.mailSmtpPassword;
    body.mailPostToken = postToken.value || pristine.mailPostToken;
    adopt(
      await api<Record<string, unknown>>("/api/admin/settings", {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    );
    toast.success(t("mail.saved"));
    return true;
  } catch (err) {
    toastApiError(err);
    return false;
  }
}

function discard(): void {
  if (!loaded.value) return;
  mail.value = form({ ...saved.value });
  smtpPassword.value = "";
  postToken.value = "";
}

async function sendTest(): Promise<void> {
  const to = testRecipient.value.trim();
  if (!to) return;
  testing.value = true;
  try {
    await api("/api/admin/mail-test", {
      method: "POST",
      body: JSON.stringify({ to }),
    });
    toast.success(t("mail.testSent", { to }));
  } catch (err) {
    toastApiError(err);
  } finally {
    testing.value = false;
  }
}

registerSettingsDraft("email", { dirty, save, discard });
onUnmounted(() => unregisterSettingsDraft("email"));
onMounted(() => void load());
</script>

<template>
  <SettingsSection
    id="email"
    :title-key="sectionKey('email', 'title')"
    :description-key="sectionKey('email', 'description')"
  >
    <div v-if="!loaded" class="text-sm text-muted-foreground">
      {{ t("detail.loading") }}
    </div>
    <template v-else>
      <!-- What is in effect, as saved: a plain box while mail is on, a
           dashed one while there is nothing to send through yet -->
      <div
        class="mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded border px-3 py-2 text-xs"
        :class="on ? 'border-primary/30' : 'border-dashed'"
        aria-live="polite"
      >
        <span
          class="rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
          :class="
            on ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'
          "
        >
          {{ t(on ? "mail.state.on" : "mail.state.off") }}
        </span>
        <span class="text-muted-foreground">
          {{ stateText }}
          <template v-if="dirty">{{ t("mail.state.unsaved") }}</template>
        </span>
      </div>

      <!-- Delivery -->
      <div class="mb-5">
        <h3 class="mb-2 text-sm font-semibold">{{ t("mail.delivery") }}</h3>
        <Segmented
          v-model="provider"
          :options="providerOptions"
          :aria-label="t('mail.sendThrough')"
          class="mb-3"
        />

        <!-- SMTP -->
        <div v-if="mail.mailProvider === 'smtp'">
          <div class="grid gap-3 sm:grid-cols-2">
            <label class="text-xs text-muted-foreground">
              {{ t("mail.smtpServer") }}
              <Input
                id="mail-smtp-server"
                v-model="mail.mailSmtpServer"
                class="mt-1 h-8"
                placeholder="smtp.example.com"
                autocomplete="off"
              />
            </label>
            <label class="text-xs text-muted-foreground">
              {{ t("mail.port") }}
              <!-- Not type="number": that would hand this form a number
                   where it holds a string. The server puts the port in
                   range. -->
              <Input
                id="mail-smtp-port"
                v-model="mail.mailSmtpPort"
                class="mt-1 h-8"
                inputmode="numeric"
                placeholder="587"
                autocomplete="off"
              />
            </label>
          </div>
          <div
            class="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground"
          >
            <label class="flex items-center gap-1.5">
              <input
                v-model="mail.mailSmtpSsl"
                type="checkbox"
                class="h-3.5 w-3.5"
              />
              {{ t("mail.ssl") }}
            </label>
            <label class="flex items-center gap-1.5">
              <input
                v-model="mail.mailSmtpTls"
                type="checkbox"
                class="h-3.5 w-3.5"
              />
              {{ t("mail.starttls") }}
            </label>
            <label class="flex items-center gap-1.5">
              <input
                v-model="mail.mailSmtpAuth"
                type="checkbox"
                class="h-3.5 w-3.5"
              />
              {{ t("mail.authenticate") }}
            </label>
          </div>
          <div class="mt-3 grid gap-3 sm:grid-cols-2">
            <label class="text-xs text-muted-foreground">
              {{ t("mail.senderDomain") }}
              <Input
                id="mail-sender-domain"
                v-model="mail.mailSenderDomain"
                class="mt-1 h-8"
                placeholder="example.com"
                autocomplete="off"
              />
            </label>
            <label class="text-xs text-muted-foreground">
              {{ t("mail.smtpPassword") }}
              <Input
                id="mail-smtp-password"
                v-model="smtpPassword"
                type="password"
                class="mt-1 h-8"
                :placeholder="saved.mailSmtpPassword ? t('mail.unchanged') : ''"
                autocomplete="new-password"
                :disabled="!mail.mailSmtpAuth"
              />
            </label>
          </div>
        </div>

        <!-- Webhook -->
        <div v-else class="grid gap-3 sm:grid-cols-2">
          <label class="text-xs text-muted-foreground sm:col-span-2">
            {{ t("mail.webhookUrl") }}
            <Input
              id="mail-webhook-url"
              v-model="mail.mailWebhookUrl"
              class="mt-1 h-8"
              placeholder="https://…"
              type="url"
            />
          </label>
          <label class="text-xs text-muted-foreground">
            {{ t("mail.token") }}
            <Input
              id="mail-post-token"
              v-model="postToken"
              type="password"
              class="mt-1 h-8"
              :placeholder="saved.mailPostToken ? t('mail.unchanged') : ''"
              autocomplete="new-password"
            />
          </label>
          <label class="text-xs text-muted-foreground">
            {{ t("mail.preset") }}
            <select
              id="mail-preset"
              v-model="mail.mailPreset"
              class="mt-1 h-8 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
            >
              <option v-for="p in PRESETS" :key="p.value" :value="p.value">
                {{ t(`mail.presets.${p.value}`) }}
              </option>
            </select>
          </label>
        </div>
      </div>

      <!-- Sender: the address a mail goes out as, and the name shown
           before it. A webhook format that leaves the sender to the relay
           has no use for either, so they are not asked for. -->
      <div v-if="needsSender" class="mb-5">
        <h3 class="mb-2 text-sm font-semibold">{{ t("mail.sender") }}</h3>
        <div class="grid gap-3 sm:grid-cols-2">
          <label class="text-xs text-muted-foreground">
            {{ t("mail.fromAddress") }}
            <Input
              id="mail-from"
              v-model="mail.mailFromAddress"
              class="mt-1 h-8"
              placeholder="you@example.com"
              type="email"
              autocomplete="off"
            />
          </label>
          <label class="text-xs text-muted-foreground">
            {{ t("mail.fromDisplay") }}
            <Input
              id="mail-display"
              v-model="mail.mailFromDisplay"
              class="mt-1 h-8"
              :placeholder="t('brand.title')"
              autocomplete="off"
            />
          </label>
        </div>
      </div>

      <!-- Test -->
      <div>
        <h3 class="mb-2 text-sm font-semibold">{{ t("mail.test") }}</h3>
        <p class="mb-2 text-xs text-muted-foreground">
          {{ t("mail.testDesc") }}
        </p>
        <form
          class="flex flex-wrap items-center gap-2"
          @submit.prevent="sendTest"
        >
          <Input
            v-model="testRecipient"
            type="email"
            class="h-8 w-64"
            :placeholder="t('mail.testRecipient')"
            :aria-label="t('mail.testRecipient')"
            :disabled="testing"
          />
          <Button
            type="submit"
            variant="outline"
            size="sm"
            :disabled="testing || !on || dirty || !testRecipient.trim()"
          >
            {{ testing ? t("mail.sending") : t("mail.sendTest") }}
          </Button>
        </form>
      </div>
    </template>
  </SettingsSection>
</template>
