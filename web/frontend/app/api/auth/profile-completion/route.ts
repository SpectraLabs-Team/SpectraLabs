import { NextResponse } from 'next/server';
import { cleanName, MAX_NAME, MIN_NAME } from '@/lib/auth-shared';
import { query } from '@/lib/server/db';
import { requireUser } from '@/lib/server/requireUser';
import { updateName } from '@/lib/server/authStore';

export const dynamic = 'force-dynamic';

const PURPOSES = new Set(['personal_research', 'education', 'professional_research', 'other']);
const EXPERIENCE = new Set(['beginner', 'intermediate', 'advanced']);

type ProfileRow = { phone: string; country: string; purpose: string; experience: string };
const shape = (row?: ProfileRow) => ({
  phone: row?.phone ?? '', country: row?.country ?? '', purpose: row?.purpose ?? '', experience: row?.experience ?? '',
});
const complete = (p: ReturnType<typeof shape>) => Boolean(p.phone && p.country && PURPOSES.has(p.purpose) && EXPERIENCE.has(p.experience));

export async function GET() {
  const { record, res } = await requireUser();
  if (res) return res;
  const rows = await query<ProfileRow>('SELECT phone, country, purpose, experience FROM user_profiles WHERE user_id = $1', [record.id]);
  const profile = shape(rows[0]);
  return NextResponse.json({ ok: true, complete: complete(profile), profile, name: record.name });
}

export async function PUT(req: Request) {
  const { record, res } = await requireUser();
  if (res) return res;
  try {
    const body = await req.json();
    const name = cleanName(body?.name);
    const phone = typeof body?.phone === 'string' ? body.phone.trim().replace(/[^0-9+()\-\s]/g, '').slice(0, 32) : '';
    const country = typeof body?.country === 'string' ? body.country.trim().slice(0, 80) : '';
    const purpose = typeof body?.purpose === 'string' ? body.purpose : '';
    const experience = typeof body?.experience === 'string' ? body.experience : '';
    if (!name || name.length < MIN_NAME || name.length > MAX_NAME) return NextResponse.json({ ok: false, error: `Name must be ${MIN_NAME}–${MAX_NAME} characters.` }, { status: 400 });
    if (!phone || phone.replace(/\D/g, '').length < 7) return NextResponse.json({ ok: false, error: 'Enter a valid phone number.' }, { status: 400 });
    if (!country || country.length > 80) return NextResponse.json({ ok: false, error: 'Enter your country.' }, { status: 400 });
    if (!PURPOSES.has(purpose) || !EXPERIENCE.has(experience)) return NextResponse.json({ ok: false, error: 'Choose your purpose and experience level.' }, { status: 400 });
    const updated = await updateName(record.email, name);
    if (!updated) return NextResponse.json({ ok: false, error: 'Account not found.' }, { status: 404 });
    const rows = await query<ProfileRow>(`INSERT INTO user_profiles (user_id, phone, country, purpose, experience) VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (user_id) DO UPDATE SET phone = EXCLUDED.phone, country = EXCLUDED.country, purpose = EXCLUDED.purpose, experience = EXCLUDED.experience, updated_at = now()
      RETURNING phone, country, purpose, experience`, [record.id, phone, country, purpose, experience]);
    return NextResponse.json({ ok: true, complete: true, profile: shape(rows[0]), name: updated.name });
  } catch (err) {
    console.error('[PROFILE COMPLETION]', err);
    return NextResponse.json({ ok: false, error: 'Could not save your profile.' }, { status: 500 });
  }
}
