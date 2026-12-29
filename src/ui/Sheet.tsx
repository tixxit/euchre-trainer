/** A panel that slides over the page: from the bottom on phones, at the side on wide screens. */
import { useEffect, useRef, type ReactNode } from 'react';

/** Props of {@link Sheet}. */
interface SheetProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/** Modal panel. Escape, the backdrop and the close button all dismiss it. */
export function Sheet({ title, onClose, children }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="sheet-body">
        <header>
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">✕</button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
