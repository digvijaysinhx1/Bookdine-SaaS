import Button from "./Button.jsx";
import Dialog from "./Dialog.jsx";

const ConfirmationDialog = ({ open, onClose, onConfirm, title = "Confirm action", description, children, confirmLabel = "Confirm", cancelLabel = "Cancel", variant = "danger", loading = false }) => (
  <Dialog open={open} onClose={onClose} title={title} description={description} size="sm" closeOnEscape={!loading} closeOnBackdrop={!loading}
    footer={<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><Button variant="secondary" onClick={onClose} disabled={loading}>{cancelLabel}</Button><Button variant={variant} onClick={onConfirm} isLoading={loading}>{confirmLabel}</Button></div>}>
    {children ? <div className="text-sm text-text-secondary">{children}</div> : null}
  </Dialog>
);
export default ConfirmationDialog;
