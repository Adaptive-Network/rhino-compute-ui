import { ORGANISATION_TYPES } from "#shared/roles";

/** The user's organisations and open invitations. Everywhere the same list, which `refresh` updates. */
export function useOrganisations() {
  const { data, error, refresh } = useFetch("/api/organisations", { key: "organisations" });
  const organisations = computed(() => data.value?.organisations ?? []);
  const invitations = computed(() => data.value?.invitations ?? []);
  /** Where they may add workspaces and courses. */
  const places = computed(() => organisations.value.filter((organisation) => organisation.canAddContent));
  /** What an organisation can be, as far as that is switched on. */
  const types = computed(() => (data.value?.kinds ?? []).map((value) => ({ value, ...ORGANISATION_TYPES[value] })));
  const canCreate = computed(() => !!data.value?.canCreate);
  return { organisations, invitations, places, types, canCreate, error, refresh };
}
