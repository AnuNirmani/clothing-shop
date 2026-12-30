<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Order confirmed</title>
</head>
<body style="font-family: Arial, sans-serif; color: #333333; line-height: 1.6;">
    <h2 style="color: #7C3AED;">Your order is confirmed</h2>

    <p>Hi {{ $order->first_name }},</p>
    <p>We received your payment and confirmed your order.</p>

    <p><strong>Order number:</strong> {{ $order->order_number }}<br>
       <strong>Payment:</strong> Paid<br>
       <strong>Delivery:</strong> {{ ucfirst($order->delivery_method) }}</p>

    <h3>Order details</h3>
    <table style="width: 100%; border-collapse: collapse;">
        <thead>
            <tr>
                <th align="left" style="padding: 8px; border-bottom: 1px solid #dddddd;">Item</th>
                <th align="center" style="padding: 8px; border-bottom: 1px solid #dddddd;">Qty</th>
                <th align="right" style="padding: 8px; border-bottom: 1px solid #dddddd;">Total</th>
            </tr>
        </thead>
        <tbody>
            @foreach ($order->items as $item)
                <tr>
                    <td style="padding: 8px; border-bottom: 1px solid #eeeeee;">
                        {{ $item->name }}
                        @if ($item->size || $item->color)
                            <br><small>{{ collect([$item->size, $item->color])->filter()->join(' · ') }}</small>
                        @endif
                    </td>
                    <td align="center" style="padding: 8px; border-bottom: 1px solid #eeeeee;">{{ $item->quantity }}</td>
                    <td align="right" style="padding: 8px; border-bottom: 1px solid #eeeeee;">Rs {{ number_format((float) $item->line_total, 2) }}</td>
                </tr>
            @endforeach
        </tbody>
    </table>

    <p style="text-align: right;">
        Subtotal: Rs {{ number_format((float) $order->subtotal, 2) }}<br>
        Shipping: Rs {{ number_format((float) $order->shipping_cost, 2) }}<br>
        <strong>Total paid: Rs {{ number_format((float) $order->total, 2) }}</strong>
    </p>

    @if ($order->delivery_method === 'ship')
        <h3>Shipping address</h3>
        <p>
            {{ $order->first_name }} {{ $order->last_name }}<br>
            {{ $order->address }}@if ($order->apartment), {{ $order->apartment }}@endif<br>
            {{ $order->city }}, {{ $order->postal_code }}<br>
            {{ $order->country }}
        </p>
    @endif

    <p>Thank you for shopping with us.</p>
</body>
</html>
