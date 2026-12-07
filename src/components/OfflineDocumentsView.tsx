import { useEffect, useState, useRef } from 'react';
import { Download, FileText, Trash2, WifiOff } from 'lucide-react';
import {
  listOfflineDocuments, openOfflineDocument, removeOfflineDocument, saveOfflineDocument,
  offlineSessionAvailable, OFFLINE_CHANGED, OFFLINE_LIMIT,
} from '../services/offlineDocuments';

const button = 'min-h-11 px-4 rounded-xl border border-[#E0E5ED] text-sm font-semibold text-[#1F5294] bg-white hover:bg-[#E8F2FA] focus-visible:outline-2 focus-visible:outline-[#1F5294] disabled:opacity-50';
const weight = (bytes: number) => bytes < 1024 ? `${bytes} octets` :
  bytes < 1048576 ? `${(bytes / 1024).toFixed(1)} Kio` : `${(bytes / 1048576).toFixed(2)} Mio`;

export function OfflineDocumentButton({publication, expectedSize}: {publication: {id: string; title: string; file_id: string | null}; expectedSize?: number | null}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [savedSize, setSavedSize] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    const refresh = () => listOfflineDocuments().then(docs => {
      if (active) setSavedSize(docs.find(d => d.id === publication.id && d.fileId === publication.file_id)?.size ?? null);
    }).catch(() => {});
    refresh();
    window.addEventListener(OFFLINE_CHANGED, refresh);
    return () => { active = false; window.removeEventListener(OFFLINE_CHANGED, refresh); };
  }, [publication.id, publication.file_id]);
  if (!publication.file_id) return null;
  return <div className="space-y-1">
    <button type="button" className={`${button} w-full flex items-center justify-center gap-2`} disabled={busy || savedSize !== null}
      onClick={async () => {
        setBusy(true); setMessage('');
        try {
          const size = await saveOfflineDocument({id: publication.id, title: publication.title, fileId: publication.file_id!});
          setSavedSize(size); setMessage(`Enregistré : ${size.toLocaleString('fr-FR')} octets.`);
        } catch (err) { setMessage(err instanceof Error ? err.message : 'Échec de l’enregistrement hors ligne.'); }
        finally { setBusy(false); }
      }}>
      <Download aria-hidden className="w-4 h-4" />
      {busy ? 'Enregistrement…' : savedSize !== null ? `Enregistré hors ligne · ${weight(savedSize)}` : 'Enregistrer hors ligne'}
    </button>
    {savedSize === null && expectedSize != null && <p className="text-xs text-[#5F6D80]">Taille annoncée : {expectedSize.toLocaleString('fr-FR')} octets.</p>}
    {message && <p role="status" className="text-xs text-[#5F6D80]">{message}</p>}
  </div>;
}

export function OfflineDocumentsView({onHome, onLogout, offline}: {onHome: () => void; onLogout: () => void; offline: boolean}) {
  type Doc = Awaited<ReturnType<typeof listOfflineDocuments>>[number];
  const [docs, setDocs] = useState<Doc[]>([]);
  const [valid, setValid] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const blobRef = useRef<string | null>(null);
  const closePdf = () => {
    if (blobRef.current) URL.revokeObjectURL(blobRef.current);
    blobRef.current = null;
    setPdfUrl(null); setOpenId(null);
  };
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const available = await offlineSessionAvailable();
      if (!active) return;
      setValid(available);
      if (!available) { closePdf(); setDocs([]); return; }
      try {
        const list = await listOfflineDocuments();
        if (active) setDocs(list);
      } catch { if (active) setError('Le stockage local du navigateur est inaccessible.'); }
    };
    const onChange = () => { closePdf(); void refresh(); };
    void refresh();
    const interval = window.setInterval(refresh, 10000);
    window.addEventListener(OFFLINE_CHANGED, onChange);
    window.addEventListener('storage', onChange);
    return () => {
      active = false; clearInterval(interval);
      window.removeEventListener(OFFLINE_CHANGED, onChange); window.removeEventListener('storage', onChange);
      if (blobRef.current) URL.revokeObjectURL(blobRef.current);
    };
  }, []);
  const total = docs.reduce((sum, doc) => sum + doc.size, 0);
  return <section className="max-w-4xl mx-auto px-4 sm:px-8 py-6 pb-24 space-y-4">
    <div className="rounded-2xl bg-white border border-[#E0E5ED] p-5 space-y-3">
      <h1 className="text-2xl font-bold font-editorial text-[#0F2442]">Mes documents hors ligne</h1>
      {offline && <p className="text-sm flex items-center gap-2 text-[#1F5294] font-semibold"><WifiOff className="w-4 h-4" /> Connexion indisponible · lecture locale uniquement</p>}
      <p className="text-sm text-[#5F6D80]">Seuls les PDF enregistrés explicitement sont disponibles sans réseau. Les droits ne peuvent pas être revérifiés hors connexion ; l’accès local expire avec la session. L’assistant IA et la voix distante nécessitent Internet.</p>
      <p className="text-sm font-semibold">Stockage : {weight(total)} / {weight(OFFLINE_LIMIT)}</p>
      {valid === false && <p role="status" className="text-sm text-[#5F6D80]">Reconnectez-vous en ligne avec votre compte pour accéder à vos documents.</p>}
      {valid && docs.length === 0 && <p className="text-sm text-[#5F6D80]">Aucun document enregistré. Ouvrez une fiche et choisissez « Enregistrer hors ligne » avec une connexion active.</p>}
      <div className="flex flex-wrap gap-2">
        {!offline && <button type="button" className={button} onClick={onHome}>Retour à la bibliothèque</button>}
        <button type="button" className={button} onClick={() => { closePdf(); onLogout(); }}>Déconnexion et suppression locale</button>
      </div>
    </div>
    {error && <p role="alert" className="text-sm text-[#B91C1C]">{error}</p>}
    {valid && docs.map(doc => <article key={doc.id} className="bg-white border border-[#E0E5ED] rounded-xl p-4 space-y-2">
      <h2 className="font-semibold text-[#0F2442] break-words flex gap-2"><FileText className="w-5 h-5 shrink-0" /> {doc.title}</h2>
      <p className="text-xs text-[#5F6D80]">{doc.size.toLocaleString('fr-FR')} octets · {weight(doc.size)}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={async () => {
          closePdf(); setError('');
          try {
            const blob = await openOfflineDocument(doc.id);
            if (!blob) throw new Error('Document inaccessible dans cette session.');
            const url = URL.createObjectURL(blob);
            blobRef.current = url; setOpenId(doc.id); setPdfUrl(url);
          } catch (e) { setError(e instanceof Error ? e.message : 'Lecture locale impossible.'); }
        }}>Lire le PDF</button>
        <button type="button" className={`${button} inline-flex items-center gap-2`} onClick={async () => {
          closePdf();
          try { await removeOfflineDocument(doc.id); }
          catch { setError('La suppression locale a échoué.'); }
        }}><Trash2 className="w-4 h-4" /> Supprimer</button>
      </div>
    </article>)}
    {pdfUrl && openId && <div className="bg-white border border-[#E0E5ED] rounded-xl p-3 space-y-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={closePdf}>Fermer le lecteur local</button>
        <a className={`${button} inline-flex items-center`} href={pdfUrl} target="_blank" rel="noopener">Ouvrir dans le lecteur PDF du navigateur</a>
      </div>
      <iframe src={pdfUrl} title="Lecteur PDF hors ligne" className="w-full min-h-[65vh] border-0" />
    </div>}
  </section>;
}
