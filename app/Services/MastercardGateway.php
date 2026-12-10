<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use RuntimeException;

class MastercardGateway
{
    public function isConfigured(): bool
    {
        return filled(config('services.mastercard.merchant_id'))
            && filled(config('services.mastercard.api_password'));
    }

    public function initiateCheckout(array $payload): array
    {
        $merchantId = rawurlencode($this->merchantId());

        return $this->request()->post($this->endpoint("merchant/{$merchantId}/session"), $payload)
            ->throw()
            ->json();
    }

    public function retrieveOrder(string $gatewayOrderId): array
    {
        $merchantId = rawurlencode($this->merchantId());

        return $this->request()->get($this->endpoint("merchant/{$merchantId}/order/" . rawurlencode($gatewayOrderId)))
            ->throw()
            ->json();
    }

    private function request()
    {
        $merchantId = $this->merchantId();

        return Http::acceptJson()
            ->asJson()
            ->withBasicAuth('merchant.' . $merchantId, (string) config('services.mastercard.api_password'))
            ->connectTimeout(10)
            ->timeout(30)
            ->withOptions([
                'verify' => true,
                'curl' => [CURLOPT_SSLVERSION => CURL_SSLVERSION_TLSv1_2],
            ]);
    }

    private function endpoint(string $path): string
    {
        return rtrim((string) config('services.mastercard.base_url'), '/')
            . '/api/rest/version/'
            . rawurlencode((string) config('services.mastercard.api_version', '100'))
            . '/' . ltrim($path, '/');
    }

    private function merchantId(): string
    {
        $merchantId = (string) config('services.mastercard.merchant_id');

        if ($merchantId === '' || ! $this->isConfigured()) {
            throw new RuntimeException('Mastercard gateway credentials are not configured.');
        }

        return $merchantId;
    }
}
