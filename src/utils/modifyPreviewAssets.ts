/** `public/modifiye/` klasöründeki görsel önizlemeleri — `manifest.json` yüklenmezse kullanılır. */
export type ModifyPreviewItem = { url: string; label: string }

const MODIFY_BASE = '/modifiye'

const FALLBACK_FILES: Array<{ file: string; label: string }> = [
  { file: 'modifiye1.jpeg', label: 'Varyasyon 1' },
  { file: 'modifiye2.jpeg', label: 'Varyasyon 2' },
  { file: 'modifiye3.jpeg', label: 'Varyasyon 3' },
]

function resolveEntries(files: ReadonlyArray<{ file: string; label?: string }>): ModifyPreviewItem[] {
  return files.map(({ file, label }, i) => ({
    url: `${MODIFY_BASE}/${encodeURIComponent(file)}`,
    label: label ?? `Varyasyon ${i + 1}`,
  }))
}

export function getDefaultModifyPreviewItems(): ModifyPreviewItem[] {
  return resolveEntries(FALLBACK_FILES)
}

type ManifestPayload = {
  images?: ReadonlyArray<{ file?: string; label?: string }>
}

export async function fetchModifyPreviewItems(): Promise<ModifyPreviewItem[]> {
  try {
    const r = await fetch(`${MODIFY_BASE}/manifest.json`, { cache: 'no-store' })
    if (!r.ok) return getDefaultModifyPreviewItems()
    const j = (await r.json()) as ManifestPayload
    const images = j.images ?? []
    const trimmed = images
      .filter((item): item is { file: string; label?: string } => typeof item?.file === 'string' && item.file.trim().length > 0)
      .map((item) => ({ file: item.file.trim(), ...(item.label != null ? { label: item.label } : {}) }))
    if (!trimmed.length) return getDefaultModifyPreviewItems()
    return resolveEntries(trimmed)
  } catch {
    return getDefaultModifyPreviewItems()
  }
}
