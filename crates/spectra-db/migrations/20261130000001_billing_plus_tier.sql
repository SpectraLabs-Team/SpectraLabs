-- M47: Add 'plus' plan tier to subscriptions check constraint
ALTER TABLE subscriptions DROP CONSTRAINT IF EXISTS subscriptions_plan_tier_check;
ALTER TABLE subscriptions ADD CONSTRAINT subscriptions_plan_tier_check CHECK (plan_tier IN ('free', 'plus', 'pro', 'institutional'));
