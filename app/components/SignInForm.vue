<script setup lang="ts">
/** Asks for an address and then the code that was sent there. Someone new registers the same way, while the beta has places. */
const props = withDefaults(defineProps<{
  title: string;
  /** On the button that sends the code. */
  label: string;
  heading?: "h1" | "h2";
  /** Runs once they are in, while the button still shows that something is happening. */
  onDone: () => Promise<unknown>;
}>(), { heading: "h1" });
const { load } = useUser();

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
  await props.onDone();
});
</script>

<template>
  <form v-if="step === 'email'" class="space-y-4" @submit.prevent="sendCode">
    <component :is="heading" class="text-xl font-semibold text-highlighted">{{ title }}</component>
    <UFormField label="Email" help="We'll email you a code. There is no password.">
      <UInput v-model="email" type="email" autocomplete="email" required :autofocus="heading === 'h1'" class="w-full" size="lg" />
    </UFormField>
    <p v-if="error" class="text-sm text-error" role="alert">{{ error }}</p>
    <UButton type="submit" :label="label" size="lg" block :loading="isBusy" />
  </form>
  <form v-else class="space-y-4" @submit.prevent="signIn">
    <component :is="heading" class="text-xl font-semibold text-highlighted">Enter your code</component>
    <p class="text-sm text-muted">We sent it to {{ email }}. It works for a few minutes.</p>
    <UPinInput v-model="code" :length="6" otp autofocus size="xl" aria-label="Code" :disabled="isBusy" @complete="signIn" />
    <p v-if="error" class="text-sm text-error" role="alert">{{ error }}</p>
    <UButton type="submit" label="Continue" size="lg" block :loading="isBusy" :disabled="code.join('').length !== 6" />
    <div class="flex justify-between">
      <UButton label="Send a new code" color="neutral" variant="link" class="px-0" :disabled="isBusy" @click="sendCode" />
      <UButton label="Use another address" color="neutral" variant="link" class="px-0" :disabled="isBusy" @click="step = 'email'; error = ''" />
    </div>
  </form>
</template>
