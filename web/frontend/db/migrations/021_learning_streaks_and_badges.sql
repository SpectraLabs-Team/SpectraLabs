-- Server-side Learning Centre activities, timezone-aware streaks, and shareable achievement badges.

CREATE TABLE IF NOT EXISTS user_learning_activities (
    id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id          uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    activity_type    text        NOT NULL CHECK (activity_type IN ('lesson_complete', 'quiz_pass', 'module_complete')),
    topic_key        text        NOT NULL,
    activity_date    date        NOT NULL,
    timezone         text        NOT NULL DEFAULT 'UTC',
    idempotency_key  text        NOT NULL,
    created_at       timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, activity_type, topic_key),
    UNIQUE (user_id, idempotency_key)
);

CREATE INDEX IF NOT EXISTS idx_user_learning_activities_user_date
    ON user_learning_activities (user_id, activity_date DESC);

CREATE TABLE IF NOT EXISTS user_learning_streaks (
    user_id                     uuid        PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    current_streak              integer     NOT NULL DEFAULT 0 CHECK (current_streak >= 0),
    longest_streak              integer     NOT NULL DEFAULT 0 CHECK (longest_streak >= 0),
    last_activity_date          date,
    timezone                    text        NOT NULL DEFAULT 'UTC',
    total_qualifying_activities integer     NOT NULL DEFAULT 0 CHECK (total_qualifying_activities >= 0),
    updated_at                  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS user_achievements (
    id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           uuid        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    badge_id          text        NOT NULL,
    share_token       text        NOT NULL UNIQUE,
    is_public         boolean     NOT NULL DEFAULT true,
    show_display_name boolean     NOT NULL DEFAULT true,
    earned_at         timestamptz NOT NULL DEFAULT now(),
    revoked_at        timestamptz,
    UNIQUE (user_id, badge_id)
);

CREATE INDEX IF NOT EXISTS idx_user_achievements_user_earned
    ON user_achievements (user_id, earned_at DESC);
