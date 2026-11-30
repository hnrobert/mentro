<script setup lang="ts">
import { toast } from "vue-sonner";
import { onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import AuthHeader from "@/components/AuthHeader.vue";
import SiteFooter from "@/components/SiteFooter.vue";
import Button from "@/components/ui/Button.vue";
import Card from "@/components/ui/Card.vue";
import Input from "@/components/ui/Input.vue";
import Label from "@/components/ui/Label.vue";
import {
  ApiError,
  login,
  mailStatus,
  register,
  verifyEmail,
} from "@/api/client";
import { useAuthStore } from "@/stores/auth";

const router = useRouter();
const auth = useAuthStore();

const mode = ref<"login" | "register" | "verify" | "pending">("login");
const username = ref("");
const password = ref("");
const confirmPassword = ref("");
const email = ref("");
const verificationCode = ref("");
const error = ref("");
const busy = ref(false);
const mailEnabled = ref(false);
const requireApproval = ref(false);
// Closed until the server says otherwise: an instance with registration
// off must not show the entry, not even for a moment.
const registrationOpen = ref(false);

onMounted(async () => {
  try {
    const s = await mailStatus();
    mailEnabled.value = s.mailEnabled;
    requireApproval.value = s.requireApproval;
    registrationOpen.value = s.registrationOpen;
  } catch {
    /* status is best-effort */
  }
});

function passwordsMatch(): boolean {
  return password.value === confirmPassword.value;
}

async function submit() {
  error.value = "";
  if (mode.value === "register" && !passwordsMatch()) {
    toast.error("Passwords do not match");
    return;
  }
  busy.value = true;
  try {
    if (mode.value === "login") {
      const res = await login(username.value, password.value);
      auth.setUser(res.user);
      router.push({ name: "search" });
    } else if (mode.value === "register") {
      const res = await register(
        username.value,
        password.value,
        mailEnabled.value ? email.value : undefined,
      );
      if (res.status === "verify") {
        mode.value = "verify";
        toast.success(`Verification code sent to ${email.value}`);
      } else if (res.status === "pending") {
        mode.value = "pending";
        toast.info("Registration submitted — awaiting admin approval");
      } else {
        auth.setUser(res.user);
        router.push({ name: "search" });
      }
    } else if (mode.value === "verify") {
      const res = await verifyEmail(username.value, verificationCode.value);
      if (res.status === "pending") {
        mode.value = "pending";
        toast.info("Email verified — awaiting admin approval");
      } else {
        auth.setUser(res.user);
        router.push({ name: "search" });
      }
    }
  } catch (err) {
    const msg = err instanceof ApiError ? err.message : String(err);
    error.value = msg;
    toast.error(msg);
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <div class="relative flex min-h-screen flex-col">
    <!-- Soft glow behind the card -->
    <div
      aria-hidden="true"
      class="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      <div
        class="absolute -top-40 left-1/2 size-168 -translate-x-1/2 rounded-full bg-primary/10 blur-3xl"
      ></div>
    </div>

    <AuthHeader />
    <main class="flex flex-1 items-center justify-center p-4">
      <Card class="w-full max-w-sm p-6">
        <h1 class="mb-1 text-xl font-semibold tracking-tight">Mentro</h1>
        <p class="mb-5 text-sm text-muted-foreground">
          Self-hosted knowledge base
        </p>

        <!-- Sign In / Register tabs: only while registration is open (and
             not during verify/pending). With registration closed the page
             is the sign-in form and nothing else. -->
        <div
          v-if="registrationOpen && (mode === 'login' || mode === 'register')"
          class="mb-4 flex rounded-md border p-0.5 text-sm"
        >
          <button
            class="flex-1 rounded px-3 py-1.5 transition-colors"
            :class="
              mode === 'login' ? 'bg-primary text-primary-foreground' : ''
            "
            @click="mode = 'login'"
          >
            Sign In
          </button>
          <button
            class="flex-1 rounded px-3 py-1.5 transition-colors"
            :class="
              mode === 'register' ? 'bg-primary text-primary-foreground' : ''
            "
            @click="mode = 'register'"
          >
            Register
          </button>
        </div>

        <!-- Login form -->
        <form
          v-if="mode === 'login'"
          class="flex flex-col gap-3"
          @submit.prevent="submit"
        >
          <div class="flex flex-col gap-1.5">
            <Label for="username">Username</Label>
            <Input id="username" v-model="username" autocomplete="username" />
          </div>
          <div class="flex flex-col gap-1.5">
            <Label for="password">Password</Label>
            <Input
              id="password"
              v-model="password"
              type="password"
              autocomplete="current-password"
            />
          </div>
          <Button type="submit" :disabled="busy || !username || !password">
            Sign In
          </Button>
        </form>

        <!-- Register form: username + email + password × 2 -->
        <form
          v-else-if="mode === 'register'"
          class="flex flex-col gap-3"
          @submit.prevent="submit"
        >
          <div class="flex flex-col gap-1.5">
            <Label for="reg-username">Username</Label>
            <Input
              id="reg-username"
              v-model="username"
              autocomplete="username"
            />
          </div>
          <div v-if="mailEnabled" class="flex flex-col gap-1.5">
            <Label for="email">Email</Label>
            <Input
              id="email"
              v-model="email"
              type="email"
              autocomplete="email"
              placeholder="you@example.com"
            />
            <p class="text-[11px] text-muted-foreground">
              A 6-digit verification code will be sent to this address.
            </p>
          </div>
          <div class="flex flex-col gap-1.5">
            <Label for="reg-password">Password</Label>
            <Input
              id="reg-password"
              v-model="password"
              type="password"
              autocomplete="new-password"
            />
          </div>
          <div class="flex flex-col gap-1.5">
            <Label for="confirm-password">Confirm Password</Label>
            <Input
              id="confirm-password"
              v-model="confirmPassword"
              type="password"
              autocomplete="new-password"
            />
            <p
              v-if="confirmPassword && !passwordsMatch()"
              class="text-[11px] text-destructive"
            >
              Passwords do not match
            </p>
          </div>
          <Button
            type="submit"
            :disabled="
              busy ||
              !username ||
              !password ||
              !passwordsMatch() ||
              (mailEnabled && !email)
            "
          >
            Register
          </Button>
        </form>

        <!-- Email verification: enter the 6-digit code -->
        <form
          v-else-if="mode === 'verify'"
          class="flex flex-col gap-3"
          @submit.prevent="submit"
        >
          <p class="text-sm text-muted-foreground">
            We sent a 6-digit code to
            <strong class="text-foreground">{{ email }}</strong
            >. Enter it below to complete registration.
          </p>
          <div class="flex flex-col gap-1.5">
            <Label for="code">Verification Code</Label>
            <Input
              id="code"
              v-model="verificationCode"
              inputmode="numeric"
              maxlength="6"
              placeholder="000000"
              class="text-center text-xl tracking-[0.5em]"
            />
          </div>
          <Button
            type="submit"
            :disabled="busy || verificationCode.length !== 6"
          >
            Verify
          </Button>
          <button
            class="text-xs text-muted-foreground hover:underline"
            type="button"
            @click="mode = 'register'"
          >
            ← Back to registration
          </button>
        </form>

        <!-- Pending approval -->
        <div
          v-else-if="mode === 'pending'"
          class="flex flex-col gap-3 text-center"
        >
          <div
            class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted"
          >
            <svg
              class="h-6 w-6 text-muted-foreground"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              viewBox="0 0 24 24"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M12 8v4l3 3m6-3a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"
              />
            </svg>
          </div>
          <p class="text-sm font-medium">Registration submitted</p>
          <p class="text-xs text-muted-foreground">
            Your account is awaiting admin approval. You will be able to sign in
            once an administrator approves your registration.
          </p>
          <Button
            variant="outline"
            size="sm"
            @click="
              mode = 'login';
              username = '';
              password = '';
            "
          >
            Back to Sign In
          </Button>
        </div>

        <p
          v-if="registrationOpen && (mode === 'login' || mode === 'register')"
          class="mt-4 text-xs text-muted-foreground"
        >
          The first registered user becomes the super admin; registration is
          controlled by the admin in Settings.
        </p>
      </Card>
    </main>
    <SiteFooter />
  </div>
</template>
