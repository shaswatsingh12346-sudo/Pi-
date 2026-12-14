import React from 'react';
import { Bot } from 'lucide-react';
import { STRINGS } from '../strings';

interface FooterProps {
  onOpenAbout?: () => void;
  onOpenFounderAgent?: () => void;
}

export const Footer: React.FC<FooterProps> = ({ onOpenAbout, onOpenFounderAgent }) => {
  return (
    <footer className="relative z-10 border-t border-white/10 bg-black/75 px-4 py-4 text-xs text-slate-300">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-semibold text-white">{STRINGS.credits.madeBy}</span>
          <span aria-hidden="true" className="text-white/30">·</span>
          {onOpenFounderAgent ? (
            <button
              type="button"
              onClick={onOpenFounderAgent}
              title="Click to talk with Shashwat's AI Agent"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#5b5bff]/15 px-2 py-0.5 font-mono-ui text-[#dcd0ff] underline-offset-4 transition hover:bg-[#5b5bff]/30 hover:text-white focus-visible:outline-2 focus-visible:outline-[#aa88ff]"
            >
              <Bot className="h-3.5 w-3.5 text-[#aa88ff]" />
              <span>{STRINGS.credits.mobileLabel}</span>
            </button>
          ) : (
            <a
              href={STRINGS.credits.mobileTel}
              className="font-mono-ui text-[#aa88ff] underline-offset-4 hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-[#aa88ff]"
            >
              {STRINGS.credits.mobileLabel}
            </a>
          )}
          <span aria-hidden="true" className="text-white/30">·</span>
          <span className="text-white/80">{STRINGS.credits.group}</span>
        </div>
        {onOpenAbout && (
          <button
            type="button"
            onClick={onOpenAbout}
            className="font-mono-ui text-[11px] uppercase tracking-wider text-[#aa88ff] hover:text-white focus-visible:outline-2 focus-visible:outline-[#aa88ff]"
          >
            {STRINGS.nav.about}
          </button>
        )}
      </div>
    </footer>
  );
};
