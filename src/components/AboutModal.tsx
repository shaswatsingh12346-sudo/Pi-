import React from 'react';
import { Bot, X } from 'lucide-react';
import { STRINGS } from '../strings';
import { PiLogo } from './PiLogo';

interface AboutModalProps {
  onClose: () => void;
  onOpenFounderAgent?: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({ onClose, onOpenFounderAgent }) => {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={STRINGS.nav.about}
    >
      <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#12152e] p-6 shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <PiLogo size={40} />
            <div>
              <h2 className="text-lg font-bold text-white">{STRINGS.brand.name}</h2>
              <p className="font-mono-ui text-xs text-[#aa88ff]">{STRINGS.brand.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-xl bg-white/10 p-2 text-slate-300 hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-300">
          {STRINGS.brand.tagline} Interactive 3D Geometry Lab, Hand-Gesture π Crater Notebook,
          Scientific Calculator, Inspirational STEM News aur 15-Language AI Teacher ke saath!
        </p>

        <div className="mt-5 space-y-2.5 rounded-2xl border border-white/10 bg-black/35 p-4 text-sm">
          <div className="font-bold text-white">{STRINGS.credits.madeBy}</div>
          <div className="flex flex-wrap items-center gap-2">
            {onOpenFounderAgent ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFounderAgent();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#5b5bff]/25 px-3 py-1.5 font-mono-ui text-xs font-semibold text-[#dcd0ff] border border-[#aa88ff]/40 hover:bg-[#5b5bff]/40"
              >
                <Bot className="h-3.5 w-3.5 text-[#aa88ff]" />
                <span>{STRINGS.credits.mobileLabel} · Talk to AI Agent</span>
              </button>
            ) : (
              <a
                href={STRINGS.credits.mobileTel}
                className="font-mono-ui text-[#aa88ff] hover:underline"
              >
                {STRINGS.credits.mobileLabel}
              </a>
            )}
          </div>
          <div className="text-slate-300">{STRINGS.credits.group}</div>
        </div>
      </div>
    </div>
  );
};
