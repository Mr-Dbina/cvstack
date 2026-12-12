import { RotateCcw } from 'lucide-react';
import { useId, useState } from 'react';
import { DEFAULT_THEMES, FONT_NAMES, hexColor, switchTemplate, type Cv, type Theme } from '../cv/schema';
import { contrastWarnings } from '../cv/style';

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const invalid = draft !== null && !hexColor.safeParse(draft).success;

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="color-field">
        <input
          type="color"
          aria-label={`${label} picker`}
          value={value}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
        />
        <input
          id={id}
          value={draft ?? value}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={invalid}
          aria-describedby={invalid ? `${id}-error` : undefined}
          onChange={(event) => {
            setDraft(event.target.value);
            if (hexColor.safeParse(event.target.value).success) onChange(event.target.value.toUpperCase());
          }}
          onBlur={() => setDraft(null)}
        />
      </div>
      {invalid && (
        <p id={`${id}-error`} className="hint error">
          Use six digits, like #1F5FA8
        </p>
      )}
    </div>
  );
}

const COLORS = [
  ['text', 'Text'],
  ['heading', 'Headings'],
  ['accent', 'Accent'],
  ['boxBackground', 'Box background'],
  ['borderColor', 'Border'],
] as const;

export function StylePanel({ cv, onChange }: { cv: Cv; onChange: (cv: Cv) => void }) {
  const id = useId();
  const { theme } = cv;
  const set = (patch: Partial<Theme>) => onChange({ ...cv, theme: { ...theme, ...patch } });
  const warnings = contrastWarnings(theme);

  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <section className="form-section">
        <h2>Template</h2>
        <div className="field">
          <label htmlFor={`${id}-template`}>Layout</label>
          <select
            id={`${id}-template`}
            value={cv.templateId}
            onChange={(event) => onChange(switchTemplate(cv, event.target.value as Cv['templateId']))}
          >
            <option value="classic">Classic</option>
            <option value="sidebar">Sidebar</option>
            <option value="centered">Centered</option>
          </select>
        </div>
      </section>

      <section className="form-section">
        <h2>Type</h2>
        <div className="fields">
          <div className="field">
            <label htmlFor={`${id}-font`}>Font</label>
            <select
              id={`${id}-font`}
              value={theme.font}
              onChange={(event) => set({ font: event.target.value as Theme['font'] })}
            >
              {FONT_NAMES.map((font) => (
                <option key={font}>{font}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${id}-scale`}>
              Size <output>{Math.round(theme.scale * 100)}%</output>
            </label>
            <input
              id={`${id}-scale`}
              type="range"
              min={0.85}
              max={1.2}
              step={0.05}
              value={theme.scale}
              onChange={(event) => set({ scale: Number(event.target.value) })}
            />
          </div>
        </div>
      </section>

      <section className="form-section">
        <h2>Colors</h2>
        <div className="fields">
          {COLORS.map(([key, label]) => (
            <ColorField key={key} label={label} value={theme[key]} onChange={(value) => set({ [key]: value })} />
          ))}
        </div>
        <div role="status">
          {warnings.length > 0 && (
            <div className="notice">
              <p>Some text may be hard to read. Aim for 4.5:1 or more.</p>
              <ul>
                {warnings.map(({ role, background, ratio }) => (
                  <li key={role + background}>
                    {/* Rounded down, so 4.46 never shows as a passing 4.5. */}
                    {role} on {background}: {(Math.floor(ratio * 10) / 10).toFixed(1)}:1
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      <section className="form-section">
        <h2>Borders</h2>
        <div className="fields">
          <div className="field">
            <label htmlFor={`${id}-width`}>
              Width <output>{theme.borderWidth} pt</output>
            </label>
            <input
              id={`${id}-width`}
              type="range"
              min={0}
              max={4}
              step={0.5}
              value={theme.borderWidth}
              onChange={(event) => set({ borderWidth: Number(event.target.value) })}
            />
          </div>
          <div className="field">
            <label htmlFor={`${id}-style`}>Style</label>
            <select
              id={`${id}-style`}
              value={theme.borderStyle}
              onChange={(event) => set({ borderStyle: event.target.value as Theme['borderStyle'] })}
            >
              <option value="solid">Solid</option>
              <option value="dashed">Dashed</option>
              <option value="dotted">Dotted</option>
            </select>
          </div>
        </div>
      </section>

      <button type="button" className="button" onClick={() => set(DEFAULT_THEMES[cv.templateId])}>
        <RotateCcw aria-hidden /> Reset style
      </button>
    </form>
  );
}
