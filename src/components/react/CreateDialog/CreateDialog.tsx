import { browserDebug } from "@/lib/browser-debug";
import { useBrowserDebug } from "@/lib/use-browser-debug";
import { Button } from "@/components/ui/button";
import { X } from "lucide-react";
import { forwardRef, useId, type MouseEvent, type ReactNode } from "react";
import "./CreateDialog.css";

type Props = {
  title: string;
  description: string;
  children: ReactNode;
  onClose?: () => void;
  busy?: boolean;
};

function closeOnBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target === event.currentTarget) event.currentTarget.close();
}

const CreateDialog = forwardRef<HTMLDialogElement, Props>(function CreateDialog(
  { title, description, children, onClose, busy = false },
  ref
) {
  useBrowserDebug("CreateDialog");
  const titleId = useId();
  const descriptionId = useId();

  return (
    <dialog
      ref={ref}
      className="create-dialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onClick={busy ? undefined : closeOnBackdrop}
      onCancel={(event) => { if (busy) event.preventDefault(); }}
      onClose={() => { browserDebug("dialog.closed"); onClose?.(); }}
    >
      <div className="create-dialog__card">
        <header className="create-dialog__header">
          <div>
            <h2 id={titleId}>{title}</h2>
            <p id={descriptionId}>{description}</p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={(event) => event.currentTarget.closest("dialog")?.close()}
            aria-label="Cerrar"
            disabled={busy}
          >
            <X />
          </Button>
        </header>
        {children}
      </div>
    </dialog>
  );
});

export default CreateDialog;
