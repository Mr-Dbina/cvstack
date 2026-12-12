import { useState } from 'react';
import logo from './assets/cvstack-logo.png';
import { sampleCv } from './cv/sample';
import type { TemplateId } from './cv/schema';
import { Preview } from './templates/Preview';

const TEMPLATES = [
  {
    id: 'classic',
    name: 'Classic',
    note: 'One column, the safest choice for online applications',
    cv: sampleCv('classic'),
  },
  { id: 'sidebar', name: 'Sidebar', note: 'Photo, contact details and skills in a side column', cv: sampleCv('sidebar') },
  {
    id: 'centered',
    name: 'Centered',
    note: 'Centered name, ruled headings, dates on the right',
    cv: sampleCv('centered'),
  },
] as const;

export function TemplatePicker({ onPick }: { onPick: (id: TemplateId) => void }) {
  const [selected, setSelected] = useState<TemplateId>('classic');
  return (
    <main className="picker">
      <p className="brand">
        <img src={logo} alt="" width={64} height={64} />
        CV Stack
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onPick(selected);
        }}
      >
        <div className="picker-head">
          <div>
            <h1>Pick a layout for your CV</h1>
            <p>You can switch later without losing anything you typed</p>
          </div>
          <button type="submit" className="button primary">
            Continue with {TEMPLATES.find(({ id }) => id === selected)!.name}
          </button>
        </div>
        <fieldset className="template-options">
          <legend className="sr-only">Template</legend>
          {TEMPLATES.map(({ id, name, note, cv }) => (
            <label key={id} className="template-option">
              <span className="template-name">
                <input
                  type="radio"
                  name="template"
                  value={id}
                  checked={selected === id}
                  onChange={() => setSelected(id)}
                />
                {name}
              </span>
              <span className="template-note">{note}</span>
              <div className="thumbnail" aria-hidden inert>
                <Preview cv={cv} />
              </div>
            </label>
          ))}
        </fieldset>
      </form>
    </main>
  );
}
