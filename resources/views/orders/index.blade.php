<x-app-layout>
    <x-slot name="header">
        <div class="flex items-center gap-3">
            <div class="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-pink-100 to-blue-100 text-pink-600">
                <svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 7h18M5 7l1 13h12l1-13M9 7V4h6v3m-6 5h6"/></svg>
            </div>
            <div><h2 class="font-semibold text-xl text-gray-800">Orders</h2><p class="text-xs text-gray-500">Review customer purchases and payment details</p></div>
        </div>
    </x-slot>
    <link href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;600;700&family=DM+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
    <style>
        .orders-root{font-family:'DM Sans',sans-serif}.orders-display{font-family:'Playfair Display',serif}
        .orders-card{background:#fff;border:1px solid rgba(244,114,182,.13);border-radius:22px;box-shadow:0 2px 22px rgba(244,114,182,.06),0 1px 4px rgba(0,0,0,.035);overflow:hidden}
        .orders-table th{font-size:10px;letter-spacing:.12em;text-transform:uppercase;color:#9ca3af;font-weight:700;padding:15px 18px;text-align:left;white-space:nowrap}
        .orders-table td{padding:15px 18px;border-top:1px solid #f3f4f6;vertical-align:middle}
        .orders-label{display:block;font-size:10px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:#9ca3af;margin-bottom:5px}
    </style>
    <div class="orders-root min-h-screen px-4 py-7 sm:px-6 lg:px-8" style="background:linear-gradient(135deg,#fdf2f8 0%,#f0f9ff 55%,#fdf4ff 100%)">
        <div class="mx-auto max-w-7xl space-y-6">
            <div class="relative overflow-hidden rounded-3xl p-6 md:p-8" style="background:linear-gradient(135deg,#130826,#1e0d4a,#0a1628);box-shadow:0 20px 50px rgba(13,5,32,.22)">
                <div class="pointer-events-none absolute -right-10 -top-12 h-48 w-48 rounded-full" style="background:radial-gradient(circle,rgba(244,114,182,.24),transparent 70%)"></div>
                <p class="mb-2 text-[10px] font-bold uppercase tracking-[.3em] text-pink-200/70">Store management</p>
                <h1 class="orders-display text-3xl font-bold text-white">Order overview</h1>
                <p class="mt-2 text-sm text-white/50">Search orders and open any order to review its full details.</p>
            </div>
            <div class="orders-card p-5 md:p-6">
                <form method="GET" action="{{ route('orders.index') }}" class="grid gap-3 md:grid-cols-[1fr_220px_auto_auto]">
                    <label class="sr-only" for="order-search">Search orders</label>
                    <input id="order-search" name="search" value="{{ request('search') }}" placeholder="Order number, customer name, email or phone" class="w-full rounded-xl border-gray-200 px-4 py-3 text-sm focus:border-pink-300 focus:ring-pink-200">
                    <label class="sr-only" for="order-status">Filter by status</label>
                    <select id="order-status" name="status" class="rounded-xl border-gray-200 px-4 py-3 text-sm focus:border-pink-300 focus:ring-pink-200">
                        <option value="">All order statuses</option>
                        @foreach(['pending', 'payment_review', 'confirmed', 'processing', 'shipped', 'completed', 'cancelled'] as $status)
                            <option value="{{ $status }}" @selected(request('status') === $status)>{{ ucfirst(str_replace('_', ' ', $status)) }}</option>
                        @endforeach
                    </select>
                    <button class="rounded-xl px-6 py-3 text-sm font-bold text-white shadow-md transition hover:opacity-90" style="background:linear-gradient(135deg,#ec4899,#3b82f6)">Apply filters</button>
                    @if(request()->hasAny(['search', 'status']))<a href="{{ route('orders.index') }}" class="rounded-xl border border-gray-200 px-5 py-3 text-center text-sm font-semibold text-gray-600 hover:bg-gray-50">Clear filters</a>@endif
                </form>
            </div>
            <div class="orders-card">
                <div class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-5 py-4 md:px-6"><div><h2 class="orders-display text-lg font-semibold text-gray-800">Customer orders</h2><p class="mt-1 text-xs text-gray-400">{{ $orders->total() }} orders found</p></div></div>
                <div class="overflow-x-auto">
                    <table class="orders-table min-w-full text-sm">
                        <thead style="background:#fafafa"><tr><th>Order</th><th>Customer</th><th>Placed</th><th>Items</th><th>Payment</th><th>Status</th><th style="text-align:right">Total</th><th></th></tr></thead>
                        <tbody>
                            @forelse($orders as $order)
                                <tr class="transition hover:bg-pink-50/40">
                                    <td><a href="{{ route('orders.show', $order) }}" class="font-bold text-gray-800 hover:text-pink-600">{{ $order->order_number }}</a></td>
                                    <td><div class="font-semibold text-gray-800">{{ $order->first_name }} {{ $order->last_name }}</div><div class="mt-1 text-xs text-gray-500">{{ $order->contact_email }}</div></td>
                                    <td class="whitespace-nowrap text-gray-600">{{ $order->created_at?->format('M d, Y') }}<div class="mt-1 text-xs text-gray-400">{{ $order->created_at?->format('h:i A') }}</div></td>
                                    <td class="text-gray-600">{{ $order->items_count }} {{ $order->items_count === 1 ? 'line' : 'lines' }}</td>
                                    <td><div class="font-medium text-gray-700">{{ ucfirst(str_replace('_', ' ', $order->payment_method)) }}</div><div class="mt-1 text-xs text-gray-500">{{ ucfirst(str_replace('_', ' ', $order->payment_status)) }}</div></td>
                                    <td><span class="inline-flex rounded-full px-3 py-1 text-xs font-bold {{ in_array($order->status, ['confirmed','completed','shipped']) ? 'bg-emerald-50 text-emerald-700' : (in_array($order->status, ['cancelled','payment_review']) ? 'bg-amber-50 text-amber-700' : 'bg-blue-50 text-blue-700') }}">{{ ucfirst(str_replace('_', ' ', $order->status)) }}</span></td>
                                    <td class="whitespace-nowrap text-right font-bold text-gray-900">Rs {{ number_format($order->total, 2) }}</td>
                                    <td class="whitespace-nowrap text-right"><a class="inline-flex items-center gap-1 font-bold text-pink-600 hover:text-pink-800" href="{{ route('orders.show', $order) }}">View details <span aria-hidden="true">&rsaquo;</span></a></td>
                                </tr>
                            @empty
                                <tr><td colspan="8" class="px-6 py-16 text-center"><div class="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-pink-50 text-pink-400"><svg class="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 7h18M5 7l1 13h12l1-13"/></svg></div><p class="font-semibold text-gray-700">No matching orders</p><p class="mt-1 text-sm text-gray-400">Try a different search or clear the filters.</p></td></tr>
                            @endforelse
                        </tbody>
                    </table>
                </div>
                @if($orders->hasPages())<div class="border-t border-gray-100 px-5 py-4">{{ $orders->links() }}</div>@endif
            </div>
        </div>
    </div>
</x-app-layout>
