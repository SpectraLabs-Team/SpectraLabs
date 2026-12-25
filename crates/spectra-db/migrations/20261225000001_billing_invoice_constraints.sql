-- Audit Fix #22: Prevent duplicate tax invoices and preserve statutory invoice history.

CREATE UNIQUE INDEX IF NOT EXISTS invoices_razorpay_payment_id_uidx
    ON invoices (razorpay_payment_id)
    WHERE razorpay_payment_id IS NOT NULL;

ALTER TABLE invoices
    DROP CONSTRAINT IF EXISTS invoices_user_id_fkey;

ALTER TABLE invoices
    ADD CONSTRAINT invoices_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT;
