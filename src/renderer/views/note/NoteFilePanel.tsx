import { FilePanelExtension } from '@blocknote/core/extensions'
import { useBlockNoteEditor, useExtension, type FilePanelProps } from '@blocknote/react'
import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { uploadFile } from './uploadFile'

/**
 * The popover an empty image or file block opens (UI_SPEC §5.1): a button that picks a file
 * from the PC. It replaces BlockNote's Upload and Embed tabs: Sprawl only shows files from the
 * vault, and the CSP blocks web images anyway.
 */
export function NoteFilePanel({ blockId }: FilePanelProps) {
  const editor = useBlockNoteEditor()
  const filePanel = useExtension(FilePanelExtension)
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const block = editor.getBlock(blockId)
  if (!block) return null
  const image = block.type === 'image'

  const choose = async (file: File): Promise<void> => {
    setBusy(true)
    try {
      const url = await uploadFile(file)
      if (!editor.getBlock(blockId)) return
      editor.updateBlock(blockId, { props: { name: file.name, url } } as never)
      filePanel.closeMenu()
    } catch {
      // uploadFile has said why.
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      data-testid="file-panel"
      className="flex w-[300px] flex-col gap-3 rounded-menu border border-border bg-popover p-3 text-popover-foreground shadow-(--shadow-popover)"
    >
      <p className="text-sm text-muted-foreground">
        {image
          ? 'Paste or drop an image into the note, or choose one.'
          : 'Drop a file into the note, or choose one.'}
      </p>
      <Button
        data-testid="file-panel-choose"
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        {image ? 'Choose an image…' : 'Choose a file…'}
      </Button>
      <input
        ref={input}
        data-testid="file-panel-input"
        type="file"
        hidden
        accept={image ? 'image/*' : undefined}
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void choose(file)
        }}
      />
    </div>
  )
}
