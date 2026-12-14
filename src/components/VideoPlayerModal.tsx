import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, ExternalLink, X } from 'lucide-react';
import { api } from '../api/client';
import { syncActivityToFirestore } from '../services/firebaseDb';
import { STRINGS } from '../strings';
import type { Chapter, VideoItem } from '../types';

interface VideoPlayerModalProps {
  chapter: Chapter;
  videos: VideoItem[];
  onClose: () => void;
  onWatched?: () => void;
}

function toNoCookieEmbed(url: string): string | null {
  try {
    const parsed = new URL(url);
    let videoId = '';
    if (parsed.hostname.includes('youtu.be')) {
      videoId = parsed.pathname.replace('/', '');
    } else if (parsed.searchParams.get('v')) {
      videoId = parsed.searchParams.get('v') || '';
    } else if (parsed.pathname.includes('/embed/')) {
      videoId = parsed.pathname.split('/embed/')[1]?.split('/')[0] || '';
    }
    if (!videoId) return null;
    return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?rel=0`;
  } catch {
    return null;
  }
}

export const VideoPlayerModal: React.FC<VideoPlayerModalProps> = ({
  chapter,
  videos,
  onClose,
  onWatched,
}) => {
  const [index, setIndex] = useState(0);
  const [watchedMarked, setWatchedMarked] = useState(false);
  const onWatchedRef = useRef(onWatched);

  useEffect(() => {
    onWatchedRef.current = onWatched;
  }, [onWatched]);

  const current = videos[index];
  const currentId = current?.id;
  const embedUrl = current ? toNoCookieEmbed(current.youtubeUrl) : null;

  useEffect(() => {
    if (!currentId) return;
    setWatchedMarked(false);
    const timer = setTimeout(() => {
      api
        .trackVideo(chapter.id, currentId, 30)
        .then(() => {
          setWatchedMarked(true);
          syncActivityToFirestore('video', currentId, 0.5, 1).catch(() => {});
          onWatchedRef.current?.();
        })
        .catch(() => {});
    }, 2500);
    return () => clearTimeout(timer);
  }, [chapter.id, currentId]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={STRINGS.videos.title}
    >
      <div className="w-full max-w-3xl rounded-3xl border border-white/15 bg-[#12152e] p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <div className="font-mono-ui text-xs text-[#aa88ff]">
              {chapter.title} · {STRINGS.videos.title}
            </div>
            <h3 className="text-lg font-bold text-white">
              {current?.title ?? STRINGS.videos.noVideos}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={STRINGS.videos.close}
            className="rounded-xl bg-white/10 p-2 text-slate-200 hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {current ? (
          <>
            <div className="aspect-video w-full overflow-hidden rounded-2xl border border-white/10 bg-black">
              {embedUrl ? (
                <iframe
                  src={embedUrl}
                  title={current.title}
                  loading="lazy"
                  allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="h-full w-full"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-slate-400">
                  Embed load nahi ho paaya — neeche YouTube link se kholo.
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => setIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>{STRINGS.videos.prev}</span>
                </button>
                <button
                  type="button"
                  disabled={index >= videos.length - 1}
                  onClick={() => setIndex((i) => Math.min(videos.length - 1, i + 1))}
                  className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"
                >
                  <span>{STRINGS.videos.next}</span>
                  <ChevronRight className="h-4 w-4" />
                </button>
                {watchedMarked && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" />
                    {STRINGS.videos.watchedDone}
                  </span>
                )}
              </div>

              <a
                href={current.youtubeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#5b5bff] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4949e0]"
              >
                <span>{STRINGS.videos.openOnYt}</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </>
        ) : (
          <p className="py-12 text-center text-sm text-slate-400">{STRINGS.videos.noVideos}</p>
        )}
      </div>
    </div>
  );
};
