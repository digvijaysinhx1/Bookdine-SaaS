import { useState, useEffect, useCallback } from "react";
import { useAuth } from "../../hooks/useAuth.js";
import { getTables, createTable, updateTable, deleteTable } from "../../services/tableService.js";
import Loader from "../../components/Loader.jsx";
import Alert from "../../components/Alert.jsx";
import ErrorState from "../../components/ErrorState.jsx";
import EmptyState from "../../components/EmptyState.jsx";
import Button from "../../components/Button.jsx";
import Input from "../../components/Input.jsx";
import Select from "../../components/Select.jsx";
import Card from "../../components/Card.jsx";
import PageContainer from "../../components/PageContainer.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import Dialog from "../../components/Dialog.jsx";
import ConfirmationDialog from "../../components/ConfirmationDialog.jsx";
import StatusBadge from "../../components/StatusBadge.jsx";

const blankTable = () => ({ table_number: "", capacity: "", location: "Indoor", status: "Active" });
const Tables = () => {
  const { accessToken } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [tables, setTables] = useState([]);
  const [showModal, setShowModal] = useState(false);
  const [editingTable, setEditingTable] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [formData, setFormData] = useState(blankTable);
  const [validationErrors, setValidationErrors] = useState({});

  const fetchTables = useCallback(async ({ showLoading = true } = {}) => {
    if (showLoading) setIsLoading(true);
    setError("");
    try { setTables(await getTables(accessToken)); }
    catch (err) { setError(err.message || "Failed to load tables"); }
    finally { if (showLoading) setIsLoading(false); }
  }, [accessToken]);
  useEffect(() => { fetchTables(); }, [fetchTables]);

  const validateForm = () => {
    const errors = {};
    if (!formData.table_number.trim()) errors.table_number = "Table number is required";
    if (!formData.capacity || formData.capacity <= 0) errors.capacity = "Capacity must be greater than 0";
    if (!formData.location) errors.location = "Location is required";
    if (!formData.status) errors.status = "Status is required";
    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  };
  const resetForm = () => { setFormData(blankTable()); setEditingTable(null); setValidationErrors({}); };
  const handleSubmit = async (event) => {
    event.preventDefault();
    setError(""); setSuccessMessage("");
    if (!validateForm()) return;
    setIsSubmitting(true);
    const isEditing = Boolean(editingTable);
    try {
      const payload = { ...formData, capacity: Number.parseInt(formData.capacity, 10) };
      if (isEditing) await updateTable(accessToken, editingTable.id, payload);
      else await createTable(accessToken, payload);
      setSuccessMessage(isEditing ? "Table updated successfully." : "Table created successfully.");
      setShowModal(false); resetForm();
      await fetchTables({ showLoading: false });
    } catch (err) { setError(err.message || (isEditing ? "Failed to update table" : "Failed to create table")); }
    finally { setIsSubmitting(false); }
  };
  const handleEdit = (table) => {
    setEditingTable(table);
    setFormData({ table_number: table.table_number, capacity: table.capacity, location: table.location, status: table.status });
    setValidationErrors({}); setError(""); setShowModal(true);
  };
  const handleAdd = () => { resetForm(); setError(""); setShowModal(true); };
  const handleDelete = async () => {
    if (!deleteConfirm) return;
    setIsSubmitting(true); setError("");
    try {
      await deleteTable(accessToken, deleteConfirm.id);
      setSuccessMessage("Table deleted successfully."); setDeleteConfirm(null);
      await fetchTables({ showLoading: false });
    } catch (err) { setError(err.message || "Failed to delete table"); }
    finally { setIsSubmitting(false); }
  };
  const handleChange = (field, value) => { setFormData((prev) => ({ ...prev, [field]: value })); setValidationErrors((prev) => ({ ...prev, [field]: null })); };

  return <PageContainer flush className="max-w-none">
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader title="Tables" description="Manage tables and seating capacity." action={<Button onClick={handleAdd}>Add table</Button>} />
      {error && !showModal && !deleteConfirm ? <Alert variant="error" title="Table update failed">{error}</Alert> : null}
      {successMessage ? <Alert variant="success">{successMessage}</Alert> : null}

      {isLoading ? <Loader variant="section" label="Loading tables…" /> : error && tables.length === 0 ? <ErrorState title="Tables could not be loaded" description={error} onRetry={() => fetchTables()} /> : tables.length === 0 ?
        <EmptyState title="No tables yet" description="Add your restaurant's first table to start managing seating capacity." action={<Button onClick={handleAdd}>Add table</Button>} /> :
        <section aria-label="Restaurant tables" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {tables.map((table) => <Card key={table.id} className="min-w-0 transition-shadow hover:shadow-elevated" contentClassName="p-4 sm:p-5">
            <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="truncate text-xl font-semibold">Table {table.table_number}</h2><p className="mt-1 text-sm text-text-secondary">{table.capacity} seats</p></div><StatusBadge status={table.status} /></div>
            <dl className="mt-5 grid grid-cols-2 gap-3 rounded-control bg-surface-muted p-3 text-sm"><div><dt className="text-xs text-text-secondary">Capacity</dt><dd className="mt-1 font-semibold tabular-nums text-text-primary">{table.capacity} seats</dd></div><div className="min-w-0"><dt className="text-xs text-text-secondary">Location</dt><dd className="mt-1 truncate font-medium text-text-primary">{table.location || "—"}</dd></div></dl>
            <div className="mt-4 grid grid-cols-2 gap-2"><Button variant="secondary" onClick={() => handleEdit(table)}>Edit</Button><Button variant="danger" onClick={() => setDeleteConfirm(table)}>Delete</Button></div>
          </Card>)}
        </section>}
    </div>

    <Dialog open={showModal} onClose={() => !isSubmitting && setShowModal(false)} title={editingTable ? "Edit table" : "Add table"} description="Set the table label, capacity, location and availability." size="sm" closeOnBackdrop={!isSubmitting} closeOnEscape={!isSubmitting}>
      {error ? <Alert variant="error" className="mb-4">{error}</Alert> : null}
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input id="table-number" label="Table number" value={formData.table_number} onChange={(event) => handleChange("table_number", event.target.value)} error={validationErrors.table_number} placeholder="e.g., T1" required />
        <Input id="table-capacity" label="Capacity" type="number" min="1" value={formData.capacity} onChange={(event) => handleChange("capacity", event.target.value)} error={validationErrors.capacity} placeholder="e.g., 4" required />
        <Select id="table-location" label="Location" value={formData.location} onChange={(event) => handleChange("location", event.target.value)} error={validationErrors.location} required><option value="Indoor">Indoor</option><option value="Outdoor">Outdoor</option><option value="Private Room">Private Room</option><option value="Patio">Patio</option></Select>
        <Select id="table-status" label="Status" value={formData.status} onChange={(event) => handleChange("status", event.target.value)} error={validationErrors.status} required><option value="Active">Active</option><option value="Inactive">Inactive</option></Select>
        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end"><Button type="button" variant="secondary" onClick={() => setShowModal(false)} disabled={isSubmitting}>Cancel</Button><Button type="submit" isLoading={isSubmitting}>{editingTable ? "Save changes" : "Create table"}</Button></div>
      </form>
    </Dialog>
    <ConfirmationDialog open={Boolean(deleteConfirm)} onClose={() => !isSubmitting && setDeleteConfirm(null)} onConfirm={handleDelete} loading={isSubmitting} title="Delete table?" description={deleteConfirm ? `Delete table ${deleteConfirm.table_number}? This cannot be undone.` : "Delete this table?"} confirmLabel="Delete table" variant="danger">
      {error ? <Alert variant="error">{error}</Alert> : null}
    </ConfirmationDialog>
  </PageContainer>;
};

export default Tables;
