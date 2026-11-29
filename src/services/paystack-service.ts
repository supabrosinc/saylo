import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';

// Paystack API Credentials (Test Mode)
const rawPubKey =
  process.env.EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY ||
  'pk_test_50373bbd6c229103062a5570eaa20fa77426f97b';

const rawSecKey =
  process.env.EXPO_PUBLIC_PAYSTACK_SECRET_KEY ||
  'sk_test_611b1471b5121aadf0439a426bfcbc61a73c0a90';

// Auto-correct in case keys are swapped in .env (e.g. sk_ in pubKey or pk_ in secKey)
export const PAYSTACK_PUBLIC_KEY = rawPubKey.startsWith('sk_') ? rawSecKey : rawPubKey;
export const PAYSTACK_SECRET_KEY = rawSecKey.startsWith('pk_') ? rawPubKey : rawSecKey;

export const IS_PAYSTACK_TEST_MODE =
  PAYSTACK_PUBLIC_KEY.startsWith('pk_test_') || PAYSTACK_SECRET_KEY.startsWith('sk_test_');

export interface PaystackInitResponse {
  success: boolean;
  authorizationUrl?: string;
  accessCode?: string;
  reference: string;
  error?: string;
}

export interface PaystackVerifyResponse {
  success: boolean;
  paid: boolean;
  amountInNaira?: number;
  status: string;
  gatewayResponse?: string;
  paidAt?: string;
  channel?: string;
  reference: string;
  error?: string;
}

export interface PaystackCheckoutOptions {
  email: string;
  amountInNaira: number;
  userId: string;
  metadata?: Record<string, any>;
  onSuccess: (data: { reference: string; amountInNaira: number }) => Promise<void> | void;
  onCancel?: () => void;
  onError?: (error: string) => void;
}

/**
 * Initialize a Paystack transaction via the REST API
 */
export async function initializePaystackTransaction(params: {
  email: string;
  amountInNaira: number;
  reference?: string;
  callbackUrl?: string;
  metadata?: Record<string, any>;
}): Promise<PaystackInitResponse> {
  const reference =
    params.reference ||
    `saylo_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  const amountInKobo = Math.round(params.amountInNaira * 100);

  try {
    const response = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: params.email,
        amount: amountInKobo,
        reference,
        currency: 'NGN',
        callback_url: params.callbackUrl,
        metadata: {
          custom_fields: [
            {
              display_name: 'App',
              variable_name: 'app',
              value: 'Saylo Wallet',
            },
            ...(params.metadata?.custom_fields || []),
          ],
          ...params.metadata,
        },
      }),
    });

    const data = await response.json();

    if (data.status && data.data) {
      return {
        success: true,
        authorizationUrl: data.data.authorization_url,
        accessCode: data.data.access_code,
        reference: data.data.reference || reference,
      };
    } else {
      return {
        success: false,
        reference,
        error: data.message || 'Failed to initialize Paystack transaction',
      };
    }
  } catch (err: any) {
    console.warn('Paystack initialize network error:', err);
    return {
      success: false,
      reference,
      error: err?.message || 'Network error initializing payment',
    };
  }
}

/**
 * Verify a Paystack transaction by reference
 */
export async function verifyPaystackTransaction(
  reference: string
): Promise<PaystackVerifyResponse> {
  try {
    const response = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
          'Content-Type': 'application/json',
        },
      }
    );

    const data = await response.json();

    if (data.status && data.data) {
      const isPaid = data.data.status === 'success';
      const amountInNaira = data.data.amount ? data.data.amount / 100 : undefined;

      return {
        success: true,
        paid: isPaid,
        amountInNaira,
        status: data.data.status,
        gatewayResponse: data.data.gateway_response,
        paidAt: data.data.paid_at,
        channel: data.data.channel,
        reference: data.data.reference || reference,
      };
    } else {
      return {
        success: false,
        paid: false,
        status: 'failed',
        reference,
        error: data.message || 'Could not verify transaction',
      };
    }
  } catch (err: any) {
    console.warn('Paystack verify network error:', err);
    return {
      success: false,
      paid: false,
      status: 'error',
      reference,
      error: err?.message || 'Network error verifying payment',
    };
  }
}

/**
 * Dynamically load Paystack Inline script on Web
 */
function loadPaystackInlineScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if ((window as any).PaystackPop) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existingScript = document.getElementById('paystack-inline-js');
    if (existingScript) {
      existingScript.addEventListener('load', () => resolve(true));
      existingScript.addEventListener('error', () => resolve(false));
      return;
    }

    const script = document.createElement('script');
    script.id = 'paystack-inline-js';
    script.src = 'https://js.paystack.co/v1/inline.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

/**
 * Universal Paystack Checkout flow for Web & Mobile
 */
export async function startPaystackCheckout(
  options: PaystackCheckoutOptions
): Promise<{ success: boolean; reference?: string; error?: string }> {
  const reference = `saylo_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const amountInKobo = Math.round(options.amountInNaira * 100);

  // 1. Web Platform: Use Paystack Pop Inline Modal for optimal experience
  if (Platform.OS === 'web') {
    const isScriptLoaded = await loadPaystackInlineScript();

    if (isScriptLoaded && (window as any).PaystackPop) {
      return new Promise((resolve) => {
        try {
          const handler = (window as any).PaystackPop.setup({
            key: PAYSTACK_PUBLIC_KEY,
            email: options.email,
            amount: amountInKobo,
            currency: 'NGN',
            ref: reference,
            metadata: {
              custom_fields: [
                {
                  display_name: 'User ID',
                  variable_name: 'user_id',
                  value: options.userId,
                },
                {
                  display_name: 'App',
                  variable_name: 'app',
                  value: 'Saylo Wallet',
                },
              ],
              ...options.metadata,
            },
            callback: async (response: { reference: string }) => {
              // Verify on server
              const verifyRes = await verifyPaystackTransaction(response.reference);
              if (verifyRes.paid) {
                await options.onSuccess({
                  reference: response.reference,
                  amountInNaira: verifyRes.amountInNaira || options.amountInNaira,
                });
                resolve({ success: true, reference: response.reference });
              } else {
                options.onError?.(verifyRes.error || 'Payment verification failed');
                resolve({ success: false, reference: response.reference, error: verifyRes.error });
              }
            },
            onClose: () => {
              options.onCancel?.();
              resolve({ success: false, error: 'Payment cancelled by user' });
            },
          });

          handler.openIframe();
        } catch (e: any) {
          console.warn('PaystackPop setup error, falling back to redirect:', e);
          // Fall back to API flow
          void runApiCheckoutFlow();
        }
      });
    }
  }

  // 2. Mobile or Fallback Web Flow via initialize + WebBrowser / In-App browser
  return runApiCheckoutFlow();

  async function runApiCheckoutFlow(): Promise<{ success: boolean; reference?: string; error?: string }> {
    const callbackUrl = Linking.createURL('wallet');

    const initRes = await initializePaystackTransaction({
      email: options.email,
      amountInNaira: options.amountInNaira,
      reference,
      callbackUrl,
      metadata: options.metadata,
    });

    if (!initRes.success || !initRes.authorizationUrl) {
      const errMsg = initRes.error || 'Could not start Paystack checkout';
      options.onError?.(errMsg);
      return { success: false, error: errMsg };
    }

    try {
      // Launch hosted Paystack Checkout via WebBrowser
      const browserResult = await WebBrowser.openAuthSessionAsync(
        initRes.authorizationUrl,
        callbackUrl
      );

      // Verify the transaction
      const verifyRes = await verifyPaystackTransaction(initRes.reference);

      if (verifyRes.paid) {
        await options.onSuccess({
          reference: initRes.reference,
          amountInNaira: verifyRes.amountInNaira || options.amountInNaira,
        });
        return { success: true, reference: initRes.reference };
      } else {
        if (browserResult.type === 'cancel' || browserResult.type === 'dismiss') {
          options.onCancel?.();
          return { success: false, error: 'Payment window was closed' };
        }
        const errMsg = verifyRes.gatewayResponse || 'Transaction was not completed';
        options.onError?.(errMsg);
        return { success: false, error: errMsg };
      }
    } catch (err: any) {
      console.warn('Error in Paystack checkout session:', err);
      // Double check verification in case user completed in external browser
      const verifyRes = await verifyPaystackTransaction(initRes.reference);
      if (verifyRes.paid) {
        await options.onSuccess({
          reference: initRes.reference,
          amountInNaira: verifyRes.amountInNaira || options.amountInNaira,
        });
        return { success: true, reference: initRes.reference };
      }
      options.onError?.(err?.message || 'Error opening payment gateway');
      return { success: false, error: err?.message };
    }
  }
}
