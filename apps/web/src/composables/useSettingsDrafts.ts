/** Drafts on the settings page. Sections that edit something (users,
 *  registration, translation, models) register their draft here, and the
 *  page shows ONE save bar for all of them: it is dirty when any draft
 *  is, saves each dirty one, and guards leaving with unsaved changes. */

import {
  computed,
  shallowReactive,
  unref,
  type ComputedRef,
  type Ref,
} from "vue";

export interface SettingsDraft {
  dirty: Ref<boolean> | ComputedRef<boolean>;
  /** Commit the draft. Resolve false to suppress the "saved" flash. */
  save: () => Promise<boolean>;
  /** Put the draft back to its last saved state. */
  discard: () => void;
}

const drafts = shallowReactive(new Map<string, SettingsDraft>());

export function registerSettingsDraft(id: string, draft: SettingsDraft): void {
  drafts.set(id, draft);
}

export function unregisterSettingsDraft(id: string): void {
  drafts.delete(id);
}

/** Ids of the drafts with unsaved changes, in registration order. */
export const dirtySettingsDrafts = computed(() =>
  [...drafts].filter(([, draft]) => unref(draft.dirty)).map(([id]) => id),
);

/** Save every dirty draft; false when any of them failed. */
export async function saveSettingsDrafts(): Promise<boolean> {
  let allSaved = true;
  for (const id of dirtySettingsDrafts.value) {
    const saved = await drafts.get(id)?.save();
    if (saved === false) allSaved = false;
  }
  return allSaved;
}

export function discardSettingsDrafts(): void {
  for (const id of dirtySettingsDrafts.value) drafts.get(id)?.discard();
}
