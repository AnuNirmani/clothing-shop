<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Item;
use App\Models\Order;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class OrderController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'contact' => ['required', 'email', 'max:255'],
            'payment_method' => ['required', 'in:bank_transfer,card'],
            'delivery_method' => ['required', 'in:ship,pickup'],
            'country' => ['required', 'string', 'max:100'],
            'first_name' => ['required', 'string', 'max:100'],
            'last_name' => ['required', 'string', 'max:100'],
            'address' => ['required', 'string', 'max:255'],
            'apartment' => ['nullable', 'string', 'max:255'],
            'city' => ['required', 'string', 'max:100'],
            'postal_code' => ['required', 'string', 'max:30'],
            'phone' => ['required', 'string', 'max:40'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.id' => ['required', 'integer'],
            'items.*.size' => ['nullable', 'string', 'max:100'],
            'items.*.color' => ['nullable', 'string', 'max:100'],
            'items.*.quantity' => ['required', 'integer', 'min:1', 'max:99'],
        ]);

        $order = DB::transaction(function () use ($request, $validated) {
            $quantities = collect($validated['items'])
                ->groupBy('id')
                ->map(fn ($group) => $group->sum(fn ($item) => (int) $item['quantity']));

            $products = Item::whereIn('id', $quantities->keys())
                ->lockForUpdate()
                ->get()
                ->keyBy('id');

            foreach ($quantities as $itemId => $quantity) {
                $product = $products->get((int) $itemId);

                if (! $product) {
                    throw ValidationException::withMessages([
                        'items' => ['One or more selected items no longer exist. Please refresh and try again.'],
                    ]);
                }

                if ((int) $product->stock_items < $quantity) {
                    throw ValidationException::withMessages([
                        'items' => ["Insufficient stock for {$product->name}. Only {$product->stock_items} left."],
                    ]);
                }
            }

            $orderItems = collect($validated['items'])->map(function ($item) use ($products) {
                $product = $products->get((int) $item['id']);
                if ($product->prize === null) {
                    throw ValidationException::withMessages([
                        'items' => ["{$product->name} does not have a valid price."],
                    ]);
                }

                $price = $product->is_on_offer && $product->discounted_price !== null
                    ? (float) $product->discounted_price
                    : (float) $product->prize;

                if ($price < 0) {
                    throw ValidationException::withMessages([
                        'items' => ["{$product->name} does not have a valid price."],
                    ]);
                }

                return [
                    'product' => $product,
                    'item_id' => $product->id,
                    'name' => $product->name,
                    'size' => $item['size'] ?? null,
                    'color' => $item['color'] ?? null,
                    'image' => $product->image ? asset('storage/' . $product->image) : null,
                    'free_delivery' => (bool) $product->free_delivery,
                    'quantity' => (int) $item['quantity'],
                    'unit_price' => $price,
                    'line_total' => round($price * (int) $item['quantity'], 2),
                ];
            });

            $subtotal = round($orderItems->sum('line_total'), 2);
            $isFreeDeliveryItem = $orderItems->count() === 1 && $orderItems->first()['free_delivery'];
            $isColomboDelivery = strtolower(trim($validated['city'])) === 'colombo';
            $baseShipping = ($isColomboDelivery || $subtotal > 5000 || $isFreeDeliveryItem) ? 0 : 450;
            $shippingCost = $validated['delivery_method'] === 'ship' ? $baseShipping : 0;
            $paymentMethod = $validated['payment_method'];

            $order = Order::create([
                'order_number' => $this->generateOrderNumber(),
                'user_id' => $request->user()?->id,
                'contact_email' => $validated['contact'],
                'delivery_method' => $validated['delivery_method'],
                'country' => $validated['country'],
                'first_name' => $validated['first_name'],
                'last_name' => $validated['last_name'],
                'address' => $validated['address'],
                'apartment' => $validated['apartment'] ?? null,
                'city' => $validated['city'],
                'postal_code' => $validated['postal_code'],
                'phone' => $validated['phone'],
                'subtotal' => $subtotal,
                'shipping_cost' => $shippingCost,
                'total' => $subtotal + $shippingCost,
                'status' => $paymentMethod === 'card' ? 'pending' : 'confirmed',
                'payment_method' => $paymentMethod,
                'payment_status' => 'pending',
            ]);

            foreach ($orderItems as $item) {
                $order->items()->create(collect($item)->except('product')->all());
            }

            // Reserve stock for both payment methods while the order is pending or awaiting transfer.
            foreach ($quantities as $itemId => $quantity) {
                $product = $products->get((int) $itemId);
                $newStock = (int) $product->stock_items - (int) $quantity;
                $product->stock_items = $newStock;
                $product->availability = $newStock > 0;
                $product->save();
            }

            return $order;
        });

        return response()->json([
            'success' => true,
            'message' => $order->payment_method === 'card'
                ? 'Order created and awaiting card payment.'
                : 'Order confirmed and saved successfully.',
            'data' => [
                'id' => $order->id,
                'order_number' => $order->order_number,
                'status' => $order->status,
                'payment_status' => $order->payment_status,
                'subtotal' => (float) $order->subtotal,
                'shipping_cost' => (float) $order->shipping_cost,
                'total' => (float) $order->total,
            ],
        ], 201);
    }

    private function generateOrderNumber(): string
    {
        do {
            $number = 'ORD-' . now()->format('Ymd') . '-' . strtoupper(Str::random(6));
        } while (Order::where('order_number', $number)->exists());

        return $number;
    }

    public function getByEmail(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'email'],
        ]);

        $orders = Order::where('contact_email', $validated['email'])
            ->orderBy('created_at', 'desc')
            ->get(['id', 'order_number', 'created_at', 'status', 'total'])
            ->map(function ($order) {
                return [
                    'id' => $order->id,
                    'order_number' => '#' . $order->order_number,
                    'date' => $order->created_at->format('M d, Y'),
                    'status' => ucfirst($order->status),
                    'total' => 'Rs ' . number_format($order->total, 2),
                ];
            });

        return response()->json([
            'success' => true,
            'data' => $orders,
        ]);
    }
}
