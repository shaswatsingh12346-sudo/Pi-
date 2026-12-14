import { useCallback, useEffect, useRef, useState } from 'react';

export type HandGestureMode = 'idle' | 'write' | 'hover' | 'erase' | 'pause';

export interface HandPointerState {
  active: boolean;
  engine: 'mediapipe' | 'optical' | 'none';
  gesture: HandGestureMode;
  /** Normalized 0..1 coordinates across the mirrored canvas (0,0 = top-left) */
  x: number;
  y: number;
  statusMessage: string | null;
}

interface LandmarkPoint {
  x: number;
  y: number;
  z?: number;
}

interface LandmarkerLike {
  detectForVideo(video: HTMLVideoElement, timestampMs: number): { landmarks?: LandmarkPoint[][] };
  close?: () => void;
}

const HAND_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

function dist2D(a: LandmarkPoint, b: LandmarkPoint): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function classifyGesture(lm: LandmarkPoint[]): HandGestureMode {
  if (lm.length < 21) return 'hover';

  // Compare finger extension against palm reference size so angle tilt stays reliable
  const palmScale = Math.max(0.06, dist2D(lm[0], lm[9]));
  const pinchDist = dist2D(lm[4], lm[8]);

  const indexUp = lm[8].y < lm[6].y - palmScale * 0.14;
  const middleUp = lm[12].y < lm[10].y - palmScale * 0.14;
  const ringUp = lm[16].y < lm[14].y - palmScale * 0.14;
  const pinkyUp = lm[20].y < lm[18].y - palmScale * 0.14;

  const upCount = [indexUp, middleUp, ringUp, pinkyUp].filter(Boolean).length;

  // Natural pinch-to-write (thumb + index tip touching) works even if other fingers are relaxed
  if (pinchDist < palmScale * 0.34 && !pinkyUp) {
    return 'write';
  }
  if (upCount === 0) return 'erase'; // closed fist
  if (indexUp && !middleUp && !ringUp && !pinkyUp) return 'write'; // 1 finger point
  if (upCount >= 4) return 'pause'; // open palm
  return 'hover'; // 2-3 fingers hover cursor
}

export function useHandGesture(options: {
  enabled: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  overlayCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  onPointerFrame?: (state: HandPointerState) => void;
}) {
  const { enabled, videoRef, overlayCanvasRef, onPointerFrame } = options;
  const [state, setState] = useState<HandPointerState>({
    active: false,
    engine: 'none',
    gesture: 'idle',
    x: 0.5,
    y: 0.5,
    statusMessage: null,
  });

  const onFrameRef = useRef(onPointerFrame);
  onFrameRef.current = onPointerFrame;

  const smoothRef = useRef({ x: 0.5, y: 0.5, initialized: false });
  const prevFrameDataRef = useRef<Uint8ClampedArray | null>(null);
  const opticalCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const stopTracks = useCallback((stream: MediaStream | null) => {
    stream?.getTracks().forEach((t) => t.stop());
  }, []);

  useEffect(() => {
    if (!enabled) {
      setState({
        active: false,
        engine: 'none',
        gesture: 'idle',
        x: 0.5,
        y: 0.5,
        statusMessage: null,
      });
      smoothRef.current.initialized = false;
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let stream: MediaStream | null = null;
    let landmarker: LandmarkerLike | null = null;
    let activeEngine: 'mediapipe' | 'optical' = 'optical';

    // Hysteresis to prevent 1-frame flickers triggering accidental erases or stroke splits
    let stableGesture: HandGestureMode = 'hover';
    let candidateGesture: HandGestureMode = 'hover';
    let candidateFrames = 0;
    let lastUiStateAt = 0;
    let lastReportedGesture: HandGestureMode = 'idle';
    let lastReportedStatus = '';

    const publishUiState = (next: HandPointerState, force = false) => {
      const now = performance.now();
      const statusStr = next.statusMessage || '';
      const changed = next.gesture !== lastReportedGesture || statusStr !== lastReportedStatus;
      if (force || (changed && now - lastUiStateAt > 140)) {
        lastUiStateAt = now;
        lastReportedGesture = next.gesture;
        lastReportedStatus = statusStr;
        setState(next);
      }
    };

    const init = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        publishUiState(
          {
            active: false,
            engine: 'none',
            gesture: 'idle',
            x: 0.5,
            y: 0.5,
            statusMessage: 'Camera browser me supported nahi hai — copy par finger ya mouse se likho!',
          },
          true,
        );
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });
      } catch {
        if (!cancelled) {
          publishUiState(
            {
              active: false,
              engine: 'none',
              gesture: 'idle',
              x: 0.5,
              y: 0.5,
              statusMessage: 'Camera permission nahi mili. Allow karo ya Finger/Mouse Pen use karo!',
            },
            true,
          );
        }
        return;
      }

      if (cancelled) {
        stopTracks(stream);
        return;
      }

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play().catch(() => {});
      }

      publishUiState(
        {
          active: true,
          engine: 'optical',
          gesture: 'hover',
          x: 0.5,
          y: 0.5,
          statusMessage: 'Hand AI model load ho raha hai...',
        },
        true,
      );

      // Attempt MediaPipe HandLandmarker with automatic local optical fallback
      try {
        const vision = await import('@mediapipe/tasks-vision');
        const fileset = await vision.FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm',
        );
        const created = await vision.HandLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 1,
        });
        if (cancelled) {
          created.close?.();
          return;
        }
        landmarker = created as unknown as LandmarkerLike;
        activeEngine = 'mediapipe';
        publishUiState(
          {
            active: true,
            engine: 'mediapipe',
            gesture: 'hover',
            x: 0.5,
            y: 0.5,
            statusMessage: 'Hand Tracking ON: ☝️ 1 Ungli ya 🤏 Pinch se likho · ✊ Mutthi se mitao',
          },
          true,
        );
      } catch {
        activeEngine = 'optical';
        if (!cancelled) {
          publishUiState(
            {
              active: true,
              engine: 'optical',
              gesture: 'hover',
              x: 0.5,
              y: 0.5,
              statusMessage: 'Motion Pointer ON: SPACEBAR dabakar haath se hawa me likho!',
            },
            true,
          );
        }
      }

      if (!opticalCanvasRef.current) {
        const c = document.createElement('canvas');
        c.width = 96;
        c.height = 72;
        opticalCanvasRef.current = c;
      }

      const tick = () => {
        if (cancelled) return;
        const vid = videoRef.current;
        const overlay = overlayCanvasRef.current;

        if (vid && vid.readyState >= 2) {
          let rawGesture: HandGestureMode = 'hover';
          let rawX = smoothRef.current.x;
          let rawY = smoothRef.current.y;
          let detected = false;

          if (activeEngine === 'mediapipe' && landmarker) {
            try {
              const res = landmarker.detectForVideo(vid, performance.now());
              const lm = res.landmarks?.[0];
              if (lm && lm.length >= 21) {
                detected = true;
                rawGesture = classifyGesture(lm);
                // Smooth gesture transition (require 2 matching frames)
                if (rawGesture === candidateGesture) {
                  candidateFrames += 1;
                } else {
                  candidateGesture = rawGesture;
                  candidateFrames = 1;
                }
                if (candidateFrames >= 2) {
                  stableGesture = rawGesture;
                }

                // Mirror X for natural copy alignment; use midpoint during pinch, index tip during point
                const isPinch = dist2D(lm[4], lm[8]) < Math.max(0.06, dist2D(lm[0], lm[9])) * 0.34;
                const tip =
                  stableGesture === 'erase'
                    ? lm[9]
                    : isPinch
                      ? { x: (lm[4].x + lm[8].x) / 2, y: (lm[4].y + lm[8].y) / 2 }
                      : lm[8];
                rawX = 1 - tip.x;
                rawY = tip.y;

                if (overlay) {
                  const ctx = overlay.getContext('2d');
                  if (ctx) {
                    ctx.clearRect(0, 0, overlay.width, overlay.height);
                    ctx.save();
                    ctx.strokeStyle = 'rgba(170, 136, 255, 0.85)';
                    ctx.lineWidth = 2;
                    for (const [a, b] of HAND_CONNECTIONS) {
                      ctx.beginPath();
                      ctx.moveTo((1 - lm[a].x) * overlay.width, lm[a].y * overlay.height);
                      ctx.lineTo((1 - lm[b].x) * overlay.width, lm[b].y * overlay.height);
                      ctx.stroke();
                    }
                    ctx.fillStyle =
                      stableGesture === 'write'
                        ? '#34d399'
                        : stableGesture === 'erase'
                          ? '#fb7185'
                          : '#dcd0ff';
                    ctx.beginPath();
                    ctx.arc(rawX * overlay.width, rawY * overlay.height, 6, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.restore();
                  }
                }
              } else if (overlay) {
                const ctx = overlay.getContext('2d');
                ctx?.clearRect(0, 0, overlay.width, overlay.height);
              }
            } catch {
              // ignore single frame error
            }
          } else {
            // Optical motion centroid fallback stays in 'hover' unless user holds Spacebar / Write-Hold
            const oc = opticalCanvasRef.current;
            const octx = oc?.getContext('2d', { willReadFrequently: true });
            if (oc && octx) {
              octx.save();
              octx.scale(-1, 1);
              octx.drawImage(vid, -oc.width, 0, oc.width, oc.height);
              octx.restore();
              const frame = octx.getImageData(0, 0, oc.width, oc.height).data;
              const prev = prevFrameDataRef.current;
              if (prev && prev.length === frame.length) {
                let sumX = 0;
                let sumY = 0;
                let weight = 0;
                for (let y = 0; y < oc.height; y++) {
                  for (let x = 0; x < oc.width; x++) {
                    const idx = (y * oc.width + x) * 4;
                    const diff =
                      Math.abs(frame[idx] - prev[idx]) +
                      Math.abs(frame[idx + 1] - prev[idx + 1]) +
                      Math.abs(frame[idx + 2] - prev[idx + 2]);
                    if (diff > 78) {
                      sumX += x * diff;
                      sumY += y * diff;
                      weight += diff;
                    }
                  }
                }
                if (weight > 55_000) {
                  detected = true;
                  rawX = sumX / weight / oc.width;
                  rawY = sumY / weight / oc.height;
                  stableGesture = 'hover';
                  if (overlay) {
                    const ctx = overlay.getContext('2d');
                    if (ctx) {
                      ctx.clearRect(0, 0, overlay.width, overlay.height);
                      ctx.strokeStyle = '#aa88ff';
                      ctx.lineWidth = 2;
                      ctx.beginPath();
                      ctx.arc(rawX * overlay.width, rawY * overlay.height, 10, 0, Math.PI * 2);
                      ctx.stroke();
                    }
                  }
                }
              }
              prevFrameDataRef.current = new Uint8ClampedArray(frame);
            }
          }

          if (detected) {
            const clampedX = Math.max(0.02, Math.min(0.98, rawX));
            const clampedY = Math.max(0.02, Math.min(0.98, rawY));
            if (!smoothRef.current.initialized) {
              smoothRef.current = { x: clampedX, y: clampedY, initialized: true };
            } else {
              // Adaptive smoothing: faster response on big sweeps, steady on slow lettering
              const step = Math.hypot(clampedX - smoothRef.current.x, clampedY - smoothRef.current.y);
              const alpha = step > 0.08 ? 0.52 : 0.34;
              smoothRef.current.x = smoothRef.current.x * (1 - alpha) + clampedX * alpha;
              smoothRef.current.y = smoothRef.current.y * (1 - alpha) + clampedY * alpha;
            }
            const nextState: HandPointerState = {
              active: true,
              engine: activeEngine,
              gesture: stableGesture,
              x: smoothRef.current.x,
              y: smoothRef.current.y,
              statusMessage:
                activeEngine === 'mediapipe'
                  ? '☝️ 1 Finger / 🤏 Pinch = Write · ✌️ 2 Fingers = Move · ✊ Fist = Erase'
                  : 'Haath hilao cursor chalane ke liye · SPACEBAR dabao likhne ke liye',
            };
            publishUiState(nextState);
            onFrameRef.current?.(nextState);
          } else if (activeEngine === 'mediapipe') {
            const idleState: HandPointerState = {
              active: true,
              engine: activeEngine,
              gesture: 'pause',
              x: smoothRef.current.x,
              y: smoothRef.current.y,
              statusMessage: 'Haath camera ke saamne lao...',
            };
            publishUiState(idleState);
            onFrameRef.current?.(idleState);
          }
        }

        rafId = requestAnimationFrame(tick);
      };

      rafId = requestAnimationFrame(tick);
    };

    void init();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      stopTracks(stream);
      landmarker?.close?.();
      prevFrameDataRef.current = null;
    };
  }, [enabled, overlayCanvasRef, stopTracks, videoRef]);

  return state;
}
