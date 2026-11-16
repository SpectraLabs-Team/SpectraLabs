/**
 * Log Scrubber Utility (M31 Task 8)
 *
 * Ensures all log lines, error messages, and telemetry events are strictly sanitized
 * before emission to console, files, or external collectors (Sentry, CloudWatch, Datadog).
 * Redacts bearer tokens, API tokens, passwords, TOTP secrets, session cookies, and emails.
 */

const BEARER_REGEX = /Bearer\s+[A-Za-z0-9._~+/-]+=*/gi;
const SPECTRA_TOKEN_REGEX = /spectra_(?:pat|wat)_[A-Za-z0-9_-]{30,}/g;
const SESSION_COOKIE_REGEX = /spectra_session=[A-Za-z0-9_%-+=]+/gi;
const PASSWORD_FIELD_REGEX = /"(?:password|current_password|new_password|passwd|pass)":\s*"[^"]*"/gi;
const TOTP_SECRET_REGEX = /"(?:totp_secret|secret_ciphertext|recovery_code)":\s*"[^"]*"/gi;
const API_KEY_FIELD_REGEX = /"(?:apiKey|api_secret|secretKey|secret|private_key|token|webhook_secret|signing_secret|master_key)":\s*"[^"]*"/gi;
const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

export interface ScrubOptions {
  maskEmails?: boolean;
}

/**
 * Scrubs a text string by replacing recognized sensitive tokens with redacted placeholders.
 */
export function scrubString(input: string, options: ScrubOptions = {}): string {
  if (!input || typeof input !== 'string') return input;

  let result = input
    .replace(BEARER_REGEX, 'Bearer [REDACTED]')
    .replace(SPECTRA_TOKEN_REGEX, 'spectra_pat_[REDACTED]')
    .replace(SESSION_COOKIE_REGEX, 'spectra_session=[REDACTED]')
    .replace(PASSWORD_FIELD_REGEX, '"password":"[REDACTED]"')
    .replace(TOTP_SECRET_REGEX, '"secret":"[REDACTED]"')
    .replace(API_KEY_FIELD_REGEX, '"secret":"[REDACTED]"');

  if (options.maskEmails) {
    result = result.replace(EMAIL_REGEX, (match) => {
      const [local, domain] = match.split('@');
      if (!domain) return '[REDACTED_EMAIL]';
      const visible = local.length > 2 ? `${local[0]}***${local[local.length - 1]}` : '***';
      return `${visible}@${domain}`;
    });
  }

  return result;
}

const SENSITIVE_KEY_NAMES = new Set([
  'password',
  'current_password',
  'new_password',
  'password_hash',
  'secret',
  'totp_secret',
  'secret_ciphertext',
  'wrapped_key',
  'api_key',
  'api_secret',
  'token',
  'access_token',
  'refresh_token',
  'authorization',
  'cookie',
  'recovery_codes',
  'recovery_key',
  'webhook_secret',
  'signing_secret',
  'master_key',
]);

/**
 * Deeply clones an object, redacting values of any sensitive keys.
 */
export function scrubObject<T>(obj: T, options: ScrubOptions = {}): T {
  if (obj === null || typeof obj !== 'object') {
    if (typeof obj === 'string') {
      return scrubString(obj, options) as unknown as T;
    }
    return obj;
  }

  if (Buffer.isBuffer(obj)) {
    return Buffer.from('[BUFFER_REDACTED]') as unknown as T;
  }

  if (Array.isArray(obj)) {
    return obj.map((item) => scrubObject(item, options)) as unknown as T;
  }

  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    const lowerKey = key.toLowerCase();
    if (SENSITIVE_KEY_NAMES.has(lowerKey)) {
      out[key] = '[REDACTED]';
    } else if (typeof value === 'string') {
      out[key] = scrubString(value, options);
    } else if (typeof value === 'object' && value !== null) {
      out[key] = scrubObject(value, options);
    } else {
      out[key] = value;
    }
  }

  return out as T;
}

/**
 * Creates a sanitized logger wrapping standard console methods.
 */
export function createScrubbedLogger(logger: Console = console, options: ScrubOptions = {}) {
  const sanitizeArgs = (args: unknown[]) =>
    args.map((arg) => (typeof arg === 'string' ? scrubString(arg, options) : scrubObject(arg, options)));

  return {
    log: (...args: unknown[]) => logger.log(...sanitizeArgs(args)),
    info: (...args: unknown[]) => logger.info(...sanitizeArgs(args)),
    warn: (...args: unknown[]) => logger.warn(...sanitizeArgs(args)),
    error: (...args: unknown[]) => logger.error(...sanitizeArgs(args)),
  };
}
