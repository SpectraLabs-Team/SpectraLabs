-- Audit Fix #64b (P2): Drop redundant non-unique indexes that duplicate UNIQUE constraints
-- on subscriptions(razorpay_subscription_id) and gst_billing_profiles(user_id).
DROP INDEX IF EXISTS subscriptions_rzp_sub_id_idx;
DROP INDEX IF EXISTS gst_billing_profiles_user_id_idx;