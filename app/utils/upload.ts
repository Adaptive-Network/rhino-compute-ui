import { PART_SIZE } from "#shared/upload";

/** Sends a plugin in parts. The server checks it at the end, and says what is wrong with one that it can't use. */
export async function uploadPlugin(workspaceId: string, file: File) {
  const { id } = await $fetch<{ id: string }>(`/api/workspaces/${workspaceId}/plugins`, { method: "POST", body: { fileName: file.name, size: file.size } });
  for (let index = 0; index * PART_SIZE < file.size; index++) {
    await $fetch(`/api/plugins/${id}/parts/${index}`, {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: file.slice(index * PART_SIZE, (index + 1) * PART_SIZE),
    });
  }
  await $fetch(`/api/plugins/${id}/finish`, { method: "POST" });
}
