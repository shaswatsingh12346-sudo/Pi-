import React, { useEffect, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { api } from '../api/client';
import { PiLogo } from './PiLogo';

interface VerifyCertificatePageProps {
  certId: string;
  onGoHome: () => void;
}

export const VerifyCertificatePage: React.FC<VerifyCertificatePageProps> = ({
  certId,
  onGoHome,
}) => {
  const [loading, setLoading] = useState(true);
  const [record, setRecord] = useState<{
    valid: boolean;
    id: string;
    studentName: string;
    class: number;
    issuedAt: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .verifyCertificate(certId)
      .then((res) => {
        if (active) setRecord(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Certificate valid nahi hai.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [certId]);

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-xl items-center justify-center px-4 py-12">
      <div className="w-full rounded-3xl border border-white/15 bg-[#12152e] p-8 text-center">
        <div className="mx-auto mb-4 flex justify-center">
          <PiLogo size={52} />
        </div>
        {loading ? (
          <p className="text-sm text-slate-300">Certificate verify ho raha hai...</p>
        ) : record?.valid ? (
          <>
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
            <h1 className="mt-3 text-2xl font-extrabold text-white">Verified Certificate</h1>
            <p className="mt-2 text-lg font-bold text-[#dcd0ff]">{record.studentName}</p>
            <p className="mt-1 text-sm text-slate-300">
              Completed Class {record.class} - Maths &amp; Science
            </p>
            <div className="mt-4 rounded-2xl bg-black/30 p-3 font-mono-ui text-xs text-slate-300">
              <div>ID: {record.id}</div>
              <div>Issued: {new Date(record.issuedAt).toLocaleDateString('en-IN')}</div>
            </div>
          </>
        ) : (
          <>
            <XCircle className="mx-auto h-12 w-12 text-rose-400" />
            <h1 className="mt-3 text-xl font-bold text-white">Certificate Not Found</h1>
            <p className="mt-2 text-xs text-rose-200">{error || 'Invalid certificate ID.'}</p>
          </>
        )}

        <button
          type="button"
          onClick={onGoHome}
          className="mt-6 rounded-2xl bg-[#5b5bff] px-6 py-3 text-xs font-bold text-white hover:bg-[#4949e0]"
        >
          π Pi Home par jao
        </button>
      </div>
    </div>
  );
};
