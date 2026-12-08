import { NextRequest, NextResponse } from 'next/server';
import { customersRepo } from '@/lib/repo';
import { withAuth } from '@/lib/api-auth';

export async function GET(req: NextRequest) {
  return withAuth(req, async () => {
    const q = req.nextUrl.searchParams.get('q') || '';
    return NextResponse.json(await customersRepo.search(q));
  });
}

export async function POST(req: NextRequest) {
  return withAuth(req, async () => {
    const body = await req.json();
    if (!body.name) return NextResponse.json({ error: 'Name is required' }, { status: 400 });
    const customer = await customersRepo.create(body);
    return NextResponse.json(customer, { status: 201 });
  });
}

// Log a payment
export async function PUT(req: NextRequest) {
  return withAuth(req, async () => {
    const { customerId, amount, notes, method } = await req.json();
    try {
      const customer = await customersRepo.logPayment(Number(customerId), Number(amount), notes, method === 'CARD' ? 'CARD' : 'CASH');
      return NextResponse.json(customer);
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'Failed to log payment' }, { status: 400 });
    }
  });
}

export async function DELETE(req: NextRequest) {
  return withAuth(req, async () => {
    const id = Number(req.nextUrl.searchParams.get('id'));
    if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });
    await customersRepo.remove(id);
    return NextResponse.json({ success: true });
  });
}
