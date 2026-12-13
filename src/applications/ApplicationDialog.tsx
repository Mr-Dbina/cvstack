import { useEffect, useId, useRef, type ComponentProps } from 'react';
import { CvOptions } from '../CvOptions';
import type { Cv } from '../cv/schema';
import { applicationSchema, STATUS_LABELS, STATUSES, type Application } from './schema';

const formSchema = applicationSchema.omit({ id: true, position: true, updatedAt: true });

export type ApplicationFields = Pick<Application, keyof typeof formSchema.shape>;

interface Props {
  title: string;
  application: Application;
  cvs: Cv[];
  /** Resolves to false when the browser could not save. The form then stays open. */
  onSave: (fields: ApplicationFields) => Promise<boolean>;
  onClose: () => void;
}

export function ApplicationDialog({ title, application, cvs, onSave, onClose }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);

  const submit = async (form: HTMLFormElement) => {
    const values = Object.entries(Object.fromEntries(new FormData(form)));
    const fields = formSchema.parse(Object.fromEntries(values.map(([name, value]) => [name, String(value).trim()])));
    if (await onSave(fields)) dialog.current?.close();
  };

  const input = (name: 'role' | 'company' | 'appliedOn' | 'url', label: string, props: ComponentProps<'input'> = {}) => (
    <div className="field">
      <label htmlFor={`${id}-${name}`}>{label}</label>
      <input id={`${id}-${name}`} name={name} defaultValue={application[name]} autoComplete="off" {...props} />
    </div>
  );
  // The pattern rejects a value that is only spaces.
  const required = { required: true, pattern: '.*\\S.*', title: 'Enter some text' };

  // Closing before the unmount lets the browser return focus to the button that opened the form.
  return (
    <dialog ref={dialog} className="dialog application-dialog" aria-labelledby={`${id}-title`} onClose={onClose}>
      <h2 id={`${id}-title`}>{title}</h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit(event.currentTarget);
        }}
      >
        <div className="fields">
          {input('role', 'Job title', required)}
          {input('company', 'Company', required)}
          <div className="field">
            <label htmlFor={`${id}-status`}>Status</label>
            <select id={`${id}-status`} name="status" defaultValue={application.status}>
              {STATUSES.map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status]}
                </option>
              ))}
            </select>
          </div>
          {input('appliedOn', 'Date applied', { type: 'date' })}
          <div className="field wide">
            <label htmlFor={`${id}-cv`}>CV you sent</label>
            <select id={`${id}-cv`} name="cvId" defaultValue={application.cvId}>
              <CvOptions cvs={cvs} value={application.cvId} none="No CV" />
            </select>
          </div>
          <div className="wide">{input('url', 'Link', { inputMode: 'url' })}</div>
          <div className="field wide">
            <label htmlFor={`${id}-notes`}>Notes</label>
            <textarea id={`${id}-notes`} name="notes" rows={4} defaultValue={application.notes} />
          </div>
        </div>
        <div className="dialog-actions">
          <button type="button" className="button" onClick={() => dialog.current!.close()}>
            Cancel
          </button>
          <button type="submit" className="button primary">
            Save
          </button>
        </div>
      </form>
    </dialog>
  );
}
