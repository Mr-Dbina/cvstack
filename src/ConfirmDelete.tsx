import { useEffect, useId, useRef } from 'react';

interface Props {
  title: string;
  /** Name of the item, shown in the question. */
  name: string;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDelete({ title, name, onConfirm, onClose }: Props) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);

  // The browser then keeps focus inside, starts on Cancel, and closes on Escape.
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);

  // Closing before the unmount lets the browser return focus to the button that opened the dialog.
  return (
    <dialog
      ref={dialog}
      role="alertdialog"
      className="dialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
      onClose={onClose}
      onClick={({ target, currentTarget, clientX, clientY }) => {
        // The dialog is the target for its backdrop, but also for its own padding.
        const { left, right, top, bottom } = currentTarget.getBoundingClientRect();
        const outside = clientX < left || clientX > right || clientY < top || clientY > bottom;
        if (target === currentTarget && outside) currentTarget.close();
      }}
    >
      <h2 id={`${id}-title`}>{title}</h2>
      <p id={`${id}-text`} className="delete-text">
        {`Delete "${name}"? This can't be undone.`}
      </p>
      <div className="dialog-actions">
        <button type="button" className="button" onClick={() => dialog.current!.close()}>
          Cancel
        </button>
        <button
          type="button"
          className="button danger"
          onClick={() => {
            dialog.current!.close();
            onConfirm();
          }}
        >
          Delete
        </button>
      </div>
    </dialog>
  );
}
