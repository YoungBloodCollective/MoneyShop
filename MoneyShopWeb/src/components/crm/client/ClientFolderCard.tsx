import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Check, ChevronDown, Download, Eye, FileText, Folder, FolderPlus, GripVertical, Landmark, Loader2, Pencil, Trash2, Upload, X } from 'lucide-react';
import { crmApi } from '@/services/api/crmApi';
import { acordApi } from '@/services/api/acordApi';
import { apiErrorMessage } from '@/services/api/brokersApi';
import { downloadBlob } from '@/lib/downloadBlob';
import type { ClientDocumentInfo, CrmClientDetail } from '@/types/crm.types';
import type { DocumentPreviewSource } from '@/components/crm/DocumentPreviewModal';
import { BANK_NAMES, fileLabel } from '@/components/crm/acord/acordLabels';
import { dateShort, docTypeLabel, FOCUS_RING } from '@/pages/crm/crmHelpers';

interface FolderItem {
  key: string;
  title: string;
  sub: string;
  fileName?: string;
  mimeType?: string;
  load?: () => Promise<Blob>;
  /** Set for the broker's own uploads, which they can delete. */
  documentId?: number;
}

interface FolderDef {
  key: string;
  title: string;
  folder: string;
  /** The bank (BANCA) or the broker's own folder name (PROPRIU). */
  name?: string;
  items: FolderItem[];
}

const ACORD_TYPES = ['id_front', 'id_back', 'selfie', 'proof_of_address', 'signature', 'signed_agreement', 'mango_agreement'];
const ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,.heic,.doc,.docx,.xls,.xlsx,application/pdf,image/*';

const size = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const nameKey = (name: string) => name.trim().toLowerCase();
const splitExt = (name: string) => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? { base: name.slice(0, dot), ext: name.slice(dot) } : { base: name, ext: '' };
};
const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes('Files');
const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

/** A pasted screenshot arrives as "image.png"; give it a name that says what and when. */
function pastedName(file: File, index: number): File {
  if (!/^image\.(png|jpe?g|gif|webp)$/i.test(file.name)) return file;
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}-${pad(d.getMinutes())}`;
  const ext = file.name.split('.').pop();
  return new File([file], `Captura ${stamp}${index ? ` (${index + 1})` : ''}.${ext}`, { type: file.type });
}

/** The bank code in an agreement file type: bank_ing_consimtamant → ing; procredit_consent → procredit. */
function bankCodeOf(fileType: string): string | null {
  if (fileType === 'procredit_consent' || fileType === 'bank_consent_procredit') return 'procredit';
  if (fileType.startsWith('bank_')) return fileType.split('_')[1] ?? null;
  return null;
}

function upload(doc: ClientDocumentInfo): FolderItem {
  return {
    key: `u${doc.id}`,
    title: doc.fileName,
    sub: `${dateShort(doc.createdAt)} · ${size(doc.fileSize)} · încărcat de broker`,
    fileName: doc.fileName,
    mimeType: doc.mimeType,
    load: () => crmApi.documentBlob(doc.id),
    documentId: doc.id,
  };
}

/**
 * "Dosarul clientului": every document of the client in one place, grouped into folders —
 * Acord, Venituri, Biroul de Credit, the broker's own named folders, one folder per bank, Altele. The broker uploads
 * into any folder by picking files, dropping them on it, or pasting them (Ctrl+V) into the open folder, and can drag
 * a document out to the desktop by its grip (Chrome/Edge). The file is fetched only when the grip is pointed at,
 * since every download is audited. A new folder (bank or own) lives on the page until its first file is added.
 */
export function ClientFolderCard({ client, onPreview, preparingBankDocs = false }: { client: CrmClientDetail; onPreview: (s: DocumentPreviewSource) => void; preparingBankDocs?: boolean }) {
  const userId = client.userId;
  const [uploads, setUploads] = useState<ClientDocumentInfo[]>([]);
  const [extraBanks, setExtraBanks] = useState<string[]>([]);
  const [extraOwn, setExtraOwn] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [busyFolder, setBusyFolder] = useState<string | null>(null);
  const [adding, setAdding] = useState<'bank' | 'own' | null>(null);
  const [newName, setNewName] = useState('');
  const [catalogBanks, setCatalogBanks] = useState<string[]>([]);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: number; value: string; ext: string; saving: boolean } | null>(null);
  const dragUrls = useRef(new Map<string, string>());

  useEffect(() => {
    const urls = dragUrls.current;
    return () => { urls.forEach(u => URL.revokeObjectURL(u)); urls.clear(); };
  }, []);

  useEffect(() => {
    let active = true;
    crmApi.getBanks().then(b => { if (active) setCatalogBanks(b.map(x => x.name)); }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  const fileInput = useRef<HTMLInputElement>(null);
  const target = useRef<FolderDef | null>(null);

  useEffect(() => {
    let active = true;
    crmApi.listDocuments(userId)
      .then(d => { if (active) setUploads(d); })
      .catch(() => { if (active) toast.error('Nu am putut încărca documentele din dosar.'); });
    return () => { active = false; };
  }, [userId]);

  const folders = useMemo<FolderDef[]>(() => {
    const acordFiles = client.acord?.files ?? [];
    const acordItem = (f: (typeof acordFiles)[number]): FolderItem => ({
      key: f.fileId,
      title: fileLabel(f.fileType),
      sub: `${dateShort(f.createdAt)} · ${size(f.fileSize)}`,
      fileName: f.fileName,
      mimeType: f.mimeType,
      load: () => acordApi.adminFileBlob(f.fileId),
    });
    const of = (folder: string) => uploads.filter(u => u.folder === folder).map(upload);

    const acord: FolderDef = {
      key: 'ACORD', title: 'Acord și act de identitate', folder: 'ACORD',
      items: [...acordFiles.filter(f => ACORD_TYPES.includes(f.fileType)).map(acordItem), ...of('ACORD')],
    };

    const venituri: FolderDef = {
      key: 'VENITURI', title: 'Venituri', folder: 'VENITURI',
      items: [
        ...acordFiles.filter(f => f.fileType === 'anaf_income').map(acordItem),
        ...(client.anafFileName && !acordFiles.some(f => f.fileType === 'anaf_income')
          ? [{ key: 'anaf', title: 'Situație venituri ANAF', sub: `${client.anafFileName}${client.anafUploadedAt ? ` · ${dateShort(client.anafUploadedAt)}` : ''}`, fileName: client.anafFileName, mimeType: 'application/pdf', load: () => crmApi.getAnafBlob(userId) }]
          : []),
        ...of('VENITURI'),
      ],
    };

    const bc = client.bcReport;
    const bcFolder: FolderDef = {
      key: 'BC', title: 'Biroul de Credit', folder: 'BC',
      items: [
        ...(bc?.hasPdf
          ? [{ key: `bc${bc.id}`, title: 'Raport Biroul de Credit', sub: `din ${bc.reportDate ?? dateShort(bc.uploadedAt)}${bc.ficoScore != null ? ` · FICO ${bc.ficoScore}` : ''}`, fileName: bc.fileName || 'raport-bc.pdf', mimeType: 'application/pdf', load: () => crmApi.bcReportPdfBlob(userId, bc.id) }]
          : []),
        ...of('BC'),
      ],
    };

    // One folder per bank: banks with consents or signed bank documents, banks the broker uploaded to,
    // and banks the broker just added.
    const banks = new Map<string, FolderDef>();
    const bankFolder = (name: string) => {
      const k = nameKey(name);
      if (!banks.has(k)) banks.set(k, { key: `BANCA:${k}`, title: name, folder: 'BANCA', name, items: [] });
      return banks.get(k)!;
    };
    for (const c of client.acord?.bankConsents ?? []) bankFolder(BANK_NAMES[c.bankCode] ?? c.bankName);
    for (const f of acordFiles) {
      const code = bankCodeOf(f.fileType);
      if (code) bankFolder(BANK_NAMES[code] ?? code).items.push(acordItem(f));
    }
    for (const u of uploads.filter(x => x.folder === 'BANCA' && x.bankName)) bankFolder(u.bankName!).items.push(upload(u));
    for (const b of extraBanks) bankFolder(b);

    const own = new Map<string, FolderDef>();
    const ownFolder = (name: string) => {
      const k = nameKey(name);
      if (!own.has(k)) own.set(k, { key: `PROPRIU:${k}`, title: name, folder: 'PROPRIU', name, items: [] });
      return own.get(k)!;
    };
    for (const u of uploads.filter(x => x.folder === 'PROPRIU' && x.folderName)) ownFolder(u.folderName!).items.push(upload(u));
    for (const n of extraOwn) ownFolder(n);

    const altele: FolderDef = {
      key: 'ALTELE', title: 'Alte documente', folder: 'ALTELE',
      items: [
        ...acordFiles.filter(f => !ACORD_TYPES.includes(f.fileType) && f.fileType !== 'anaf_income' && !bankCodeOf(f.fileType)).map(acordItem),
        ...client.documents.map(d => ({ key: `m${d.id}`, title: docTypeLabel(d.docType), sub: `${d.fileName ? `${d.fileName} · ` : ''}${dateShort(d.createdAt)} · doar metadate` })),
        ...of('ALTELE'),
      ],
    };

    const byTitle = (a: FolderDef, b: FolderDef) => a.title.localeCompare(b.title, 'ro');
    return [acord, venituri, bcFolder, ...[...own.values()].sort(byTitle), ...[...banks.values()].sort(byTitle), altele];
  }, [client, uploads, extraBanks, extraOwn, userId]);

  const total = folders.reduce((s, f) => s + f.items.length, 0);

  const pickFiles = (folder: FolderDef) => {
    target.current = folder;
    fileInput.current?.click();
  };

  const uploadTo = async (folder: FolderDef, files: File[]) => {
    if (files.length === 0 || busyFolder) return;
    setBusyFolder(folder.key);
    let ok = 0;
    for (const file of files) {
      try {
        const doc = await crmApi.uploadDocument(userId, file, folder.folder, folder.name);
        setUploads(prev => [doc, ...prev]);
        ok++;
      } catch (err) {
        toast.error(apiErrorMessage(err, `Nu am putut încărca ${file.name}`));
      }
    }
    setBusyFolder(null);
    if (ok) toast.success(ok === 1 ? `Document adăugat în „${folder.title}”` : `${ok} documente adăugate în „${folder.title}”`);
  };

  const openFolder = useRef<FolderDef | null>(null);
  const uploadRef = useRef(uploadTo);
  useEffect(() => {
    openFolder.current = folders.find(f => f.key === open) ?? null;
    uploadRef.current = uploadTo;
  });

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length === 0 || isTyping(e.target)) return;
      e.preventDefault();
      const folder = openFolder.current;
      if (!folder) {
        toast('Deschide întâi dosarul în care vrei să lipești fișierele.', { id: 'paste-folder' });
        return;
      }
      void uploadRef.current(folder, files.map(pastedName));
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const onFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (target.current) void uploadTo(target.current, files);
  };

  const dropHandlers = (folder: FolderDef) => ({
    onDragEnter: (e: React.DragEvent) => { if (hasFiles(e)) { e.preventDefault(); setDropTarget(folder.key); } },
    onDragOver: (e: React.DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (dropTarget !== folder.key) setDropTarget(folder.key);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropTarget(t => (t === folder.key ? null : t));
    },
    onDrop: (e: React.DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDropTarget(null);
      setOpen(folder.key);
      void uploadTo(folder, Array.from(e.dataTransfer.files));
    },
  });

  const prefetchForDrag = useCallback(async (item: FolderItem) => {
    if (!item.load || dragUrls.current.has(item.key)) return;
    dragUrls.current.set(item.key, '');
    try {
      dragUrls.current.set(item.key, URL.createObjectURL(await item.load()));
    } catch {
      dragUrls.current.delete(item.key);
    }
  }, []);

  const onDragOut = (e: React.DragEvent, item: FolderItem) => {
    const url = dragUrls.current.get(item.key);
    if (!url) {
      e.preventDefault();
      toast('Se pregătește fișierul. Trage din nou într-o secundă.', { id: 'drag-out' });
      return;
    }
    const name = (item.fileName ?? item.title).replace(/:/g, '-');
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData('DownloadURL', `${item.mimeType ?? 'application/octet-stream'}:${name}:${url}`);
  };

  const remove = async (item: FolderItem) => {
    if (!item.documentId || !window.confirm(`Ștergi „${item.title}” din dosar?`)) return;
    try {
      await crmApi.deleteDocument(item.documentId);
      setUploads(prev => prev.filter(u => u.id !== item.documentId));
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Nu am putut șterge documentul'));
    }
  };

  const startRename = (item: FolderItem) => {
    if (!item.documentId) return;
    const { base, ext } = splitExt(item.fileName ?? item.title);
    setRenaming({ id: item.documentId, value: base, ext, saving: false });
  };

  const saveRename = async () => {
    if (!renaming || renaming.saving) return;
    const value = renaming.value.trim();
    if (!value) { toast.error('Scrie numele fișierului.'); return; }
    setRenaming({ ...renaming, saving: true });
    try {
      const doc = await crmApi.renameDocument(renaming.id, value);
      setUploads(prev => prev.map(u => (u.id === doc.id ? doc : u)));
      setRenaming(null);
    } catch (err) {
      toast.error(apiErrorMessage(err, 'Nu am putut redenumi documentul'));
      setRenaming(r => (r ? { ...r, saving: false } : r));
    }
  };

  const download = async (item: FolderItem) => {
    if (!item.load) return;
    try {
      downloadBlob(await item.load(), item.fileName ?? item.title);
    } catch {
      toast.error('Nu s-a putut descărca fișierul');
    }
  };

  const addFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newName.trim().slice(0, 100);
    if (!name || !adding) return;
    const kind = adding === 'bank' ? 'BANCA' : 'PROPRIU';
    if (!folders.some(f => f.folder === kind && f.name && nameKey(f.name) === nameKey(name))) {
      if (kind === 'BANCA') setExtraBanks(b => [...b, name]);
      else setExtraOwn(o => [...o, name]);
    }
    setOpen(`${kind}:${nameKey(name)}`);
    setNewName('');
    setAdding(null);
  };

  const btn = `inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 ${FOCUS_RING}`;

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Folder className="h-4 w-4 text-brand-primary" />
          <h2 className="whitespace-nowrap text-sm font-semibold text-slate-800">Dosarul clientului ({total})</h2>
        </div>
        {!adding && (
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => setAdding('own')} className={`${btn} whitespace-nowrap`}><FolderPlus className="h-3.5 w-3.5" /> Dosar nou</button>
            <button type="button" onClick={() => setAdding('bank')} className={`${btn} whitespace-nowrap`}><Landmark className="h-3.5 w-3.5" /> Bancă</button>
          </div>
        )}
      </div>

      {preparingBankDocs && (
        <div role="status" className="mb-3 flex items-center gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand-primary" />
          <span>Se pregătesc documentele pentru bănci (ProCredit, Patria, ING, BT)… apar automat în câteva secunde.</span>
        </div>
      )}

      {adding && (
        <form onSubmit={addFolder} className="mb-3 rounded-xl border border-slate-100 bg-slate-50 p-3">
          <div className="flex flex-wrap gap-2">
            <input
              autoFocus
              list={adding === 'bank' ? 'ms-folder-banks' : undefined}
              value={newName}
              maxLength={100}
              onChange={e => setNewName(e.target.value)}
              placeholder={adding === 'bank' ? 'Ex.: Banca Transilvania' : 'Ex.: Fluturași de salariu'}
              aria-label={adding === 'bank' ? 'Banca pentru care faci dosar' : 'Numele dosarului'}
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
            />
            {adding === 'bank' && <datalist id="ms-folder-banks">{catalogBanks.map(b => <option key={b} value={b} />)}</datalist>}
            <button type="submit" className="rounded-lg bg-brand-primary px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90">Creează</button>
            <button type="button" onClick={() => { setAdding(null); setNewName(''); }} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-600">Renunță</button>
          </div>
          <p className="mt-2 text-xs text-slate-500">Dosarul se deschide și poți pune fișierele în el. Rămâne salvat după ce adaugi primul fișier.</p>
        </form>
      )}

      <input ref={fileInput} type="file" multiple accept={ACCEPT} className="hidden" onChange={onFiles} />

      <ul className="divide-y divide-slate-100 rounded-xl border border-slate-100">
        {folders.map(f => {
          const isOpen = open === f.key;
          const Icon = f.folder === 'BANCA' ? Landmark : Folder;
          const dropping = dropTarget === f.key;
          return (
            <li key={f.key} {...dropHandlers(f)} className={dropping ? 'bg-brand-primary/5 ring-2 ring-inset ring-brand-primary' : undefined}>
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : f.key)}
                aria-expanded={isOpen}
                className={`flex w-full items-center gap-3 px-3.5 py-3 text-left hover:bg-slate-50 ${FOCUS_RING}`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${f.items.length ? 'text-brand-primary' : 'text-slate-300'}`} />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">{f.title}</span>
                {dropping && <span className="shrink-0 text-xs font-semibold text-brand-primary">Lasă aici</span>}
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{f.items.length}</span>
                <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
              </button>
              {isOpen && (
                <div className="border-t border-slate-50 bg-slate-50/50 px-3.5 pb-3 pt-1">
                  {f.items.length === 0 && <p className="py-2 text-sm text-slate-400">Niciun document încă.</p>}
                  <ul className="divide-y divide-slate-100">
                    {f.items.map(item => (
                      <li key={item.key} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                        <div className="flex w-full min-w-0 items-center gap-2.5 sm:w-auto sm:flex-1">
                          {item.load && (
                            <span
                              draggable
                              onMouseEnter={() => void prefetchForDrag(item)}
                              onDragStart={e => onDragOut(e, item)}
                              title="Trage pe desktop sau într-un folder ca să salvezi fișierul"
                              aria-hidden="true"
                              className="hidden h-8 w-4 shrink-0 cursor-grab items-center justify-center text-slate-300 hover:text-slate-500 active:cursor-grabbing md:flex"
                            >
                              <GripVertical className="h-4 w-4" />
                            </span>
                          )}
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-slate-500 ring-1 ring-slate-100"><FileText className="h-4 w-4" /></div>
                          {renaming && renaming.id === item.documentId ? (
                            <form
                              onSubmit={e => { e.preventDefault(); void saveRename(); }}
                              className="flex min-w-0 flex-1 items-center gap-1.5"
                            >
                              <input
                                autoFocus
                                value={renaming.value}
                                maxLength={200}
                                disabled={renaming.saving}
                                onFocus={e => e.currentTarget.select()}
                                onChange={e => setRenaming({ ...renaming, value: e.target.value })}
                                onKeyDown={e => { if (e.key === 'Escape') setRenaming(null); }}
                                aria-label="Numele nou al fișierului"
                                className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm"
                              />
                              {renaming.ext && <span className="shrink-0 text-sm text-slate-400">{renaming.ext}</span>}
                              <button type="submit" disabled={renaming.saving} className={`rounded-lg bg-brand-primary p-1.5 text-white disabled:opacity-60 ${FOCUS_RING}`} aria-label="Salvează numele">
                                {renaming.saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                              </button>
                              <button type="button" onClick={() => setRenaming(null)} className={`rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-600 ${FOCUS_RING}`} aria-label="Renunță la redenumire">
                                <X className="h-4 w-4" />
                              </button>
                            </form>
                          ) : (
                            <div className="min-w-0" onDoubleClick={() => startRename(item)}>
                              <div className="truncate text-sm font-medium text-slate-700" title={item.title}>{item.title}</div>
                              <div className="truncate text-xs text-slate-400">{item.sub}</div>
                            </div>
                          )}
                        </div>
                        {item.load && !(renaming && renaming.id === item.documentId) && (
                          <div className="ml-auto flex shrink-0 items-center gap-1.5">
                            <button type="button" onClick={() => onPreview({ title: item.title, fileName: item.fileName ?? item.title, mimeType: item.mimeType ?? 'application/octet-stream', load: item.load! })} className={btn}>
                              <Eye className="h-3.5 w-3.5" /> Vezi
                            </button>
                            <button type="button" onClick={() => download(item)} className={btn} aria-label={`Descarcă ${item.title}`}>
                              <Download className="h-3.5 w-3.5" />
                            </button>
                            {item.documentId && (
                              <button type="button" onClick={() => startRename(item)} className={`rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-brand-primary ${FOCUS_RING}`} aria-label={`Redenumește ${item.title}`} title="Redenumește">
                                <Pencil className="h-4 w-4" />
                              </button>
                            )}
                            {item.documentId && (
                              <button type="button" onClick={() => remove(item)} className={`rounded-lg p-1.5 text-slate-300 hover:bg-white hover:text-rose-600 ${FOCUS_RING}`} aria-label={`Șterge ${item.title}`}>
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => pickFiles(f)}
                    disabled={busyFolder === f.key}
                    className={`mt-2 flex w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed bg-white px-4 text-sm text-slate-600 hover:border-brand-primary hover:text-brand-primary disabled:opacity-50 ${f.items.length ? 'py-3' : 'py-8'} ${dropping ? 'border-brand-primary text-brand-primary' : 'border-slate-300'} ${FOCUS_RING}`}
                  >
                    <Upload className="h-5 w-5" />
                    <span className="font-medium">{busyFolder === f.key ? 'Se încarcă…' : `Încarcă în „${f.title}”`}</span>
                    {busyFolder !== f.key && <span className="hidden text-xs text-slate-400 md:block">sau trage fișierele aici, ori lipește-le cu Ctrl+V</span>}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-slate-400">PDF, poze (și din camera telefonului), Word sau Excel, până la 20 MB fiecare.<span className="hidden md:inline"> Pe calculator poți trage fișierele direct peste un dosar sau le copiezi și le lipești (Ctrl+V) în dosarul deschis.</span></p>
    </div>
  );
}
