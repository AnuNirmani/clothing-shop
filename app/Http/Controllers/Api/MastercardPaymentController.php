<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Mail\OrderConfirmationMail;
use App\Models\Item;
use App\Models\Order;
use App\Services\MastercardGateway;
use Illuminate\Http\Client\RequestException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Throwable;

class MastercardPaymentController extends Controller
{
    public function initiate(Request $request, MastercardGateway $gateway): JsonResponse
    {
        $validated = $request->validate([
            'order_number' => ['required', 'string', 'max:100'],
            'email' => ['required', 'email', 'max:255'],
        ]);

        $order = Order::where('order_number', $validated['order_number'])
            ->where('contact_email', $validated['email'])
            ->firstOrFail();

        if ($order->payment_status === 'paid') {
            return response()->json(['success' => false, 'message' => 'This order has already been paid.'], 409);
        }

        if ($order->payment_method !== 'card' || $order->status !== 'pending') {
            return response()->json(['success' => false, 'message' => 'This order is not awaiting card payment.'], 409);
        }

        if ($order->payment_reference) {
            return response()->json(['success' => false, 'message' => 'A card payment session has already been created for this order.'], 409);
        }

        if (! $gateway->isConfigured()) {
            $this->releaseCardReservation($order, 'failed');

            return response()->json([
                'success' => false,
                'message' => 'Card payments are not configured yet. Contact the store administrator.',
            ], 503);
        }

        $currency = strtoupper((string) config('services.mastercard.currency', 'LKR'));
        $gatewayOrderId = 'MPG-' . Str::upper(Str::random(20));
        $returnUrl = url('/checkout') . '?' . http_build_query([
            'payment' => 'return',
            'order_number' => $order->order_number,
        ]);

        // Save the reference first so the browser return can always be verified server-side.
        $order->forceFill([
            'status' => 'pending',
            'payment_method' => 'card',
            'payment_status' => 'pending',
            'payment_reference' => $gatewayOrderId,
        ])->save();

        try {
            $response = $gateway->initiateCheckout([
                'apiOperation' => 'INITIATE_CHECKOUT',
                'checkoutMode' => 'WEBSITE',
                'interaction' => [
                    'operation' => 'PURCHASE',
                    'returnUrl' => $returnUrl,
                    'merchant' => [
                        'name' => (string) config('app.name', 'Clothing Shop'),
                    ],
                ],
                'order' => [
                    'id' => $gatewayOrderId,
                    'amount' => number_format((float) $order->total, 2, '.', ''),
                    'currency' => $currency,
                    'description' => (string) config('app.name', 'Aura Edit') . ' order ' . $order->order_number,
                ],
            ]);
        } catch (Throwable $exception) {
            $gatewayResponse = $exception instanceof RequestException ? $exception->response : null;
            $gatewayError = $gatewayResponse?->json('error', []);

            Log::warning('Mastercard checkout session could not be created.', [
                'order_number' => $order->order_number,
                'exception' => get_class($exception),
                'http_status' => $gatewayResponse?->status(),
                'gateway_cause' => is_array($gatewayError) ? ($gatewayError['cause'] ?? null) : null,
                'gateway_field' => is_array($gatewayError) ? ($gatewayError['field'] ?? null) : null,
                'gateway_explanation' => is_array($gatewayError) ? ($gatewayError['explanation'] ?? null) : null,
            ]);
            $this->releaseCardReservation($order, 'failed');

            $message = $gatewayResponse?->status() === 401
                ? 'Mastercard rejected the merchant credentials. Please ask the bank to confirm the Merchant ID and API Password for this gateway.'
                : 'Unable to start card payment. Please try again or choose bank transfer.';

            return response()->json([
                'success' => false,
                'message' => $message,
            ], 502);
        }

        if (empty($response['session']['id']) || empty($response['successIndicator'])) {
            Log::warning('Mastercard returned an incomplete checkout session response.', [
                'order_number' => $order->order_number,
            ]);
            $this->releaseCardReservation($order, 'failed');

            return response()->json([
                'success' => false,
                'message' => 'The payment gateway did not return a usable checkout session.',
            ], 502);
        }

        return response()->json([
            'success' => true,
            'data' => [
                'session_id' => $response['session']['id'],
                'api_version' => config('services.mastercard.api_version', '100'),
                'gateway_url' => rtrim((string) config('services.mastercard.base_url'), '/'),
                'order_number' => $order->order_number,
            ],
        ]);
    }

    public function verify(Request $request, MastercardGateway $gateway): JsonResponse
    {
        $validated = $request->validate([
            'order_number' => ['required', 'string', 'max:100'],
            'email' => ['required', 'email', 'max:255'],
        ]);

        if (! $gateway->isConfigured()) {
            return response()->json(['success' => false, 'message' => 'Card payments are not configured.'], 503);
        }

        $order = Order::where('order_number', $validated['order_number'])
            ->where('contact_email', $validated['email'])
            ->firstOrFail();

        if ($order->payment_method !== 'card' || ! $order->payment_reference) {
            return response()->json(['success' => false, 'message' => 'No card payment is associated with this order.'], 409);
        }

        try {
            $gatewayOrder = $gateway->retrieveOrder($order->payment_reference);
        } catch (Throwable $exception) {
            Log::warning('Mastercard order verification failed.', [
                'order_number' => $order->order_number,
                'exception' => get_class($exception),
            ]);

            return response()->json([
                'success' => false,
                'message' => 'Payment status is not available yet. Please check again shortly.',
            ], 502);
        }

        $gatewayOrderDetails = $gatewayOrder['order'] ?? $gatewayOrder;
        $capturedAmount = $gatewayOrderDetails['totalCapturedAmount'] ?? null;
        $expectedAmount = number_format((float) $order->total, 2, '.', '');
        $actualAmount = is_numeric($capturedAmount) ? number_format((float) $capturedAmount, 2, '.', '') : null;
        $isPaid = ($gatewayOrderDetails['status'] ?? null) === 'CAPTURED'
            && ($gatewayOrderDetails['currency'] ?? null) === strtoupper((string) config('services.mastercard.currency', 'LKR'))
            && $actualAmount === $expectedAmount;

        if ($isPaid) {
            $transactionId = $this->latestTransactionId($gatewayOrder['transaction'] ?? []);

            $newlyConfirmed = DB::transaction(function () use ($order, $transactionId) {
                $lockedOrder = Order::whereKey($order->id)->lockForUpdate()->firstOrFail();

                if ($lockedOrder->payment_status === 'paid' && $lockedOrder->status === 'confirmed') {
                    return false;
                }

                $lockedOrder->forceFill([
                    'payment_status' => 'paid',
                    'transaction_id' => $transactionId,
                    'status' => 'confirmed',
                ])->save();

                return true;
            });

            if ($newlyConfirmed) {
                try {
                    $order->refresh()->load('items');
                    Mail::to($order->contact_email)->send(new OrderConfirmationMail($order));
                } catch (Throwable $exception) {
                    Log::error('Order confirmation email could not be sent.', [
                        'order_number' => $order->order_number,
                        'exception' => get_class($exception),
                        'message' => $exception->getMessage(),
                    ]);
                }
            }
        } elseif (($gatewayOrderDetails['status'] ?? null) === 'CAPTURED') {
            // A captured payment with a different amount/currency needs manual reconciliation.
            $order->forceFill(['payment_status' => 'review', 'status' => 'payment_review'])->save();
        } elseif (in_array($gatewayOrderDetails['status'] ?? null, ['FAILED', 'CANCELLED'], true)) {
            $this->releaseCardReservation($order, 'failed');
        }

        $order->refresh();

        return response()->json([
            'success' => true,
            'data' => [
                'order_number' => $order->order_number,
                'payment_status' => $order->payment_status,
            ],
        ]);
    }

    public function cancelUnstarted(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'order_number' => ['required', 'string', 'max:100'],
            'email' => ['required', 'email', 'max:255'],
        ]);

        $order = Order::where('order_number', $validated['order_number'])
            ->where('contact_email', $validated['email'])
            ->firstOrFail();

        if ($order->payment_method !== 'card' || $order->payment_status !== 'pending' || $order->payment_reference) {
            return response()->json(['success' => false, 'message' => 'This card payment can no longer be cancelled as unstarted.'], 409);
        }

        $this->releaseCardReservation($order, 'failed');

        return response()->json(['success' => true]);
    }

    private function releaseCardReservation(Order $order, string $paymentStatus): void
    {
        DB::transaction(function () use ($order, $paymentStatus) {
            $lockedOrder = Order::whereKey($order->id)->lockForUpdate()->firstOrFail();

            // Changing the status in this same lock makes inventory release idempotent.
            if ($lockedOrder->payment_method !== 'card' || $lockedOrder->payment_status !== 'pending') {
                return;
            }

            foreach ($lockedOrder->items()->whereNotNull('item_id')->orderBy('item_id')->get() as $orderItem) {
                $product = Item::withTrashed()->whereKey($orderItem->item_id)->lockForUpdate()->first();
                if (! $product) {
                    continue;
                }

                $product->stock_items = (int) $product->stock_items + (int) $orderItem->quantity;
                $product->availability = true;
                $product->save();
            }

            $lockedOrder->forceFill([
                'payment_status' => $paymentStatus,
                'status' => 'cancelled',
            ])->save();
        });
    }

    private function latestTransactionId(array $transactions): ?string
    {
        if (isset($transactions['id'])) {
            return (string) $transactions['id'];
        }

        $latest = collect($transactions)->last();

        return isset($latest['id']) ? (string) $latest['id'] : null;
    }
}
