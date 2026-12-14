import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Delete,
  History,
  Mic,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { syncActivityToFirestore } from '../services/firebaseDb';
import {
  type AngleMode,
  CalcError,
  type UnitCategory,
  UNIT_FACTORS,
  convertUnit,
  decimalToDMS,
  evaluateExpression,
  formatNumber,
  gcdInt,
  isPrime,
  lcmInt,
  primeFactorisation,
  solveLinear,
  solveQuadratic,
  solveSimultaneous,
} from '../calc/engine';
import { STRINGS } from '../strings';
import {
  getSpeechRecognitionCtor,
  parseVoiceCalcExpression,
  speakHinglish,
} from '../utils/voice';

interface ScientificCalculatorProps {
  initialExpression?: string;
  isDrawer?: boolean;
  onClose?: () => void;
  onTokensUpdated?: (tokensRemaining: number) => void;
}

const SCIENCE_CONSTANTS = [
  { name: 'Speed of light (c)', symbol: '299792458', unit: 'm/s' },
  { name: 'Gravity (g)', symbol: '9.8', unit: 'm/s²' },
  { name: 'Avogadro (Nₐ)', symbol: '6.022e23', unit: 'mol⁻¹' },
  { name: 'Planck (h)', symbol: '6.626e-34', unit: 'J·s' },
  { name: 'Gas constant (R)', symbol: '8.314', unit: 'J/(mol·K)' },
];

const FIRST_20_ELEMENTS = [
  '1. H (1.008)', '2. He (4.00)', '3. Li (6.94)', '4. Be (9.01)', '5. B (10.81)',
  '6. C (12.01)', '7. N (14.01)', '8. O (16.00)', '9. F (19.00)', '10. Ne (20.18)',
  '11. Na (22.99)', '12. Mg (24.31)', '13. Al (26.98)', '14. Si (28.09)', '15. P (30.97)',
  '16. S (32.07)', '17. Cl (35.45)', '18. Ar (39.95)', '19. K (39.10)', '20. Ca (40.08)',
];

const HINGLISH_TIPS = [
  'Tip: DEG mode me sin(30) = 0.5 hota hai, RAD me sin(π/6) = 0.5!',
  'Tip: S⇔D button dabake fraction (1/2) aur decimal (0.5) ke beech switch karo.',
  'Tip: Implicit multiplication chalti hai — seedhe 2π ya 3(4+5) likh sakte ho!',
  'Tip: Quadratic solver me "Steps dikhao" dabao aur discriminant samjho.',
];

export const ScientificCalculator: React.FC<ScientificCalculatorProps> = ({
  initialExpression,
  isDrawer = false,
  onClose,
  onTokensUpdated,
}) => {
  const [tab, setTab] = useState<'calc' | 'convert' | 'solve' | 'helpers' | 'constants'>('calc');
  const [expr, setExpr] = useState(initialExpression || '');
  const [angleMode, setAngleMode] = useState<AngleMode>('DEG');
  const [shift, setShift] = useState(false);
  const [showFraction, setShowFraction] = useState(true);
  const [resultText, setResultText] = useState('0');
  const [fractionText, setFractionText] = useState<string | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [ans, setAns] = useState(0);
  const [memory, setMemory] = useState(0);
  const [vars, setVars] = useState<Record<string, number>>({ A: 0, B: 0, C: 0, D: 0, E: 0, F: 0 });
  const [stoPending, setStoPending] = useState(false);
  const [rclPending, setRclPending] = useState(false);
  const [history, setHistory] = useState<Array<{ expression: string; result: string; timestamp: string }>>([]);
  const [showHistory, setShowHistory] = useState(false);

  // AI Explain state
  const [aiExplain, setAiExplain] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  // Unit converter state
  const [unitCat, setUnitCat] = useState<UnitCategory>('length');
  const [unitVal, setUnitVal] = useState('1');
  const [unitFrom, setUnitFrom] = useState('m');
  const [unitTo, setUnitTo] = useState('cm');

  // Solver state
  const [solverKind, setSolverKind] = useState<
    'linear' | 'quadratic' | 'simultaneous' | 'percent' | 'ratio' | 'si' | 'ci' | 'profit' | 'avg' | 'sdt'
  >('quadratic');
  const [sInputs, setSInputs] = useState<Record<string, string>>({
    a: '1', b: '-5', c: '6',
    a1: '2', b1: '3', c1: '13', a2: '1', b2: '-1', c2: '-1',
    p: '1000', r: '10', t: '2', cp: '500', sp: '600',
    list: '10, 20, 30, 40', dist: '120', time: '2', part: '45', total: '60',
  });
  const [solverResult, setSolverResult] = useState<{ title: string; steps: string[] } | null>(null);

  // Maths helpers state
  const [helperA, setHelperA] = useState('24');
  const [helperB, setHelperB] = useState('36');
  const [helperOutput, setHelperOutput] = useState<string>('');

  const inputRef = useRef<HTMLInputElement>(null);
  const startTimeRef = useRef(Date.now());

  useEffect(() => {
    if (initialExpression) {
      setExpr(initialExpression);
    }
  }, [initialExpression]);

  const tipOfTheDay = useMemo(
    () => HINGLISH_TIPS[new Date().getDate() % HINGLISH_TIPS.length],
    [],
  );

  const syncUsage = useCallback(
    (newHistory: Array<{ expression: string; result: string; timestamp: string }>, solversDelta = 0) => {
      const mins = Math.max(0.1, (Date.now() - startTimeRef.current) / 60000);
      const roundedMins = Number(mins.toFixed(2));
      startTimeRef.current = Date.now();
      api
        .trackCalculator({
          calculations: solversDelta === 0 ? 1 : 0,
          solversUsed: solversDelta,
          minutes: roundedMins,
          history: newHistory.slice(0, 50),
        })
        .catch(() => {});
      syncActivityToFirestore('calculator', 'scientific', roundedMins, 1).catch(() => {});
    },
    [],
  );

  const handleEvaluate = useCallback(() => {
    const trimmed = expr.trim();
    if (!trimmed) return;
    try {
      const res = evaluateExpression(trimmed, { angleMode, ans, vars });
      setErrorText(null);
      setResultText(res.formatted);
      setFractionText(res.fractionFormatted);
      setAns(res.value);
      const entry = {
        expression: trimmed,
        result: res.formatted,
        timestamp: new Date().toISOString(),
      };
      setHistory((prev) => {
        const next = [entry, ...prev].slice(0, 50);
        syncUsage(next, 0);
        return next;
      });
    } catch (err) {
      if (err instanceof CalcError) {
        setErrorText(err.message);
        if (inputRef.current) {
          inputRef.current.focus();
          inputRef.current.setSelectionRange(err.position, err.position);
        }
      } else {
        setErrorText('Syntax error — expression check karo.');
      }
    }
  }, [expr, angleMode, ans, vars, syncUsage]);

  const insertToken = (tok: string) => {
    setErrorText(null);
    if (stoPending && /^[A-F]$/.test(tok)) {
      const val = Number(resultText);
      if (Number.isFinite(val)) {
        setVars((v) => ({ ...v, [tok]: val }));
      }
      setStoPending(false);
      return;
    }
    if (rclPending && /^[A-F]$/.test(tok)) {
      setExpr((prev) => prev + tok);
      setRclPending(false);
      return;
    }
    setExpr((prev) => prev + tok);
  };

  // Keyboard support on desktop when Calc tab is open
  useEffect(() => {
    if (tab !== 'calc') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === 'INPUT' && document.activeElement !== inputRef.current) {
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        handleEvaluate();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tab, handleEvaluate]);

  const handleVoiceCalc = () => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setErrorText(STRINGS.errors.voiceUnsupported);
      return;
    }
    const rec = new Ctor();
    rec.lang = 'hi-IN';
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const spoken = ev.results[0]?.[0]?.transcript ?? '';
      const parsed = parseVoiceCalcExpression(spoken);
      if (parsed) {
        setExpr(parsed);
        setErrorText(null);
      } else {
        setErrorText(`"${spoken}" ko math me convert nahi kar paaye.`);
      }
    };
    rec.onerror = () => setErrorText(STRINGS.errors.micDenied);
    try {
      rec.start();
    } catch {
      // ignore
    }
  };

  const handlePiExplain = async () => {
    setAiLoading(true);
    setAiExplain(null);
    try {
      const { explanation, tokensRemaining } = await api.explain('calculator', {
        expression: expr || resultText,
        result: resultText,
        angleMode,
        solverResult,
      });
      setAiExplain(explanation);
      if (typeof tokensRemaining === 'number') {
        onTokensUpdated?.(tokensRemaining);
      }
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : STRINGS.errors.generic);
    } finally {
      setAiLoading(false);
    }
  };

  const runSolver = () => {
    try {
      setErrorText(null);
      const n = (k: string) => Number(sInputs[k] || 0);
      let out: { title: string; steps: string[] };

      if (solverKind === 'linear') {
        const res = solveLinear(n('a'), n('b'), n('c'));
        out = { title: `x = ${formatNumber(res.x)}`, steps: res.steps };
      } else if (solverKind === 'quadratic') {
        const res = solveQuadratic(n('a'), n('b'), n('c'));
        out = {
          title: res.roots.length ? `Roots: ${res.roots.map(formatNumber).join(', ')} (${res.nature})` : res.nature,
          steps: res.steps,
        };
      } else if (solverKind === 'simultaneous') {
        const res = solveSimultaneous(n('a1'), n('b1'), n('c1'), n('a2'), n('b2'), n('c2'));
        out = { title: `x = ${formatNumber(res.x)}, y = ${formatNumber(res.y)}`, steps: res.steps };
      } else if (solverKind === 'percent') {
        const pct = (n('part') / (n('total') || 1)) * 100;
        out = {
          title: `${formatNumber(pct)}%`,
          steps: [
            `Formula: (Part / Total) × 100`,
            `Step 1: (${n('part')} / ${n('total')}) × 100 = ${formatNumber(pct)}%`,
          ],
        };
      } else if (solverKind === 'ratio') {
        const g = gcdInt(n('a'), n('b')) || 1;
        out = {
          title: `Simplest Ratio = ${n('a') / g} : ${n('b') / g}`,
          steps: [
            `Given: ${n('a')} : ${n('b')}`,
            `Step 1: HCF(${n('a')}, ${n('b')}) = ${g}`,
            `Step 2: Dono ko ${g} se divide karo -> ${n('a') / g} : ${n('b') / g}`,
          ],
        };
      } else if (solverKind === 'si') {
        const si = (n('p') * n('r') * n('t')) / 100;
        out = {
          title: `SI = ₹${formatNumber(si)}, Amount = ₹${formatNumber(n('p') + si)}`,
          steps: [
            `Formula: SI = (P × R × T) / 100`,
            `Step 1: (${n('p')} × ${n('r')} × ${n('t')}) / 100 = ${formatNumber(si)}`,
            `Step 2: Total Amount = P + SI = ${formatNumber(n('p') + si)}`,
          ],
        };
      } else if (solverKind === 'ci') {
        const amt = n('p') * Math.pow(1 + n('r') / 100, n('t'));
        const ci = amt - n('p');
        out = {
          title: `CI = ₹${formatNumber(ci)}, Amount = ₹${formatNumber(amt)}`,
          steps: [
            `Formula: A = P(1 + R/100)^T`,
            `Step 1: A = ${n('p')} × (1 + ${n('r')}/100)^${n('t')} = ${formatNumber(amt)}`,
            `Step 2: CI = A - P = ${formatNumber(ci)}`,
          ],
        };
      } else if (solverKind === 'profit') {
        const diff = n('sp') - n('cp');
        const pct = (Math.abs(diff) / (n('cp') || 1)) * 100;
        const label = diff >= 0 ? 'Profit' : 'Loss';
        out = {
          title: `${label} = ₹${formatNumber(Math.abs(diff))} (${formatNumber(pct)}%)`,
          steps: [
            `CP = ${n('cp')}, SP = ${n('sp')}`,
            `Step 1: ${label} = |SP - CP| = ${formatNumber(Math.abs(diff))}`,
            `Step 2: ${label}% = (${formatNumber(Math.abs(diff))} / ${n('cp')}) × 100 = ${formatNumber(pct)}%`,
          ],
        };
      } else if (solverKind === 'avg') {
        const nums = (sInputs.list || '')
          .split(',')
          .map((s) => Number(s.trim()))
          .filter((v) => Number.isFinite(v));
        const sum = nums.reduce((a, b) => a + b, 0);
        const avg = nums.length ? sum / nums.length : 0;
        out = {
          title: `Average = ${formatNumber(avg)}`,
          steps: [
            `Numbers (${nums.length}): ${nums.join(', ')}`,
            `Step 1: Sum = ${formatNumber(sum)}`,
            `Step 2: Average = ${formatNumber(sum)} / ${nums.length} = ${formatNumber(avg)}`,
          ],
        };
      } else {
        const speed = n('dist') / (n('time') || 1);
        out = {
          title: `Speed = ${formatNumber(speed)} km/h`,
          steps: [
            `Formula: Speed = Distance / Time`,
            `Step 1: ${n('dist')} / ${n('time')} = ${formatNumber(speed)}`,
          ],
        };
      }
      setSolverResult(out);
      syncUsage(history, 1);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Invalid solver inputs.');
    }
  };

  const unitOptions = useMemo(() => {
    if (unitCat === 'temperature') return ['C', 'F', 'K'];
    return Object.keys(UNIT_FACTORS[unitCat]);
  }, [unitCat]);

  const convertedVal = useMemo(() => {
    const v = Number(unitVal);
    if (!Number.isFinite(v)) return '—';
    try {
      return formatNumber(convertUnit(unitCat, v, unitFrom, unitTo));
    } catch {
      return '—';
    }
  }, [unitCat, unitVal, unitFrom, unitTo]);

  const displayMain = showFraction && fractionText && fractionText.includes('/') ? fractionText : resultText;

  return (
    <div
      className={`${
        isDrawer
          ? 'h-full overflow-y-auto bg-[#0e1022] p-4'
          : 'mx-auto max-w-4xl px-4 py-6 pb-24'
      }`}
    >
      <div className="rounded-3xl border border-white/15 bg-[#12152e] p-4 shadow-2xl md:p-6">
        {/* Header & Mode Tabs */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xl" aria-hidden="true">🧮</span>
            <h2 className="text-lg font-extrabold text-white">Scientific Calculator</h2>
            {memory !== 0 && (
              <span className="rounded-lg bg-[#aa88ff] px-2 py-0.5 font-mono-ui text-[10px] font-bold text-black">
                M
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handlePiExplain()}
              disabled={aiLoading}
              className="inline-flex items-center gap-1 rounded-xl bg-[#5b5bff] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#4949e0]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{aiLoading ? '...' : 'Pi se samjho'}</span>
            </button>
            {isDrawer && onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Calculator"
                className="rounded-xl bg-white/10 p-1.5 text-white hover:bg-white/20"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mb-4 flex flex-wrap gap-1.5 rounded-2xl bg-black/35 p-1">
          {[
            { id: 'calc', label: 'Calculator' },
            { id: 'solve', label: 'Solve' },
            { id: 'convert', label: 'Unit Convert' },
            { id: 'helpers', label: 'Maths Helpers' },
            { id: 'constants', label: 'Science Constants' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                tab === t.id ? 'bg-[#5b5bff] text-white' : 'text-slate-300 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Hinglish Tip of the Day */}
        <div className="mb-3 rounded-2xl bg-[#5b5bff]/15 px-3.5 py-2 text-[11px] text-[#dcd0ff]">
          💡 {tipOfTheDay}
        </div>

        {errorText && (
          <div role="alert" className="mb-3 rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-100">
            {errorText}
          </div>
        )}

        {aiExplain && (
          <div className="mb-4 rounded-2xl border border-[#aa88ff]/40 bg-[#171b3d] p-4 text-xs leading-relaxed text-slate-100 whitespace-pre-wrap">
            <div className="mb-1 flex items-center justify-between font-bold text-[#aa88ff]">
              <span>π Pi Explanation</span>
              <button type="button" onClick={() => setAiExplain(null)} className="text-slate-400 hover:text-white">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            {aiExplain}
          </div>
        )}

        {tab === 'calc' && (
          <>
            {/* Display Screen */}
            <div className="mb-3 rounded-2xl border border-white/15 bg-black/60 p-4">
              <div className="mb-2 flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-1.5">
                  {(['DEG', 'RAD', 'GRAD'] as AngleMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setAngleMode(m)}
                      className={`rounded-lg px-2 py-0.5 font-mono-ui font-bold ${
                        angleMode === m ? 'bg-[#aa88ff] text-black' : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setShift((s) => !s)}
                    className={`rounded-lg px-2 py-0.5 font-mono-ui font-bold ${
                      shift ? 'bg-amber-400 text-black' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    2nd
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowFraction((f) => !f)}
                    aria-label="Switch fraction and decimal display"
                    className="rounded-lg bg-white/10 px-2 py-0.5 font-mono-ui font-bold text-[#dcd0ff] hover:bg-white/20"
                  >
                    S⇔D
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleVoiceCalc}
                    aria-label="Voice input for calculator"
                    className="rounded-lg bg-white/10 p-1.5 text-[#aa88ff] hover:bg-white/20"
                  >
                    <Mic className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => speakHinglish(`Jawab hai ${displayMain}`)}
                    aria-label="Speak answer"
                    className="rounded-lg bg-white/10 p-1.5 text-white hover:bg-white/20"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowHistory((h) => !h)}
                    aria-label="Toggle calculation history"
                    className="rounded-lg bg-white/10 p-1.5 text-slate-200 hover:bg-white/20"
                  >
                    <History className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <input
                ref={inputRef}
                type="text"
                value={expr}
                onChange={(e) => setExpr(e.target.value)}
                aria-label="Calculator expression"
                placeholder="e.g. 2+3*4, sin(30), 1/3+1/6"
                className="w-full bg-transparent font-mono-ui text-base text-slate-200 focus:outline-none"
              />

              <div
                aria-live="polite"
                className="mt-2 flex items-baseline justify-between gap-2 overflow-x-auto font-mono-ui text-2xl font-bold text-white tabular-nums"
              >
                <span className="text-xs text-slate-400">
                  {fractionText && fractionText !== resultText ? `= ${resultText} (${fractionText})` : ''}
                </span>
                <span>{displayMain}</span>
              </div>
            </div>

            {showHistory && (
              <div className="mb-3 max-h-40 overflow-y-auto rounded-2xl border border-white/10 bg-black/40 p-3">
                <div className="mb-1 text-[11px] font-bold text-[#aa88ff]">Last 50 Calculations</div>
                {history.length === 0 ? (
                  <p className="text-xs text-slate-400">Abhi koi history nahi hai.</p>
                ) : (
                  <div className="space-y-1">
                    {history.map((h, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setExpr(h.expression)}
                        className="flex w-full justify-between rounded-lg px-2 py-1 text-left font-mono-ui text-xs hover:bg-white/10"
                      >
                        <span className="text-slate-300">{h.expression}</span>
                        <span className="font-bold text-white">= {h.result}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Memory & Variables Row */}
            <div className="mb-2 grid grid-cols-6 gap-1.5 font-mono-ui text-[11px]">
              {[
                { label: 'MC', fn: () => setMemory(0) },
                { label: 'MR', fn: () => insertToken(String(memory)) },
                { label: 'M+', fn: () => setMemory((m) => m + (Number(resultText) || 0)) },
                { label: 'M-', fn: () => setMemory((m) => m - (Number(resultText) || 0)) },
                { label: stoPending ? 'STO*' : 'STO', fn: () => { setStoPending((s) => !s); setRclPending(false); } },
                { label: rclPending ? 'RCL*' : 'RCL', fn: () => { setRclPending((r) => !r); setStoPending(false); } },
              ].map((b) => (
                <button
                  key={b.label}
                  type="button"
                  onClick={b.fn}
                  className="rounded-xl bg-[#1a1f44] py-2 font-semibold text-[#dcd0ff] hover:bg-[#252c5e]"
                >
                  {b.label}
                </button>
              ))}
            </div>

            {(stoPending || rclPending) && (
              <div className="mb-2 grid grid-cols-6 gap-1.5 font-mono-ui text-xs">
                {['A', 'B', 'C', 'D', 'E', 'F'].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => insertToken(v)}
                    className="rounded-xl bg-[#aa88ff] py-1.5 font-bold text-black"
                  >
                    {v} ({formatNumber(vars[v] || 0)})
                  </button>
                ))}
              </div>
            )}

            {/* Scientific Functions Grid */}
            <div className="mb-2 grid grid-cols-5 gap-1.5 text-xs font-semibold">
              {[
                { label: shift ? 'asin' : 'sin', tok: shift ? 'asin(' : 'sin(' },
                { label: shift ? 'acos' : 'cos', tok: shift ? 'acos(' : 'cos(' },
                { label: shift ? 'atan' : 'tan', tok: shift ? 'atan(' : 'tan(' },
                { label: shift ? '10ˣ' : 'log', tok: shift ? '10^' : 'log(' },
                { label: shift ? 'eˣ' : 'ln', tok: shift ? 'exp(' : 'ln(' },
                { label: shift ? 'acsc' : 'cosec', tok: shift ? 'acosec(' : 'cosec(' },
                { label: shift ? 'asec' : 'sec', tok: shift ? 'asec(' : 'sec(' },
                { label: shift ? 'acot' : 'cot', tok: shift ? 'acot(' : 'cot(' },
                { label: shift ? '∛' : '√', tok: shift ? 'cbrt(' : 'sqrt(' },
                { label: shift ? 'x³' : 'x²', tok: shift ? '^3' : '^2' },
                { label: 'xʸ', tok: '^' },
                { label: '1/x', tok: '^(-1)' },
                { label: 'n!', tok: '!' },
                { label: '|x|', tok: 'abs(' },
                { label: 'log_b', tok: 'logbase(' },
                { label: 'nPr', tok: ' nPr ' },
                { label: 'nCr', tok: ' nCr ' },
                { label: 'ʸ√x', tok: 'nroot(' },
                { label: 'π', tok: 'π' },
                { label: 'e', tok: 'e' },
              ].map((b) => (
                <button
                  key={b.label}
                  type="button"
                  aria-label={b.label}
                  onClick={() => insertToken(b.tok)}
                  className="rounded-xl bg-[#191d3b] py-2.5 text-slate-200 hover:bg-[#232952]"
                >
                  {b.label}
                </button>
              ))}
            </div>

            {/* Main Keypad: Numbers blue, Operators purple, Equals accent */}
            <div className="grid grid-cols-5 gap-1.5 text-sm font-bold">
              <button type="button" aria-label="7" onClick={() => insertToken('7')} className="rounded-2xl bg-[#243b8a] py-3 text-white hover:brightness-110">7</button>
              <button type="button" aria-label="8" onClick={() => insertToken('8')} className="rounded-2xl bg-[#243b8a] py-3 text-white hover:brightness-110">8</button>
              <button type="button" aria-label="9" onClick={() => insertToken('9')} className="rounded-2xl bg-[#243b8a] py-3 text-white hover:brightness-110">9</button>
              <button type="button" aria-label="Backspace" onClick={() => setExpr((p) => p.slice(0, -1))} className="flex items-center justify-center rounded-2xl bg-rose-600/80 py-3 text-white hover:bg-rose-600"><Delete className="h-4 w-4" /></button>
              <button type="button" aria-label="All Clear" onClick={() => { setExpr(''); setResultText('0'); setFractionText(null); setErrorText(null); }} className="rounded-2xl bg-rose-700 py-3 text-xs text-white hover:bg-rose-600">AC</button>

              <button type="button" aria-label="4" onClick={() => insertToken('4')} className="rounded-2xl bg-[#243b8a] py-3 text-white hover:brightness-110">4</button>
              <button type="button" aria-label="5" onClick={() => insertToken('5')} className="rounded-2xl bg-[#243b8a] py-3 text-white hover:brightness-110">5</button>
              <button type="button" aria-label="6" onClick={() => insertToken('6')} className="rounded-2xl bg-[#243b8a] py-3 text-white hover:brightness-110">6</button>
              <button type="button" aria-label="Multiply" onClick={() => insertToken('×')} className="rounded-2xl bg-[#6d42c7] py-3 text-white hover:brightness-110">×</button>
              <button type="button" aria-label="Divide" onClick={() => insertToken('÷')} className="rounded-2xl bg-[#6d42c7] py-3 text-white hover:brightness-110">÷</button>

              <button type="button" aria-label="1" onClick={() => insertToken('1')} className="rounded-2xl bg-[#243b8a] py-3 text-white hover:brightness-110">1</button>
              <button type="button" aria-label="2" onClick={() => insertToken('2')} className="rounded-2xl bg-[#243b8a] py-3 text-white hover:brightness-110">2</button>
              <button type="button" aria-label="3" onClick={() => insertToken('3')} className="rounded-2xl bg-[#243b8a] py-3 text-white hover:brightness-110">3</button>
              <button type="button" aria-label="Add" onClick={() => insertToken('+')} className="rounded-2xl bg-[#6d42c7] py-3 text-white hover:brightness-110">+</button>
              <button type="button" aria-label="Subtract" onClick={() => insertToken('-')} className="rounded-2xl bg-[#6d42c7] py-3 text-white hover:brightness-110">−</button>

              <button type="button" aria-label="0" onClick={() => insertToken('0')} className="rounded-2xl bg-[#243b8a] py-3 text-white hover:brightness-110">0</button>
              <button type="button" aria-label="Decimal point" onClick={() => insertToken('.')} className="rounded-2xl bg-[#243b8a] py-3 text-white hover:brightness-110">.</button>
              <button type="button" aria-label="Left bracket" onClick={() => insertToken('(')} className="rounded-2xl bg-[#1e2454] py-3 text-white">(</button>
              <button type="button" aria-label="Right bracket" onClick={() => insertToken(')')} className="rounded-2xl bg-[#1e2454] py-3 text-white">)</button>
              <button type="button" aria-label="Percent" onClick={() => insertToken('%')} className="rounded-2xl bg-[#6d42c7] py-3 text-white">%</button>

              <button type="button" aria-label="Comma" onClick={() => insertToken(',')} className="rounded-2xl bg-[#1e2454] py-3 text-xs text-white">,</button>
              <button type="button" aria-label="EXP" onClick={() => insertToken('e')} className="rounded-2xl bg-[#1e2454] py-3 text-xs text-white">EXP</button>
              <button type="button" aria-label="Negate" onClick={() => setExpr((p) => (p.startsWith('-') ? p.slice(1) : `-${p}`))} className="rounded-2xl bg-[#1e2454] py-3 text-xs text-white">±</button>
              <button type="button" aria-label="Ans" onClick={() => insertToken('Ans')} className="rounded-2xl bg-[#1e2454] py-3 text-xs text-[#dcd0ff]">Ans</button>
              <button type="button" aria-label="Equals" onClick={handleEvaluate} className="rounded-2xl bg-gradient-to-r from-[#5b5bff] to-[#aa88ff] py-3 text-white hover:brightness-110">=</button>
            </div>
          </>
        )}

        {tab === 'convert' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {(['length', 'area', 'volume', 'mass', 'time', 'temperature', 'speed', 'angle'] as UnitCategory[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setUnitCat(cat);
                    const opts = cat === 'temperature' ? ['C', 'F', 'K'] : Object.keys(UNIT_FACTORS[cat]);
                    setUnitFrom(opts[0]);
                    setUnitTo(opts[1] || opts[0]);
                  }}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold capitalize ${
                    unitCat === cat ? 'bg-[#aa88ff] text-black' : 'bg-white/10 text-slate-200'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid items-center gap-3 sm:grid-cols-5">
              <input
                type="number"
                value={unitVal}
                onChange={(e) => setUnitVal(e.target.value)}
                className="rounded-2xl border border-white/15 bg-black/40 px-4 py-3 text-sm text-white sm:col-span-2"
              />
              <select
                value={unitFrom}
                onChange={(e) => setUnitFrom(e.target.value)}
                className="rounded-2xl border border-white/15 bg-black/40 px-3 py-3 text-sm text-white"
              >
                {unitOptions.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
              <button
                type="button"
                aria-label="Swap units"
                onClick={() => { const t = unitFrom; setUnitFrom(unitTo); setUnitTo(t); }}
                className="flex items-center justify-center rounded-2xl bg-[#5b5bff] p-3 text-white"
              >
                <ArrowLeftRight className="h-4 w-4" />
              </button>
              <select
                value={unitTo}
                onChange={(e) => setUnitTo(e.target.value)}
                className="rounded-2xl border border-white/15 bg-black/40 px-3 py-3 text-sm text-white"
              >
                {unitOptions.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>

            <div className="rounded-2xl bg-black/40 p-4 font-mono-ui text-xl font-bold text-[#dcd0ff]">
              {unitVal || 0} {unitFrom} = {convertedVal} {unitTo}
            </div>
          </div>
        )}

        {tab === 'solve' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {[
                ['quadratic', 'Quadratic'],
                ['linear', 'Linear ax+b=c'],
                ['simultaneous', '2-Var Linear'],
                ['percent', 'Percentage'],
                ['ratio', 'Ratio'],
                ['si', 'Simple Interest'],
                ['ci', 'Compound Interest'],
                ['profit', 'Profit & Loss'],
                ['avg', 'Average'],
                ['sdt', 'Speed-Dist-Time'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => { setSolverKind(id as typeof solverKind); setSolverResult(null); }}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                    solverKind === id ? 'bg-[#aa88ff] text-black' : 'bg-white/10 text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              {(solverKind === 'linear' || solverKind === 'quadratic') &&
                ['a', 'b', 'c'].map((k) => (
                  <label key={k} className="text-xs text-slate-300">
                    {k}
                    <input
                      type="number"
                      value={sInputs[k]}
                      onChange={(e) => setSInputs((p) => ({ ...p, [k]: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white"
                    />
                  </label>
                ))}
              {solverKind === 'simultaneous' &&
                ['a1', 'b1', 'c1', 'a2', 'b2', 'c2'].map((k) => (
                  <label key={k} className="text-xs text-slate-300">
                    {k}
                    <input
                      type="number"
                      value={sInputs[k]}
                      onChange={(e) => setSInputs((p) => ({ ...p, [k]: e.target.value }))}
                      className="mt-1 w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white"
                    />
                  </label>
                ))}
              {solverKind === 'percent' &&
                ['part', 'total'].map((k) => (
                  <label key={k} className="text-xs text-slate-300 capitalize">
                    {k}
                    <input type="number" value={sInputs[k]} onChange={(e) => setSInputs((p) => ({ ...p, [k]: e.target.value }))} className="mt-1 w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white" />
                  </label>
                ))}
              {solverKind === 'ratio' &&
                ['a', 'b'].map((k) => (
                  <label key={k} className="text-xs text-slate-300">
                    {k}
                    <input type="number" value={sInputs[k]} onChange={(e) => setSInputs((p) => ({ ...p, [k]: e.target.value }))} className="mt-1 w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white" />
                  </label>
                ))}
              {(solverKind === 'si' || solverKind === 'ci') &&
                [['p', 'Principal (P)'], ['r', 'Rate % (R)'], ['t', 'Time Years (T)']].map(([k, lbl]) => (
                  <label key={k} className="text-xs text-slate-300">
                    {lbl}
                    <input type="number" value={sInputs[k]} onChange={(e) => setSInputs((p) => ({ ...p, [k]: e.target.value }))} className="mt-1 w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white" />
                  </label>
                ))}
              {solverKind === 'profit' &&
                [['cp', 'Cost Price (CP)'], ['sp', 'Selling Price (SP)']].map(([k, lbl]) => (
                  <label key={k} className="text-xs text-slate-300">
                    {lbl}
                    <input type="number" value={sInputs[k]} onChange={(e) => setSInputs((p) => ({ ...p, [k]: e.target.value }))} className="mt-1 w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white" />
                  </label>
                ))}
              {solverKind === 'avg' && (
                <label className="text-xs text-slate-300 sm:col-span-3">
                  Numbers (comma se alag karo)
                  <input type="text" value={sInputs.list} onChange={(e) => setSInputs((p) => ({ ...p, list: e.target.value }))} className="mt-1 w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white" />
                </label>
              )}
              {solverKind === 'sdt' &&
                [['dist', 'Distance (km)'], ['time', 'Time (hr)']].map(([k, lbl]) => (
                  <label key={k} className="text-xs text-slate-300">
                    {lbl}
                    <input type="number" value={sInputs[k]} onChange={(e) => setSInputs((p) => ({ ...p, [k]: e.target.value }))} className="mt-1 w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white" />
                  </label>
                ))}
            </div>

            <button
              type="button"
              onClick={runSolver}
              className="rounded-2xl bg-[#5b5bff] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#4949e0]"
            >
              Steps dikhao
            </button>

            {solverResult && (
              <div className="rounded-2xl border border-white/10 bg-black/40 p-4">
                <div className="text-sm font-bold text-[#dcd0ff]">{solverResult.title}</div>
                <ul className="mt-2 space-y-1 text-xs text-slate-200">
                  {solverResult.steps.map((s, idx) => (
                    <li key={idx}>{s}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {tab === 'helpers' && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-slate-300">
                Number A (ya Angle/Number)
                <input type="number" value={helperA} onChange={(e) => setHelperA(e.target.value)} className="mt-1 w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white" />
              </label>
              <label className="text-xs text-slate-300">
                Number B
                <input type="number" value={helperB} onChange={(e) => setHelperB(e.target.value)} className="mt-1 w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white" />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => {
                const a = Number(helperA); const b = Number(helperB);
                setHelperOutput(`HCF/GCD(${a}, ${b}) = ${gcdInt(a, b)} | LCM(${a}, ${b}) = ${lcmInt(a, b)}`);
              }} className="rounded-xl bg-[#5b5bff] px-3.5 py-2 text-xs font-bold text-white">HCF &amp; LCM</button>
              <button type="button" onClick={() => {
                const n = Math.trunc(Number(helperA));
                const f = primeFactorisation(n);
                setHelperOutput(`${n} ${isPrime(n) ? 'Prime hai ✅' : 'Prime nahi hai'} | Factors: ${f.join(' × ') || '—'}`);
              }} className="rounded-xl bg-[#5b5bff] px-3.5 py-2 text-xs font-bold text-white">Prime &amp; Factors</button>
              <button type="button" onClick={() => {
                const d = decimalToDMS(Number(helperA));
                setHelperOutput(`${helperA}° = ${d.d}° ${d.m}' ${d.s}"`);
              }} className="rounded-xl bg-[#5b5bff] px-3.5 py-2 text-xs font-bold text-white">DMS</button>
              <button type="button" onClick={() => {
                setHelperOutput(`Random (0-100): ${Math.floor(Math.random() * 101)}`);
              }} className="rounded-xl bg-white/10 px-3.5 py-2 text-xs font-bold text-white">Random</button>
              <button type="button" onClick={() => {
                const rows = Array.from({ length: 10 }, (_, i) => `${i + 1}²=${(i + 1) ** 2}, ${i + 1}³=${(i + 1) ** 3}`).join(' | ');
                setHelperOutput(rows);
              }} className="rounded-xl bg-white/10 px-3.5 py-2 text-xs font-bold text-white">Square/Cube Table</button>
            </div>
            {helperOutput && (
              <div className="rounded-2xl bg-black/40 p-4 font-mono-ui text-xs text-[#dcd0ff]">
                {helperOutput}
              </div>
            )}
          </div>
        )}

        {tab === 'constants' && (
          <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-2">
              {SCIENCE_CONSTANTS.map((c) => (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => { setExpr((p) => p + c.symbol); setTab('calc'); }}
                  className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/35 px-4 py-3 text-left text-xs hover:border-[#aa88ff]"
                >
                  <span className="font-semibold text-white">{c.name}</span>
                  <span className="font-mono-ui text-[#aa88ff]">{c.symbol} {c.unit}</span>
                </button>
              ))}
            </div>
            <div>
              <div className="mb-2 text-xs font-bold text-slate-300">First 20 Elements (Atomic Mass)</div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {FIRST_20_ELEMENTS.map((el) => (
                  <div key={el} className="rounded-xl bg-black/30 px-2.5 py-1.5 font-mono-ui text-[11px] text-slate-200">
                    {el}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
