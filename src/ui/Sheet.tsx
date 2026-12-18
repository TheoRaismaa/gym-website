import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';

/** A native dialog: the browser handles Escape, focus trapping and returning focus. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        // A number that is still being typed is saved when its field loses focus.
        (document.activeElement as HTMLElement | null)?.blur();
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet">
        <div className="page-head">
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export function Confirm({ title, text, action, onConfirm, onClose }: {
  title: string; text: string; action: string; onConfirm: () => void; onClose: () => void;
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      <p className="muted">{text}</p>
      <div className="row wrap">
        <button className="btn danger" onClick={() => { onClose(); onConfirm(); }}>{action}</button>
        <button className="btn" onClick={onClose}>Cancel</button>
      </div>
    </Sheet>
  );
}
