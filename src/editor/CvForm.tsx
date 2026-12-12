import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useId, useRef, type HTMLInputAutoCompleteAttribute } from 'react';
import { flushSync } from 'react-dom';
import type { CvData } from '../cv/schema';
import { setLinkUrl } from '../cv/sections';

interface FieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  hint?: string;
  type?: 'email' | 'tel' | 'text';
  autoComplete?: HTMLInputAutoCompleteAttribute;
}

function Field({ label, value, onChange, multiline, hint, type = 'text', autoComplete = 'off' }: FieldProps) {
  const id = useId();
  const shared = {
    id,
    value,
    'aria-describedby': hint ? `${id}-hint` : undefined,
    onChange: (event: { target: { value: string } }) => onChange(event.target.value),
  };
  return (
    <div className={multiline ? 'field wide' : 'field'}>
      <label htmlFor={id}>{label}</label>
      {multiline ? <textarea rows={4} {...shared} /> : <input type={type} autoComplete={autoComplete} {...shared} />}
      {hint && (
        <p id={`${id}-hint`} className="hint">
          {hint}
        </p>
      )}
    </div>
  );
}

type ListKey = 'links' | 'experience' | 'education' | 'projects' | 'skills' | 'certifications';
type Item = { id: string } & Record<string, string>;
interface ListSpec {
  key: ListKey;
  title: string;
  noun: string;
  fields: { name: string; label: string; multiline?: boolean; hint?: string }[];
}

const LINES_HINT = 'Put each point on its own line';

const LISTS: ListSpec[] = [
  {
    key: 'links',
    title: 'Links',
    noun: 'link',
    fields: [
      { name: 'url', label: 'Link', hint: 'Paste your link and the name fills itself in' },
      { name: 'label', label: 'Name' },
    ],
  },
  {
    key: 'experience',
    title: 'Experience',
    noun: 'experience',
    fields: [
      { name: 'role', label: 'Job title' },
      { name: 'company', label: 'Company' },
      { name: 'location', label: 'Location' },
      { name: 'start', label: 'Start' },
      { name: 'end', label: 'End' },
      { name: 'description', label: 'What you did', multiline: true, hint: LINES_HINT },
    ],
  },
  {
    key: 'education',
    title: 'Education',
    noun: 'education',
    fields: [
      { name: 'degree', label: 'Degree or course' },
      { name: 'school', label: 'School' },
      { name: 'location', label: 'Location' },
      { name: 'start', label: 'Start' },
      { name: 'end', label: 'End' },
      { name: 'description', label: 'Honors, thesis or activities', multiline: true, hint: LINES_HINT },
    ],
  },
  {
    key: 'projects',
    title: 'Projects',
    noun: 'project',
    fields: [
      { name: 'name', label: 'Project name' },
      { name: 'url', label: 'Link' },
      { name: 'description', label: 'What it does and your part', multiline: true, hint: LINES_HINT },
    ],
  },
  { key: 'skills', title: 'Skills', noun: 'skill', fields: [{ name: 'name', label: 'Skill' }] },
  {
    key: 'certifications',
    title: 'Certifications',
    noun: 'certification',
    fields: [
      { name: 'name', label: 'Certification' },
      { name: 'issuer', label: 'Issued by' },
      { name: 'date', label: 'Date' },
    ],
  },
];

function ListEditor({ spec, items, onChange }: { spec: ListSpec; items: Item[]; onChange: (items: Item[]) => void }) {
  const list = useRef<HTMLDivElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);

  // Renders at once, so fast typing is not lost and iOS opens its keyboard.
  const changeAndFocus = (next: Item[], find: () => HTMLElement | null | undefined) => {
    flushSync(() => onChange(next));
    find()?.focus();
  };

  const add = () => {
    const blank = Object.fromEntries(spec.fields.map(({ name }) => [name, '']));
    changeAndFocus([...items, { ...blank, id: crypto.randomUUID() }], () =>
      list.current?.lastElementChild?.querySelector('input'),
    );
  };

  const move = (index: number, step: -1 | 1, button: HTMLElement) => {
    const target = index + step;
    if (target < 0 || target >= items.length) return;
    const next = [...items];
    [next[index], next[target]] = [next[target]!, next[index]!];
    changeAndFocus(next, () => button);
  };

  const remove = (item: Item, label: string) => {
    const hasText = spec.fields.some(({ name }) => item[name]?.trim());
    if (hasText && !window.confirm(`Delete ${label}? This can't be undone.`)) return;
    changeAndFocus(
      items.filter(({ id }) => id !== item.id),
      () => addButton.current,
    );
  };

  const edit = (item: Item, name: string, value: string): Item =>
    spec.key === 'links' && name === 'url'
      ? setLinkUrl(item as Item & CvData['links'][number], value)
      : { ...item, [name]: value };

  return (
    <section className="form-section">
      <h2>{spec.title}</h2>
      <div ref={list} className="items">
        {items.map((item, index) => {
          const label = `${spec.noun} ${index + 1}`;
          return (
            <fieldset key={item.id}>
              <legend className="sr-only">{label}</legend>
              <div className="fields">
                {spec.fields.map(({ name, ...field }) => (
                  <Field
                    key={name}
                    {...field}
                    value={item[name] ?? ''}
                    onChange={(value) =>
                      onChange(items.map((other) => (other.id === item.id ? edit(other, name, value) : other)))
                    }
                  />
                ))}
              </div>
              <div className="item-actions">
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Move ${label} up`}
                  aria-disabled={index === 0}
                  onClick={(event) => move(index, -1, event.currentTarget)}
                >
                  <ArrowUp aria-hidden />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Move ${label} down`}
                  aria-disabled={index === items.length - 1}
                  onClick={(event) => move(index, 1, event.currentTarget)}
                >
                  <ArrowDown aria-hidden />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Delete ${label}`}
                  onClick={() => remove(item, label)}
                >
                  <Trash2 aria-hidden />
                </button>
              </div>
            </fieldset>
          );
        })}
      </div>
      <button ref={addButton} type="button" className="button" onClick={add}>
        <Plus aria-hidden /> Add {spec.noun}
      </button>
    </section>
  );
}

export function CvForm({ data, onChange }: { data: CvData; onChange: (data: CvData) => void }) {
  const set = (key: 'fullName' | 'headline' | 'email' | 'phone' | 'address' | 'summary') => (value: string) =>
    onChange({ ...data, [key]: value });

  return (
    <form onSubmit={(event) => event.preventDefault()}>
      <section className="form-section">
        <h2>Personal details</h2>
        <div className="fields">
          <Field label="Full name" value={data.fullName} onChange={set('fullName')} autoComplete="name" />
          <Field label="Target job title" value={data.headline} onChange={set('headline')} />
          <Field label="Email" type="email" value={data.email} onChange={set('email')} autoComplete="email" />
          <Field label="Phone" type="tel" value={data.phone} onChange={set('phone')} autoComplete="tel" />
          <Field label="City or address" value={data.address} onChange={set('address')} />
          <Field
            label="Profile"
            multiline
            value={data.summary}
            onChange={set('summary')}
            hint="Two or three sentences about what you do and what you want next"
          />
        </div>
      </section>
      {LISTS.map((spec) => (
        <ListEditor
          key={spec.key}
          spec={spec}
          items={data[spec.key]}
          onChange={(items) => onChange({ ...data, [spec.key]: items })}
        />
      ))}
    </form>
  );
}
