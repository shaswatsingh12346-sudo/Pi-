import React, { useEffect, useState } from 'react';
import { Award, Download, Lock, ExternalLink } from 'lucide-react';
import { jsPDF } from 'jspdf';
import { api } from '../api/client';
import { syncCertificateToFirestore } from '../services/firebaseDb';
import { STRINGS } from '../strings';
import type { Certificate, CertificateStatus } from '../types';
import { PiLogo } from './PiLogo';

interface CertificateViewProps {
  onOpenVerify: (certId: string) => void;
}

export const CertificateView: React.FC<CertificateViewProps> = ({ onOpenVerify }) => {
  const [status, setStatus] = useState<CertificateStatus | null>(null);
  const [cert, setCert] = useState<Certificate | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const st = await api.getCertificateStatus();
        if (!active) return;
        setStatus(st);
        if (st.eligible) {
          const { certificate } = await api.issueCertificate();
          if (active) setCert(certificate);
          syncCertificateToFirestore(certificate).catch(() => {});
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : STRINGS.errors.generic);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleDownloadPdf = () => {
    if (!cert) return;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const w = doc.internal.pageSize.getWidth();
    const h = doc.internal.pageSize.getHeight();

    // Deep night background & ornate border
    doc.setFillColor(12, 14, 34);
    doc.rect(0, 0, w, h, 'F');

    doc.setDrawColor(91, 91, 255);
    doc.setLineWidth(1.8);
    doc.rect(10, 10, w - 20, h - 20);

    doc.setDrawColor(170, 136, 255);
    doc.setLineWidth(0.5);
    doc.rect(14, 14, w - 28, h - 28);

    // Draw vector π emblem at top center (jsPDF standard fonts don't support Greek π glyph)
    const cx = w / 2;
    const cy = 36;
    doc.setDrawColor(170, 136, 255);
    doc.setLineWidth(1.2);
    doc.circle(cx, cy, 11, 'S');
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(1.5);
    doc.line(cx - 6, cy - 4, cx + 6, cy - 4); // top bar
    doc.line(cx - 2.5, cy - 4, cx - 3.5, cy + 5.5); // left leg
    doc.line(cx + 2.5, cy - 4, cx + 2.8, cy + 4.8); // right leg
    doc.line(cx + 2.8, cy + 4.8, cx + 5.2, cy + 4.2); // right curl

    doc.setTextColor(170, 136, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('Pi AI Teacher - Certificate of Mastery', cx, 55, { align: 'center' });

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(30);
    doc.text(cert.studentName, cx, 84, { align: 'center' });

    doc.setDrawColor(91, 91, 255);
    doc.setLineWidth(0.6);
    doc.line(cx - 60, 90, cx + 60, 90);

    doc.setTextColor(220, 208, 255);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(16);
    doc.text('Completed Class 10 - Maths & Science', cx, 106, { align: 'center' });

    const formattedDate = new Date(cert.issuedAt).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });

    doc.setFont('courier', 'normal');
    doc.setFontSize(11);
    doc.setTextColor(180, 190, 220);
    doc.text(`Issued On: ${formattedDate}`, cx, 126, { align: 'center' });
    doc.text(`Certificate ID: ${cert.id}`, cx, 134, { align: 'center' });
    doc.text(`Verify: ${window.location.origin}/verify/${cert.id}`, cx, 142, { align: 'center' });

    // Mandatory Credits Footer
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.2);
    doc.line(30, h - 34, w - 30, h - 34);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(255, 255, 255);
    doc.text('Made by Shashwat Singh Tomar  |  Mobile: 7887222907  |  Pi Group of Industries', cx, h - 25, {
      align: 'center',
    });

    doc.save(`${cert.id}-Pi-Certificate.pdf`);
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12 text-center text-sm text-slate-300">
        Certificate status check ho raha hai...
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center">
        <div className="rounded-3xl border border-rose-400/30 bg-[#12152e] p-6 text-sm text-rose-200">
          {error}
        </div>
      </div>
    );
  }

  if (!status?.eligible || !cert) {
    const done = status?.chaptersDone ?? 0;
    const total = status?.chaptersTotal ?? 27;
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;

    return (
      <div className="mx-auto max-w-3xl space-y-5 px-4 py-8 pb-24">
        <div className="rounded-3xl border border-white/15 bg-[#12152e] p-6 text-center md:p-8">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-3xl bg-white/10 text-[#aa88ff]">
            <Lock className="h-8 w-8" />
          </div>
          <h2 className="text-2xl font-extrabold text-white">{STRINGS.certificate.lockedTitle}</h2>
          <p className="mt-2 text-sm text-slate-300">{STRINGS.certificate.lockedSubtitle}</p>

          <div className="mx-auto mt-5 max-w-md">
            <div className="mb-1.5 flex justify-between font-mono-ui text-xs text-[#aa88ff]">
              <span>Progress</span>
              <span>
                {done}/{total} chapters done ({pct}%)
              </span>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#5b5bff] to-[#aa88ff]"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          {status && status.missing.length > 0 && (
            <div className="mt-6 text-left">
              <div className="font-mono-ui text-xs uppercase tracking-wider text-slate-400">
                Baaki Chapters ({status.missing.length}):
              </div>
              <div className="mt-2 grid max-h-60 gap-2 overflow-y-auto sm:grid-cols-2">
                {status.missing.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-2xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-slate-200"
                  >
                    <span className="font-mono-ui text-[#aa88ff]">{m.subject}</span> · {m.title}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const verifyUrl = `${window.location.origin}/verify/${cert.id}`;

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-8 pb-24">
      <div className="rounded-3xl border-2 border-[#5b5bff] bg-gradient-to-br from-[#12152e] to-[#0a0b1a] p-8 text-center shadow-2xl">
        <div className="mx-auto mb-3 flex justify-center">
          <PiLogo size={64} />
        </div>
        <div className="font-mono-ui text-xs uppercase tracking-widest text-[#aa88ff]">
          {STRINGS.brand.name} · {STRINGS.certificate.title}
        </div>

        <h2 className="mt-5 text-3xl font-extrabold text-white md:text-4xl">{cert.studentName}</h2>
        <p className="mt-2 text-base font-semibold text-[#dcd0ff]">
          {STRINGS.certificate.completedLine}
        </p>

        <div className="mt-5 flex flex-wrap justify-center gap-6 font-mono-ui text-xs text-slate-300">
          <span>ID: {cert.id}</span>
          <span>
            Date: {new Date(cert.issuedAt).toLocaleDateString('en-IN')}
          </span>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-2 rounded-2xl bg-[#5b5bff] px-6 py-3 text-sm font-bold text-white hover:bg-[#4949e0]"
          >
            <Download className="h-4 w-4" />
            <span>{STRINGS.certificate.downloadPdf}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenVerify(cert.id)}
            className="inline-flex items-center gap-2 rounded-2xl border border-white/20 bg-white/5 px-5 py-3 text-xs font-semibold text-white hover:bg-white/10"
          >
            <Award className="h-4 w-4 text-[#aa88ff]" />
            <span>Verify Page</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
        </div>

        <p className="mt-4 font-mono-ui text-[11px] text-slate-400">
          {STRINGS.certificate.verifyHint} {verifyUrl}
        </p>
        <div className="mt-4 border-t border-white/10 pt-3 text-xs text-slate-300">
          {STRINGS.credits.madeBy} · {STRINGS.credits.mobileLabel} · {STRINGS.credits.group}
        </div>
      </div>
    </div>
  );
};
