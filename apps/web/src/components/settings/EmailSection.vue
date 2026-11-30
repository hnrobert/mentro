<script setup lang="ts">
/** Email: how Mentro sends mail — straight to an SMTP server, or as a
 *  POST to a webhook relay — and the sender it goes out as. One draft,
 *  committed by the page's save bar. "Send test" goes through what is
 *  saved, as a real mail would. Super admin only. */
import { computed, onMounted, onUnmounted, ref } from "vue";
import { toast } from "vue-sonner";
import SettingsSection from "./SettingsSection.vue";
import SettingsCard from "./SettingsCard.vue";
import Button from "@/components/ui/Button.vue";
import Input from "@/components/ui/Input.vue";
import Label from "@/components/ui/Label.vue";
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

const PROVIDERS: ReadonlyArray<{ value: Provider; label: string }> = [
  { value: "smtp", label: "SMTP" },
  { value: "post", label: "POST webhook" },
];

/** The keys of the JSON a relay expects. */
const PRESETS = [
  { value: "generic", label: "generic (from / to / subject / html / text)" },
  { value: "smtogo", label: "smtogo (from / to / subject / html)" },
];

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

const auth = useAuthStore();

function form(s: Record<string, unknown>): MailForm {
  return {
    mailProvider: s.mailProvider === "smtp" ? "smtp" : "post",
    mailWebhookUrl: String(s.mailWebhookUrl ?? ""),
    mailPreset: String(s.mailPreset ?? "generic"),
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

/** Whether mail can go out with these settings — the server's own rule. */
function configured(s: MailForm): boolean {
  if (!s.mailFromAddress.trim()) return false;
  if (s.mailProvider === "smtp") {
    return (
      !!s.mailSmtpServer.trim() && (!s.mailSmtpAuth || !!s.mailSmtpPassword)
    );
  }
  return !!s.mailWebhookUrl.trim();
}

const dirty = computed(
  () =>
    loaded.value &&
    (JSON.stringify(mail.value) !== JSON.stringify(saved.value) ||
      smtpPassword.value !== "" ||
      postToken.value !== ""),
);

/** With what is saved, as a real mail would be sent. */
const canTest = computed(() => loaded.value && configured(saved.value));

const statusLine = computed(() => {
  if (!loaded.value) return "";
  const s = saved.value;
  const live = configured(s)
    ? `Outgoing mail is on (${s.mailProvider === "smtp" ? "SMTP" : "webhook"}): verification codes are sent through it.`
    : "Outgoing mail is off: email verification is skipped.";
  return dirty.value ? `${live} Unsaved changes are not in effect yet.` : live;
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
    toast.success("Mail settings saved");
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
    toast.success(`Test email sent to ${to}`);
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
    <div v-if="!loaded" class="text-sm text-muted-foreground">Loading…</div>
    <SettingsCard
      v-else
      title="Outgoing mail"
      description="Site-wide. Choose SMTP (direct) or a POST webhook (a relay)."
    >
      <div class="space-y-4">
        <!-- Provider -->
        <div
          role="group"
          aria-label="Mail provider"
          class="flex gap-1 rounded-md border p-1"
        >
          <button
            v-for="p in PROVIDERS"
            :key="p.value"
            type="button"
            class="flex-1 rounded px-3 py-1.5 text-sm font-medium transition-colors"
            :class="
              mail.mailProvider === p.value
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-accent'
            "
            :aria-pressed="mail.mailProvider === p.value"
            @click="mail.mailProvider = p.value"
          >
            {{ p.label }}
          </button>
        </div>

        <!-- SMTP -->
        <template v-if="mail.mailProvider === 'smtp'">
          <div class="grid gap-4 sm:grid-cols-2">
            <div class="flex flex-col gap-2">
              <Label for="mail-smtp-server">SMTP server</Label>
              <Input
                id="mail-smtp-server"
                v-model="mail.mailSmtpServer"
                placeholder="smtp.example.com"
                autocomplete="off"
              />
            </div>
            <div class="flex flex-col gap-2">
              <Label for="mail-smtp-port">Port</Label>
              <!-- Not type="number": that would hand this form a number
                   where it holds a string. The server puts the port in
                   range. -->
              <Input
                id="mail-smtp-port"
                v-model="mail.mailSmtpPort"
                inputmode="numeric"
                autocomplete="off"
                placeholder="587"
              />
            </div>
          </div>
          <div class="flex flex-wrap gap-x-6 gap-y-2">
            <label class="flex items-center gap-2 text-sm">
              <input
                v-model="mail.mailSmtpSsl"
                type="checkbox"
                class="size-4 rounded border"
              />
              SSL (implicit TLS)
            </label>
            <label class="flex items-center gap-2 text-sm">
              <input
                v-model="mail.mailSmtpTls"
                type="checkbox"
                class="size-4 rounded border"
              />
              STARTTLS
            </label>
            <label class="flex items-center gap-2 text-sm">
              <input
                v-model="mail.mailSmtpAuth"
                type="checkbox"
                class="size-4 rounded border"
              />
              Authenticate
            </label>
          </div>
          <div class="grid gap-4 sm:grid-cols-2">
            <div class="flex flex-col gap-2">
              <Label for="mail-sender-domain">Sender domain (Message-ID)</Label>
              <Input
                id="mail-sender-domain"
                v-model="mail.mailSenderDomain"
                placeholder="example.com"
                autocomplete="off"
              />
            </div>
            <div class="flex flex-col gap-2">
              <Label for="mail-smtp-password">SMTP password</Label>
              <Input
                id="mail-smtp-password"
                v-model="smtpPassword"
                type="password"
                :placeholder="saved.mailSmtpPassword ? '(unchanged)' : ''"
                autocomplete="new-password"
                :disabled="!mail.mailSmtpAuth"
              />
            </div>
          </div>
        </template>

        <!-- POST webhook -->
        <template v-else>
          <div class="flex flex-col gap-2">
            <Label for="mail-webhook-url">Webhook URL</Label>
            <Input
              id="mail-webhook-url"
              v-model="mail.mailWebhookUrl"
              placeholder="https://..."
              type="url"
            />
          </div>
          <div class="flex flex-col gap-2">
            <Label for="mail-post-token">Bearer token (optional)</Label>
            <Input
              id="mail-post-token"
              v-model="postToken"
              type="password"
              :placeholder="saved.mailPostToken ? '(unchanged)' : ''"
              autocomplete="new-password"
            />
          </div>
          <div class="flex flex-col gap-2">
            <Label for="mail-preset">Payload format</Label>
            <select
              id="mail-preset"
              v-model="mail.mailPreset"
              class="h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-sm"
            >
              <option v-for="p in PRESETS" :key="p.value" :value="p.value">
                {{ p.label }}
              </option>
            </select>
          </div>
        </template>

        <!-- Sender: the address every mail needs, and the name shown
             before it. -->
        <div class="grid gap-4 sm:grid-cols-2">
          <div class="flex flex-col gap-2">
            <Label for="mail-from">Sender email</Label>
            <Input
              id="mail-from"
              v-model="mail.mailFromAddress"
              placeholder="you@example.com"
              type="email"
              autocomplete="off"
            />
          </div>
          <div class="flex flex-col gap-2">
            <Label for="mail-display">Display From (optional)</Label>
            <Input
              id="mail-display"
              v-model="mail.mailFromDisplay"
              placeholder="Mentro"
              autocomplete="off"
            />
          </div>
        </div>

        <p class="text-xs text-muted-foreground">{{ statusLine }}</p>

        <!-- Test -->
        <div class="flex flex-wrap items-center gap-2">
          <Input
            v-model="testRecipient"
            type="email"
            class="h-9 w-56"
            placeholder="test recipient"
            :disabled="testing"
          />
          <Button
            variant="outline"
            size="sm"
            :disabled="testing || !canTest || dirty || !testRecipient.trim()"
            @click="sendTest"
          >
            {{ testing ? "Sending…" : "Send test" }}
          </Button>
        </div>
      </div>
    </SettingsCard>
  </SettingsSection>
</template>
