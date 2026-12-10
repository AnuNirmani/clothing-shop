import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { getCountries, getCountryCallingCode } from 'libphonenumber-js/min';
import countries from 'i18n-iso-countries';
import enLocale from 'i18n-iso-countries/langs/en.json';
import PhoneInput from 'react-phone-input-2';
import 'react-phone-input-2/lib/style.css';

countries.registerLocale(enLocale);

const MPGS_PENDING_PAYMENT_KEY = 'clothing_shop_mpgs_pending_payment';

const loadMpgsCheckout = (gatewayUrl, apiVersion) => {
    if (window.Checkout) return Promise.resolve(window.Checkout);
    if (window.__clothingShopMpgsScriptPromise) return window.__clothingShopMpgsScriptPromise;

    window.__clothingShopMpgsScriptPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        // API v100 uses the static Checkout library (the old /checkout/version/N/checkout.js + showLightbox() is gone).
        script.src = `${gatewayUrl.replace(/\/$/, '')}/static/checkout/checkout.min.js`;
        script.async = true;
        script.dataset.mpgsCheckout = 'true';
        script.setAttribute('data-complete', 'clothingShopMpgsComplete');
        script.setAttribute('data-cancel', 'clothingShopMpgsCancel');
        script.setAttribute('data-error', 'clothingShopMpgsError');
        script.onload = () => {
            if (window.Checkout) resolve(window.Checkout);
            else {
                delete window.__clothingShopMpgsScriptPromise;
                reject(new Error('Mastercard checkout did not load.'));
            }
        };
        script.onerror = () => {
            delete window.__clothingShopMpgsScriptPromise;
            reject(new Error('Unable to load Mastercard checkout.'));
        };
        document.head.appendChild(script);
    });

    return window.__clothingShopMpgsScriptPromise;
};

const toFlagEmoji = (countryCode) => {
    if (!countryCode || countryCode.length !== 2) return '🏳️';
    return countryCode
        .toUpperCase()
        .replace(/./g, (char) => String.fromCodePoint(127397 + char.charCodeAt(0)));
};

const CheckoutPage = () => {
    const navigate = useNavigate();
    const { cartItems, getCartTotal, clearCart } = useCart();

    const [deliveryMethod, setDeliveryMethod] = useState('ship');
    const [paymentMethod, setPaymentMethod] = useState('bank_transfer');

    const subtotal = getCartTotal();
    const isFreeDeliveryItem = cartItems.length === 1 && cartItems[0].free_delivery;
    const baseShipping = (subtotal > 5000 || isFreeDeliveryItem) ? 0 : 450;
    const shipping = deliveryMethod === 'ship' ? baseShipping : 0;
    const total = subtotal + shipping;

    const formatPrice = (value) => {
        const n = Number(value);
        if (Number.isNaN(n)) return '0';
        return Math.floor(n).toLocaleString();
    };

    const [contact, setContact] = useState('');
    const [emailOffers, setEmailOffers] = useState(true);
    const [country, setCountry] = useState('');
    const [countrySearch, setCountrySearch] = useState('');
    const [isCountryOpen, setIsCountryOpen] = useState(false);
    const [firstName, setFirstName] = useState('');
    const [lastName, setLastName] = useState('');
    const [address, setAddress] = useState('');
    const [apartment, setApartment] = useState('');
    const [city, setCity] = useState('');
    const [postalCode, setPostalCode] = useState('');
    const [phoneWithCode, setPhoneWithCode] = useState('');
    const [saveInfo, setSaveInfo] = useState(false);
    const [discountCode, setDiscountCode] = useState('');
    const [isPlacingOrder, setIsPlacingOrder] = useState(false);
    const [orderPlaced, setOrderPlaced] = useState(false);
    const [orderNumber, setOrderNumber] = useState('');
    const [errors, setErrors] = useState({});
    const [stores, setStores] = useState([]);
    const [selectedStore, setSelectedStore] = useState('');
    const [storesLoading, setStoresLoading] = useState(false);
    const [bankAccounts, setBankAccounts] = useState([]);
    const [bankAccountsLoading, setBankAccountsLoading] = useState(false);
    const [cardPaymentPending, setCardPaymentPending] = useState(false);

    const verifyCardPayment = useCallback(async (pendingOrderNumber, pendingEmail) => {
        try {
            const response = await fetch('/api/payments/mastercard/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                body: JSON.stringify({ order_number: pendingOrderNumber, email: pendingEmail }),
            });
            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(result.message || 'Unable to verify the card payment yet.');
            }

            const status = result.data?.payment_status;
            setOrderNumber(pendingOrderNumber);

            if (status === 'paid') {
                sessionStorage.removeItem(MPGS_PENDING_PAYMENT_KEY);
                setCardPaymentPending(false);
                setErrors({});
                setOrderPlaced(true);
                clearCart();
            } else if (status === 'failed') {
                sessionStorage.removeItem(MPGS_PENDING_PAYMENT_KEY);
                setCardPaymentPending(false);
                setErrors({ general: 'The card payment was not completed. Your cart is still available; you can try again.' });
            } else if (status === 'review') {
                setCardPaymentPending(true);
                setErrors({ general: 'The gateway captured a payment that needs manual review. Please contact the store before trying again.' });
            } else {
                setCardPaymentPending(true);
                setErrors({ general: 'Payment is still processing. Please wait a moment and check again before trying another payment.' });
            }

            return status;
        } catch (error) {
            setCardPaymentPending(true);
            setErrors({ general: error.message || 'Unable to verify the card payment yet. Please check again shortly.' });
            return 'pending';
        }
    }, [clearCart]);

    const paymentReturnHandled = useRef(false);
    useEffect(() => {
        if (paymentReturnHandled.current) return;
        paymentReturnHandled.current = true;
        const pendingJson = sessionStorage.getItem(MPGS_PENDING_PAYMENT_KEY);
        if (!pendingJson) return;

        try {
            const pendingPayment = JSON.parse(pendingJson);
            if (pendingPayment.order_number && pendingPayment.email) {
                setCardPaymentPending(true);
                setOrderNumber(pendingPayment.order_number);
                verifyCardPayment(pendingPayment.order_number, pendingPayment.email);
            }
        } catch (error) {
            sessionStorage.removeItem(MPGS_PENDING_PAYMENT_KEY);
        }
    }, [verifyCardPayment]);

    useEffect(() => {
        const fetchStores = async () => {
            try {
                setStoresLoading(true);
                const response = await fetch('/api/home/stores');
                const data = await response.json();
                if (data.success && Array.isArray(data.data)) {
                    setStores(data.data);
                }
            } catch (error) {
                console.error('Error fetching stores:', error);
            } finally {
                setStoresLoading(false);
            }
        };
        fetchStores();
    }, []);

    useEffect(() => {
        const fetchBankAccounts = async () => {
            try {
                setBankAccountsLoading(true);
                const response = await fetch('/api/bank-accounts');
                const data = await response.json();
                if (data.success && Array.isArray(data.data)) {
                    setBankAccounts(data.data);
                }
            } catch (error) {
                console.error('Error fetching bank accounts:', error);
            } finally {
                setBankAccountsLoading(false);
            }
        };
        fetchBankAccounts();
    }, []);

    const countryOptions = useMemo(() => {
        return getCountries()
            .map((code) => ({
                code,
                name: countries.getName(code, 'en') || code,
                flag: toFlagEmoji(code),
            }))
            .sort((a, b) => a.name.localeCompare(b.name));
    }, []);

    const selectedCountry = countryOptions.find((option) => option.code === country);
    const countryDropdownRef = useRef(null);

    const filteredCountryOptions = useMemo(() => {
        const query = countrySearch.trim().toLowerCase();
        if (!query) return countryOptions;

        return countryOptions.filter((option) =>
            option.name.toLowerCase().includes(query) || option.code.toLowerCase().includes(query)
        );
    }, [countryOptions, countrySearch]);

    useEffect(() => {
        if (country) return;

        const locale = navigator.language || navigator.languages?.[0] || '';
        const match = locale.match(/-([A-Za-z]{2})$/);
        const detectedCode = match?.[1]?.toUpperCase();
        const exists = countryOptions.some((option) => option.code === detectedCode);

        setCountry(exists ? detectedCode : 'LK');
    }, [country, countryOptions]);

    useEffect(() => {
        const handleOutsideClick = (event) => {
            if (countryDropdownRef.current && !countryDropdownRef.current.contains(event.target)) {
                setIsCountryOpen(false);
            }
        };

        document.addEventListener('mousedown', handleOutsideClick);
        return () => document.removeEventListener('mousedown', handleOutsideClick);
    }, []);

    const countryNameByCode = useMemo(() => {
        return new Map(
            getCountries().map((isoCode) => {
                const fullName = countries.getName(isoCode, 'en') || isoCode;
                return [isoCode, fullName];
            })
        );
    }, []);

    const phoneCodeOptions = useMemo(() => {
        return getCountries()
            .map((isoCode) => {
                try {
                    const callingCode = `+${getCountryCallingCode(isoCode)}`;
                    const countryName = countryNameByCode.get(isoCode) || isoCode;

                    return {
                        isoCode,
                        code: callingCode,
                        label: `${toFlagEmoji(isoCode)} ${countryName} (${callingCode})`,
                        sortName: countryName,
                    };
                } catch {
                    return null;
                }
            })
            .filter(Boolean)
            .sort((a, b) => a.sortName.localeCompare(b.sortName));
    }, [countryNameByCode]);

    const supportedPhoneCountries = useMemo(
        () => new Set(phoneCodeOptions.map((option) => option.isoCode.toLowerCase())),
        [phoneCodeOptions]
    );

    const phoneInputCountry = useMemo(() => {
        const lowerCountry = (country || '').toLowerCase();
        return supportedPhoneCountries.has(lowerCountry) ? lowerCountry : 'lk';
    }, [country, supportedPhoneCountries]);

    const handlePayNow = async (e) => {
        e.preventDefault();

        if (cardPaymentPending) {
            setErrors({ general: 'Please wait for the current card payment status before starting another order.' });
            return;
        }

        const newErrors = {};

        if (cartItems.length === 0) {
            newErrors.general = 'Your cart is empty. Please add items before confirming the order.';
        }

        // Validation logic
        if (!contact.trim()) {
            newErrors.contact = 'Email is required';
        } else {
            const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
            if (!emailRegex.test(contact)) {
                newErrors.contact = 'Enter a valid email address';
            }
        }

        if (!firstName.trim()) newErrors.firstName = 'First name is required';
        if (!lastName.trim()) newErrors.lastName = 'Last name is required';
        if (!address.trim()) newErrors.address = 'Address is required';
        if (!apartment.trim()) newErrors.apartment = 'Apartment/Suite is required';
        if (!city.trim()) newErrors.city = 'City is required';
        if (!postalCode.trim()) newErrors.postalCode = 'Postal code is required';
        if (!phoneWithCode.trim()) newErrors.phone = 'Phone number is required';

        if (deliveryMethod === 'pickup' && !selectedStore.trim()) {
            newErrors.selectedStore = 'Please select a pickup location';
        }

        if (Object.keys(newErrors).length > 0) {
            setErrors(newErrors);
            // Scroll to the first error
            setTimeout(() => {
                const firstError = document.querySelector('[data-error="true"]');
                if (firstError) {
                    firstError.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
            }, 100);
            return;
        }

        setErrors({});

        const payload = {
            contact,
            payment_method: paymentMethod,
            delivery_method: deliveryMethod,
            pickup_location: deliveryMethod === 'pickup' ? selectedStore : null,
            country: selectedCountry?.name || country,
            first_name: firstName,
            last_name: lastName,
            address,
            apartment,
            city,
            postal_code: postalCode,
            phone: phoneWithCode.startsWith('+') ? phoneWithCode : `+${phoneWithCode}`,
            items: cartItems.map((item) => ({
                id: item.id,
                size: item.size ?? null,
                color: item.color ?? null,
                quantity: item.quantity,
            })),
        };

        try {
            setIsPlacingOrder(true);

            const response = await fetch('/api/orders', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json',
                },
                body: JSON.stringify(payload),
            });

            const data = await response.json();

            if (!response.ok || !data.success) {
                const message = data?.message || 'Unable to confirm your order right now. Please try again.';
                setErrors({ general: message });
                return;
            }

            const createdOrderNumber = data?.data?.order_number || '';
            setOrderNumber(createdOrderNumber);

            if (paymentMethod === 'card') {
                const pendingPayment = { order_number: createdOrderNumber, email: contact.trim() };
                sessionStorage.setItem(MPGS_PENDING_PAYMENT_KEY, JSON.stringify(pendingPayment));
                setCardPaymentPending(true);

                let sessionResponse;
                let sessionData;
                try {
                    sessionResponse = await fetch('/api/payments/mastercard/session', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                        body: JSON.stringify(pendingPayment),
                    });
                    sessionData = await sessionResponse.json();
                } catch (error) {
                    await fetch('/api/payments/mastercard/cancel-unstarted', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                        body: JSON.stringify(pendingPayment),
                    }).catch(() => {});
                    sessionStorage.removeItem(MPGS_PENDING_PAYMENT_KEY);
                    setCardPaymentPending(false);
                    throw new Error('Unable to contact the payment service. Please try again.');
                }

                if (!sessionResponse.ok || !sessionData.success) {
                    await fetch('/api/payments/mastercard/cancel-unstarted', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                        body: JSON.stringify(pendingPayment),
                    }).catch(() => {});
                    sessionStorage.removeItem(MPGS_PENDING_PAYMENT_KEY);
                    setCardPaymentPending(false);
                    setErrors({ general: sessionData?.message || 'Unable to start card payment. Please try again.' });
                    return;
                }

                window.clothingShopMpgsComplete = () => verifyCardPayment(pendingPayment.order_number, pendingPayment.email);
                window.clothingShopMpgsCancel = () => verifyCardPayment(pendingPayment.order_number, pendingPayment.email);
                window.clothingShopMpgsError = () => {
                    setErrors({ general: 'The payment window reported an error. Checking the payment status now.' });
                    verifyCardPayment(pendingPayment.order_number, pendingPayment.email);
                };

                try {
                    const checkout = await loadMpgsCheckout(sessionData.data.gateway_url, sessionData.data.api_version);
                    checkout.configure({ session: { id: sessionData.data.session_id } });
                    // Redirects to the Mastercard hosted page; the gateway sends the shopper back to
                    // interaction.returnUrl (/checkout?payment=return...), where the pending payment is verified.
                    checkout.showPaymentPage();
                } catch (checkoutError) {
                    console.error('Mastercard checkout could not be opened:', checkoutError);
                    sessionStorage.removeItem(MPGS_PENDING_PAYMENT_KEY);
                    setCardPaymentPending(false);
                    setErrors({ general: 'The secure payment page could not be opened. Please try again or choose bank transfer.' });
                }
            } else {
                setOrderPlaced(true);
                clearCart();
            }
        } catch (error) {
            console.error('Order confirmation failed:', error);
            setErrors({ general: error.message || 'Network error while confirming order. Please try again.' });
        } finally {
            setIsPlacingOrder(false);
        }
    };

    if (orderPlaced) {
        return (
            <>
                <style>{`
                    @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;600;700&family=Poppins:wght@300;400;500;600;700&display=swap');
                    * { font-family: 'Poppins', sans-serif; box-sizing: border-box; }
                    @keyframes popIn {
                        0% { transform: scale(0.5); opacity: 0; }
                        70% { transform: scale(1.1); }
                        100% { transform: scale(1); opacity: 1; }
                    }
                    @keyframes fadeUp {
                        from { opacity: 0; transform: translateY(24px); }
                        to { opacity: 1; transform: translateY(0); }
                    }
                    .pop-in { animation: popIn 0.6s cubic-bezier(0.34,1.56,0.64,1) forwards; }
                    .fade-up { animation: fadeUp 0.5s ease-out forwards; }
                `}</style>
                <div style={{
                    minHeight: '100vh',
                    background: 'linear-gradient(135deg, #faf5ff 0%, #fdf2f8 100%)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '32px 16px',
                }}>
                    <div style={{
                        background: 'white',
                        borderRadius: '24px',
                        padding: '56px 48px',
                        maxWidth: '480px',
                        width: '100%',
                        textAlign: 'center',
                        boxShadow: '0 24px 80px rgba(139,92,246,0.14)',
                    }}>
                        <div className="pop-in" style={{ marginBottom: '24px' }}>
                            <div style={{
                                width: '88px', height: '88px',
                                background: 'linear-gradient(135deg, #8b5cf6, #ec4899)',
                                borderRadius: '50%',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                margin: '0 auto',
                            }}>
                                <svg width="44" height="44" fill="none" stroke="white" strokeWidth="2.5" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                </svg>
                            </div>
                        </div>
                        <h2 className="fade-up" style={{ fontFamily: "'Playfair Display', serif", fontSize: '28px', fontWeight: 700, color: '#111827', marginBottom: '12px', animationDelay: '0.1s', opacity: 0 }}>
                            Order Confirmed!
                        </h2>
                        <p className="fade-up" style={{ color: '#6b7280', marginBottom: '32px', lineHeight: 1.6, animationDelay: '0.2s', opacity: 0 }}>
                            Thank you for your purchase. Your order has been placed successfully and will be processed shortly.
                        </p>
                        {orderNumber && (
                            <p className="fade-up" style={{ color: '#7c3aed', marginBottom: '20px', fontWeight: 600, animationDelay: '0.25s', opacity: 0 }}>
                                Order Number: {orderNumber}
                            </p>
                        )}
                        <button
                            onClick={() => navigate('/')}
                            style={{
                                background: 'linear-gradient(135deg, #8b5cf6 0%, #ec4899 100%)',
                                color: 'white', border: 'none', borderRadius: '12px',
                                padding: '14px 40px', fontSize: '16px', fontWeight: 600,
                                cursor: 'pointer', width: '100%',
                                boxShadow: '0 8px 24px rgba(139,92,246,0.3)',
                                transition: 'transform 0.2s, box-shadow 0.2s',
                            }}
                            onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 14px 32px rgba(139,92,246,0.4)'; }}
                            onMouseLeave={e => { e.currentTarget.style.transform = 'translateY(0)'; e.currentTarget.style.boxShadow = '0 8px 24px rgba(139,92,246,0.3)'; }}
                        >
                            Continue Shopping
                        </button>
                    </div>
                </div>
            </>
        );
    }

    return (
        <>
            <style>{`
                @import url('https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;600;700&family=Poppins:wght@300;400;500;600;700&display=swap');
                * { font-family: 'Poppins', sans-serif; box-sizing: border-box; }
                h1, h2, h3, h4, h5, h6 { font-family: 'Playfair Display', serif; }

                .co-input {
                    width: 100%;
                    padding: 12px 14px;
                    border: 1.5px solid #e5e7eb;
                    border-radius: 10px;
                    font-size: 14px;
                    color: #111827;
                    background: white;
                    outline: none;
                    transition: border-color 0.2s, box-shadow 0.2s;
                    font-family: 'Poppins', sans-serif;
                }
                .co-input:focus {
                    border-color: #8b5cf6;
                    box-shadow: 0 0 0 3px rgba(139,92,246,0.12);
                }
                .co-input::placeholder { color: #9ca3af; }
                .co-input.error {
                    border-color: #ef4444;
                    box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.12);
                }
                .error-text {
                    color: #ef4444;
                    font-size: 11px;
                    margin-top: 4px;
                    font-weight: 500;
                    display: block;
                    animation: fadeInUp 0.3s ease-out;
                }

                .co-select {
                    width: 100%;
                    padding: 12px 14px;
                    border: 1.5px solid #e5e7eb;
                    border-radius: 10px;
                    font-size: 14px;
                    color: #111827;
                    background: white;
                    outline: none;
                    appearance: none;
                    -webkit-appearance: none;
                    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%236b7280' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E");
                    background-repeat: no-repeat;
                    background-position: right 12px center;
                    cursor: pointer;
                    transition: border-color 0.2s, box-shadow 0.2s;
                    font-family: 'Poppins', 'Segoe UI Emoji', 'Noto Color Emoji', 'Apple Color Emoji', sans-serif;
                }
                .co-select option {
                    font-family: 'Poppins', 'Segoe UI Emoji', 'Noto Color Emoji', 'Apple Color Emoji', sans-serif;
                }
                .co-select:focus {
                    border-color: #8b5cf6;
                    box-shadow: 0 0 0 3px rgba(139,92,246,0.12);
                }
                .co-select.error {
                    border-color: #ef4444;
                    box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.12);
                }

                .country-dropdown {
                    position: relative;
                }
                .country-trigger {
                    width: 100%;
                    min-height: 48px;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 10px;
                    border: 1.5px solid #e5e7eb;
                    border-radius: 10px;
                    background: #fff;
                    padding: 12px 14px;
                    font-size: 14px;
                    color: #111827;
                    cursor: pointer;
                }
                .country-trigger:focus {
                    outline: none;
                    border-color: #8b5cf6;
                    box-shadow: 0 0 0 3px rgba(139,92,246,0.12);
                }
                .country-panel {
                    position: absolute;
                    top: calc(100% + 6px);
                    left: 0;
                    right: 0;
                    z-index: 40;
                    background: #fff;
                    border: 1.5px solid #e5e7eb;
                    border-radius: 12px;
                    box-shadow: 0 14px 30px rgba(17,24,39,0.14);
                    padding: 10px;
                }
                .country-list {
                    max-height: 240px;
                    overflow-y: auto;
                }
                .country-item {
                    width: 100%;
                    text-align: left;
                    border: none;
                    background: #fff;
                    border-radius: 8px;
                    padding: 10px;
                    cursor: pointer;
                    font-size: 14px;
                }
                .country-item:hover { background: #f3f4f6; }
                .country-item.active {
                    background: rgba(139,92,246,0.1);
                    color: #6d28d9;
                    font-weight: 600;
                }

                .phone-input-wrap .react-tel-input .form-control {
                    width: 100% !important;
                    height: 48px !important;
                    border: 1.5px solid #e5e7eb !important;
                    border-radius: 10px !important;
                    font-size: 14px !important;
                    color: #111827 !important;
                    background: white !important;
                    padding-left: 52px !important;
                    font-family: 'Poppins', sans-serif !important;
                }
                .phone-input-wrap .react-tel-input .form-control:focus {
                    border-color: #8b5cf6 !important;
                    box-shadow: 0 0 0 3px rgba(139,92,246,0.12) !important;
                }
                .phone-input-wrap .react-tel-input .flag-dropdown {
                    border: 1.5px solid #e5e7eb !important;
                    border-right: none !important;
                    border-radius: 10px 0 0 10px !important;
                    background: #fff !important;
                }
                .phone-input-wrap.error .react-tel-input .form-control,
                .phone-input-wrap.error .react-tel-input .flag-dropdown {
                    border-color: #ef4444 !important;
                    box-shadow: 0 0 0 3px rgba(239, 68, 68, 0.12) !important;
                }

                .delivery-btn {
                    flex: 1;
                    padding: 12px 16px;
                    border: 1.5px solid #e5e7eb;
                    border-radius: 10px;
                    background: white;
                    font-size: 14px;
                    font-weight: 500;
                    color: #6b7280;
                    cursor: pointer;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    gap: 8px;
                    transition: all 0.2s;
                    font-family: 'Poppins', sans-serif;
                }
                .delivery-btn.active {
                    border-color: #8b5cf6;
                    color: #7c3aed;
                    background: rgba(139,92,246,0.05);
                    font-weight: 600;
                }
                .delivery-btn:hover:not(.active) {
                    border-color: #c4b5fd;
                    background: rgba(139,92,246,0.02);
                }

                .payment-option {
                    width: 100%;
                    padding: 14px 16px;
                    border: 1.5px solid #e5e7eb;
                    border-radius: 10px;
                    background: white;
                    display: flex;
                    align-items: center;
                    gap: 12px;
                    cursor: pointer;
                    transition: all 0.2s;
                    font-family: 'Poppins', sans-serif;
                    text-align: left;
                }
                .payment-option.active {
                    border-color: #8b5cf6;
                    background: rgba(139,92,246,0.04);
                }
                .payment-option:hover:not(.active) { border-color: #c4b5fd; }

                .radio-dot {
                    width: 20px; height: 20px;
                    border-radius: 50%;
                    border: 2px solid #d1d5db;
                    flex-shrink: 0;
                    display: flex; align-items: center; justify-content: center;
                    transition: border-color 0.2s;
                }
                .radio-dot.checked {
                    border-color: #8b5cf6;
                    background: #8b5cf6;
                }
                .radio-dot.checked::after {
                    content: '';
                    width: 8px; height: 8px;
                    border-radius: 50%;
                    background: white;
                }

                .pay-btn {
                    width: 100%;
                    padding: 16px;
                    border: none;
                    border-radius: 12px;
                    background: linear-gradient(135deg, #8b5cf6 0%, #ec4899 100%);
                    color: white;
                    font-size: 17px;
                    font-weight: 700;
                    cursor: pointer;
                    display: flex; align-items: center; justify-content: center; gap: 10px;
                    box-shadow: 0 8px 24px rgba(139,92,246,0.3);
                    transition: transform 0.2s, box-shadow 0.2s;
                    font-family: 'Poppins', sans-serif;
                }
                .pay-btn:hover:not(:disabled) {
                    transform: translateY(-2px);
                    box-shadow: 0 14px 36px rgba(139,92,246,0.4);
                }
                .pay-btn:disabled { opacity: 0.8; cursor: not-allowed; }

                @keyframes spin { 0%{transform:rotate(0deg);} 100%{transform:rotate(360deg);} }
                .loader {
                    width: 20px; height: 20px;
                    border: 3px solid rgba(255,255,255,0.4);
                    border-top-color: white;
                    border-radius: 50%;
                    animation: spin 0.8s linear infinite;
                }

                @keyframes fadeInUp {
                    from { opacity: 0; transform: translateY(20px); }
                    to { opacity: 1; transform: translateY(0); }
                }
                .fade-in-up { animation: fadeInUp 0.5s ease-out forwards; }

                .section-card {
                    background: white;
                    border-radius: 16px;
                    padding: 24px;
                    box-shadow: 0 2px 12px rgba(0,0,0,0.06);
                    margin-bottom: 20px;
                }

                .section-title {
                    font-size: 20px;
                    font-weight: 700;
                    color: #111827;
                    margin: 0 0 20px;
                    font-family: 'Playfair Display', serif;
                }

                .order-item {
                    display: flex;
                    align-items: center;
                    gap: 14px;
                    padding: 12px 0;
                    border-bottom: 1px solid #f3f4f6;
                }
                .order-item:last-child { border-bottom: none; }

                .checkout-logo {
                    font-family: 'Playfair Display', serif;
                    font-size: 26px;
                    font-weight: 700;
                    color: #111827;
                    letter-spacing: -0.5px;
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    cursor: pointer;
                    text-decoration: none;
                }

                .back-link {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    color: #7c3aed;
                    font-size: 14px;
                    font-weight: 500;
                    cursor: pointer;
                    border: none;
                    background: none;
                    padding: 0;
                    margin-bottom: 24px;
                    transition: gap 0.2s;
                    font-family: 'Poppins', sans-serif;
                }
                .back-link:hover { gap: 10px; }

                .discount-row {
                    display: flex;
                    gap: 10px;
                }
                .discount-apply-btn {
                    padding: 12px 22px;
                    border: 1.5px solid #e5e7eb;
                    border-radius: 10px;
                    background: white;
                    font-size: 14px;
                    font-weight: 600;
                    color: #374151;
                    cursor: pointer;
                    white-space: nowrap;
                    transition: all 0.2s;
                    font-family: 'Poppins', sans-serif;
                }
                .discount-apply-btn:hover {
                    border-color: #8b5cf6;
                    color: #7c3aed;
                    background: rgba(139,92,246,0.04);
                }

                .info-note {
                    font-size: 13px;
                    color: #6b7280;
                    background: #f9fafb;
                    border-radius: 8px;
                    padding: 10px 14px;
                    margin-top: 10px;
                    line-height: 1.5;
                }

                .billing-option {
                    width: 100%;
                    padding: 12px 16px;
                    border: 1.5px solid #e5e7eb;
                    border-radius: 10px;
                    background: white;
                    display: flex;
                    align-items: center;
                    gap: 12px;
                    cursor: pointer;
                    transition: all 0.2s;
                    font-family: 'Poppins', sans-serif;
                    text-align: left;
                    margin-bottom: 8px;
                    font-size: 14px;
                    font-weight: 500;
                    color: #374151;
                }
                .billing-option.active { border-color: #8b5cf6; background: rgba(139,92,246,0.04); }
                .billing-option:hover:not(.active) { border-color: #c4b5fd; }

                .bank-accounts-container {
                    display: grid;
                    grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
                    gap: 16px;
                    margin-top: 16px;
                }

                .bank-account-card {
                    border: 1.5px solid #e5e7eb;
                    border-radius: 12px;
                    padding: 16px;
                    background: linear-gradient(135deg, #ffffff 0%, #fafbff 100%);
                    transition: all 0.3s ease;
                    cursor: pointer;
                }

                .bank-account-card:hover {
                    border-color: #8b5cf6;
                    box-shadow: 0 8px 24px rgba(139,92,246,0.12);
                    transform: translateY(-2px);
                }

                .bank-account-card.loading {
                    opacity: 0.6;
                    pointer-events: none;
                }

                .bank-name {
                    font-size: 15px;
                    font-weight: 700;
                    color: #111827;
                    margin-bottom: 8px;
                    display: flex;
                    align-items: center;
                    gap: 8px;
                }

                .account-detail {
                    font-size: 13px;
                    color: #6b7280;
                    margin-bottom: 6px;
                    display: flex;
                    flex-direction: column;
                    gap: 4px;
                }

                .account-detail .label {
                    font-weight: 600;
                    color: #374151;
                }

                .account-detail .value {
                    font-family: 'Courier New', monospace;
                    color: #111827;
                    font-weight: 600;
                    word-break: break-all;
                }

                .bank-icon {
                    width: 20px;
                    height: 20px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    color: #7c3aed;
                }

                @media (max-width: 900px) {
                    .checkout-grid { flex-direction: column !important; }
                    .checkout-left { max-width: 100% !important; }
                    .checkout-right { max-width: 100% !important; width: 100% !important; }
                }
            `}</style>

            {/* Top Header */}
            <div style={{
                background: 'white',
                borderBottom: '1px solid #f3f4f6',
                padding: '18px 40px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
            }}>
                <span className="checkout-logo" onClick={() => navigate('/')} style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}>
                    <div style={{ position: 'relative' }}>
                        <img
                            src="/images/Logo.png"
                            alt="AuraEdit Logo"
                            style={{ height: '40px', width: '40px', transition: 'all 0.3s ease' }}
                            onMouseOver={(e) => e.currentTarget.style.transform = 'scale(1.1)'}
                            onMouseOut={(e) => e.currentTarget.style.transform = 'scale(1)'}
                        />
                    </div>
                    <span style={{
                        fontSize: '1.5rem',
                        fontWeight: 'bold',
                        fontFamily: "'Playfair Display', serif",
                        letterSpacing: '2px',
                        background: 'linear-gradient(135deg, #d4a574 0%, #8b5cf6 50%, #ec4899 100%)',
                        WebkitBackgroundClip: 'text',
                        WebkitTextFillColor: 'transparent',
                        backgroundClip: 'text',
                        display: 'inline-flex',
                        alignItems: 'baseline'
                    }}>
                        <span className="logo-text text-2xl font-bold hidden sm:inline">
                            AURA EDIT
                        </span>
                    </span>
                </span>
            </div>

            <div style={{
                minHeight: 'calc(100vh - 73px)',
                background: 'linear-gradient(135deg, #fafaf9 0%, #fdf4ff 100%)',
                padding: '32px 20px 60px',
            }}>
                <div className="checkout-grid" style={{
                    display: 'flex',
                    gap: '32px',
                    maxWidth: '1100px',
                    margin: '0 auto',
                    alignItems: 'flex-start',
                }}>
                    {/* ── LEFT COLUMN ── */}
                    <div className="checkout-left fade-in-up" style={{ flex: 1, maxWidth: '620px' }}>
                        <button className="back-link" onClick={() => navigate(-1)}>
                            <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                            </svg>
                            Return to cart
                        </button>

                        <form onSubmit={handlePayNow} noValidate>
                            {/* Contact */}
                            <div className="section-card">
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                                    <h3 className="section-title" style={{ margin: 0 }}>Contact</h3>
                                    <a href="#" style={{ color: '#7c3aed', fontSize: '14px', fontWeight: 500, textDecoration: 'none' }}>Sign in</a>
                                </div>
                                <div id="contact-group" data-error={!!errors.contact}>
                                    <input
                                        id="contact-email"
                                        className={`co-input ${errors.contact ? 'error' : ''}`}
                                        type="text"
                                        placeholder="Email or mobile phone number"
                                        value={contact}
                                        onChange={e => {
                                            setContact(e.target.value);
                                            if (errors.contact) setErrors({ ...errors, contact: null });
                                        }}
                                        required
                                    />
                                    {errors.contact && <span className="error-text">{errors.contact}</span>}
                                </div>
                                <label style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '14px', cursor: 'pointer', fontSize: '14px', color: '#374151' }}>
                                    <input
                                        type="checkbox"
                                        checked={emailOffers}
                                        onChange={e => setEmailOffers(e.target.checked)}
                                        style={{ accentColor: '#8b5cf6', width: '16px', height: '16px', cursor: 'pointer' }}
                                    />
                                    Email me with news and offers
                                </label>
                            </div>

                            {/* Delivery */}
                            <div className="section-card">
                                <h3 className="section-title">Delivery</h3>
                                <div style={{ display: 'flex', gap: '10px', marginBottom: '16px' }}>
                                    <button
                                        type="button"
                                        className={`delivery-btn ${deliveryMethod === 'ship' ? 'active' : ''}`}
                                        onClick={() => setDeliveryMethod('ship')}
                                        id="delivery-ship"
                                    >
                                        <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                            <rect x="1" y="3" width="15" height="13" rx="1" /><path d="M16 8h4l3 6v3h-7V8z" /><circle cx="5.5" cy="18.5" r="2" /><circle cx="18.5" cy="18.5" r="2" />
                                        </svg>
                                        Delivery
                                    </button>
                                    <button
                                        type="button"
                                        className={`delivery-btn ${deliveryMethod === 'pickup' ? 'active' : ''}`}
                                        onClick={() => setDeliveryMethod('pickup')}
                                        id="delivery-pickup"
                                    >
                                        <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" /><path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                                        </svg>
                                        Pickup
                                    </button>
                                </div>

                                {deliveryMethod === 'pickup' && (
                                    <div data-error={!!errors.selectedStore} style={{ marginBottom: '12px' }}>
                                        <select
                                            className={`co-select ${errors.selectedStore ? 'error' : ''}`}
                                            value={selectedStore}
                                            onChange={(e) => {
                                                setSelectedStore(e.target.value);
                                                if (errors.selectedStore) setErrors({ ...errors, selectedStore: null });
                                            }}
                                            disabled={storesLoading}
                                            required
                                        >
                                            <option value="">
                                                {storesLoading ? 'Loading stores...' : 'Select a pickup location'}
                                            </option>
                                            {stores.map((store, idx) => (
                                                <option key={idx} value={store.name}>
                                                    {store.name} — {store.address}
                                                </option>
                                            ))}
                                        </select>
                                        {errors.selectedStore && <span className="error-text">{errors.selectedStore}</span>}
                                    </div>
                                )}

                                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                    <div className="country-dropdown" ref={countryDropdownRef}>
                                        <button
                                            type="button"
                                            id="country"
                                            className="country-trigger"
                                            onClick={() => setIsCountryOpen((open) => !open)}
                                            aria-haspopup="listbox"
                                            aria-expanded={isCountryOpen}
                                        >
                                            <span>{selectedCountry ? `${selectedCountry.flag} ${selectedCountry.name}` : 'Select country'}</span>
                                            <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                                <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
                                            </svg>
                                        </button>

                                        {isCountryOpen && (
                                            <div className="country-panel" role="listbox" aria-label="Country">
                                                <input
                                                    className="co-input"
                                                    placeholder="search"
                                                    value={countrySearch}
                                                    onChange={(e) => setCountrySearch(e.target.value)}
                                                    autoFocus
                                                />
                                                <div className="country-list" style={{ marginTop: '8px' }}>
                                                    {filteredCountryOptions.map((option) => (
                                                        <button
                                                            key={option.code}
                                                            type="button"
                                                            className={`country-item ${country === option.code ? 'active' : ''}`}
                                                            onClick={() => {
                                                                setCountry(option.code);
                                                                setCountrySearch('');
                                                                setIsCountryOpen(false);
                                                            }}
                                                        >
                                                            {option.flag} {option.name}
                                                        </button>
                                                    ))}
                                                    {filteredCountryOptions.length === 0 && (
                                                        <div style={{ padding: '10px', color: '#6b7280', fontSize: '13px' }}>No matches found</div>
                                                    )}
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    <div style={{ display: 'flex', gap: '12px' }}>
                                        <div style={{ flex: 1 }} data-error={!!errors.firstName}>
                                            <input id="first-name" className={`co-input ${errors.firstName ? 'error' : ''}`} type="text" placeholder="First name" value={firstName}
                                                onChange={e => { setFirstName(e.target.value); if (errors.firstName) setErrors({ ...errors, firstName: null }); }} required />
                                            {errors.firstName && <span className="error-text">{errors.firstName}</span>}
                                        </div>
                                        <div style={{ flex: 1 }} data-error={!!errors.lastName}>
                                            <input id="last-name" className={`co-input ${errors.lastName ? 'error' : ''}`} type="text" placeholder="Last name" value={lastName}
                                                onChange={e => { setLastName(e.target.value); if (errors.lastName) setErrors({ ...errors, lastName: null }); }} required />
                                            {errors.lastName && <span className="error-text">{errors.lastName}</span>}
                                        </div>
                                    </div>

                                    <div data-error={!!errors.address}>
                                        <input id="address" className={`co-input ${errors.address ? 'error' : ''}`} type="text" placeholder="Address" value={address}
                                            onChange={e => { setAddress(e.target.value); if (errors.address) setErrors({ ...errors, address: null }); }} required />
                                        {errors.address && <span className="error-text">{errors.address}</span>}
                                    </div>

                                    <div data-error={!!errors.apartment}>
                                        <input id="apartment" className={`co-input ${errors.apartment ? 'error' : ''}`} type="text" placeholder="Apartment, suite, etc." value={apartment}
                                            onChange={e => { setApartment(e.target.value); if (errors.apartment) setErrors({ ...errors, apartment: null }); }} required />
                                        {errors.apartment && <span className="error-text">{errors.apartment}</span>}
                                    </div>

                                    <div style={{ display: 'flex', gap: '12px' }}>
                                        <div style={{ flex: 1 }} data-error={!!errors.city}>
                                            <input id="city" className={`co-input ${errors.city ? 'error' : ''}`} type="text" placeholder="City" value={city}
                                                onChange={e => { setCity(e.target.value); if (errors.city) setErrors({ ...errors, city: null }); }} required />
                                            {errors.city && <span className="error-text">{errors.city}</span>}
                                        </div>
                                        <div style={{ flex: 1 }} data-error={!!errors.postalCode}>
                                            <input id="postal-code" className={`co-input ${errors.postalCode ? 'error' : ''}`} type="text" placeholder="Postal code" value={postalCode}
                                                onChange={e => { setPostalCode(e.target.value); if (errors.postalCode) setErrors({ ...errors, postalCode: null }); }} required />
                                            {errors.postalCode && <span className="error-text">{errors.postalCode}</span>}
                                        </div>
                                    </div>

                                    <div className={`phone-input-wrap ${errors.phone ? 'error' : ''}`} data-error={!!errors.phone}>
                                        <PhoneInput
                                            country={phoneInputCountry}
                                            value={phoneWithCode}
                                            onChange={(value) => {
                                                setPhoneWithCode(value);
                                                if (errors.phone) setErrors({ ...errors, phone: null });
                                            }}
                                            enableSearch
                                            countryCodeEditable={false}
                                            placeholder="Phone number"
                                            inputProps={{
                                                id: 'phone',
                                                name: 'phone',
                                                required: true,
                                            }}
                                        />
                                        {errors.phone && <span className="error-text">{errors.phone}</span>}
                                    </div>

                                    <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', fontSize: '14px', color: '#374151' }}>
                                        <input
                                            type="checkbox"
                                            checked={saveInfo}
                                            onChange={e => setSaveInfo(e.target.checked)}
                                            style={{ accentColor: '#8b5cf6', width: '16px', height: '16px', cursor: 'pointer' }}
                                        />
                                        Save this information for next time
                                    </label>
                                </div>
                            </div>

                            {/* Shipping Method */}
                            <div className="section-card">
                                <h3 className="section-title">Order type</h3>
                                <div style={{
                                    border: '1.5px solid #8b5cf6',
                                    borderRadius: '10px',
                                    padding: '14px 16px',
                                    background: 'rgba(139,92,246,0.04)',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                        <div className="radio-dot checked" />
                                        <div>
                                            <span style={{ fontSize: '14px', fontWeight: 500, color: '#374151', display: 'block' }}>
                                                {deliveryMethod === 'pickup' ? 'Store Pickup' : (shipping === 0 ? 'Free Delivery (3–5 days)' : 'Standard Delivery (3–5 days)')}
                                            </span>
                                            {deliveryMethod === 'pickup' && selectedStore && (
                                                <span style={{ fontSize: '12px', color: '#6b7280', marginTop: '4px', display: 'block' }}>
                                                    📍 {selectedStore}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <span style={{ fontSize: '14px', fontWeight: 700, color: shipping === 0 ? '#059669' : '#111827' }}>
                                        {deliveryMethod === 'pickup' || shipping === 0 ? 'FREE' : `Rs ${shipping}`}
                                    </span>
                                </div>
                                {deliveryMethod === 'ship' && shipping > 0 && subtotal <= 5000 && (
                                    <p style={{ fontSize: '13px', color: '#6b7280', marginTop: '10px' }}>
                                        🎉 Spend Rs {formatPrice(5000 - subtotal)} more for free shipping!
                                    </p>
                                )}
                            </div>

                            {/* Payment method */}
                            <div className="section-card">
                                <h3 className="section-title">Payment method</h3>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                    <button
                                        type="button"
                                        className={`payment-option ${paymentMethod === 'card' ? 'active' : ''}`}
                                        onClick={() => setPaymentMethod('card')}
                                        aria-pressed={paymentMethod === 'card'}
                                    >
                                        <span className={`radio-dot ${paymentMethod === 'card' ? 'checked' : ''}`} />
                                        <span style={{ flex: 1 }}>
                                            <strong style={{ display: 'block', color: '#111827', fontSize: '14px' }}>Credit or debit card</strong>
                                            <span style={{ display: 'block', color: '#6b7280', fontSize: '12px', marginTop: '3px' }}>Secure payment through Mastercard</span>
                                        </span>
                                        <span aria-hidden="true" style={{ color: '#374151', fontWeight: 700 }}>VISA · MC</span>
                                    </button>
                                    <button
                                        type="button"
                                        className={`payment-option ${paymentMethod === 'bank_transfer' ? 'active' : ''}`}
                                        onClick={() => setPaymentMethod('bank_transfer')}
                                        aria-pressed={paymentMethod === 'bank_transfer'}
                                    >
                                        <span className={`radio-dot ${paymentMethod === 'bank_transfer' ? 'checked' : ''}`} />
                                        <span>
                                            <strong style={{ display: 'block', color: '#111827', fontSize: '14px' }}>Bank transfer</strong>
                                            <span style={{ display: 'block', color: '#6b7280', fontSize: '12px', marginTop: '3px' }}>Transfer to one of our bank accounts</span>
                                        </span>
                                    </button>
                                </div>
                            </div>

                            {/* Bank Accounts */}
                            {paymentMethod === 'bank_transfer' && bankAccounts.length > 0 && (
                                <div className="section-card">
                                    <h3 className="section-title">Bank Transfer Details</h3>
                                    <p style={{ fontSize: '13px', color: '#6b7280', marginBottom: '16px' }}>
                                        For bank transfer payments, please use one of the following account details:
                                    </p>
                                    <div className="bank-accounts-container">
                                        {bankAccounts.map((account, idx) => (
                                            <div key={idx} className="bank-account-card">
                                                <div className="bank-name">
                                                    <div className="bank-icon">🏦</div>
                                                    {account.bank_name}
                                                </div>
                                                <div className="account-detail">
                                                    <span className="label">Account Holder</span>
                                                    <span className="value">{account.account_holder_name}</span>
                                                </div>
                                                <div className="account-detail">
                                                    <span className="label">Account Number</span>
                                                    <span className="value">{account.account_number}</span>
                                                </div>
                                                {account.branch && (
                                                    <div className="account-detail">
                                                        <span className="label">Branch</span>
                                                        <span className="value">{account.branch}</span>
                                                    </div>
                                                )}
                                                {account.swift_code && (
                                                    <div className="account-detail">
                                                        <span className="label">SWIFT Code</span>
                                                        <span className="value">{account.swift_code}</span>
                                                    </div>
                                                )}
                                                {account.instructions && (
                                                    <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid #e5e7eb' }}>
                                                        <p style={{ fontSize: '12px', color: '#6b7280', margin: 0 }}>
                                                            <strong>Note:</strong> {account.instructions}
                                                        </p>
                                                    </div>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Pay Now Button */}
                            <button type="submit" id="pay-now-btn" className="pay-btn" disabled={isPlacingOrder || cardPaymentPending}>
                                {isPlacingOrder ? (
                                    <>
                                        <div className="loader" />
                                        {paymentMethod === 'card' ? 'Starting secure payment...' : 'Confirming order...'}
                                    </>
                                ) : (
                                    <>
                                        <svg width="20" height="20" fill="none" stroke="white" strokeWidth="2" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H2v7h7V5zm13 0h-7v7h7V5zM9 16H2v3h7v-3zm13 0h-7v3h7v-3z" />
                                        </svg>
                                        {cardPaymentPending
                                            ? 'Checking card payment...'
                                            : paymentMethod === 'card'
                                                ? 'Continue to secure card payment'
                                                : `Confirm ${deliveryMethod === 'pickup' ? 'pickup' : 'delivery'} order`}
                                    </>
                                )}
                            </button>
                            {errors.general && (
                                <p style={{ marginTop: '10px', color: '#dc2626', fontSize: '13px', fontWeight: 500 }}>
                                    {errors.general}
                                </p>
                            )}
                            {cardPaymentPending && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        try {
                                            const pendingPayment = JSON.parse(sessionStorage.getItem(MPGS_PENDING_PAYMENT_KEY) || '{}');
                                            if (pendingPayment.order_number && pendingPayment.email) {
                                                verifyCardPayment(pendingPayment.order_number, pendingPayment.email);
                                            }
                                        } catch (error) {
                                            setErrors({ general: 'Unable to read the pending payment details. Please contact the store.' });
                                        }
                                    }}
                                    style={{ width: '100%', marginTop: '10px', padding: '10px', border: '1px solid #d1d5db', borderRadius: '8px', background: 'white', color: '#374151', cursor: 'pointer' }}
                                >
                                    Check payment status
                                </button>
                            )}

                            {/* Footer links */}
                            <div style={{ display: 'flex', gap: '20px', marginTop: '24px', justifyContent: 'center' }}>
                                {['Shipping', 'Privacy policy', 'Terms of service'].map((link) => (
                                    <a key={link} href="#" style={{ color: '#8b5cf6', fontSize: '13px', textDecoration: 'none', fontWeight: 500 }}
                                        onMouseEnter={e => e.currentTarget.style.textDecoration = 'underline'}
                                        onMouseLeave={e => e.currentTarget.style.textDecoration = 'none'}
                                    >{link}</a>
                                ))}
                            </div>
                        </form>
                    </div>

                    {/* ── RIGHT COLUMN – Order Summary ── */}
                    <div className="checkout-right fade-in-up" style={{ width: '100%', maxWidth: '380px', position: 'sticky', top: '24px', animationDelay: '0.15s', opacity: 0 }}>
                        <div className="section-card" style={{ marginBottom: '16px' }}>
                            <h3 className="section-title" style={{ marginBottom: '16px' }}>Order Summary</h3>

                            {/* Items */}
                            <div>
                                {cartItems.length === 0 ? (
                                    <p style={{ color: '#9ca3af', fontSize: '14px', textAlign: 'center', padding: '16px 0' }}>Your cart is empty</p>
                                ) : (
                                    cartItems.map((item) => (
                                        <div key={item.cartItemId} className="order-item">
                                            {/* Item image with badge */}
                                            <div style={{ position: 'relative', flexShrink: 0 }}>
                                                <div style={{
                                                    width: '64px', height: '64px',
                                                    borderRadius: '10px',
                                                    overflow: 'hidden',
                                                    background: '#f3f4f6',
                                                    border: '1.5px solid #e5e7eb',
                                                }}>
                                                    <img
                                                        src={item.image || '/images/placeholder.jpg'}
                                                        alt={item.name}
                                                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                                    />
                                                </div>
                                                <div style={{
                                                    position: 'absolute', top: '-8px', right: '-8px',
                                                    background: '#8b5cf6', color: 'white',
                                                    borderRadius: '50%', width: '20px', height: '20px',
                                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                    fontSize: '11px', fontWeight: 700,
                                                }}>{item.quantity}</div>
                                            </div>
                                            <div style={{ flex: 1, minWidth: 0 }}>
                                                <p style={{ fontSize: '13px', fontWeight: 600, color: '#111827', marginBottom: '2px', lineHeight: 1.4, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.name}</p>
                                                <p style={{ fontSize: '12px', color: '#6b7280' }}>{item.size} · {item.color}</p>
                                                {item.free_delivery && (
                                                    <span style={{
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: '4px',
                                                        marginTop: '4px',
                                                        padding: '2px 8px',
                                                        background: 'linear-gradient(135deg, #d1fae5, #a7f3d0)',
                                                        border: '1px solid #6ee7b7',
                                                        borderRadius: '99px',
                                                        fontSize: '10px',
                                                        fontWeight: 700,
                                                        color: '#065f46',
                                                        letterSpacing: '0.03em',
                                                    }}>
                                                        <svg width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                                                            <rect x="1" y="3" width="15" height="13" rx="1" /><path d="M16 8h4l3 6v3h-7V8z" /><circle cx="5.5" cy="18.5" r="2" /><circle cx="18.5" cy="18.5" r="2" />
                                                        </svg>
                                                        Free Delivery
                                                    </span>
                                                )}
                                            </div>
                                            <p style={{ fontSize: '14px', fontWeight: 700, color: '#111827', flexShrink: 0 }}>Rs {formatPrice(item.price * item.quantity)}</p>
                                        </div>
                                    ))
                                )}
                            </div>

                            {/* Discount Code */}
                            <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid #f3f4f6' }}>
                                <div className="discount-row">
                                    <input
                                        id="discount-code-input"
                                        className="co-input"
                                        type="text"
                                        placeholder="Discount code or gift card"
                                        value={discountCode}
                                        onChange={e => setDiscountCode(e.target.value)}
                                        style={{ flex: 1 }}
                                    />
                                    <button type="button" id="discount-apply-btn" className="discount-apply-btn">Apply</button>
                                </div>
                            </div>
                        </div>

                        {/* Totals */}
                        <div className="section-card">
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <span style={{ fontSize: '14px', color: '#6b7280' }}>Subtotal</span>
                                    <span style={{ fontSize: '14px', fontWeight: 600, color: '#111827' }}>Rs {formatPrice(subtotal)}</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <span style={{ fontSize: '14px', color: '#6b7280', display: 'flex', alignItems: 'center', gap: '6px' }}>
                                        {deliveryMethod === 'pickup' ? 'Pickup' : 'Shipping'}
                                        <span title="Shipping calculated at checkout" style={{ color: '#9ca3af', cursor: 'help' }}>
                                            <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                                                <circle cx="12" cy="12" r="10" /><path d="M12 8v4M12 16h.01" strokeLinecap="round" />
                                            </svg>
                                        </span>
                                    </span>
                                    <span style={{ fontSize: '14px', fontWeight: 600, color: shipping === 0 ? '#059669' : '#111827' }}>
                                        {shipping === 0 ? 'FREE' : `Rs ${shipping}`}
                                    </span>
                                </div>
                                <div style={{ height: '1px', background: 'linear-gradient(90deg, transparent, rgba(139,92,246,0.25), transparent)' }} />
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <span style={{ fontSize: '16px', fontWeight: 700, color: '#111827' }}>Total</span>
                                    <div style={{ textAlign: 'right' }}>
                                        <span style={{ fontSize: '11px', color: '#9ca3af', display: 'block' }}>LKR</span>
                                        <span style={{
                                            fontSize: '22px', fontWeight: 800,
                                            background: 'linear-gradient(135deg, #8b5cf6, #ec4899)',
                                            WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
                                        }}>
                                            Rs {formatPrice(total)}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </>
    );
};

export default CheckoutPage;
