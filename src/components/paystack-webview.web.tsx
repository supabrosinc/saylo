import React, { useEffect } from 'react';
import { View, Text, StyleSheet, Pressable, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

interface PaystackWebViewProps {
  url: string;
  onNavigationStateChange: (state: { url: string; title?: string; loading?: boolean }) => void;
  onVerify?: () => void;
  isVerifying?: boolean;
}

export function PaystackCheckoutView({
  url,
  onVerify,
  isVerifying,
}: PaystackWebViewProps) {
  useEffect(() => {
    if (url && typeof window !== 'undefined') {
      const win = window.open(url, 'paystack_checkout', 'width=480,height=700');
      if (win) {
        win.focus();
      }
    }
  }, [url]);

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <View style={styles.iconCircle}>
          <Ionicons name="card" size={32} color="#00C3F7" />
        </View>

        <Text style={styles.title}>Paystack Payment Window</Text>
        <Text style={styles.subtitle}>
          Complete your card, bank transfer, or USSD payment in the Paystack checkout popup.
        </Text>

        <Pressable
          style={styles.reopenBtn}
          onPress={() => {
            if (url && typeof window !== 'undefined') {
              window.open(url, 'paystack_checkout', 'width=480,height=700');
            }
          }}>
          <Ionicons name="open-outline" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
          <Text style={styles.reopenBtnText}>Re-open Payment Window</Text>
        </Pressable>

        <View style={styles.divider} />

        <Pressable
          style={[styles.verifyBtn, isVerifying && { opacity: 0.7 }]}
          onPress={onVerify}
          disabled={isVerifying}>
          {isVerifying ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <ActivityIndicator size="small" color="#FFFFFF" />
              <Text style={styles.verifyBtnText}>Confirming with Paystack...</Text>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
              <Text style={styles.verifyBtnText}>I Have Completed Payment</Text>
            </View>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#F8FAFC',
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(0, 195, 247, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 8,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
  },
  reopenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#00C3F7',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 14,
    width: '100%',
  },
  reopenBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  divider: {
    width: '100%',
    height: 1,
    backgroundColor: '#E2E8F0',
    marginVertical: 18,
  },
  verifyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#059669',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 14,
    width: '100%',
  },
  verifyBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
