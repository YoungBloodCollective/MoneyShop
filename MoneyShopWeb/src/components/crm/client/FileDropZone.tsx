import { useRef, useState } from 'react';
import { UploadCloud } from 'lucide-react';
import { FOCUS_RING } from '@/pages/crm/crmHelpers';

const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes('Files');

/** A dashed area the broker clicks to pick a file or drops files on from the computer (ANAF, Biroul de Credit). */
export function FileDropZone({ label, hint, accept, multiple = false, busy = false, busyLabel = 'Se încarcă…', onFiles }: {
  label: string;
  hint?: string;
  accept: string;
  multiple?: boolean;
  busy?: boolean;
  busyLabel?: string;
  onFiles: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const take = (files: File[]) => { if (files.length && !busy) onFiles(multiple ? files : files.slice(0, 1)); };

  return (
    <>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={e => { const files = Array.from(e.target.files ?? []); e.target.value = ''; take(files); }}
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy}
        onDragEnter={e => { if (hasFiles(e)) { e.preventDefault(); setOver(true); } }}
        onDragOver={e => { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } }}
        onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }}
        onDrop={e => { if (!hasFiles(e)) return; e.preventDefault(); setOver(false); take(Array.from(e.dataTransfer.files)); }}
        className={`flex w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed px-4 py-4 text-sm transition-colors disabled:opacity-50 ${over ? 'border-brand-primary bg-brand-primary/5 text-brand-primary' : 'border-slate-300 bg-white text-slate-600 hover:border-brand-primary hover:text-brand-primary'} ${FOCUS_RING}`}
      >
        <UploadCloud className="h-5 w-5" />
        <span className="font-medium">{busy ? busyLabel : over ? 'Lasă fișierul aici' : label}</span>
        {hint && !busy && !over && <span className="hidden text-xs text-slate-400 md:block">{hint}</span>}
      </button>
    </>
  );
}
