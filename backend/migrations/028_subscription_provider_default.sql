-- Default subscription records use Bookdine's configured billing provider.
-- This preserves the existing Starter assignment behavior while satisfying
-- schemas where subscriptions.provider is required.
ALTER TABLE public.subscriptions
  ALTER COLUMN provider SET DEFAULT 'razorpay';
