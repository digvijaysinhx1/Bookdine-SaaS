import { useState, useEffect, useCallback } from "react";
import { useAuth } from "../../hooks/useAuth.js";
import { getSettings, updateSettings, updateRestaurantSlug } from "../../services/settingService.js";
import Loader from "../../components/Loader.jsx";
import Alert from "../../components/Alert.jsx";
import ErrorState from "../../components/ErrorState.jsx";
import Button from "../../components/Button.jsx";
import Input from "../../components/Input.jsx";
import Textarea from "../../components/Textarea.jsx";
import TimePicker from "../../components/TimePicker.jsx";
import ToggleSwitch from "../../components/ToggleSwitch.jsx";
import Card from "../../components/Card.jsx";
import PageContainer from "../../components/PageContainer.jsx";
import PageHeader from "../../components/PageHeader.jsx";
import { copyText } from "../../utils/copyText.js";

const Settings = () => {
  const { accessToken } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [settings, setSettings] = useState({ opening_time: "", closing_time: "", minimum_guests: 1, maximum_guests: 10, booking_window_days: 30, cancellation_hours_before: 24, email_confirmation: true, whatsapp_confirmation: false, is_active: true, booking_enabled: true });
  const [validationErrors, setValidationErrors] = useState({});
  const [slugDraft, setSlugDraft] = useState("");
  const [slugSubmitting, setSlugSubmitting] = useState(false);
  const [slugFeedback, setSlugFeedback] = useState("");
  const [slugFeedbackIsError, setSlugFeedbackIsError] = useState(false);
  const publicBookingUrl = settings.public_booking_url || (settings.slug && import.meta.env.DEV ? `${window.location.origin}/book/${settings.slug}` : "");
  const embedSnippet = publicBookingUrl ? `<iframe src="${publicBookingUrl}" title="Book a table" width="100%" height="720" style="border:0;max-width:100%;" loading="lazy"></iframe>` : "";

  const fetchSettings = useCallback(async () => {
    setIsLoading(true); setError("");
    try {
      const data = await getSettings(accessToken);
      setSettings(data); setSlugDraft(data.slug || ""); setSettingsLoaded(true);
    } catch (err) { setError(err.message || "Failed to load settings"); }
    finally { setIsLoading(false); }
  }, [accessToken]);
  useEffect(() => { fetchSettings(); }, [fetchSettings]);

  const validateForm = () => {
    const errors = {};
    if (!settings.opening_time) errors.opening_time = "Opening time is required";
    if (!settings.closing_time) errors.closing_time = "Closing time is required";
    if (settings.opening_time && settings.closing_time && settings.closing_time <= settings.opening_time) errors.closing_time = "Closing time must be greater than opening time";
    if (settings.minimum_guests <= 0) errors.minimum_guests = "Minimum guests must be greater than 0";
    if (settings.maximum_guests < settings.minimum_guests) errors.maximum_guests = "Maximum guests must be greater than or equal to minimum guests";
    if (settings.booking_window_days <= 0) errors.booking_window_days = "Booking window must be greater than 0";
    if (settings.cancellation_hours_before < 0) errors.cancellation_hours_before = "Cancellation hours cannot be negative";
    if (!settings.email_confirmation && !settings.whatsapp_confirmation) errors.notifications = "At least one notification option must be enabled";
    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  };
  const handleSubmit = async (event) => {
    event.preventDefault(); setError(""); setSuccessMessage("");
    if (!validateForm()) return;
    setIsSubmitting(true);
    try { await updateSettings(accessToken, settings); setSuccessMessage("Settings updated successfully."); }
    catch (err) { setError(err.message || "Failed to update settings"); }
    finally { setIsSubmitting(false); }
  };
  const handleChange = (field, value) => { setSettings((prev) => ({ ...prev, [field]: value })); setValidationErrors((prev) => ({ ...prev, [field]: null, notifications: null })); };
  const handleSlugSubmit = async (event) => {
    event.preventDefault(); setSlugFeedback(""); setSlugSubmitting(true);
    const previousSlug = settings.slug;
    try {
      const saved = await updateRestaurantSlug(accessToken, slugDraft);
      setSettings((current) => ({ ...current, slug: saved.slug, public_booking_url: saved.public_booking_url })); setSlugDraft(saved.slug);
      setSlugFeedback(previousSlug && previousSlug !== saved.slug ? "Slug saved. The previous booking link will no longer resolve." : "Slug saved."); setSlugFeedbackIsError(false);
    } catch (err) { setSlugFeedback(err.message || "Could not save the restaurant slug."); setSlugFeedbackIsError(true); }
    finally { setSlugSubmitting(false); }
  };
  const copyValue = async (value, success) => {
    try { await copyText(value); setSlugFeedback(success); setSlugFeedbackIsError(false); }
    catch (err) { setSlugFeedback(err.message || "Could not copy the text."); setSlugFeedbackIsError(true); }
  };

  if (isLoading) return <PageContainer flush><PageHeader title="Settings" description="Configure booking and operating settings." /><Loader variant="section" label="Loading settings…" /></PageContainer>;
  if (!settingsLoaded) return <PageContainer flush><PageHeader title="Settings" description="Configure booking and operating settings." /><ErrorState className="mt-6" title="Settings could not be loaded" description={error} onRetry={fetchSettings} /></PageContainer>;

  return <PageContainer flush className="max-w-none">
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader title="Settings" description="Configure your restaurant's operating hours, booking limits and guest communications." action={<Button type="submit" form="restaurant-settings-form" isLoading={isSubmitting}>Save changes</Button>} />
      {error ? <Alert variant="error" title="Settings could not be saved">{error}</Alert> : null}
      {successMessage ? <Alert variant="success">{successMessage}</Alert> : null}

      <Card title="Customer booking link" description="Share the direct booking link or embed it on your website.">
        <form onSubmit={handleSlugSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <Input id="restaurant-slug" label="Restaurant slug" value={slugDraft} onChange={(event) => setSlugDraft(event.target.value)} maxLength={100} placeholder="roasted-beans-cafe" autoCapitalize="none" spellCheck={false} hint="Lowercase letters, numbers and hyphens. Spaces and uppercase letters are normalized when saved." className="min-w-0 flex-1" />
          <Button type="submit" isLoading={slugSubmitting} disabled={slugSubmitting || !slugDraft.trim()}>Save link</Button>
        </form>
        {slugFeedback ? <Alert variant={slugFeedbackIsError ? "error" : "success"} className="mt-4">{slugFeedback}</Alert> : null}
        {settings.slug ? <div className="mt-5 space-y-4 border-t border-border pt-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div className="min-w-0"><p className="text-xs font-medium text-text-secondary">Saved slug</p><p className="mt-1 font-medium text-text-primary">{settings.slug}</p>
            {publicBookingUrl ? <a className="mt-1 block break-all text-sm text-brand-700 underline underline-offset-2" href={publicBookingUrl} target="_blank" rel="noreferrer">{publicBookingUrl}</a> : <p className="mt-1 text-sm text-amber-800">Set the public app URL in the backend environment to publish an absolute booking link.</p>}</div>
            <Button type="button" variant="secondary" onClick={() => copyValue(publicBookingUrl, "Booking URL copied.")} disabled={!publicBookingUrl}>Copy booking URL</Button></div>
          {embedSnippet ? <div><Textarea id="booking-embed" label="Website embed code" readOnly value={embedSnippet} rows={3} className="font-mono text-xs" /><Button type="button" variant="secondary" className="mt-2" onClick={() => copyValue(embedSnippet, "Embed snippet copied.")}>Copy embed code</Button><p className="mt-2 text-xs text-text-secondary">The website hosting this app must allow framing from the cafe website.</p></div> : null}
        </div> : null}
      </Card>

      <form id="restaurant-settings-form" onSubmit={handleSubmit} className="space-y-4">
        <Card title="Operating hours" description="Set the daily opening and closing time used for bookings.">
          <div className="grid gap-4 sm:grid-cols-2"><TimePicker label="Opening time" value={settings.opening_time} onChange={(value) => handleChange("opening_time", value)} error={validationErrors.opening_time} /><TimePicker label="Closing time" value={settings.closing_time} onChange={(value) => handleChange("closing_time", value)} error={validationErrors.closing_time} /></div>
        </Card>
        <Card title="Guest limits" description="Set the party-size range accepted by your booking flow.">
          <div className="grid gap-4 sm:grid-cols-2"><Input id="minimum-guests" label="Minimum guests" type="number" min="1" value={settings.minimum_guests} onChange={(event) => handleChange("minimum_guests", Number.parseInt(event.target.value, 10) || 0)} error={validationErrors.minimum_guests} required /><Input id="maximum-guests" label="Maximum guests" type="number" min="1" value={settings.maximum_guests} onChange={(event) => handleChange("maximum_guests", Number.parseInt(event.target.value, 10) || 0)} error={validationErrors.maximum_guests} required /></div>
        </Card>
        <Card title="Booking policies" description="Choose how far ahead guests can book and when they can cancel.">
          <div className="grid gap-4 sm:grid-cols-2"><Input id="booking-window-days" label="Booking window" type="number" min="1" hint="Number of days in advance a guest can book." value={settings.booking_window_days} onChange={(event) => handleChange("booking_window_days", Number.parseInt(event.target.value, 10) || 0)} error={validationErrors.booking_window_days} required /><Input id="cancellation-hours-before" label="Cancellation cutoff" type="number" min="0" hint="Minimum hours before the reservation that a guest may cancel." value={settings.cancellation_hours_before} onChange={(event) => handleChange("cancellation_hours_before", Number.parseInt(event.target.value, 10) || 0)} error={validationErrors.cancellation_hours_before} required /></div>
        </Card>
        <Card title="Guest notifications" description="Choose which confirmation channels are enabled.">
          <div className="space-y-4"><ToggleSwitch label="Email confirmation" checked={settings.email_confirmation} onChange={(checked) => handleChange("email_confirmation", checked)} /><ToggleSwitch label="WhatsApp confirmation" checked={settings.whatsapp_confirmation} onChange={(checked) => handleChange("whatsapp_confirmation", checked)} />{validationErrors.notifications ? <p role="alert" className="text-sm text-danger">{validationErrors.notifications}</p> : null}</div>
        </Card>
        <Card title="Booking availability" description="Pause or resume new customer reservations. Existing bookings and your dashboard remain available.">
          <ToggleSwitch label={settings.booking_enabled ? "Accepting reservations" : "Not accepting reservations"} checked={settings.booking_enabled} onChange={(checked) => handleChange("booking_enabled", checked)} />
          <p className="mt-2 text-sm text-text-secondary">This setting controls customer bookings only. Platform account status is managed separately.</p>
        </Card>
        <div className="flex justify-end pb-4"><Button type="submit" isLoading={isSubmitting}>Save changes</Button></div>
      </form>
    </div>
  </PageContainer>;
};

export default Settings;
