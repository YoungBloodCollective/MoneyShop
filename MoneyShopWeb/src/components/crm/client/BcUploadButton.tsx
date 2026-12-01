import { useState } from 'react';
import toast from 'react-hot-toast';
import axios from 'axios';
import { crmApi } from '@/services/api/crmApi';
import { FileDropZone } from './FileDropZone';

/** The broker uploads the client's Biroul de Credit report (PDF), by picking it or dropping it; it is read automatically. */
export function BcUploadButton({ userId, hasReport, onUploaded }: {
  userId: number;
  hasReport: boolean;
  onUploaded: () => void;
}) {
  const [busy, setBusy] = useState(false);

  const upload = async ([file]: File[]) => {
    if (!/\.pdf$/i.test(file.name)) { toast.error('Raportul BC trebuie să fie PDF.'); return; }
    setBusy(true);
    try {
      const res = await crmApi.uploadBcReport(userId, file);
      toast.success(res.ficoScore != null ? `Raport BC citit. Scor FICO: ${res.ficoScore}.` : 'Raport BC încărcat.');
      if (res.parseWarnings?.length) toast(`Atenție: ${res.parseWarnings.length} câmpuri nu au putut fi citite complet.`, { icon: '⚠️' });
      onUploaded();
    } catch (err) {
      const msg = axios.isAxiosError(err) ? (err.response?.data?.message as string | undefined) : undefined;
      toast.error(msg || 'Nu am putut încărca raportul BC.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FileDropZone
      accept=".pdf,application/pdf"
      busy={busy}
      busyLabel="Se citește raportul…"
      label={hasReport ? 'Încarcă un raport BC mai nou' : 'Încarcă raportul BC (PDF)'}
      hint="sau trage PDF-ul aici"
      onFiles={files => void upload(files)}
    />
  );
}
