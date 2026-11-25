import { defineStore } from "pinia";
import { ref } from "vue";
import { api, clearAuth, loadAuth, type Me } from "@/api/client";

export type { Me };

export const useAuthStore = defineStore("auth", () => {
  const user = ref<Me | null>(null);
  const ready = ref(false);

  async function restore(): Promise<void> {
    if (!loadAuth()) {
      ready.value = true;
      return;
    }
    try {
      const res = await api<{ user: Me | null }>("/api/auth/me");
      user.value = res.user;
    } catch {
      user.value = null;
    }
    ready.value = true;
  }

  function setUser(me: Me | null): void {
    user.value = me;
    if (!me) clearAuth();
  }

  /** Merge fields into the signed-in user after a settings change. */
  function patchUser(changes: Partial<Me>): void {
    if (user.value) user.value = { ...user.value, ...changes };
  }

  return { user, ready, restore, setUser, patchUser };
});
