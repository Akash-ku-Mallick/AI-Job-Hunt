import { NextResponse } from 'next/server';
import { runMigration } from '@/app/lib/migrate';

export async function POST() {
  try {
    const result = await runMigration();
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Migration failed' }, { status: 500 });
  }
}

export async function GET() {
  try {
    const result = await runMigration();
    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Migration failed' }, { status: 500 });
  }
}
