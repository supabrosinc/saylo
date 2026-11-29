import { Platform } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { supabase } from '@/lib/supabase';

/**
 * Client-side Paystack Public Key ONLY.
 * Secret keys NEVER belong in client code or EXPO_PUBLIC_* variables —
 * all transaction initialization and verification run server-side via the
 * `paystack-checkout` Supabase Edge Function.
 */
export const PAYSTACK_PUBLIC_KEY = (process.env.EXPO_PUBLIC_PAYSTACK_PUBLIC_KEY || '').trim();
export const IS_PAYSTACK_TEST_MODE =
  !PAYSTACK_PUBLIC_KEY || PAYSTACK_PUBLIC_KEY.startsWith('pk_test_');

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
 * Initialize a Paystack transaction via Saylo's server-side Edge Function.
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

  try {
    const { data, error } = await supabase.functions.invoke('paystack-checkout', {
      body: {
        action: 'initialize',
        email: params.email,
        amountInNaira: params.amountInNaira,
        reference,
        callbackUrl: params.callbackUrl,
        metadata: params.metadata,
      },
    });

    if (error) {
      return {
        success: false,
        reference,
        error: error.message || 'Payment server is unavailable. Deploy `paystack-checkout` Edge Function.',
      };
    }

    if (data?.success && data?.authorizationUrl) {
      return {
        success: true,
        authorizationUrl: data.authorizationUrl,
        accessCode: data.accessCode,
        reference: data.reference || reference,
      };
    }

    return {
      success: false,
      reference,
      error: data?.error || 'Failed to initialize Paystack transaction',
    };
  } catch (err: any) {
    console.warn('Paystack initialize error:', err);
    return {
      success: false,
      reference,
      error: err?.message || 'Network error initializing payment',
    };
  }
}

/**
 * Verify a Paystack transaction server-side by reference.
 */
export async function verifyPaystackTransaction(
  reference: string
): Promise<PaystackVerifyResponse> {
  try {
    const { data, error } = await supabase.functions.invoke('paystack-checkout', {
      body: {
        action: 'verify',
        reference,
      },
    });

    if (error) {
      return {
        success: false,
        paid: false,
        status: 'error',
        reference,
        error: error.message || 'Could not reach payment verification server',
      };
    }

    if (data?.success) {
      return {
        success: true,
        paid: Boolean(data.paid),
        amountInNaira: data.amountInNaira,
        status: data.status || 'unknown',
        gatewayResponse: data.gatewayResponse,
        paidAt: data.paidAt,
        channel: data.channel,
        reference: data.reference || reference,
      };
    }

    return {
      success: false,
      paid: false,
      status: 'failed',
      reference,
      error: data?.error || 'Could not verify transaction',
    };
  } catch (err: any) {
    console.warn('Paystack verify error:', err);
    return {
      success: false,
      paid: false,
      status: 'error',
      reference,
      error: err?.message || 'Network error verifying payment',
    };
  }
}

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

  if (Platform.OS === 'web' && PAYSTACK_PUBLIC_KEY) {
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
                { display_name: 'User ID', variable_name: 'user_id', value: options.userId },
                { display_name: 'App', variable_name: 'app', value: 'Saylo Wallet' },
              ],
              ...options.metadata,
            },
            callback: async (response: { reference: string }) => {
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
          console.warn('PaystackPop setup error, falling back to server checkout:', e);
          void runApiCheckoutFlow();
        }
      });
    }
  }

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
      const browserResult = await WebBrowser.openAuthSessionAsync(
        initRes.authorizationUrl,
        callbackUrl
      );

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
