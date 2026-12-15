<x-app-layout>
    <x-slot name="header">
        <div class="flex flex-wrap items-center justify-between gap-4">
            <div class="flex items-center gap-3">
                <a href="{{ route('orders.index') }}" class="flex h-9 w-9 items-center justify-center rounded-xl border border-pink-100 bg-white text-pink-600 shadow-sm hover:bg-pink-50" aria-label="Back to orders"><svg class="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 19l-7-7 7-7"/></svg></a>
                <div><p class="text-[10px] font-bold uppercase tracking-[.18em] text-gray-400">Order details</p><h2 class="font-semibold text-xl text-gray-800">{{ $order->order_number }}</h2></div>
            </div>
            <span class="inline-flex rounded-full px-4 py-2 text-xs font-bold {{ in_array($order->status, ['confirmed','completed','shipped']) ? 'bg-emerald-50 text-emerald-700' : (in_array($order->status, ['cancelled','payment_review']) ? 'bg-amber-50 text-amber-700' : 'bg-blue-50 text-blue-700') }}">{{ ucfirst(str_replace('_', ' ', $order->status)) }}</span>
        </div>
    </x-slot>
    <link href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;600;700&family=DM+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
    <style>
        .order-detail-root{font-family:'DM Sans',sans-serif}.order-display{font-family:'Playfair Display',serif}
        .order-card{position:relative;overflow:hidden;background:#fff;border:1px solid rgba(244,114,182,.13);border-radius:22px;box-shadow:0 2px 22px rgba(244,114,182,.06),0 1px 4px rgba(0,0,0,.035)}
        .order-card:before{content:'';position:absolute;inset:0 0 auto;height:3px;background:linear-gradient(90deg,#f9a8d4,#93c5fd)}
        .order-section-title{font-family:'Playfair Display',serif;font-size:17px;font-weight:600;color:#1f2937}
        .order-field-label{display:block;margin-bottom:5px;color:#9ca3af;font-size:10px;font-weight:700;letter-spacing:.1em;text-transform:uppercase}
        .order-field-value{color:#374151;font-size:13px;font-weight:600;overflow-wrap:anywhere}
    </style>
    <div class="order-detail-root min-h-screen px-4 py-7 sm:px-6 lg:px-8" style="background:linear-gradient(135deg,#fdf2f8 0%,#f0f9ff 55%,#fdf4ff 100%)">
        <div class="mx-auto max-w-7xl space-y-6">
            <div class="relative overflow-hidden rounded-3xl p-6 md:p-8" style="background:linear-gradient(135deg,#130826,#1e0d4a,#0a1628);box-shadow:0 20px 50px rgba(13,5,32,.22)">
                <div class="pointer-events-none absolute -right-10 -top-12 h-48 w-48 rounded-full" style="background:radial-gradient(circle,rgba(96,165,250,.2),transparent 70%)"></div>
                <p class="mb-2 text-[10px] font-bold uppercase tracking-[.3em] text-blue-200/70">Order summary</p>
                <div class="flex flex-wrap items-end justify-between gap-4"><div><h1 class="order-display text-3xl font-bold text-white">{{ $order->order_number }}</h1><p class="mt-2 text-sm text-white/50">Placed {{ $order->created_at?->format('M d, Y at h:i A') }}</p></div><div class="min-w-44 rounded-2xl border border-white/10 bg-white/5 px-5 py-3"><p class="text-[10px] font-bold uppercase tracking-[.15em] text-white/45">Order total</p><p class="mt-1 text-2xl font-bold text-emerald-300">Rs {{ number_format($order->total, 2) }}</p></div></div>
            </div>
            <div class="grid gap-6 xl:grid-cols-2">
                <section class="order-card p-6 md:p-7">
                    <div class="mb-6 flex items-center gap-3"><div class="flex h-9 w-9 items-center justify-center rounded-xl bg-pink-50 text-pink-500"><svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M16 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2m16 0v-2a4 4 0 00-3-3.87M14 3.13a4 4 0 010 7.75M14 5a4 4 0 11-8 0 4 4 0 018 0z"/></svg></div><h3 class="order-section-title">Customer and delivery</h3></div>
                    <div class="grid gap-x-6 gap-y-5 sm:grid-cols-2">
                        <div><span class="order-field-label">Customer name</span><div class="order-field-value">{{ $order->first_name }} {{ $order->last_name }}</div></div>
                        <div><span class="order-field-label">Customer account</span><div class="order-field-value">{{ $order->user?->email ?? 'Guest checkout' }}</div></div>
                        <div><span class="order-field-label">Contact email</span><div class="order-field-value">{{ $order->contact_email }}</div></div>
                        <div><span class="order-field-label">Phone</span><div class="order-field-value">{{ $order->phone }}</div></div>
                        <div><span class="order-field-label">Delivery method</span><div class="order-field-value">{{ ucfirst($order->delivery_method) }}</div></div>
                        <div><span class="order-field-label">Postal code</span><div class="order-field-value">{{ $order->postal_code }}</div></div>
                        <div class="sm:col-span-2"><span class="order-field-label">Delivery address</span><div class="order-field-value leading-relaxed">{{ $order->address }}@if($order->apartment), {{ $order->apartment }}@endif<br>{{ $order->city }}, {{ $order->postal_code }}<br>{{ $order->country }}</div></div>
                    </div>
                </section>
                <section class="order-card p-6 md:p-7">
                    <div class="mb-6 flex items-center gap-3"><div class="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600"><svg class="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M2 8h20M4 5h16a2 2 0 012 2v10a2 2 0 01-2 2H4a2 2 0 01-2-2V7a2 2 0 012-2zm3 9h4"/></svg></div><h3 class="order-section-title">Payment and totals</h3></div>
                    <div class="grid gap-x-6 gap-y-5 sm:grid-cols-2">
                        <div><span class="order-field-label">Payment method</span><div class="order-field-value">{{ ucfirst(str_replace('_', ' ', $order->payment_method)) }}</div></div>
                        <div><span class="order-field-label">Payment status</span><div class="order-field-value">{{ ucfirst(str_replace('_', ' ', $order->payment_status)) }}</div></div>
                        <div><span class="order-field-label">Transaction ID</span><div class="order-field-value">{{ $order->transaction_id ?: 'Not recorded' }}</div></div>
                        <div><span class="order-field-label">Payment reference</span><div class="order-field-value">{{ $order->payment_reference ?: 'Not recorded' }}</div></div>
                    </div>
                    <div class="mt-6 space-y-3 border-t border-gray-100 pt-5 text-sm"><div class="flex justify-between text-gray-500"><span>Items subtotal</span><span>Rs {{ number_format($order->subtotal, 2) }}</span></div><div class="flex justify-between text-gray-500"><span>Delivery fee</span><span>Rs {{ number_format($order->shipping_cost, 2) }}</span></div><div class="flex justify-between border-t border-gray-100 pt-3 text-base font-bold text-gray-900"><span>Total paid or due</span><span class="text-pink-600">Rs {{ number_format($order->total, 2) }}</span></div></div>
                </section>
            </div>
            <section class="order-card">
                <div class="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-6 py-5"><div><h3 class="order-section-title">Items in this order</h3><p class="mt-1 text-xs text-gray-400">{{ $order->items->sum('quantity') }} total units across {{ $order->items->count() }} line items</p></div></div>
                <div class="divide-y divide-gray-100">
                    @foreach($order->items as $line)
                        <article class="flex flex-col gap-4 p-5 sm:flex-row sm:items-center md:px-6">
                            <div class="flex min-w-0 flex-1 items-center gap-4">
                                @if($line->image)<img src="{{ $line->image }}" alt="{{ $line->name }}" class="h-20 w-20 shrink-0 rounded-xl border border-gray-100 object-cover">@else<div class="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-pink-50 to-blue-50 text-xs font-semibold text-gray-400">Image unavailable</div>@endif
                                <div class="min-w-0"><div class="font-semibold text-gray-900">{{ $line->name }}</div><div class="mt-1 text-xs text-gray-500">SKU: {{ $line->item?->SKU ?? 'Product no longer available' }}</div><div class="mt-1 flex flex-wrap gap-x-3 text-xs text-gray-500">@if($line->size)<span>Size: {{ $line->size }}</span>@endif @if($line->color)<span>Color: {{ $line->color }}</span>@endif</div><div class="mt-1 text-xs {{ $line->free_delivery ? 'font-semibold text-emerald-600' : 'text-gray-400' }}">{{ $line->free_delivery ? 'Free delivery eligible' : 'Standard delivery' }}</div></div>
                            </div>
                            <div class="flex items-center justify-between gap-6 sm:justify-end"><div class="text-sm text-gray-500">{{ $line->quantity }} x Rs {{ number_format($line->unit_price, 2) }}</div><div class="min-w-28 text-right font-bold text-gray-900">Rs {{ number_format($line->line_total, 2) }}</div></div>
                        </article>
                    @endforeach
                </div>
            </section>
        </div>
    </div>
</x-app-layout>
