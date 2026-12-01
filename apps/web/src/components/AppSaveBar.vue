<script setup lang="ts">
/** The app's save bar: the guarded save / discard bar, pinned to the
 *  content area. It starts where the sidebar ends — at any width, and it
 *  follows the sidebar being dragged or collapsed — and never covers the
 *  navigation drawer. Pages put it at the end of their draft instead of
 *  the library's own component, so that holds wherever a bar appears.
 *  Everything else the library takes (button classes, the guards, the
 *  #save and #discard slots) passes straight through. */
import { GuardedSave } from "vue-guarded-save";

type LibraryProps = InstanceType<typeof GuardedSave>["$props"];

defineOptions({ inheritAttrs: false });

defineProps<{
  dirty: boolean;
  /** The page's save — may be async; return false when the page has
   *  reported an error itself. */
  onSave: LibraryProps["onSave"];
  /** The page's discard: puts the draft back, synchronously. */
  onDiscard: () => void;
  /** The page's own wording for the bar and its leave dialog. */
  labels?: LibraryProps["labels"];
  /** Extra classes on the bar's inner row. */
  barClass?: string;
  /** Bind Cmd/Ctrl+S to save while dirty. */
  saveShortcut?: boolean;
}>();
</script>

<template>
  <!-- Left: the sidebar's width, which the shell publishes as
       --app-sidebar. Below lg the sidebar is a drawer: the bar steps
       under the drawer's backdrop instead of over the open drawer. -->
  <GuardedSave
    v-bind="$attrs"
    :dirty="dirty"
    :on-save="onSave"
    :on-discard="onDiscard"
    :labels="labels"
    :bar-class="barClass"
    :save-shortcut="saveShortcut"
    inset-class="max-lg:z-30 lg:left-(--app-sidebar)"
  />
</template>
