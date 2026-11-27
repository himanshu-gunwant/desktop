import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { all, create } from 'mathjs';
import type { AppWindowProps } from '@/core/contracts';
import './qalculate.css';

interface HistoryEntry {
  id: string;
  expr: string;
  formatted: string;
  numericInt: number | null;
}

const UNIT_EXAMPLES = [
  '100 km/h to mph',
  '16 GiB to MiB',
  '25 degC to degF',
  '2^16',
];

const KEYPAD_BUTTONS: { label: string; insert: string; kind?: 'fn' | 'op' | 'clear' | 'eq' }[] = [
  { label: 'sin', insert: 'sin(', kind: 'fn' },
  { label: 'cos', insert: 'cos(', kind: 'fn' },
  { label: 'tan', insert: 'tan(', kind: 'fn' },
  { label: '√', insert: 'sqrt(', kind: 'fn' },
  { label: 'C', insert: '__CLEAR__', kind: 'clear' },

  { label: 'ln', insert: 'log(', kind: 'fn' },
  { label: 'log', insert: 'log10(', kind: 'fn' },
  { label: '(', insert: '(', kind: 'fn' },
  { label: ')', insert: ')', kind: 'fn' },
  { label: '⌫', insert: '__BACK__', kind: 'clear' },

  { label: '7', insert: '7' },
  { label: '8', insert: '8' },
  { label: '9', insert: '9' },
  { label: '÷', insert: ' / ', kind: 'op' },
  { label: '^', insert: '^', kind: 'op' },

  { label: '4', insert: '4' },
  { label: '5', insert: '5' },
  { label: '6', insert: '6' },
  { label: '×', insert: ' * ', kind: 'op' },
  { label: 'π', insert: 'pi', kind: 'fn' },

  { label: '1', insert: '1' },
  { label: '2', insert: '2' },
  { label: '3', insert: '3' },
  { label: '−', insert: ' - ', kind: 'op' },
  { label: 'e', insert: 'e', kind: 'fn' },

  { label: '0', insert: '0' },
  { label: '.', insert: '.' },
  { label: 'to', insert: ' to ', kind: 'fn' },
  { label: '+', insert: ' + ', kind: 'op' },
  { label: '=', insert: '__EVAL__', kind: 'eq' },
];

function createQalcMath() {
  const math = create(all, { precision: 10 });
  math.createUnit('mph', '1 mi/h', { override: true });
  math.createUnit('kph', '1 km/h', { override: true });
  return math;
}

function sanitizeExpr(raw: string): string {
  return raw
    .replace(/π/g, 'pi')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/√\(/g, 'sqrt(');
}

const QalculateApp: React.FC<AppWindowProps> = ({ launchArgs }) => {
  const math = useMemo(() => createQalcMath(), []);

  const evaluateExpr = useCallback(
    (raw: string): { ok: true; formatted: string; numericInt: number | null } | { ok: false; error: string } => {
      const clean = sanitizeExpr(raw).trim();
      if (!clean) return { ok: false, error: '' };
      try {
        const res: unknown = math.evaluate(clean);
        if (res === undefined || typeof res === 'function') {
          return { ok: false, error: 'Invalid expression' };
        }
        const formatted = math.format(res, { precision: 10 });
        let numericInt: number | null = null;
        if (typeof res === 'number' && Number.isSafeInteger(res)) {
          numericInt = res;
        }
        return { ok: true, formatted, numericInt };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Syntax error',
        };
      }
    },
    [math],
  );

  const initialExpr = launchArgs?.expr?.trim() ?? '';

  const [input, setInput] = useState(initialExpr);
  const [resultText, setResultText] = useState<string>(() => {
    if (!initialExpr) return '0';
    const r = evaluateExpr(initialExpr);
    return r.ok ? r.formatted : r.error;
  });
  const [errorText, setErrorText] = useState<string>(() => {
    if (!initialExpr) return '';
    const r = evaluateExpr(initialExpr);
    return r.ok ? '' : r.error;
  });
  const [intValue, setIntValue] = useState<number | null>(() => {
    if (!initialExpr) return 0;
    const r = evaluateExpr(initialExpr);
    return r.ok ? r.numericInt : null;
  });
  const [history, setHistory] = useState<HistoryEntry[]>(() => {
    if (!initialExpr) return [];
    const r = evaluateExpr(initialExpr);
    return r.ok
      ? [{ id: `h-init`, expr: initialExpr, formatted: r.formatted, numericInt: r.numericInt }]
      : [];
  });

  const inputRef = useRef<HTMLInputElement>(null);

  const runEval = useCallback(
    (exprOverride?: string) => {
      const target = (exprOverride ?? input).trim();
      if (!target) {
        setResultText('0');
        setErrorText('');
        setIntValue(0);
        return;
      }
      const res = evaluateExpr(target);
      if (res.ok) {
        setResultText(res.formatted);
        setErrorText('');
        setIntValue(res.numericInt);
        setHistory((prev) => [
          {
            id: `h-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            expr: target,
            formatted: res.formatted,
            numericInt: res.numericInt,
          },
          ...prev.filter((item) => item.expr !== target).slice(0, 19),
        ]);
      } else {
        setErrorText(res.error || 'Error');
        setIntValue(null);
      }
    },
    [evaluateExpr, input],
  );

  useEffect(() => {
    if (launchArgs?.expr) {
      setInput(launchArgs.expr);
      runEval(launchArgs.expr);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launchArgs?.expr]);

  // Live preview as the user types valid expressions
  const livePreview = useMemo(() => {
    if (!input.trim()) return null;
    const res = evaluateExpr(input);
    return res.ok ? res : null;
  }, [evaluateExpr, input]);

  const handleKeyAction = useCallback(
    (insert: string) => {
      if (insert === '__CLEAR__') {
        setInput('');
        setResultText('0');
        setErrorText('');
        setIntValue(0);
        inputRef.current?.focus();
        return;
      }
      if (insert === '__BACK__') {
        setInput((prev) => prev.slice(0, -1));
        inputRef.current?.focus();
        return;
      }
      if (insert === '__EVAL__') {
        runEval();
        inputRef.current?.focus();
        return;
      }
      setInput((prev) => prev + insert);
      setErrorText('');
      inputRef.current?.focus();
    },
    [runEval],
  );

  const displayInt = livePreview ? livePreview.numericInt : intValue;
  const displayValue = errorText
    ? errorText
    : livePreview
      ? livePreview.formatted
      : resultText;

  return (
    <div className="qalc-root" data-testid="qalculate-app">
      <div className="qalc-header">
        <div className="qalc-title">
          <span className="material-icon" style={{ fontSize: 18 }}>
            calculate
          </span>
          <span>Qalculate!</span>
        </div>
        <span className="qalc-badge">precision: 10 · qalc.cfg</span>
      </div>

      {/* Expression & Result Display */}
      <div className="qalc-display-card">
        <form
          className="qalc-input-row"
          onSubmit={(e) => {
            e.preventDefault();
            runEval();
          }}
        >
          <input
            ref={inputRef}
            type="text"
            className="qalc-input"
            data-testid="qalculate-input"
            placeholder="e.g. 100 km/h to mph, 16 GiB to MiB..."
            value={input}
            autoFocus
            onChange={(e) => {
              setInput(e.target.value);
              setErrorText('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                handleKeyAction('__CLEAR__');
              }
            }}
          />
          <button
            type="submit"
            className="qalc-eval-btn"
            data-testid="qalculate-eval-btn"
            aria-label="Evaluate"
          >
            =
          </button>
        </form>

        <div className="qalc-result-row">
          <div
            className={`qalc-result-value ${errorText ? 'error' : ''}`}
            data-testid="qalculate-result"
          >
            {displayValue}
          </div>
        </div>

        {displayInt !== null && (
          <div className="qalc-bases" data-testid="qalculate-bases">
            <span className="qalc-base-pill">DEC {displayInt}</span>
            <span className="qalc-base-pill">
              HEX {displayInt < 0 ? '-' : ''}0x{Math.abs(displayInt).toString(16).toUpperCase()}
            </span>
            <span className="qalc-base-pill">
              BIN {displayInt < 0 ? '-' : ''}0b{Math.abs(displayInt).toString(2)}
            </span>
            <span className="qalc-base-pill">
              OCT {displayInt < 0 ? '-' : ''}0o{Math.abs(displayInt).toString(8)}
            </span>
          </div>
        )}
      </div>

      {/* Quick Unit Conversion Examples */}
      <div className="qalc-examples">
        {UNIT_EXAMPLES.map((ex) => (
          <button
            key={ex}
            type="button"
            className="qalc-chip"
            onClick={() => {
              setInput(ex);
              runEval(ex);
            }}
          >
            {ex}
          </button>
        ))}
      </div>

      {/* Scientific Keypad */}
      <div className="qalc-keypad" role="group" aria-label="Scientific keypad">
        {KEYPAD_BUTTONS.map((btn) => (
          <button
            key={btn.label}
            type="button"
            className={`qalc-key ${btn.kind ?? ''}`}
            onClick={() => handleKeyAction(btn.insert)}
          >
            {btn.label}
          </button>
        ))}
      </div>

      {/* History Tape */}
      <div className="qalc-history" data-testid="qalculate-history">
        <div className="qalc-history-title">History</div>
        {history.length === 0 ? (
          <span style={{ fontSize: 11.5, color: 'var(--m3-on-surface-variant)', opacity: 0.7 }}>
            Press Enter to evaluate and record history.
          </span>
        ) : (
          history.map((item) => (
            <button
              key={item.id}
              type="button"
              className="qalc-history-row"
              onClick={() => {
                setInput(item.expr);
                setResultText(item.formatted);
                setErrorText('');
                setIntValue(item.numericInt);
                inputRef.current?.focus();
              }}
            >
              <span className="qalc-history-expr">{item.expr}</span>
              <span className="qalc-history-res">= {item.formatted}</span>
            </button>
          ))
        )}
      </div>
    </div>
  );
};

export default QalculateApp;
