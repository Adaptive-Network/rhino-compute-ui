<script setup lang="ts">
definePageMeta({ layout: false });
useHead({ title: "Sign in" });
const { load } = useUser();
const route = useRoute();

const step = ref<"email" | "code">("email");
const email = ref("");
const code = ref<string[]>([]);
const error = ref("");
const isBusy = ref(false);

async function attempt(action: () => Promise<unknown>) {
  if (isBusy.value) return;
  isBusy.value = true;
  error.value = "";
  try {
    await action();
  } catch (e) {
    error.value = errorText(e);
    code.value = [];
  } finally {
    isBusy.value = false;
  }
}
const sendCode = () => attempt(async () => {
  await $fetch("/api/auth/code", { method: "POST", body: { email: email.value } });
  code.value = [];
  step.value = "code";
});
const signIn = () => attempt(async () => {
  await $fetch("/api/auth/sign-in", { method: "POST", body: { email: email.value, code: code.value.join("") } });
  await load();
  // Only paths of this app: "//example.com" would be another site.
  const next = String(route.query.next ?? "/");
  await navigateTo(/^\/(?![/\\])/.test(next) ? next : "/");
});
</script>

<template>
  <div class="relative grid min-h-dvh place-items-center px-4">
    <div class="canvas-grid pointer-events-none absolute inset-x-0 top-0 h-88" aria-hidden="true" />
    <main class="node-card relative w-full max-w-sm space-y-6 p-6">
      <AppLogo />
      <form v-if="step === 'email'" class="space-y-4" @submit.prevent="sendCode">
        <h1 class="text-xl font-semibold text-highlighted">Sign in</h1>
        <UFormField label="Email" help="We'll email you a code. There is no password.">
          <UInput v-model="email" type="email" autocomplete="email" required autofocus class="w-full" size="lg" />
        </UFormField>
        <p v-if="error" class="text-sm text-error" role="alert">{{ error }}</p>
        <UButton type="submit" label="Email me a code" size="lg" block :loading="isBusy" />
      </form>
      <form v-else class="space-y-4" @submit.prevent="signIn">
        <h1 class="text-xl font-semibold text-highlighted">Enter your code</h1>
        <p class="text-sm text-muted">We sent it to {{ email }}. It works for a few minutes.</p>
        <UPinInput v-model="code" :length="6" otp autofocus size="xl" aria-label="Code" :disabled="isBusy" @complete="signIn" />
        <p v-if="error" class="text-sm text-error" role="alert">{{ error }}</p>
        <UButton type="submit" label="Sign in" size="lg" block :loading="isBusy" :disabled="code.join('').length !== 6" />
        <div class="flex justify-between">
          <UButton label="Send a new code" color="neutral" variant="link" class="px-0" :disabled="isBusy" @click="sendCode" />
          <UButton label="Use another address" color="neutral" variant="link" class="px-0" :disabled="isBusy" @click="step = 'email'; error = ''" />
        </div>
      </form>
    </main>
  </div>
</template>
