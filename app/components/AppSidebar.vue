<script setup lang="ts">
import type { DropdownMenuItem, NavigationMenuItem } from "@nuxt/ui";

/** The way around the app: pages, the user's courses, and their account. Below `lg` it opens from the footer. */
// @lat: [[layout#Layout#Sidebar]]
const MOST_COURSES = 10;
const route = useRoute();
const page = useCurrentPage();
const { user, can, signOut } = useUser();
const { organisations, invitations, canCreate } = useOrganisations();
const toast = useToast();
const mode = useColorMode();

const { credit, refresh: refreshCredit } = useCredit();
const { data: courses, refresh } = useCourses();
// The order follows what the user does, and a page is where they do it.
watch(() => route.path, () => { refresh(); refreshCredit(); });
const mine = computed(() => (courses.value ?? []).filter((course) => course.isOwn || course.isAssisted || course.isEnrolled)
  .sort((a, b) => +new Date(b.lastActiveAt) - +new Date(a.lastActiveAt)).slice(0, MOST_COURSES));

/** Only what people come for: learning, and their own scripts. What they need now and then is in the menu of their account. */
const items = computed<NavigationMenuItem[][]>(() => {
  const isMember = organisations.value.length > 0 || invitations.value.length > 0;
  const organisation = { label: "Organisations", icon: "i-lucide-building-2", to: "/organisations", badge: invitations.value.length || undefined };
  return [
    [
      {
        label: "Courses", icon: "i-lucide-graduation-cap", to: "/", exact: true, defaultOpen: true, value: "courses",
        children: mine.value.length ? mine.value.map((course) => ({ label: course.title, to: `/courses/${course.id}`, active: page.value.courseId === course.id })) : undefined,
      },
      { label: "Library", icon: "i-lucide-library", to: "/library" },
      { label: "Definitions", icon: "i-lucide-workflow", to: "/definitions", active: route.path.startsWith("/definitions") && !page.value.courseId },
      ...(isMember ? [organisation] : []),
    ],
    [
      ...(can.manage.value ? [{ label: "People", icon: "i-lucide-users", to: "/people" }] : []),
      ...(canCreate.value && !isMember ? [organisation] : []),
    ],
  ].filter((group) => group.length);
});

const isDark = computed(() => mode.value === "dark");
const account = computed<DropdownMenuItem[][]>(() => [
  [
    { label: "Workspaces", icon: "i-lucide-blocks", to: "/workspaces" },
    { label: "Runs and spend", icon: "i-lucide-activity", to: "/runs" },
    ...(credit.value?.isOn && credit.value.needsCredit ? [{ label: `Credit: ${formatCredit(credit.value.micros)}`, icon: "i-lucide-wallet", to: "/credit" }] : []),
  ],
  [
    { label: "Settings", icon: "i-lucide-settings", to: "/settings" },
    { label: isDark.value ? "Use the light theme" : "Use the dark theme", icon: isDark.value ? "i-lucide-sun" : "i-lucide-moon", onSelect: () => { mode.preference = isDark.value ? "light" : "dark"; } },
  ],
  ...(user.value?.email ? [[{ label: "Sign out", icon: "i-lucide-log-out", onSelect: () => { signOut().catch((e) => toast.add({ title: "Couldn't sign you out", description: errorText(e), color: "error" })); } }]] : []),
]);
</script>

<template>
  <UDashboardSidebar
    collapsible
    :default-size="16"
    :min-size="16"
    :max-size="16"
    :ui="{ root: 'sticky top-0 h-dvh min-h-0 self-start border-e-2 border-(--outline) bg-default', header: 'px-3', body: 'px-2', footer: 'border-t border-default px-2' }"
  >
    <template #header="{ collapsed }">
      <NuxtLink v-if="!collapsed" to="/" aria-label="Nodal, home"><AppLogo /></NuxtLink>
      <UDashboardSidebarCollapse color="neutral" variant="ghost" :class="collapsed ? 'mx-auto' : 'ml-auto'" />
    </template>
    <template #default="{ collapsed }">
      <UNavigationMenu :items="items" :collapsed="collapsed" orientation="vertical" color="neutral" tooltip popover aria-label="Main" />
    </template>
    <template #footer="{ collapsed }">
      <UDropdownMenu :items="account" :content="{ side: 'top', align: 'start' }" :ui="{ content: 'min-w-52' }">
        <UButton
          icon="i-lucide-circle-user-round"
          :label="collapsed ? undefined : (user?.email ?? 'Your account')"
          :trailing-icon="collapsed ? undefined : 'i-lucide-chevrons-up-down'"
          :square="collapsed"
          block
          color="neutral"
          variant="ghost"
          :aria-label="user?.email ? `Account of ${user.email}` : 'Your account'"
          :ui="{ base: collapsed ? '' : 'justify-start', label: 'truncate', trailingIcon: 'ms-auto text-dimmed' }"
        />
      </UDropdownMenu>
    </template>
  </UDashboardSidebar>
</template>
