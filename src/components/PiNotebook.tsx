import React, { useCallback, useEffect, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import {
  BookOpen,
  Camera,
  CameraOff,
  Check,
  Download,
  Eraser,
  FileText,
  Hand,
  Highlighter,
  ImageDown,
  PenTool,
  Plus,
  RotateCcw,
  RotateCw,
  Save,
  ScanText,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import { useHandGesture, type HandGestureMode } from '../hooks/useHandGesture';
import { deleteNoteFromFirestore, syncNoteToFirestore } from '../services/firebaseDb';
import { STRINGS } from '../strings';
import type { NotebookPage, Student } from '../types';

interface PiNotebookProps {
  student: Student;
  onCheckWithPi: (imageBase64: string, title: string, textNotes: string) => void;
  onNotesCountChange?: (count: number) => void;
  onTokensUpdated?: (tokensRemaining: number) => void;
}

type ToolMode = 'pen' | 'highlighter' | 'eraser';
type PaperStyle = 'ruled' | 'grid' | 'blank';
type WriteMode = 'hand' | 'camera';

const INK_COLORS = [
  { id: 'blue', label: 'Royal Ink', hex: '#1d4ed8' },
  { id: 'black', label: 'Gel Black', hex: '#111827' },
  { id: 'violet', label: 'Pi Violet', hex: '#6d28d9' },
  { id: 'crimson', label: 'Check Red', hex: '#dc2626' },
  { id: 'emerald', label: 'Bio Green', hex: '#047857' },
];

const CANVAS_W = 1040;
const CANVAS_H = 720;

export const PiNotebook: React.FC<PiNotebookProps> = ({
  student,
  onCheckWithPi,
  onNotesCountChange,
  onTokensUpdated,
}) => {
  const [coverOpen, setCoverOpen] = useState(false);
  const [pages, setPages] = useState<NotebookPage[]>([]);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [title, setTitle] = useState('Chapter Notes — Page 1');
  const [paperStyle, setPaperStyle] = useState<PaperStyle>('ruled');
  const [textNotes, setTextNotes] = useState('');

  const [writeMode, setWriteMode] = useState<WriteMode>('hand');
  const [tool, setTool] = useState<ToolMode>('pen');
  const [inkColor, setInkColor] = useState(INK_COLORS[0].hex);
  const [strokeWidth, setStrokeWidth] = useState(3.5);
  const [stylusOnly, setStylusOnly] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [holdToWrite, setHoldToWrite] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [ocrLoading, setOcrLoading] = useState<'transcribe' | 'solve' | null>(null);
  const [aiPreview, setAiPreview] = useState<{ mode: 'transcribe' | 'solve'; text: string } | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const inkCanvasRef = useRef<HTMLCanvasElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const handOverlayRef = useRef<HTMLCanvasElement>(null);
  const handCursorElRef = useRef<HTMLDivElement>(null);

  const isDrawingMouseRef = useRef(false);
  const strokePointsRef = useRef<Array<{ x: number; y: number }>>([]);
  const lastHandPtRef = useRef<{ x: number; y: number; writing: boolean } | null>(null);
  const lastGestureSnapshotAtRef = useRef(0);
  const undoStackRef = useRef<string[]>([]);
  const redoStackRef = useRef<string[]>([]);
  const pendingInkToLoadRef = useRef<string | null>(null);
  const prevCoverOpenRef = useRef(false);
  const holdToWriteRef = useRef(false);

  useEffect(() => {
    holdToWriteRef.current = holdToWrite;
  }, [holdToWrite]);

  const pushUndoSnapshot = useCallback(() => {
    const c = inkCanvasRef.current;
    if (!c) return;
    undoStackRef.current = [...undoStackRef.current.slice(-19), c.toDataURL('image/png')];
    redoStackRef.current = [];
  }, []);

  const restoreSnapshotToCanvas = useCallback((dataUrl: string | undefined) => {
    const c = inkCanvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    if (!dataUrl) {
      ctx.clearRect(0, 0, c.width, c.height);
      return;
    }
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
    };
    img.src = dataUrl;
  }, []);

  const drawSmoothSegment = useCallback(
    (
      p0: { x: number; y: number },
      p1: { x: number; y: number },
      p2: { x: number; y: number },
      mode: ToolMode,
      color: string,
      width: number,
    ) => {
      const c = inkCanvasRef.current;
      const ctx = c?.getContext('2d');
      if (!c || !ctx) return;

      const mid1 = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
      const mid2 = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (mode === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.lineWidth = width * 6.5;
        ctx.strokeStyle = 'rgba(0,0,0,1)';
      } else if (mode === 'highlighter') {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.26;
        ctx.lineWidth = width * 4.5;
        ctx.strokeStyle = '#facc15';
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
      }

      ctx.beginPath();
      ctx.moveTo(mid1.x, mid1.y);
      ctx.quadraticCurveTo(p1.x, p1.y, mid2.x, mid2.y);
      ctx.stroke();
      ctx.restore();
    },
    [],
  );

  const drawDotOrLine = useCallback(
    (
      from: { x: number; y: number },
      to: { x: number; y: number },
      mode: ToolMode,
      color: string,
      width: number,
    ) => {
      const c = inkCanvasRef.current;
      const ctx = c?.getContext('2d');
      if (!c || !ctx) return;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (mode === 'eraser') {
        ctx.globalCompositeOperation = 'destination-out';
        ctx.lineWidth = width * 6.5;
        ctx.strokeStyle = 'rgba(0,0,0,1)';
      } else if (mode === 'highlighter') {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 0.26;
        ctx.lineWidth = width * 4.5;
        ctx.strokeStyle = '#facc15';
      } else {
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
      }

      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
      ctx.restore();
    },
    [],
  );

  const loadInkIntoCanvas = useCallback(
    (inkDataUrl: string) => {
      undoStackRef.current = [];
      redoStackRef.current = [];
      if (!inkCanvasRef.current) {
        pendingInkToLoadRef.current = inkDataUrl;
        return;
      }
      pendingInkToLoadRef.current = null;
      restoreSnapshotToCanvas(inkDataUrl);
    },
    [restoreSnapshotToCanvas],
  );

  const selectPage = useCallback(
    (page: NotebookPage) => {
      setActiveNoteId(page.id);
      setTitle(page.title);
      setPaperStyle(page.paperStyle);
      setTextNotes(page.textNotes);
      setHasUnsavedChanges(false);
      setAiPreview(null);
      setStatusMsg(null);
      setError(null);
      loadInkIntoCanvas(page.inkDataUrl);
    },
    [loadInkIntoCanvas],
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await api.listNotes();
        if (!active) return;
        setPages(res.notes);
        onNotesCountChange?.(res.notes.length);
        if (res.notes.length > 0) {
          selectPage(res.notes[0]);
        }
      } catch {
        // start with empty starter page
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [onNotesCountChange, selectPage]);

  // Draw pending ink only when cover opens (false -> true) so saving never clobbers live strokes
  useEffect(() => {
    if (coverOpen && !prevCoverOpenRef.current) {
      if (pendingInkToLoadRef.current !== null) {
        loadInkIntoCanvas(pendingInkToLoadRef.current);
      } else if (activeNoteId) {
        const found = pages.find((p) => p.id === activeNoteId);
        if (found) {
          loadInkIntoCanvas(found.inkDataUrl);
        }
      }
    }
    prevCoverOpenRef.current = coverOpen;
  }, [coverOpen, activeNoteId, pages, loadInkIntoCanvas]);

  const handleUndo = useCallback(() => {
    const c = inkCanvasRef.current;
    if (!c) return;
    if (undoStackRef.current.length === 0) {
      const ctx = c.getContext('2d');
      ctx?.clearRect(0, 0, c.width, c.height);
      return;
    }
    const prevUrl = undoStackRef.current.pop();
    redoStackRef.current = [...redoStackRef.current.slice(-19), c.toDataURL('image/png')];
    restoreSnapshotToCanvas(prevUrl);
    setHasUnsavedChanges(true);
  }, [restoreSnapshotToCanvas]);

  const handleRedo = useCallback(() => {
    const c = inkCanvasRef.current;
    if (!c || redoStackRef.current.length === 0) return;
    const nextUrl = redoStackRef.current.pop();
    undoStackRef.current = [...undoStackRef.current.slice(-19), c.toDataURL('image/png')];
    restoreSnapshotToCanvas(nextUrl);
    setHasUnsavedChanges(true);
  }, [restoreSnapshotToCanvas]);

  // Spacebar hold-to-write in Camera mode + Ctrl+Z / Ctrl+Shift+Z shortcuts
  useEffect(() => {
    if (!coverOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTextInput =
        target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

      if (cameraOn && e.code === 'Space' && !isTextInput) {
        e.preventDefault();
        if (!e.repeat) setHoldToWrite(true);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && !isTextInput) {
        if (e.key.toLowerCase() === 'z' && e.shiftKey) {
          e.preventDefault();
          handleRedo();
        } else if (e.key.toLowerCase() === 'z') {
          e.preventDefault();
          handleUndo();
        } else if (e.key.toLowerCase() === 'y') {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setHoldToWrite(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [coverOpen, cameraOn, handleUndo, handleRedo]);

  const handState = useHandGesture({
    enabled: coverOpen && cameraOn,
    videoRef,
    overlayCanvasRef: handOverlayRef,
    onPointerFrame: (hs) => {
      const cursorEl = handCursorElRef.current;
      if (!hs.active) {
        if (cursorEl) cursorEl.style.opacity = '0';
        lastHandPtRef.current = null;
        return;
      }

      const px = hs.x * CANVAS_W;
      const py = hs.y * CANVAS_H;
      const effectiveWriting =
        hs.gesture === 'write' || hs.gesture === 'erase' || (holdToWriteRef.current && hs.gesture !== 'pause');

      if (cursorEl) {
        cursorEl.style.opacity = '1';
        cursorEl.style.left = `${(hs.x * 100).toFixed(2)}%`;
        cursorEl.style.top = `${(hs.y * 100).toFixed(2)}%`;
        cursorEl.dataset.mode = hs.gesture === 'erase' ? 'erase' : effectiveWriting ? 'write' : 'hover';
      }

      const prev = lastHandPtRef.current;
      if (effectiveWriting) {
        const mode: ToolMode =
          hs.gesture === 'erase' ? 'eraser' : tool === 'eraser' ? 'pen' : tool;

        if (!prev || !prev.writing) {
          const now = performance.now();
          if (now - lastGestureSnapshotAtRef.current > 350) {
            pushUndoSnapshot();
            lastGestureSnapshotAtRef.current = now;
          }
          drawDotOrLine({ x: px, y: py }, { x: px + 0.1, y: py + 0.1 }, mode, inkColor, strokeWidth);
          setHasUnsavedChanges(true);
        } else {
          const jump = Math.hypot(px - prev.x, py - prev.y);
          // Prevent sudden tracking teleports from scribbling across the whole sheet
          if (jump <= 140) {
            drawDotOrLine({ x: prev.x, y: prev.y }, { x: px, y: py }, mode, inkColor, strokeWidth);
            setHasUnsavedChanges(true);
          }
        }
      }

      lastHandPtRef.current = { x: px, y: py, writing: effectiveWriting };
    },
  });

  const getCanvasPoint = (clientX: number, clientY: number) => {
    const c = inkCanvasRef.current;
    if (!c) return { x: 0, y: 0 };
    const rect = c.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * CANVAS_W,
      y: ((clientY - rect.top) / rect.height) * CANVAS_H,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (stylusOnly && e.pointerType === 'touch') {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    pushUndoSnapshot();
    const pt = getCanvasPoint(e.clientX, e.clientY);
    isDrawingMouseRef.current = true;
    strokePointsRef.current = [pt, pt];
    const pressureWidth =
      e.pointerType === 'pen' && e.pressure > 0
        ? Math.max(1.2, strokeWidth * (0.65 + e.pressure * 0.7))
        : strokeWidth;
    drawDotOrLine(pt, { x: pt.x + 0.1, y: pt.y + 0.1 }, tool, inkColor, pressureWidth);
    setHasUnsavedChanges(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingMouseRef.current) return;
    if (stylusOnly && e.pointerType === 'touch') return;

    const nativeEvents =
      'getCoalescedEvents' in e.nativeEvent && typeof e.nativeEvent.getCoalescedEvents === 'function'
        ? e.nativeEvent.getCoalescedEvents()
        : [e.nativeEvent];

    const events = nativeEvents.length > 0 ? nativeEvents : [e.nativeEvent];
    for (const ev of events) {
      const pt = getCanvasPoint(ev.clientX, ev.clientY);
      const pts = strokePointsRef.current;
      const prev = pts[pts.length - 1];
      if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < 0.75) {
        continue;
      }
      const pressureWidth =
        ev.pointerType === 'pen' && ev.pressure > 0
          ? Math.max(1.2, strokeWidth * (0.65 + ev.pressure * 0.7))
          : strokeWidth;

      if (pts.length >= 2) {
        const p0 = pts[pts.length - 2];
        const p1 = pts[pts.length - 1];
        drawSmoothSegment(p0, p1, pt, tool, inkColor, pressureWidth);
      } else if (prev) {
        drawDotOrLine(prev, pt, tool, inkColor, pressureWidth);
      }
      pts.push(pt);
    }
  };

  const handlePointerUp = () => {
    if (!isDrawingMouseRef.current) return;
    const pts = strokePointsRef.current;
    if (pts.length >= 2) {
      const last = pts[pts.length - 1];
      const prev = pts[pts.length - 2];
      drawDotOrLine({ x: (prev.x + last.x) / 2, y: (prev.y + last.y) / 2 }, last, tool, inkColor, strokeWidth);
    }
    isDrawingMouseRef.current = false;
    strokePointsRef.current = [];
  };

  const handleClear = () => {
    pushUndoSnapshot();
    const c = inkCanvasRef.current;
    const ctx = c?.getContext('2d');
    ctx?.clearRect(0, 0, CANVAS_W, CANVAS_H);
    setHasUnsavedChanges(true);
    setAiPreview(null);
  };

  const handleNewPage = () => {
    setActiveNoteId(null);
    setTitle(`Page ${pages.length + 1} — ${new Date().toLocaleDateString('en-IN')}`);
    setTextNotes('');
    setAiPreview(null);
    const c = inkCanvasRef.current;
    c?.getContext('2d')?.clearRect(0, 0, CANVAS_W, CANVAS_H);
    undoStackRef.current = [];
    redoStackRef.current = [];
    pendingInkToLoadRef.current = '';
    setHasUnsavedChanges(false);
    setStatusMsg('Naya copy page ready hai — ab likhna shuru karo!');
  };

  const composeFlatPageCanvas = (): HTMLCanvasElement => {
    const out = document.createElement('canvas');
    out.width = CANVAS_W;
    out.height = CANVAS_H;
    const ctx = out.getContext('2d')!;

    ctx.fillStyle = '#fcf9f0';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    if (paperStyle === 'ruled') {
      ctx.strokeStyle = '#cbdcf7';
      ctx.lineWidth = 1.2;
      for (let y = 76; y < CANVAS_H - 20; y += 36) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(CANVAS_W, y);
        ctx.stroke();
      }
      ctx.strokeStyle = '#ef9a9a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(96, 0);
      ctx.lineTo(96, CANVAS_H);
      ctx.moveTo(101, 0);
      ctx.lineTo(101, CANVAS_H);
      ctx.stroke();
    } else if (paperStyle === 'grid') {
      ctx.strokeStyle = '#dbe7f3';
      ctx.lineWidth = 1;
      for (let x = 32; x < CANVAS_W; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, CANVAS_H);
        ctx.stroke();
      }
      for (let y = 32; y < CANVAS_H; y += 32) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(CANVAS_W, y);
        ctx.stroke();
      }
    }

    ctx.fillStyle = '#64748b';
    ctx.font = '600 14px monospace';
    ctx.fillText(`π Crater Copy · ${title} · ${student.name} (Class ${student.class})`, 114, 46);

    if (inkCanvasRef.current) {
      ctx.drawImage(inkCanvasRef.current, 0, 0);
    }
    return out;
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    setStatusMsg(null);
    try {
      const inkDataUrl = inkCanvasRef.current?.toDataURL('image/png') || '';
      const res = await api.saveNote({
        ...(activeNoteId ? { id: activeNoteId } : {}),
        title: title.trim() || 'Untitled Page',
        paperStyle,
        inkDataUrl,
        textNotes,
      });

      await syncNoteToFirestore({
        id: res.note.id,
        title: res.note.title,
        paperStyle: res.note.paperStyle,
        inkDataUrl: res.note.inkDataUrl,
        textNotes: res.note.textNotes,
      }).catch(() => {});

      setActiveNoteId(res.note.id);
      setHasUnsavedChanges(false);
      setPages((prev) => {
        const filtered = prev.filter((p) => p.id !== res.note.id);
        const next = [res.note, ...filtered];
        onNotesCountChange?.(next.length);
        return next;
      });
      setStatusMsg('Copy page cloud + server par save ho gaya!');
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePage = async (noteId: string) => {
    try {
      await api.deleteNote(noteId);
      await deleteNoteFromFirestore(noteId).catch(() => {});
      setPages((prev) => {
        const next = prev.filter((p) => p.id !== noteId);
        onNotesCountChange?.(next.length);
        if (activeNoteId === noteId) {
          if (next.length > 0) selectPage(next[0]);
          else handleNewPage();
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    }
  };

  const handleExportPdf = () => {
    const flat = composeFlatPageCanvas();
    const imgData = flat.toDataURL('image/png');
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const pw = pdf.internal.pageSize.getWidth();
    const ph = pdf.internal.pageSize.getHeight();
    pdf.addImage(imgData, 'PNG', 20, 20, pw - 40, ph - 60);
    if (textNotes.trim()) {
      pdf.setFontSize(10);
      pdf.text(`Notes: ${textNotes.trim().slice(0, 140)}`, 24, ph - 20);
    }
    pdf.save(`pi-crater-copy-${title.toLowerCase().replace(/\s+/g, '-')}.pdf`);
  };

  const handleDownloadPng = () => {
    const flat = composeFlatPageCanvas();
    const link = document.createElement('a');
    link.href = flat.toDataURL('image/png');
    link.download = `pi-crater-copy-${title.toLowerCase().replace(/\s+/g, '-')}.png`;
    link.click();
  };

  const handleHandwritingAi = async (mode: 'transcribe' | 'solve') => {
    if (ocrLoading) return;
    setOcrLoading(mode);
    setError(null);
    setStatusMsg(null);
    try {
      const flat = composeFlatPageCanvas();
      const base64 = (flat.toDataURL('image/png').split(',')[1] || '').trim();
      const res = await api.readHandwriting({
        image: { mimeType: 'image/png', base64 },
        mode,
        language: student.preferredLanguage,
      });
      if (typeof res.tokensRemaining === 'number') {
        onTokensUpdated?.(res.tokensRemaining);
      }
      setAiPreview({ mode, text: res.text });
      if (mode === 'transcribe' && !res.text.includes('likhawat nahi mili')) {
        setTextNotes((prev) => {
          const clean = res.text.trim();
          return prev.trim() ? `${prev.trim()}\n\n${clean}` : clean;
        });
        setHasUnsavedChanges(true);
        setStatusMsg('Handwriting padh kar neeche Text Notes me add kar di gayi hai!');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setOcrLoading(null);
    }
  };

  const handlePiCheck = () => {
    const flat = composeFlatPageCanvas();
    const dataUrl = flat.toDataURL('image/png');
    const base64 = dataUrl.split(',')[1] || '';
    onCheckWithPi(base64, title, textNotes);
  };

  const switchWriteMode = (nextMode: WriteMode) => {
    setWriteMode(nextMode);
    if (nextMode === 'camera') {
      setCameraOn(true);
    } else {
      setCameraOn(false);
      setHoldToWrite(false);
    }
  };

  const gestureBadge: Record<HandGestureMode, string> = {
    idle: 'Camera Ready',
    write: 'Writing Mode',
    hover: holdToWrite ? 'Hold-Write ON' : 'Cursor Move',
    erase: 'Eraser Mode',
    pause: 'Paused',
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-5 pb-24">
      {!coverOpen ? (
        /* ---------- REALISTIC CLOSED π CRATER HARDCOVER COPY ---------- */
        <div className="flex flex-col items-center justify-center py-6">
          <div className="mb-5 text-center">
            <span className="font-mono-ui text-xs tracking-widest text-[#aa88ff]">
              Handwriting &amp; Camera Air-Write Digital Copy
            </span>
            <h2 className="mt-1 text-2xl font-extrabold text-white md:text-3xl">
              {student.name}&apos;s π Crater Notebook
            </h2>
            <p className="mt-1 text-xs text-slate-300">
              Cover par etched <strong className="text-[#dcd0ff]">π</strong> crater ko click karke apni copy kholo
            </p>
          </div>

          <button
            type="button"
            onClick={() => setCoverOpen(true)}
            className="group relative flex h-[470px] w-full max-w-[355px] cursor-pointer flex-col justify-between overflow-hidden rounded-r-3xl rounded-l-lg border border-white/20 bg-gradient-to-br from-[#171b2d] via-[#0d101d] to-[#06080f] p-7 text-left shadow-[24px_26px_60px_rgba(0,0,0,0.85),-6px_0_18px_rgba(91,91,255,0.2)] transition-all duration-300 hover:-translate-y-1.5 hover:border-[#aa88ff]/60"
          >
            {/* Stitched Left Spine Binding */}
            <div
              aria-hidden="true"
              className="absolute bottom-0 left-0 top-0 w-7 border-r border-white/15 bg-gradient-to-r from-[#04050a] via-[#1b1f3b] to-[#0a0c18]"
            />
            <div
              aria-hidden="true"
              className="absolute bottom-4 left-2.5 top-4 w-px border-l border-dashed border-[#aa88ff]/40"
            />

            {/* Top Cover Metadata (Unboxed typographic hierarchy) */}
            <div className="relative z-10 flex items-center justify-between pl-6 font-mono-ui text-[11px] text-slate-300">
              <span>NCERT Edition</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#dcd0ff] tabular-nums">{pages.length} Pages</span>
            </div>

            {/* CENTER CRATER WITH ETCHED GLOWING π */}
            <div className="relative z-10 mx-auto my-auto flex items-center justify-center pl-5">
              <div
                className="relative flex h-48 w-48 items-center justify-center rounded-full border border-[#aa88ff]/35 shadow-[inset_10px_14px_28px_rgba(0,0,0,0.95),inset_-8px_-8px_22px_rgba(170,136,255,0.22),0_0_45px_rgba(91,91,255,0.28)] transition-transform duration-300 group-hover:scale-105"
                style={{
                  background:
                    'radial-gradient(circle at 38% 35%, #06070d 0%, #101326 48%, #1e2345 78%, #2e3263 100%)',
                }}
              >
                <div className="flex h-36 w-36 items-center justify-center rounded-full border border-white/10 shadow-[inset_0_8px_18px_rgba(0,0,0,0.9)]">
                  <span
                    className="select-none font-serif text-[88px] font-bold leading-none text-[#dcd0ff] transition-colors duration-300 group-hover:text-white"
                    style={{ textShadow: '0 4px 12px rgba(0,0,0,0.9), 0 0 28px rgba(91,91,255,0.85)' }}
                  >
                    π
                  </span>
                </div>
              </div>
            </div>

            {/* Engraved Nameplate */}
            <div className="relative z-10 ml-6 rounded-2xl border border-white/15 bg-black/55 p-3.5">
              <div className="text-sm font-extrabold text-white">{student.name}</div>
              <div className="mt-0.5 flex items-center justify-between text-[11px] text-slate-300">
                <span>
                  Class {student.class} · {student.school}
                </span>
                <span className="font-mono-ui font-bold text-[#aa88ff] group-hover:text-white">
                  Open →
                </span>
              </div>
            </div>
          </button>
        </div>
      ) : (
        /* ---------- OPEN NOTEBOOK STUDIO ---------- */
        <div className="space-y-4">
          {/* Top Notebook Control Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/12 bg-[#12152e] px-4 py-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setCameraOn(false);
                  setHoldToWrite(false);
                  setCoverOpen(false);
                }}
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
              >
                <BookOpen className="h-3.5 w-3.5 text-[#aa88ff]" />
                <span>Cover Band Karo</span>
              </button>

              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setHasUnsavedChanges(true);
                }}
                maxLength={80}
                aria-label="Notebook page title"
                className="min-h-10 w-52 rounded-xl border border-white/15 bg-black/40 px-3 py-1.5 text-xs font-bold text-white focus:border-[#aa88ff] focus:outline-none sm:w-64"
              />

              <span className="font-mono-ui text-[11px] text-slate-400">
                {hasUnsavedChanges ? 'Unsaved changes' : 'Saved'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Hand Mode Segmented Switch */}
              <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-black/35 p-1">
                <button
                  type="button"
                  onClick={() => switchWriteMode('hand')}
                  className={`inline-flex min-h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    writeMode === 'hand'
                      ? 'bg-[#5b5bff] text-white'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <PenTool className="h-3.5 w-3.5" />
                  <span>Hand / Finger Pen</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchWriteMode(cameraOn ? 'hand' : 'camera')}
                  className={`inline-flex min-h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    cameraOn
                      ? 'bg-emerald-500 text-black'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {cameraOn ? <CameraOff className="h-3.5 w-3.5" /> : <Camera className="h-3.5 w-3.5" />}
                  <span>{cameraOn ? 'Camera Hand ON' : 'Camera Air-Write'}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => void handleHandwritingAi('transcribe')}
                disabled={ocrLoading !== null}
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#aa88ff]/40 bg-[#5b5bff]/20 px-3.5 py-2 text-xs font-bold text-[#dcd0ff] hover:bg-[#5b5bff]/35 disabled:opacity-60"
              >
                <ScanText className="h-3.5 w-3.5" />
                <span>{ocrLoading === 'transcribe' ? 'Reading...' : 'Handwriting → Text'}</span>
              </button>

              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={saving}
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#5b5bff] px-4 py-2 text-xs font-bold text-white hover:bg-[#4949e0] disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? 'Saving...' : 'Save Page'}</span>
              </button>

              <button
                type="button"
                onClick={handleExportPdf}
                title="Download PDF"
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
              >
                <Download className="h-3.5 w-3.5" />
                <span>PDF</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadPng}
                title="Download PNG Image"
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10"
              >
                <ImageDown className="h-3.5 w-3.5" />
                <span>PNG</span>
              </button>

              <button
                type="button"
                onClick={handlePiCheck}
                className="inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#aa88ff] px-3.5 py-2 text-xs font-bold text-black hover:brightness-110"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Pi se Check Karao</span>
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-4 py-2.5 text-xs text-rose-100">
              {error}
            </div>
          )}
          {statusMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-4 py-2.5 text-xs text-emerald-200">
              <Check className="h-4 w-4 shrink-0" />
              <span>{statusMsg}</span>
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-12">
            {/* Left Sidebar: Copy Tools + Camera PIP + Saved Copy Index */}
            <aside className="space-y-4 lg:col-span-3">
              {/* Drawing Tools */}
              <div className="space-y-3 rounded-2xl border border-white/12 bg-[#12152e] p-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono-ui text-[11px] uppercase tracking-wider text-[#aa88ff]">
                    Copy Pen Tools
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={handleUndo}
                      title="Undo (Ctrl+Z)"
                      aria-label="Undo"
                      className="rounded-lg bg-white/5 p-2 text-slate-300 hover:bg-white/15"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleRedo}
                      title="Redo (Ctrl+Y)"
                      aria-label="Redo"
                      className="rounded-lg bg-white/5 p-2 text-slate-300 hover:bg-white/15"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleClear}
                      title="Clear Page"
                      aria-label="Clear Page"
                      className="rounded-lg bg-white/5 p-2 text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'pen' as ToolMode, label: 'Pen', icon: <PenTool className="h-3.5 w-3.5" /> },
                    {
                      id: 'highlighter' as ToolMode,
                      label: 'Marker',
                      icon: <Highlighter className="h-3.5 w-3.5" />,
                    },
                    { id: 'eraser' as ToolMode, label: 'Eraser', icon: <Eraser className="h-3.5 w-3.5" /> },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTool(t.id)}
                      className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-semibold transition ${
                        tool === t.id
                          ? 'bg-[#5b5bff] text-white'
                          : 'bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {t.icon}
                      <span>{t.label}</span>
                    </button>
                  ))}
                </div>

                {/* Ink Color Dots */}
                <div className="flex items-center justify-between gap-1.5 pt-1">
                  {INK_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setInkColor(c.hex);
                        if (tool === 'eraser') setTool('pen');
                      }}
                      title={c.label}
                      aria-label={c.label}
                      className={`h-8 w-8 rounded-full border-2 transition ${
                        inkColor === c.hex ? 'scale-110 border-white' : 'border-white/20'
                      }`}
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                </div>

                <div>
                  <div className="flex justify-between text-[11px] text-slate-300">
                    <span>Nib Size</span>
                    <span className="font-mono-ui tabular-nums">{strokeWidth} px</span>
                  </div>
                  <input
                    type="range"
                    min={1.5}
                    max={10}
                    step={0.5}
                    value={strokeWidth}
                    onChange={(e) => setStrokeWidth(Number(e.target.value))}
                    aria-label="Pen nib size"
                    className="w-full accent-[#aa88ff]"
                  />
                </div>

                {/* Paper Type */}
                <div className="grid grid-cols-3 gap-1.5 pt-1">
                  {(['ruled', 'grid', 'blank'] as PaperStyle[]).map((style) => (
                    <button
                      key={style}
                      type="button"
                      onClick={() => {
                        setPaperStyle(style);
                        setHasUnsavedChanges(true);
                      }}
                      className={`min-h-9 rounded-xl py-1.5 text-[11px] font-semibold capitalize ${
                        paperStyle === style
                          ? 'bg-[#aa88ff] text-black'
                          : 'bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {style}
                    </button>
                  ))}
                </div>

                {/* Palm Rejection & Solve Handwritten Actions */}
                <div className="space-y-2 border-t border-white/10 pt-2.5">
                  <button
                    type="button"
                    onClick={() => setStylusOnly((v) => !v)}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-[11px] font-medium transition ${
                      stylusOnly
                        ? 'border-[#aa88ff]/60 bg-[#5b5bff]/20 text-white'
                        : 'border-white/10 bg-black/25 text-slate-300 hover:bg-white/5'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#aa88ff]" />
                      <span>Palm Reject (Stylus Only)</span>
                    </span>
                    <span className="font-mono-ui text-[10px]">{stylusOnly ? 'ON' : 'OFF'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={ocrLoading !== null}
                    onClick={() => void handleHandwritingAi('solve')}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-[#dcd0ff] hover:bg-white/15 disabled:opacity-50"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{ocrLoading === 'solve' ? 'Solving...' : 'Written Q Solve Karo'}</span>
                  </button>
                </div>
              </div>

              {/* Hand Gesture Live Camera PIP */}
              {cameraOn && (
                <div className="space-y-2.5 rounded-2xl border border-emerald-400/35 bg-[#0e1424] p-3">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-bold text-emerald-300">
                      <Hand className="h-3.5 w-3.5" />
                      <span>{gestureBadge[handState.gesture]}</span>
                    </span>
                    <span className="font-mono-ui text-[10px] text-slate-400">
                      {handState.engine.toUpperCase()}
                    </span>
                  </div>

                  <div className="relative overflow-hidden rounded-xl border border-white/15 bg-black aspect-[4/3]">
                    <video
                      ref={videoRef}
                      playsInline
                      muted
                      className="h-full w-full -scale-x-100 object-cover opacity-85"
                    />
                    <canvas
                      ref={handOverlayRef}
                      width={240}
                      height={180}
                      className="pointer-events-none absolute inset-0 h-full w-full"
                    />
                  </div>

                  <button
                    type="button"
                    onPointerDown={() => setHoldToWrite(true)}
                    onPointerUp={() => setHoldToWrite(false)}
                    onPointerLeave={() => setHoldToWrite(false)}
                    className={`w-full rounded-xl py-2 text-xs font-bold transition ${
                      holdToWrite
                        ? 'bg-emerald-500 text-black'
                        : 'border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                    }`}
                  >
                    {holdToWrite ? 'Writing Active — Move Hand' : 'Hold to Write (ya Spacebar)'}
                  </button>

                  <p className="text-[11px] leading-relaxed text-slate-300">
                    {handState.statusMessage ||
                      '1 Finger / Pinch = Write · 2 Fingers = Move · Fist = Erase · Spacebar = Hold Write'}
                  </p>
                </div>
              )}

              {/* Saved Pages Index */}
              <div className="rounded-2xl border border-white/12 bg-[#12152e] p-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <span className="font-mono-ui text-[11px] uppercase tracking-wider text-[#aa88ff]">
                    Saved Copy Pages ({pages.length})
                  </span>
                  <button
                    type="button"
                    onClick={handleNewPage}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#5b5bff] px-2.5 py-1 text-[11px] font-bold text-white"
                  >
                    <Plus className="h-3 w-3" />
                    <span>New</span>
                  </button>
                </div>

                {loading ? (
                  <p className="text-xs text-slate-400">Pages load ho rahe hain...</p>
                ) : pages.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Pehla note haath se likhkar &quot;Save Page&quot; dabao!
                  </p>
                ) : (
                  <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                    {pages.map((pg) => (
                      <div
                        key={pg.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                          activeNoteId === pg.id
                            ? 'border-[#aa88ff] bg-[#5b5bff]/20 text-white'
                            : 'border-white/10 bg-black/25 text-slate-300 hover:border-white/25'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => selectPage(pg)}
                          className="min-w-0 flex-1 truncate text-left font-medium"
                        >
                          <FileText className="mr-1.5 inline h-3 w-3 text-[#aa88ff]" />
                          {pg.title}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeletePage(pg.id)}
                          aria-label={`Delete ${pg.title}`}
                          className="text-slate-400 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </aside>

            {/* Right Main Copy Sheet */}
            <div className="space-y-3 lg:col-span-9">
              <div className="relative overflow-hidden rounded-2xl border border-[#dcd0ff]/25 bg-[#fcf9f0] shadow-[0_24px_60px_rgba(0,0,0,0.75)]">
                {/* Realistic Spiral Holes / Spine Strip */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-0 left-0 top-0 z-10 flex w-7 flex-col justify-around border-r border-slate-300/80 bg-[#f4efe0] py-4"
                >
                  {Array.from({ length: 14 }).map((_, i) => (
                    <span
                      key={i}
                      className="mx-auto h-3 w-3 rounded-full border border-slate-400/70 bg-[#14172b] shadow-inner"
                    />
                  ))}
                </div>

                {/* Paper Ruling Layer */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={
                    paperStyle === 'ruled'
                      ? {
                          backgroundImage:
                            'repeating-linear-gradient(to bottom, transparent 0px, transparent 35px, #cbdcf7 35px, #cbdcf7 36px)',
                          backgroundPositionY: '40px',
                        }
                      : paperStyle === 'grid'
                        ? {
                            backgroundImage:
                              'linear-gradient(to right, #dbe7f3 1px, transparent 1px), linear-gradient(to bottom, #dbe7f3 1px, transparent 1px)',
                            backgroundSize: '32px 32px',
                          }
                        : undefined
                  }
                />

                {/* Authentic Red Margin Line on Ruled Paper */}
                {paperStyle === 'ruled' && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0 left-[92px] top-0 w-1 border-l border-r border-rose-300/90"
                  />
                )}

                {/* Copy Header Line */}
                <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-slate-300/60 bg-[#fcf9f0]/90 px-12 py-2 text-[11px] font-mono-ui text-slate-600">
                  <span>
                    π Crater Copy · {student.name} ·{' '}
                    {cameraOn ? 'Camera Hand Mode' : stylusOnly ? 'Stylus Ink Mode' : 'Finger & Pen Handwriting'}
                  </span>
                  <span>{new Date().toLocaleDateString('en-IN')}</span>
                </div>

                {/* Drawing Ink Canvas */}
                <div className="relative aspect-[1040/720] w-full">
                  <canvas
                    ref={inkCanvasRef}
                    width={CANVAS_W}
                    height={CANVAS_H}
                    onPointerDown={handlePointerDown}
                    onPointerMove={handlePointerMove}
                    onPointerUp={handlePointerUp}
                    onPointerCancel={handlePointerUp}
                    onPointerLeave={handlePointerUp}
                    className={`relative z-10 h-full w-full cursor-crosshair ${
                      stylusOnly ? 'touch-pan-y' : 'touch-none'
                    }`}
                  />

                  {/* Zero-Lag DOM Hand Pointer Reticle (updated via ref without re-renders) */}
                  {cameraOn && (
                    <div
                      ref={handCursorElRef}
                      aria-hidden="true"
                      style={{ opacity: 0, left: '50%', top: '50%' }}
                      className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2"
                    >
                      <div
                        className={`h-6 w-6 rounded-full border-2 shadow-lg transition-transform duration-75 ${
                          holdToWrite || handState.gesture === 'write'
                            ? 'scale-90 border-emerald-600 bg-emerald-400/35'
                            : handState.gesture === 'erase'
                              ? 'scale-125 border-rose-600 bg-rose-400/35'
                              : 'scale-100 border-[#5b5bff] bg-[#aa88ff]/25'
                        }`}
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Inline Handwriting OCR / Solve Result */}
              {aiPreview && (
                <div className="rounded-2xl border border-[#aa88ff]/35 bg-[#12152e] p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#dcd0ff]">
                      {aiPreview.mode === 'solve'
                        ? 'Pi Notebook Solution'
                        : 'Recognized Handwriting Text'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setAiPreview(null)}
                      className="text-slate-400 hover:text-white"
                    >
                      Close
                    </button>
                  </div>
                  <div className="whitespace-pre-wrap text-xs leading-relaxed text-slate-200">
                    {aiPreview.text}
                  </div>
                </div>
              )}

              {/* Typed Quick Margin / Formula Notes Box */}
              <div className="rounded-2xl border border-white/12 bg-[#12152e] p-4">
                <label className="mb-1.5 block font-mono-ui text-[11px] uppercase tracking-wider text-[#aa88ff]">
                  Typed Summary &amp; Recognized Handwriting (Synced with Page)
                </label>
                <textarea
                  rows={3}
                  value={textNotes}
                  onChange={(e) => {
                    setTextNotes(e.target.value);
                    setHasUnsavedChanges(true);
                  }}
                  maxLength={10000}
                  placeholder="Yahan typed formulas likho ya upar 'Handwriting → Text' dabakar copy ki likhawat yahan convert karo..."
                  className="w-full rounded-xl border border-white/15 bg-black/40 px-4 py-2.5 text-xs text-white placeholder:text-slate-400 focus:border-[#aa88ff] focus:outline-none"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
