import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, {
  Defs,
  Path,
  Stop,
  LinearGradient as SvgLinearGradient,
  RadialGradient as SvgRadialGradient,
} from 'react-native-svg';

import { Typography } from '@/constants/theme';
import { useAuth } from '@/context/auth-context';
import { useAppTheme } from '@/context/theme-context';
import {
  IS_PAYSTACK_TEST_MODE,
  initializePaystackTransaction,
  verifyPaystackTransaction,
} from '@/services/paystack-service';
import { PaystackCheckoutView } from '@/components/paystack-webview';
import { TransactionStatusModal } from '@/components/transaction-status-modal';
import { WalletQrModal } from '@/components/wallet-qr-modal';
import {
  addUserBankAccount,
  isValidUuid,
  removeUserBankAccount,
  subscribeToWallet,
  topUpUserWallet,
  transferUserFunds,
} from '@/services/supabase-service';
import {
  getWalletDataWithCache,
  getInMemoryWalletData,
  loadCachedWalletData,
  subscribeToCachedWallet,
  updateCachedWalletBalance,
  updateCachedBankAccounts,
  QuickContact,
} from '@/services/wallet-cache-service';
import { formatChatListTime } from '@/utils/date-utils';
import { copyToClipboard, showAlert } from '@/utils/clipboard';
import { UserBankAccountRow, WalletRow, WalletTransactionRow } from '@/types/database.types';

export default function WalletScreen() {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { isDark, colors } = useAppTheme();
  const { user, profile } = useAuth();
  const currentUserId = user?.id || profile?.id;

  const initialCached = getInMemoryWalletData(currentUserId);

  // Real Database State (initialized instantly from memory cache)
  const [wallet, setWallet] = useState<WalletRow | null>(initialCached?.wallet || null);
  const [balance, setBalance] = useState(() => (initialCached?.wallet ? Number(initialCached.wallet.balance) : 0));
  const [showBalance, setShowBalance] = useState(true);
  const [transactions, setTransactions] = useState<WalletTransactionRow[]>(initialCached?.transactions || []);
  const [quickContacts, setQuickContacts] = useState<QuickContact[]>(initialCached?.quickContacts || []);

  // User Bank Accounts State
  const [userBankAccounts, setUserBankAccounts] = useState<UserBankAccountRow[]>(initialCached?.bankAccounts || []);

  const [addBankModalVisible, setAddBankModalVisible] = useState(false);
  const [isSubmittingBank, setIsSubmittingBank] = useState(false);
  const [selectedBankName, setSelectedBankName] = useState('Saylo MFB');
  const [inputAccountNumber, setInputAccountNumber] = useState('');
  const [inputAccountName, setInputAccountName] = useState('');

  // Modals & Action States
  const [addBalanceModalVisible, setAddBalanceModalVisible] = useState(false);
  const [friendPickerVisible, setFriendPickerVisible] = useState(false);
  const [topUpAmount, setTopUpAmount] = useState('1000');
  const [isSubmittingTopUp, setIsSubmittingTopUp] = useState(false);
  const [transferContact, setTransferContact] = useState<QuickContact | null>(null);
  const [transferAmount, setTransferAmount] = useState('');
  const [isSubmittingTransfer, setIsSubmittingTransfer] = useState(false);

  // In-App Paystack Checkout State
  const [paystackModalVisible, setPaystackModalVisible] = useState(false);
  const [paystackCheckoutUrl, setPaystackCheckoutUrl] = useState<string | null>(null);
  const [paystackReference, setPaystackReference] = useState<string | null>(null);
  const [isVerifyingPaystack, setIsVerifyingPaystack] = useState(false);

  // Transaction Status Modal (Processing & Confirmation)
  const [statusModalVisible, setStatusModalVisible] = useState(false);
  const [statusModalState, setStatusModalState] = useState<'processing' | 'success'>('processing');
  const [statusModalTitle, setStatusModalTitle] = useState('Processing...');
  const [statusModalSubtitle, setStatusModalSubtitle] = useState('Your transfer is processing');

  // QR Code Scanner State
  const [qrModalVisible, setQrModalVisible] = useState(false);
  const [qrMode, setQrMode] = useState<'scan' | 'my-code'>('scan');

  // Bank Card Click & Slide-out Animation
  const [isCardExpanded, setIsCardExpanded] = useState(false);
  const [cardAnim] = useState(() => new Animated.Value(0));

  const cardTranslateY = cardAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -78],
  });
  const cardScale = cardAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.025],
  });
  const cardRotate = cardAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '-1deg'],
  });

  const handleCardPress = () => {
    const nextState = !isCardExpanded;
    setIsCardExpanded(nextState);
    Animated.spring(cardAnim, {
      toValue: nextState ? 1 : 0,
      friction: 7.5,
      tension: 50,
      useNativeDriver: true,
    }).start();
  };

  const activeBank = userBankAccounts.length > 0 ? userBankAccounts[0] : null;

  const rawAcc = (
    activeBank?.account_number ||
    wallet?.account_number ||
    '0123456789'
  ).replace(/\D/g, '');
  const accountNumber = rawAcc.length >= 10
    ? `${rawAcc.slice(0, 3)} ${rawAcc.slice(3, 6)} ${rawAcc.slice(6, 10)}`
    : rawAcc;

  const accountHolderName = (
    activeBank?.account_name ||
    profile?.name ||
    user?.user_metadata?.name ||
    'Saylo Member'
  ).toUpperCase();
  const userTag = profile?.handle
    ? (profile.handle.startsWith('@') ? profile.handle : `@${profile.handle}`)
    : (user?.user_metadata?.handle
      ? (user.user_metadata.handle.startsWith('@') ? user.user_metadata.handle : `@${user.user_metadata.handle}`)
      : '@saylo_member');
  const bankName = activeBank?.bank_name || 'SAYLO MFB';
  const tierName = wallet?.tier || 'Tier 3 (BVN Linked)';
  const currencySymbol = '₦';

  const formattedBalance = showBalance
    ? balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : '••••••••';

  // Initial load from storage cache if in-memory was empty
  useEffect(() => {
    if (currentUserId && isValidUuid(currentUserId)) {
      loadCachedWalletData(currentUserId).then((cached) => {
        if (cached && !wallet) {
          if (cached.wallet) {
            setWallet(cached.wallet);
            setBalance(Number(cached.wallet.balance));
          }
          setTransactions(cached.transactions);
          setUserBankAccounts(cached.bankAccounts);
          setQuickContacts(cached.quickContacts);
        }
      });
    }
  }, [currentUserId, wallet]);

  // Load real wallet, transactions, registered contacts, and user bank accounts via SWR cache
  const loadWalletData = useCallback(async (isSilent = false) => {
    if (!currentUserId || !isValidUuid(currentUserId)) {
      return;
    }

    try {
      const cached = getInMemoryWalletData(currentUserId);
      const { data } = await getWalletDataWithCache(currentUserId, {
        force: !cached && !isSilent,
      });

      if (data.wallet) {
        setWallet(data.wallet);
        setBalance(Number(data.wallet.balance));
      }
      setTransactions(data.transactions);
      setUserBankAccounts(data.bankAccounts);
      setQuickContacts(data.quickContacts);
    } catch (err) {
      console.warn('Error loading wallet data in wallet.tsx:', err);
    }
  }, [currentUserId]);

  useFocusEffect(
    useCallback(() => {
      let isMounted = true;
      (async () => {
        if (isMounted) {
          await loadWalletData(true);
        }
      })();
      return () => {
        isMounted = false;
      };
    }, [loadWalletData])
  );

  // Realtime & cache subscriptions: updates instantly without UI flickering or repeat fetches
  useEffect(() => {
    if (!currentUserId || !isValidUuid(currentUserId)) return;

    const unsubscribeCache = subscribeToCachedWallet((userId, data) => {
      if (userId === currentUserId && data) {
        if (data.wallet) {
          setWallet(data.wallet);
          setBalance(Number(data.wallet.balance));
        }
        setTransactions(data.transactions);
        setUserBankAccounts(data.bankAccounts);
        setQuickContacts(data.quickContacts);
      }
    });

    const sub = subscribeToWallet(currentUserId, () => {
      void loadWalletData(true);
    });

    return () => {
      unsubscribeCache();
      sub.unsubscribe();
    };
  }, [currentUserId, loadWalletData]);


  // Handle Activate Saylo MFB Bank Account
  const handleActivateSayloAccount = async () => {
    if (!currentUserId) {
      Alert.alert('Sign In Required', 'Please sign in to link a bank account.');
      return;
    }

    setIsSubmittingBank(true);
    try {
      const name = profile?.name || user?.user_metadata?.name || 'Saylo Member';
      const cleanAcc = (accountNumber.replace(/\D/g, '') || '0123456789');

      const res = await addUserBankAccount(currentUserId, {
        bankName: 'Saylo MFB',
        accountNumber: cleanAcc,
        accountName: name,
        bankCode: '090123',
      });

      if (res.success && res.bankAccount) {
        const updated = [res.bankAccount];
        setUserBankAccounts(updated);
        void updateCachedBankAccounts(currentUserId, updated);
        setAddBankModalVisible(false);
        Alert.alert('Bank Account Activated', 'Your Saylo MFB bank account is now active and ready for transfers.');
      } else {
        Alert.alert('Error', res.error || 'Failed to activate bank account');
      }
    } catch {
      Alert.alert('Error', 'Failed to activate bank account');
    } finally {
      setIsSubmittingBank(false);
    }
  };

  // Handle Link Commercial Bank Account
  const handleLinkCommercialBank = async () => {
    if (!currentUserId) {
      Alert.alert('Sign In Required', 'Please sign in to link a bank account.');
      return;
    }

    const trimmedAcc = inputAccountNumber.trim().replace(/\D/g, '');
    if (trimmedAcc.length !== 10) {
      Alert.alert('Invalid Account Number', 'Please enter a valid 10-digit Nigerian NUBAN account number.');
      return;
    }

    const name = inputAccountName.trim() || profile?.name || user?.user_metadata?.name || 'Saylo Member';

    setIsSubmittingBank(true);
    try {
      const res = await addUserBankAccount(currentUserId, {
        bankName: selectedBankName,
        accountNumber: trimmedAcc,
        accountName: name,
      });

      if (res.success && res.bankAccount) {
        const updated = [res.bankAccount];
        setUserBankAccounts(updated);
        void updateCachedBankAccounts(currentUserId, updated);
        setAddBankModalVisible(false);
        setInputAccountNumber('');
        setInputAccountName('');
        Alert.alert('Bank Linked', `${selectedBankName} account has been linked successfully.`);
      } else {
        Alert.alert('Error', res.error || 'Failed to link bank account');
      }
    } catch {
      Alert.alert('Error', 'Failed to link bank account');
    } finally {
      setIsSubmittingBank(false);
    }
  };

  // Handle Remove / Unlink Bank Account
  const handleRemoveBank = () => {
    if (!activeBank || !currentUserId) return;

    Alert.alert(
      'Unlink Bank Account',
      `Are you sure you want to unlink ${activeBank.bank_name} (${activeBank.account_number}) from your wallet?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Unlink',
          style: 'destructive',
          onPress: async () => {
            await removeUserBankAccount(currentUserId, activeBank.id);
            const updated = userBankAccounts.filter((b) => b.id !== activeBank.id);
            setUserBankAccounts(updated);
            void updateCachedBankAccounts(currentUserId, updated);
            setIsCardExpanded(false);
            Animated.timing(cardAnim, {
              toValue: 0,
              duration: 200,
              useNativeDriver: true,
            }).start();
          },
        },
      ]
    );
  };

  // Copy Account Number
  const handleCopyAccountDetails = async () => {
    const details = `Bank: ${bankName}\nAccount Name: ${accountHolderName}\nNUBAN: ${accountNumber}`;
    const copied = await copyToClipboard(details);
    Alert.alert(
      copied ? 'Account Details Copied' : 'Account Details',
      details
    );
  };

  // Initiate In-App Paystack Modal Checkout
  const handleInitiatePaystack = async () => {
    const amt = parseFloat(topUpAmount);
    if (!currentUserId) {
      Alert.alert('Sign In Required', 'Please sign in to add funds.');
      return;
    }

    if (isNaN(amt) || amt < 100) {
      Alert.alert('Invalid Amount', 'Please enter a valid deposit amount (minimum ₦100).');
      return;
    }

    const userEmail =
      user?.email ||
      (profile?.handle
        ? `${profile.handle.replace('@', '').toLowerCase()}@saylo.app`
        : 'member@saylo.app');

    setIsSubmittingTopUp(true);
    try {
      const initRes = await initializePaystackTransaction({
        email: userEmail,
        amountInNaira: amt,
        metadata: {
          account_name: accountHolderName,
          wallet_id: wallet?.id,
          phone: profile?.phone || undefined,
        },
      });

      if (initRes.success && initRes.authorizationUrl) {
        setPaystackCheckoutUrl(initRes.authorizationUrl);
        setPaystackReference(initRes.reference);
        setAddBalanceModalVisible(false);
        setPaystackModalVisible(true);
      } else {
        Alert.alert('Checkout Error', initRes.error || 'Failed to initialize Paystack payment session.');
      }
    } catch (err: any) {
      console.warn('Error starting Paystack session:', err);
      Alert.alert('Error', err?.message || 'Network error connecting to Paystack.');
    } finally {
      setIsSubmittingTopUp(false);
    }
  };

  // Verify In-App Paystack Payment
  const handleVerifyPaystackPayment = async (refToCheck?: string) => {
    const ref = refToCheck || paystackReference;
    if (!ref || !currentUserId) return;

    setPaystackModalVisible(false);
    setStatusModalTitle('Processing...');
    setStatusModalSubtitle('Your deposit is processing');
    setStatusModalState('processing');
    setStatusModalVisible(true);
    setIsVerifyingPaystack(true);

    try {
      const verifyRes = await verifyPaystackTransaction(ref);
      if (verifyRes.paid) {
        const creditedAmount = verifyRes.amountInNaira || parseFloat(topUpAmount) || 1000;
        const shortRef = ref.length > 8 ? ref.slice(-8) : ref;
        const res = await topUpUserWallet(
          currentUserId,
          creditedAmount,
          `Paystack Deposit (${shortRef})`
        );

        if (res.success && res.newBalance !== undefined) {
          setBalance(res.newBalance);
          if (wallet) {
            setWallet({ ...wallet, balance: res.newBalance });
          }
          void updateCachedWalletBalance(currentUserId, res.newBalance);
          void loadWalletData(true);
        }

        setPaystackCheckoutUrl(null);
        setPaystackReference(null);

        setStatusModalTitle('Success!');
        setStatusModalSubtitle('Your deposit was successful');
        setStatusModalState('success');
      } else {
        setStatusModalVisible(false);
        setPaystackModalVisible(true);
        Alert.alert(
          'Payment Pending',
          verifyRes.gatewayResponse || 'The payment was not completed yet. If you just paid, please wait a moment and tap verify again.'
        );
      }
    } catch (err) {
      console.warn('Error verifying payment:', err);
      setStatusModalVisible(false);
      Alert.alert('Verification Error', 'Could not verify transaction with Paystack.');
    } finally {
      setIsVerifyingPaystack(false);
    }
  };

  // WebView navigation state change detector for auto-completion
  const handlePaystackNavigationStateChange = (navState: { url: string; title?: string }) => {
    const url = navState.url || '';
    if (
      url.includes('trxref=') ||
      url.includes('reference=') ||
      url.includes('standard.paystack.co/close') ||
      url.includes('callback')
    ) {
      void handleVerifyPaystackPayment();
    }
  };

  // Transfer funds to a real contact
  const handleTransferToContact = async () => {
    const num = parseFloat(transferAmount);
    if (isNaN(num) || num <= 0 || !transferContact) {
      Alert.alert('Invalid Amount', 'Please enter a valid transfer amount.');
      return;
    }
    if (!currentUserId) {
      Alert.alert('Sign In Required', 'Please sign in to transfer funds.');
      return;
    }
    if (balance < num) {
      Alert.alert(
        'Insufficient Balance',
        `Your current balance is ${currencySymbol}${balance.toFixed(2)}. Please top up first.`
      );
      return;
    }

    const contactName = transferContact.name;
    const contactId = transferContact.id;
    setTransferContact(null);
    setTransferAmount('');
    setStatusModalTitle('Processing...');
    setStatusModalSubtitle('Your transfer is processing');
    setStatusModalState('processing');
    setStatusModalVisible(true);
    setIsSubmittingTransfer(true);

    try {
      const res = await transferUserFunds(
        currentUserId,
        contactId,
        contactName,
        num,
        'Direct Transfer'
      );
      if (res.success && res.newBalance !== undefined) {
        setBalance(res.newBalance);
        if (wallet) {
          setWallet({ ...wallet, balance: res.newBalance });
        }
        void updateCachedWalletBalance(currentUserId, res.newBalance);
        void loadWalletData(true);

        setStatusModalTitle('Success!');
        setStatusModalSubtitle('Your transfer was successful');
        setStatusModalState('success');
      } else {
        setStatusModalVisible(false);
        Alert.alert('Transfer Failed', res.error || 'Could not send funds.');
      }
    } catch (err) {
      console.warn('Error transferring funds:', err);
      setStatusModalVisible(false);
      Alert.alert('Error', 'An unexpected error occurred during transfer.');
    } finally {
      setIsSubmittingTransfer(false);
    }
  };

  return (
    <View style={[styles.screen, { backgroundColor: isDark ? '#090D16' : '#F8FAFC' }]}>
      <StatusBar style={colors.statusBarStyle} />

      {/* Main Scroll Content */}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top + 8, 20),
            paddingBottom: Math.max(insets.bottom + 90, 100),
          },
        ]}
        showsVerticalScrollIndicator={false}>
        {/* Top Header Row */}
        <View style={styles.topHeader}>
          {/* Center Titles: Wallet / My Cards & Transaction */}
          <View style={styles.headerTitleGroup}>
            <Text style={[styles.pageTitle, { color: colors.text }]}>Wallet</Text>
            <Text style={[styles.pageSubtitle, { color: colors.textSecondary }]}>
              Bank & Transactions
            </Text>
          </View>
        </View>

        {/* 3D Purple/Violet Leather Pocket Wallet Card Section */}
        {(() => {
          const walletWidth = Math.min(windowWidth - 40, 390);
          const pouchHeight = 214;
          const cardWidth = Math.round(walletWidth * 0.86);
          const cardExposedHeight = 112;
          const earWidth = Math.round((walletWidth - cardWidth) / 2);
          const backTabWidth = Math.round(walletWidth * 0.58);

          return (
            <View style={[styles.pocketContainer, { width: walletWidth }]}>
              {/* Layer 1: Back Wallet Frame (Behind the card) */}
              <View
                style={[
                  styles.backWalletFrame,
                  { width: walletWidth, height: cardExposedHeight + 60 },
                ]}
                pointerEvents="none">
                {/* Center Top Tab */}
                <View
                  style={[
                    styles.backCenterTab,
                    {
                      width: backTabWidth,
                      left: (walletWidth - backTabWidth) / 2,
                    },
                  ]}>
                  <LinearGradient
                    colors={['#1E2024', '#121316']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 0.8, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <View style={styles.backTabLipHighlight} />
                </View>

                {/* Left Ear */}
                <View style={[styles.backEar, styles.backLeftEar, { width: earWidth + 2 }]}>
                  <LinearGradient
                    colors={['#24262B', '#141619']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  {/* Left Ear Stitching */}
                  <View style={styles.earLeftStitch} />
                </View>

                {/* Right Ear */}
                <View style={[styles.backEar, styles.backRightEar, { width: earWidth + 2 }]}>
                  <LinearGradient
                    colors={['#24262B', '#141619']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  {/* Right Ear Stitching */}
                  <View style={styles.earRightStitch} />
                </View>

                {/* Dark Cavity Behind Card */}
                <View
                  style={[
                    styles.backCavityBg,
                    {
                      left: earWidth,
                      width: cardWidth,
                      height: cardExposedHeight + 50,
                    },
                  ]}
                />
              </View>

              {/* Layer 2: Bank Account Slip (when linked) OR Empty Bank Slot (prompt to link bank account) */}
              {activeBank ? (
                <Animated.View
                  style={[
                    styles.cardExposedContainer,
                    {
                      width: cardWidth,
                      height: 205,
                      marginBottom: -93,
                      transform: [
                        { translateY: cardTranslateY },
                        { scale: cardScale },
                        { rotate: cardRotate },
                      ],
                    },
                  ]}>
                  <Pressable
                    style={StyleSheet.absoluteFill}
                    onPress={handleCardPress}
                    accessibilityRole="button"
                    accessibilityLabel={isCardExpanded ? 'Slide bank account in' : 'Pull bank account out'}>
                    {/* Base satin gradient */}
                    <LinearGradient
                      colors={['#2D3139', '#21242A', '#17191C', '#0F1012']}
                      start={{ x: 0.12, y: 0 }}
                      end={{ x: 0.88, y: 1 }}
                      style={StyleSheet.absoluteFill}>
                      {/* Top-Right Soft Specular Sheen */}
                      <LinearGradient
                        colors={['rgba(255, 255, 255, 0.45)', 'rgba(255, 255, 255, 0.08)', 'transparent']}
                        start={{ x: 0.72, y: 0 }}
                        end={{ x: 0.3, y: 0.85 }}
                        style={StyleSheet.absoluteFill}
                        pointerEvents="none"
                      />

                      {/* Card Top Edge Highlight */}
                      <View style={styles.cardTopRimHighlight} />

                      {/* Card Header Row (Bank Credentials) */}
                      <View style={styles.cardHeaderRow}>
                        <View>
                          <Text style={styles.cardHolderName}>{accountHolderName}</Text>
                          <Pressable
                            onPress={handleCopyAccountDetails}
                            style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                            <Text style={styles.accountNumberText}>NUBAN: {accountNumber}</Text>
                            <Ionicons name="copy-outline" size={11} color="rgba(255, 255, 255, 0.85)" />
                          </Pressable>
                        </View>

                        {/* Bank Identity */}
                        <View style={styles.bankHeaderRight}>
                          <View style={styles.bankLogoRow}>
                            <Ionicons name="business" size={16} color="#FFFFFF" style={{ marginRight: 4 }} />
                            <Text style={styles.bankNameText}>{bankName.toUpperCase()}</Text>
                          </View>
                          <Text style={styles.bankTierText}>{tierName}</Text>
                        </View>
                      </View>

                      {/* Interactive Pull/Inspect Hint Tab */}
                      <View style={styles.cardPullTab}>
                        <Text style={styles.cardPullText}>
                          {isCardExpanded ? 'Tap to slide back' : 'Tap to view bank details'}
                        </Text>
                        <Ionicons
                          name={isCardExpanded ? 'chevron-down' : 'chevron-up'}
                          size={12}
                          color="rgba(255, 255, 255, 0.9)"
                        />
                      </View>

                      {/* Expanded Bank Details Section (Revealed when card slides up) */}
                      <View style={styles.bankExpandedSection}>
                        {/* Instant Payment Rail & Institutional Status */}
                        <View style={styles.bankChipRow}>
                          <View style={styles.nipPillBadge}>
                            <View style={styles.nipDot} />
                            <Text style={styles.nipPillText}>NIP INSTANT TRANSFERS</Text>
                          </View>
                          <View style={styles.bankTierPill}>
                            <Text style={styles.bankTierPillText}>NUBAN ACTIVE</Text>
                          </View>
                        </View>

                        {/* Nigerian Account Details Grid */}
                        <View style={styles.bankDetailsGrid}>
                          <View style={[styles.bankDetailCol, { flex: 1.8 }]}>
                            <Text style={styles.bankDetailLabel}>BENEFICIARY</Text>
                            <Text style={styles.bankDetailValue} numberOfLines={1}>{accountHolderName}</Text>
                          </View>
                          <View style={[styles.bankDetailCol, { flex: 1.2, alignItems: 'flex-end' }]}>
                            <Text style={styles.bankDetailLabel}>BANK</Text>
                            <Text style={styles.bankDetailValue} numberOfLines={1}>{bankName}</Text>
                          </View>
                        </View>

                        {/* Verification Status Row */}
                        <View style={styles.bankVerificationRow}>
                          <View style={styles.verifiedBadge}>
                            <Ionicons name="shield-checkmark" size={12} color="#4ADE80" />
                            <Text style={styles.verifiedBadgeText}>CBN Licensed • NDIC Insured</Text>
                          </View>
                          <Pressable
                            style={styles.cardCopyBtn}
                            onPress={handleCopyAccountDetails}
                            accessibilityLabel="Copy Details">
                            <Ionicons name="copy-outline" size={11} color="rgba(255, 255, 255, 0.9)" style={{ marginRight: 3 }} />
                            <Text style={styles.cardCopyBtnText}>Copy</Text>
                          </Pressable>
                        </View>

                        {/* Unlink Bank Button when expanded */}
                        <Pressable
                          style={styles.cardUnlinkBtn}
                          onPress={handleRemoveBank}
                          accessibilityLabel="Unlink Bank">
                          <Ionicons name="trash-outline" size={12} color="rgba(255, 255, 255, 0.8)" style={{ marginRight: 5 }} />
                          <Text style={styles.cardUnlinkText}>Unlink Bank</Text>
                        </Pressable>
                      </View>

                      {/* Ambient slot shadow at bottom where card tucks into pocket */}
                      <LinearGradient
                        colors={['transparent', 'rgba(0, 0, 0, 0.45)', 'rgba(0, 0, 0, 0.85)']}
                        style={styles.cardSlotShadow}
                        pointerEvents="none"
                      />
                    </LinearGradient>
                  </Pressable>
                </Animated.View>
              ) : (
                /* Empty Bank Slot: Prompt to Link Bank Account */
                <View
                  style={[
                    styles.cardExposedContainer,
                    {
                      width: cardWidth,
                      height: 110,
                      marginBottom: -60,
                    },
                  ]}>
                  <Pressable
                    style={StyleSheet.absoluteFill}
                    onPress={() => setAddBankModalVisible(true)}
                    accessibilityRole="button"
                    accessibilityLabel="Link Bank Account">
                    <LinearGradient
                      colors={['rgba(255, 255, 255, 0.12)', 'rgba(255, 255, 255, 0.05)']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.emptyCardSlotContainer}>
                      <View style={styles.emptyCardSlotDashed}>
                        <View style={styles.emptyCardIconCircle}>
                          <Ionicons name="business-outline" size={20} color="#E2E8F0" />
                        </View>
                        <Text style={styles.emptyCardTitle}>No Bank Account Linked</Text>
                        <View style={styles.emptyCardAddBadge}>
                          <Ionicons name="add" size={14} color="#FFFFFF" style={{ marginRight: 2 }} />
                          <Text style={styles.emptyCardAddBadgeText}>Link Bank Account</Text>
                        </View>
                      </View>
                    </LinearGradient>
                  </Pressable>
                </View>
              )}

              {/* Layer 3: Front Leather Pocket Pouch (Curved scoop with realistic stitching & shades) */}
              <View style={[styles.pocketSleeveWrapper, { width: walletWidth, height: pouchHeight }]}>
                {/* SVG Leather Body & Stitches */}
                <Svg width={walletWidth} height={pouchHeight} style={StyleSheet.absoluteFill}>
                  <Defs>
                    {/* Volumetric Black Leather Gradient */}
                    <SvgLinearGradient id="pouchLeather" x1="0%" y1="0%" x2="88%" y2="100%">
                      <Stop offset="0%" stopColor="#252830" />
                      <Stop offset="26%" stopColor="#1B1D22" />
                      <Stop offset="62%" stopColor="#121316" />
                      <Stop offset="100%" stopColor="#0A0B0D" />
                    </SvgLinearGradient>

                    {/* Upper-Left Volumetric Leather Highlight Sheen */}
                    <SvgRadialGradient id="leatherSheen" cx="32%" cy="26%" r="52%">
                      <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.22" />
                      <Stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.06" />
                      <Stop offset="100%" stopColor="#1B1D22" stopOpacity="0" />
                    </SvgRadialGradient>

                    {/* Top Lip Bevel Highlight Gradient */}
                    <SvgLinearGradient id="topLipGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                      <Stop offset="0%" stopColor="rgba(255, 255, 255, 0.55)" />
                      <Stop offset="40%" stopColor="rgba(255, 255, 255, 0.75)" />
                      <Stop offset="75%" stopColor="rgba(255, 255, 255, 0.45)" />
                      <Stop offset="100%" stopColor="rgba(255, 255, 255, 0.22)" />
                    </SvgLinearGradient>
                  </Defs>

                  {/* 1. Curved Leather Pouch Base */}
                  <Path
                    d={`M 0,12 C ${walletWidth * 0.3},26 ${walletWidth * 0.7},26 ${walletWidth},12 L ${walletWidth},${pouchHeight - 26} A 26,26 0 0,1 ${walletWidth - 26},${pouchHeight} L 26,${pouchHeight} A 26,26 0 0,1 0,${pouchHeight - 26} Z`}
                    fill="url(#pouchLeather)"
                  />

                  {/* 2. Volumetric Highlight Sheen Layer */}
                  <Path
                    d={`M 0,12 C ${walletWidth * 0.3},26 ${walletWidth * 0.7},26 ${walletWidth},12 L ${walletWidth},${pouchHeight - 26} A 26,26 0 0,1 ${walletWidth - 26},${pouchHeight} L 26,${pouchHeight} A 26,26 0 0,1 0,${pouchHeight - 26} Z`}
                    fill="url(#leatherSheen)"
                  />

                  {/* 3. Top Rim Lip Bevel Specular Highlight */}
                  <Path
                    d={`M 0,12 C ${walletWidth * 0.3},26 ${walletWidth * 0.7},26 ${walletWidth},12`}
                    stroke="url(#topLipGrad)"
                    strokeWidth={1.6}
                    fill="none"
                  />

                  {/* 4. Top Scoop Stitches (Shadow underneath for 3D debossed effect) */}
                  <Path
                    d={`M 6,17.8 C ${walletWidth * 0.3},31.8 ${walletWidth * 0.7},31.8 ${walletWidth - 6},17.8`}
                    stroke="rgba(0, 0, 0, 0.65)"
                    strokeWidth={1.4}
                    strokeDasharray="4.8, 3.2"
                    fill="none"
                  />
                  {/* Top Scoop Stitches (Silver/Platinum Thread) */}
                  <Path
                    d={`M 6,17 C ${walletWidth * 0.3},31 ${walletWidth * 0.7},31 ${walletWidth - 6},17`}
                    stroke="rgba(255, 255, 255, 0.7)"
                    strokeWidth={1.4}
                    strokeDasharray="4.8, 3.2"
                    fill="none"
                  />

                  {/* 5. Outer Perimeter Stitches (Sides and Bottom Shadow) */}
                  <Path
                    d={`M 6,17.8 L 6,${pouchHeight - 24} A 20,20 0 0,0 26,${pouchHeight - 5.2} L ${walletWidth - 26},${pouchHeight - 5.2} A 20,20 0 0,0 ${walletWidth - 6},${pouchHeight - 24} L ${walletWidth - 6},17.8`}
                    stroke="rgba(0, 0, 0, 0.65)"
                    strokeWidth={1.4}
                    strokeDasharray="4.8, 3.2"
                    fill="none"
                  />
                  {/* Outer Perimeter Stitches (Sides and Bottom Silver/Platinum Thread) */}
                  <Path
                    d={`M 6,17 L 6,${pouchHeight - 24} A 20,20 0 0,0 26,${pouchHeight - 6} L ${walletWidth - 26},${pouchHeight - 6} A 20,20 0 0,0 ${walletWidth - 6},${pouchHeight - 24} L ${walletWidth - 6},17`}
                    stroke="rgba(255, 255, 255, 0.7)"
                    strokeWidth={1.4}
                    strokeDasharray="4.8, 3.2"
                    fill="none"
                  />
                </Svg>

                {/* Foreground Interactive Content */}
                <View style={styles.pouchContentContainer}>
                  {/* Total Balance Label */}
                  <Text style={styles.pocketBalanceLabel}>Total Balance</Text>

                  {/* Big Balance Row: Number + Currency */}
                  <View style={styles.pocketBalanceRow}>
                    <Text style={styles.pocketBalanceNumber}>{formattedBalance}</Text>
                    {showBalance && <Text style={styles.pocketCurrencyText}>{currencySymbol}</Text>}
                  </View>

                  {/* Pocket Actions Row: + Add Balance Pill and Circular Glass Buttons */}
                  <View style={styles.pocketActionsRow}>
                    {/* + Add Balance Pill Button */}
                    <Pressable
                      style={({ pressed }) => [
                        styles.addBalancePill,
                        pressed && styles.pocketActionPressed,
                      ]}
                      onPress={() => setAddBalanceModalVisible(true)}
                      accessibilityLabel="Add Balance">
                      <Ionicons name="add" size={17} color="#FFFFFF" style={{ marginRight: 5 }} />
                      <Text style={styles.addBalanceText}>Add Balance</Text>
                    </Pressable>

                    <View style={styles.pocketMiniButtonsRow}>
                      {/* Transfer / Swap Button */}
                      <Pressable
                        style={({ pressed }) => [
                          styles.pocketRoundIconBtn,
                          pressed && styles.pocketActionPressed,
                        ]}
                        onPress={() => {
                          if (quickContacts.length > 0) {
                            setTransferContact(quickContacts[0]);
                          } else {
                            Alert.alert('No Contacts', 'No registered contacts available to transfer to.');
                          }
                        }}
                        accessibilityLabel="Transfer or Swap">
                        <Ionicons name="swap-horizontal" size={18} color="#FFFFFF" />
                      </Pressable>

                      {/* Eye Toggle Button */}
                      <Pressable
                        style={({ pressed }) => [
                          styles.pocketRoundIconBtn,
                          pressed && styles.pocketActionPressed,
                        ]}
                        onPress={() => setShowBalance(!showBalance)}
                        accessibilityLabel={showBalance ? 'Hide Balance' : 'Show Balance'}>
                        <Ionicons
                          name={showBalance ? 'eye-outline' : 'eye-off-outline'}
                          size={18}
                          color="#FFFFFF"
                        />
                      </Pressable>
                    </View>
                  </View>
                </View>
              </View>

              {/* Layer 4: Soft Diffuse Contact Shadow beneath the entire wallet */}
              <View style={[styles.walletDropShadow, { width: walletWidth - 24 }]} />
            </View>
          );
        })()}

        {/* Quick Transfers Section */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Quick Transfers</Text>
          <Pressable onPress={() => setFriendPickerVisible(true)}>
            <Text style={[styles.seeMoreLink, { color: colors.textSecondary }]}>See more</Text>
          </Pressable>
        </View>

        {/* Quick Transfers Horizontal Avatars */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.quickTopUpScroll}>
          {/* + Add Button */}
          <Pressable
            style={styles.contactAvatarItem}
            onPress={() => setFriendPickerVisible(true)}
            accessibilityLabel="Choose a friend to transfer to">
            <View
              style={[
                styles.dashedAddCircle,
                {
                  borderColor: isDark ? '#475569' : '#000000',
                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.04)',
                },
              ]}>
              <Ionicons name="add" size={24} color={isDark ? '#F8FAFC' : '#000000'} />
            </View>
            <Text style={[styles.contactNameText, { color: colors.textSecondary }]}>Add</Text>
          </Pressable>

          {/* Real Quick Contacts */}
          {quickContacts.map((item) => (
            <Pressable
              key={item.id}
              style={styles.contactAvatarItem}
              onPress={() => setTransferContact(item)}
              accessibilityLabel={`Transfer to ${item.name}`}>
              <View style={[styles.avatarCircle, { backgroundColor: item.bgColor }]}>
                {item.avatarUrl ? (
                  <Image source={{ uri: item.avatarUrl }} style={styles.avatarImg} />
                ) : (
                  <Text style={[styles.avatarInitialText, { color: isDark ? '#FFFFFF' : '#334155' }]}>
                    {item.initial}
                  </Text>
                )}
              </View>
              <Text style={[styles.contactNameText, { color: colors.text }]} numberOfLines={1}>
                {item.name}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        {/* Latest Transactions Section */}
        <View style={[styles.sectionHeaderRow, { marginTop: 24 }]}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Latest Transactions</Text>
          <Pressable
            onPress={() =>
              showAlert(
                'Transaction History',
                transactions.length > 0
                  ? `Showing ${transactions.length} recent wallet transaction${transactions.length === 1 ? '' : 's'}.`
                  : 'You have no transactions yet.'
              )
            }>
            <Text style={[styles.seeMoreLink, { color: colors.textSecondary }]}>See more</Text>
          </Pressable>
        </View>

        {/* Horizontal Transactions Carousel */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.transactionsScroll}>
          {transactions.length === 0 ? (
            <View
              style={[
                styles.emptyTxCard,
                {
                  backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#F1F5F9',
                },
              ]}>
              <View
                style={[
                  styles.emptyTxIconCircle,
                  { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.06)' : '#F1F5F9' },
                ]}>
                <Ionicons name="receipt-outline" size={26} color={colors.textSecondary} />
              </View>
              <Text style={[styles.emptyTxTitle, { color: colors.text }]}>
                No Transactions Yet
              </Text>
              <Text style={[styles.emptyTxSubtitle, { color: colors.textSecondary }]}>
                Top up your wallet or transfer funds to friends to see activity here.
              </Text>
            </View>
          ) : (
            transactions.map((tx) => {
              const isPositive = Number(tx.amount) > 0;
              const dateStr = formatChatListTime(tx.created_at);
              const title =
                tx.type === 'topup'
                  ? 'Wallet Top Up'
                  : tx.type === 'transfer_in'
                    ? `From ${tx.recipient_name || 'Contact'}`
                    : `To ${tx.recipient_name || 'Contact'}`;
              const bgColor =
                tx.type === 'topup'
                  ? '#DCFCE7'
                  : isPositive
                    ? '#DBEAFE'
                    : '#FEE2E2';
              const iconName =
                tx.type === 'topup'
                  ? 'arrow-down-circle'
                  : isPositive
                    ? 'arrow-down'
                    : 'arrow-up';

              return (
                <View
                  key={tx.id}
                  style={[
                    styles.transactionCard,
                    {
                      backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
                      borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#F1F5F9',
                    },
                  ]}>
                  <View style={[styles.txCardAvatar, { backgroundColor: bgColor }]}>
                    <Ionicons
                      name={iconName as any}
                      size={20}
                      color={isPositive ? '#16A34A' : '#EF4444'}
                    />
                  </View>

                  <Text style={[styles.txCardName, { color: colors.text }]} numberOfLines={1}>
                    {title}
                  </Text>
                  <Text style={[styles.txCardDate, { color: colors.textSecondary }]}>
                    {dateStr}
                  </Text>

                  <Text
                    style={[
                      styles.txCardAmount,
                      { color: isPositive ? '#16A34A' : '#EF4444' },
                    ]}>
                    {isPositive
                      ? `+${currencySymbol}${Math.abs(Number(tx.amount)).toFixed(2)}`
                      : `-${currencySymbol}${Math.abs(Number(tx.amount)).toFixed(2)}`}
                  </Text>
                </View>
              );
            })
          )}
        </ScrollView>
      </ScrollView>

      {/* Floating Bottom Navigation Bar (Dock) matching home page */}
      <View
        style={[
          styles.bottomDockWrapper,
          { bottom: Math.max(insets.bottom + 12, 18) },
        ]}>
        <View
          style={[
            styles.bottomDock,
            {
              backgroundColor: colors.dockBg,
              borderColor: colors.dockBorder,
              borderWidth: isDark ? 1 : 0,
            },
          ]}>
          {/* Left Home/Chat Icon */}
          <Pressable
            style={styles.dockIconButton}
            onPress={() => router.push('/chats')}
            accessibilityLabel="Chats">
            <Ionicons
              name="chatbubble-ellipses-outline"
              size={23}
              color={colors.tabInactive}
            />
          </Pressable>

          {/* Center QR Code Scanner Button */}
          <Pressable
            style={({ pressed }) => [
              styles.dockScannerBtn,
              { backgroundColor: colors.pillBtnBg },
              pressed && styles.dockScannerBtnPressed,
            ]}
            onPress={() => {
              setQrMode('scan');
              setQrModalVisible(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Scan QR Code">
            <View style={styles.qrScannerIconWrapper}>
              <Ionicons name="scan-outline" size={24} color={colors.pillBtnText} />
              <View style={styles.qrInnerIcon}>
                <Ionicons name="qr-code" size={11} color={colors.pillBtnText} />
              </View>
            </View>
          </Pressable>

          {/* Wallet Icon (Active Tab) */}
          <Pressable
            style={styles.dockIconButton}
            accessibilityLabel="Wallet (Active)">
            <Ionicons
              name="wallet"
              size={22}
              color={colors.tabActive}
            />
          </Pressable>

          {/* Right Profile Icon */}
          <Pressable
            style={styles.dockIconButton}
            onPress={() => router.push('/profile')}
            accessibilityLabel="Profile">
            <Ionicons
              name="person-outline"
              size={22}
              color={colors.tabInactive}
            />
          </Pressable>
        </View>
      </View>

      {/* Add Balance / Paystack Deposit Modal */}
      <Modal
        visible={addBalanceModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setAddBalanceModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setAddBalanceModalVisible(false)}
          />
          <View
            style={[
              styles.modalCard,
              {
                width: Math.min(windowWidth - 36, 400),
                backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
              },
            ]}>
            {/* Modal Header */}
            <View style={styles.addCardHeaderRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modalTitle, { color: colors.text }]}>Add Funds</Text>
                <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]}>
                  Deposit directly to your Saylo wallet via Paystack
                </Text>
              </View>
              <Pressable
                onPress={() => setAddBalanceModalVisible(false)}
                style={styles.modalCloseBtn}
                accessibilityLabel="Close">
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </Pressable>
            </View>



            {IS_PAYSTACK_TEST_MODE && (
              <View style={styles.testModeBanner}>
                <Ionicons name="information-circle" size={14} color="#D97706" style={{ marginTop: 1 }} />
                <Text style={styles.testModeBannerText}>
                  Test Mode: You can use Paystack test card 4084 0840 8408 4081 (PIN: 1234, OTP: 123456)
                </Text>
              </View>
            )}

            {/* Amount Input Card */}
            <View
              style={[
                styles.topUpInputCard,
                {
                  backgroundColor: isDark ? '#0F172A' : '#F8FAFC',
                  borderColor: isDark ? '#334155' : '#E2E8F0',
                },
              ]}>
              <View style={styles.topUpCardHeader}>
                <Text style={[styles.topUpInputLabel, { color: colors.textSecondary }]}>
                  ENTER DEPOSIT AMOUNT
                </Text>
                <View style={styles.minDepositBadge}>
                  <Text style={styles.minDepositBadgeText}>Min ₦100</Text>
                </View>
              </View>
              <View style={styles.topUpInputRow}>
                <View style={styles.currencyBadge}>
                  <Text style={styles.currencyBadgeText}>{currencySymbol}</Text>
                </View>
                <TextInput
                  style={[styles.topUpTextInput, { color: colors.text }]}
                  placeholder="0"
                  placeholderTextColor={isDark ? '#64748B' : '#94A3B8'}
                  keyboardType="numeric"
                  value={topUpAmount}
                  onChangeText={(val) => setTopUpAmount(val.replace(/\D/g, ''))}
                  maxLength={7}
                />
                {topUpAmount.length > 0 && (
                  <Pressable
                    onPress={() => setTopUpAmount('')}
                    style={styles.clearAmountBtn}
                    accessibilityLabel="Clear amount">
                    <Ionicons name="close-circle" size={20} color={colors.textSecondary} />
                  </Pressable>
                )}
              </View>
            </View>

            {/* Quick Preset Amount Chips */}
            <View style={styles.presetSectionHeader}>
              <Text style={[styles.inputFieldLabel, { color: colors.textSecondary, marginBottom: 0, marginTop: 0 }]}>
                QUICK SELECT
              </Text>
              <Text style={[styles.presetHelperText, { color: colors.textSecondary }]}>
                Tap to pick amount
              </Text>
            </View>
            <View style={styles.topUpChipsGrid}>
              {[500, 1000, 2000, 5000, 10000, 20000].map((amt) => {
                const isSelected = topUpAmount === String(amt);
                return (
                  <Pressable
                    key={amt}
                    style={({ pressed }) => [
                      styles.topUpChip,
                      {
                        backgroundColor: isSelected
                          ? (isDark ? '#7C3AED' : '#8B5CF6')
                          : (isDark ? '#1E293B' : '#F8FAFC'),
                        borderColor: isSelected
                          ? '#7C3AED'
                          : (isDark ? '#334155' : '#E2E8F0'),
                      },
                      isSelected && styles.topUpChipActive,
                      pressed && { opacity: 0.8 },
                    ]}
                    onPress={() => setTopUpAmount(String(amt))}>
                    <Text
                      style={[
                        styles.topUpChipText,
                        { color: isSelected ? '#FFFFFF' : colors.text },
                      ]}>
                      ₦{amt.toLocaleString()}
                    </Text>
                    {isSelected && (
                      <View style={styles.chipCheckmarkBadge}>
                        <Ionicons name="checkmark" size={10} color="#FFFFFF" />
                      </View>
                    )}
                  </Pressable>
                );
              })}
            </View>

            {/* Paystack Pay Button */}
            <Pressable
              style={styles.paystackPayBtn}
              onPress={handleInitiatePaystack}
              disabled={isSubmittingTopUp || !topUpAmount || parseFloat(topUpAmount) < 100}>
              <LinearGradient
                colors={['#00C3F7', '#0284C7', '#0369A1']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={[
                  styles.paystackPayBtnGradient,
                  (!topUpAmount || parseFloat(topUpAmount) < 100) && { opacity: 0.5 },
                ]}>
                {isSubmittingTopUp ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <Text style={styles.paystackPayBtnText}>Opening Paystack...</Text>
                  </View>
                ) : (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Ionicons name="card-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.paystackPayBtnText}>
                      Pay {currencySymbol}{parseFloat(topUpAmount || '0').toLocaleString()} with Paystack
                    </Text>
                  </View>
                )}
              </LinearGradient>
            </Pressable>

            {/* Small footnote */}
            <Text style={[styles.paystackFootnote, { color: colors.textSecondary }]}>
              Supports Mastercards, Visa, Verve, NIP Bank Transfer & USSD
            </Text>
          </View>
        </View>
      </Modal>

      {/* Paystack In-App Checkout Modal */}
      <Modal
        visible={paystackModalVisible}
        animationType="slide"
        presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'overFullScreen'}
        onRequestClose={() => {
          Alert.alert(
            'Exit Payment?',
            'If you have already paid or transferred, tap "I Have Paid" to confirm and update your balance.',
            [
              { text: 'Keep Paying', style: 'cancel' },
              {
                text: 'Close',
                style: 'destructive',
                onPress: () => {
                  setPaystackModalVisible(false);
                  setPaystackCheckoutUrl(null);
                  setPaystackReference(null);
                },
              },
            ]
          );
        }}>
        <View style={[styles.paystackModalContainer, { backgroundColor: isDark ? '#0B0F19' : '#F8FAFC' }]}>
          {/* Header */}
          <View
            style={[
              styles.paystackModalHeader,
              {
                paddingTop: Platform.OS === 'ios' ? insets.top : Math.max(insets.top, 14),
                backgroundColor: isDark ? '#111827' : '#FFFFFF',
                borderBottomColor: isDark ? '#1F2937' : '#E5E7EB',
              },
            ]}>
            <View style={styles.paystackHeaderBrandRow}>
              <View style={styles.paystackLogoBadge}>
                <Ionicons name="card" size={17} color="#00C3F7" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.paystackHeaderTitle, { color: colors.text }]}>
                  Paystack Checkout
                </Text>
                <Text style={[styles.paystackHeaderSubtitle, { color: colors.textSecondary }]}>
                  {paystackReference ? `Ref: ${paystackReference.slice(-10)}` : 'Secure Payment'}
                </Text>
              </View>
            </View>

            <Pressable
              style={styles.paystackHeaderCloseBtn}
              onPress={() => {
                Alert.alert(
                  'Exit Payment?',
                  'If you completed payment, tap "I Have Paid" below first.',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Close',
                      style: 'destructive',
                      onPress: () => {
                        setPaystackModalVisible(false);
                        setPaystackCheckoutUrl(null);
                        setPaystackReference(null);
                      },
                    },
                  ]
                );
              }}>
              <Ionicons name="close" size={20} color={colors.text} />
            </Pressable>
          </View>

          {/* Checkout Body */}
          <View style={{ flex: 1, position: 'relative' }}>
            {paystackCheckoutUrl ? (
              <PaystackCheckoutView
                url={paystackCheckoutUrl}
                onNavigationStateChange={handlePaystackNavigationStateChange}
                onVerify={() => handleVerifyPaystackPayment()}
                isVerifying={isVerifyingPaystack}
              />
            ) : (
              <View style={styles.paystackLoadingWrap}>
                <ActivityIndicator size="large" color="#00C3F7" />
                <Text style={[styles.paystackLoadingText, { color: colors.textSecondary }]}>
                  Opening Paystack checkout...
                </Text>
              </View>
            )}
          </View>

          {/* Sticky Bottom Verification Bar */}
          <View
            style={[
              styles.paystackFooterBar,
              {
                paddingBottom: Math.max(insets.bottom, 14),
                backgroundColor: isDark ? '#111827' : '#FFFFFF',
                borderTopColor: isDark ? '#1F2937' : '#E5E7EB',
              },
            ]}>
            <Pressable
              style={[styles.paystackVerifyActionBtn, isVerifyingPaystack && { opacity: 0.75 }]}
              onPress={() => handleVerifyPaystackPayment()}
              disabled={isVerifyingPaystack}>
              <LinearGradient
                colors={['#00C3F7', '#0284C7', '#0369A1']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.paystackVerifyActionGradient}>
                {isVerifyingPaystack ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <ActivityIndicator size="small" color="#FFFFFF" />
                    <Text style={styles.paystackVerifyActionText}>Confirming Payment with Paystack...</Text>
                  </View>
                ) : (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Ionicons name="checkmark-circle-outline" size={20} color="#FFFFFF" />
                    <Text style={styles.paystackVerifyActionText}>I Have Paid • Verify & Credit Balance</Text>
                  </View>
                )}
              </LinearGradient>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Friend picker for Quick Transfers */}
      <Modal
        visible={friendPickerVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setFriendPickerVisible(false)}>
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setFriendPickerVisible(false)}
          />
          <View
            style={[
              styles.friendPickerCard,
              {
                width: Math.min(windowWidth - 32, 420),
                backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
              },
            ]}>
            <View style={styles.friendPickerHeader}>
              <View>
                <Text style={[styles.modalTitle, { color: colors.text }]}>Choose a friend</Text>
                <Text style={[styles.friendPickerSubtitle, { color: colors.textSecondary }]}>Select who you want to send money to</Text>
              </View>
              <Pressable onPress={() => setFriendPickerVisible(false)} accessibilityLabel="Close friend picker">
                <Ionicons name="close-circle" size={26} color={colors.textSecondary} />
              </Pressable>
            </View>

            <ScrollView style={styles.friendPickerList} contentContainerStyle={styles.friendPickerListContent}>
              {quickContacts.length === 0 ? (
                <View style={styles.emptyFriendsState}>
                  <Ionicons name="people-outline" size={42} color={colors.textSecondary} />
                  <Text style={[styles.emptyFriendsTitle, { color: colors.text }]}>No friends found</Text>
                  <Text style={[styles.emptyFriendsText, { color: colors.textSecondary }]}>Registered Saylo users will appear here once they are available.</Text>
                </View>
              ) : (
                quickContacts.map((item) => (
                  <Pressable
                    key={item.id}
                    style={({ pressed }) => [
                      styles.friendPickerRow,
                      { borderBottomColor: colors.cardBorder },
                      pressed && { opacity: 0.7 },
                    ]}
                    onPress={() => {
                      setFriendPickerVisible(false);
                      setTransferContact(item);
                      setTransferAmount('');
                    }}
                    accessibilityLabel={`Send money to ${item.name}`}>
                    <View style={[styles.avatarCircle, { backgroundColor: item.bgColor }]}>
                      {item.avatarUrl ? (
                        <Image source={{ uri: item.avatarUrl }} style={styles.avatarImg} />
                      ) : (
                        <Text style={[styles.avatarInitialText, { color: isDark ? '#FFFFFF' : '#334155' }]}>{item.initial}</Text>
                      )}
                    </View>
                    <View style={styles.friendPickerIdentity}>
                      <Text style={[styles.friendPickerName, { color: colors.text }]} numberOfLines={1}>{item.name}</Text>
                      {!!item.handle && <Text style={[styles.friendPickerHandle, { color: colors.textSecondary }]} numberOfLines={1}>{item.handle}</Text>}
                    </View>
                    <Ionicons name="chevron-forward" size={19} color={colors.textSecondary} />
                  </Pressable>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Transfer to Friend Modal */}
      <Modal
        visible={transferContact !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setTransferContact(null)}>
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setTransferContact(null)}
          />
          {transferContact && (
            <View
              style={[
                styles.modalCard,
                {
                  width: Math.min(windowWidth - 40, 380),
                  backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
                },
              ]}>
              <View style={[styles.avatarCircle, { backgroundColor: transferContact.bgColor, alignSelf: 'center', marginBottom: 12 }]}>
                {transferContact.avatarUrl ? (
                  <Image source={{ uri: transferContact.avatarUrl }} style={styles.avatarImg} />
                ) : (
                  <Text style={{ color: isDark ? '#FFFFFF' : '#334155', fontWeight: '700', fontSize: 18 }}>
                    {transferContact.initial}
                  </Text>
                )}
              </View>
              <Text style={[styles.modalTitle, { color: colors.text, textAlign: 'center' }]}>
                Send to {transferContact.name}
              </Text>

              <View style={styles.inputRow}>
                <Text style={[styles.inputPrefix, { color: colors.text }]}>{currencySymbol}</Text>
                <TextInput
                  style={[styles.amountInput, { color: colors.text }]}
                  placeholder="0.00"
                  placeholderTextColor={colors.textSecondary}
                  keyboardType="numeric"
                  value={transferAmount}
                  onChangeText={setTransferAmount}
                  autoFocus
                />
              </View>

              {/* Quick Presets for Transfer */}
              <View style={[styles.topUpChipsGrid, { marginBottom: 16 }]}>
                {[500, 1000, 2000, 5000, 10000, 20000].map((amt) => {
                  const isSelected = transferAmount === String(amt);
                  return (
                    <Pressable
                      key={amt}
                      style={({ pressed }) => [
                        styles.topUpChip,
                        {
                          backgroundColor: isSelected
                            ? (isDark ? '#7C3AED' : '#8B5CF6')
                            : (isDark ? '#1E293B' : '#F8FAFC'),
                          borderColor: isSelected
                            ? '#7C3AED'
                            : (isDark ? '#334155' : '#E2E8F0'),
                          paddingVertical: 10,
                        },
                        isSelected && styles.topUpChipActive,
                        pressed && { opacity: 0.8 },
                      ]}
                      onPress={() => setTransferAmount(String(amt))}>
                      <Text
                        style={[
                          styles.topUpChipText,
                          { color: isSelected ? '#FFFFFF' : colors.text },
                        ]}>
                        ₦{amt.toLocaleString()}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Pressable
                style={styles.modalPrimaryBtn}
                onPress={handleTransferToContact}
                disabled={isSubmittingTransfer}>
                {isSubmittingTransfer ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalPrimaryBtnText}>Transfer Now</Text>
                )}
              </Pressable>
            </View>
          )}
        </View>
      </Modal>

      {/* QR Code Scanner & Generator Modal */}
      <WalletQrModal
        visible={qrModalVisible}
        initialMode={qrMode}
        currentUser={{
          id: currentUserId || '',
          name: accountHolderName,
          handle: userTag,
          accountNumber,
          bankName,
        }}
        availableContacts={quickContacts}
        onClose={() => setQrModalVisible(false)}
        onScanSuccess={(recipient) => {
          setTransferContact(recipient);
          setTransferAmount('');
        }}
      />

      {/* Link Bank Account Modal */}
      <Modal
        visible={addBankModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setAddBankModalVisible(false)}>
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setAddBankModalVisible(false)}
          />
          <View
            style={[
              styles.modalCard,
              {
                width: Math.min(windowWidth - 36, 400),
                backgroundColor: isDark ? '#1E293B' : '#FFFFFF',
              },
            ]}>
            <View style={styles.addCardHeaderRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.modalTitle, { color: colors.text }]}>Link Bank Account</Text>
                <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]}>
                  Activate your Saylo MFB account or connect an external Nigerian bank
                </Text>
              </View>
              <Pressable
                onPress={() => setAddBankModalVisible(false)}
                style={styles.modalCloseBtn}>
                <Ionicons name="close" size={20} color={colors.textSecondary} />
              </Pressable>
            </View>

            {/* Quick 1-Tap Saylo MFB Account Activation */}
            <Pressable
              style={styles.instantCardBtn}
              onPress={handleActivateSayloAccount}
              disabled={isSubmittingBank}>
              <LinearGradient
                colors={['#7C3AED', '#5B21B6']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.instantCardGradient}>
                <View style={styles.instantCardLeft}>
                  <View style={styles.instantCardIconBadge}>
                    <Ionicons name="business" size={16} color="#FDE047" />
                  </View>
                  <View>
                    <Text style={styles.instantCardTitle}>Activate Saylo MFB Account</Text>
                    <Text style={styles.instantCardSubtitle}>Instant 10-digit NUBAN • Free NIP transfers</Text>
                  </View>
                </View>
                {isSubmittingBank ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="chevron-forward" size={18} color="#FFFFFF" />
                )}
              </LinearGradient>
            </Pressable>

            {/* Divider OR */}
            <View style={styles.dividerOrRow}>
              <View style={[styles.dividerLine, { backgroundColor: isDark ? '#334155' : '#E2E8F0' }]} />
              <Text style={[styles.dividerOrText, { color: colors.textSecondary }]}>OR LINK COMMERCIAL BANK</Text>
              <View style={[styles.dividerLine, { backgroundColor: isDark ? '#334155' : '#E2E8F0' }]} />
            </View>

            {/* Bank Selector */}
            <Text style={[styles.inputFieldLabel, { color: colors.textSecondary }]}>SELECT BANK</Text>
            <View style={styles.bankPickerGrid}>
              {['GTBank', 'Access Bank', 'Zenith Bank', 'Kuda', 'OPay', 'First Bank', 'UBA'].map((bName) => (
                <Pressable
                  key={bName}
                  style={[
                    styles.bankPill,
                    selectedBankName === bName && styles.bankPillActive,
                    {
                      backgroundColor:
                        selectedBankName === bName
                          ? (isDark ? '#6D28D9' : '#7C3AED')
                          : (isDark ? '#334155' : '#F1F5F9'),
                    },
                  ]}
                  onPress={() => setSelectedBankName(bName)}>
                  <Text
                    style={[
                      styles.bankPillText,
                      { color: selectedBankName === bName ? '#FFFFFF' : colors.text },
                    ]}>
                    {bName}
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* Account Number Input */}
            <Text style={[styles.inputFieldLabel, { color: colors.textSecondary }]}>NUBAN ACCOUNT NUMBER (10 DIGITS)</Text>
            <View style={[styles.cardInputWrapper, { borderColor: isDark ? '#334155' : '#E2E8F0' }]}>
              <Ionicons name="keypad-outline" size={18} color={colors.textSecondary} style={{ marginRight: 8 }} />
              <TextInput
                style={[styles.cardTextInput, { color: colors.text }]}
                placeholder="0123456789"
                placeholderTextColor={colors.textSecondary}
                keyboardType="numeric"
                value={inputAccountNumber}
                onChangeText={setInputAccountNumber}
                maxLength={10}
              />
            </View>

            {/* Account Name Input */}
            <Text style={[styles.inputFieldLabel, { color: colors.textSecondary }]}>ACCOUNT NAME (BENEFICIARY)</Text>
            <View style={[styles.cardInputWrapper, { borderColor: isDark ? '#334155' : '#E2E8F0' }]}>
              <Ionicons name="person-outline" size={18} color={colors.textSecondary} style={{ marginRight: 8 }} />
              <TextInput
                style={[styles.cardTextInput, { color: colors.text }]}
                placeholder="e.g. Abdulrahman Lawal"
                placeholderTextColor={colors.textSecondary}
                value={inputAccountName}
                onChangeText={setInputAccountName}
              />
            </View>

            {/* Submit Link Bank */}
            <Pressable
              style={[styles.modalPrimaryBtn, { marginTop: 16 }]}
              onPress={handleLinkCommercialBank}
              disabled={isSubmittingBank}>
              {isSubmittingBank ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.modalPrimaryBtnText}>Link Bank Account</Text>
              )}
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Transaction Status Modal (Processing & Success Confirmation) */}
      <TransactionStatusModal
        visible={statusModalVisible}
        status={statusModalState}
        title={statusModalTitle}
        subtitle={statusModalSubtitle}
        buttonText="Nice one!"
        onDone={() => setStatusModalVisible(false)}
        onClose={() => setStatusModalVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  scrollView: {
    flex: 1,
    width: '100%',
  },
  scrollContent: {
    paddingHorizontal: 20,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  // Top Header
  topHeader: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  headerTitleGroup: {
    alignItems: 'center',
  },
  pageTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
    marginBottom: 2,
  },
  pageSubtitle: {
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: -0.1,
  },
  // 3D Purple Leather Pocket Wallet Card
  pocketContainer: {
    alignItems: 'center',
    marginTop: 6,
    marginBottom: 24,
    position: 'relative',
    alignSelf: 'center',
  },
  // Layer 1: Back Wallet Frame
  backWalletFrame: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 1,
  },
  backCenterTab: {
    position: 'absolute',
    top: 0,
    height: 30,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    overflow: 'hidden',
  },
  backTabLipHighlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.2,
    backgroundColor: 'rgba(255, 255, 255, 0.38)',
  },
  backEar: {
    position: 'absolute',
    top: 14,
    bottom: 0,
    overflow: 'hidden',
  },
  backLeftEar: {
    left: 0,
    borderTopLeftRadius: 22,
  },
  backRightEar: {
    right: 0,
    borderTopRightRadius: 22,
  },
  earLeftStitch: {
    position: 'absolute',
    top: 6,
    left: 5,
    bottom: 0,
    width: 1.4,
    borderLeftWidth: 1.4,
    borderColor: 'rgba(255, 255, 255, 0.55)',
    borderStyle: 'dashed',
  },
  earRightStitch: {
    position: 'absolute',
    top: 6,
    right: 5,
    bottom: 0,
    width: 1.4,
    borderRightWidth: 1.4,
    borderColor: 'rgba(255, 255, 255, 0.55)',
    borderStyle: 'dashed',
  },
  backCavityBg: {
    position: 'absolute',
    top: 16,
    backgroundColor: '#0A0B0D',
  },
  // Layer 2: The Satin Card
  cardExposedContainer: {
    borderRadius: 22,
    overflow: 'hidden',
    marginTop: 14,
    zIndex: 2,
    ...Platform.select({
      web: {
        cursor: 'pointer',
        boxShadow: '0 10px 28px rgba(0, 0, 0, 0.45)',
      },
      default: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.35,
        shadowRadius: 12,
        elevation: 6,
      },
    }),
  },
  cardTopRimHighlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.2,
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingHorizontal: 22,
    paddingTop: 18,
  },
  cardHolderName: {
    fontSize: 16.5,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.2,
    marginBottom: 2,
    textShadowColor: 'rgba(0, 0, 0, 0.15)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  accountNumberText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.85)',
    letterSpacing: 1.2,
  },
  bankHeaderRight: {
    alignItems: 'flex-end',
  },
  bankLogoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  bankNameText: {
    fontSize: 14.5,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.8,
  },
  bankTierText: {
    fontSize: 9.5,
    color: 'rgba(255, 255, 255, 0.85)',
    fontWeight: '600',
    marginTop: 2,
    letterSpacing: 0.3,
  },
  cardPullTab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    gap: 4,
    marginTop: 6,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.12)',
  },
  cardPullText: {
    fontSize: 9.5,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.85)',
    letterSpacing: 0.2,
  },
  bankExpandedSection: {
    paddingHorizontal: 22,
    marginTop: 10,
  },
  bankChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  nipPillBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: 'rgba(74, 222, 128, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(74, 222, 128, 0.3)',
  },
  nipDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#4ADE80',
  },
  nipPillText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#86EFAC',
    letterSpacing: 0.5,
  },
  bankTierPill: {
    marginLeft: 'auto',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  bankTierPillText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  bankDetailsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  bankDetailCol: {
    flex: 1,
  },
  bankDetailLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.72)',
    letterSpacing: 0.5,
    marginBottom: 1,
  },
  bankDetailValue: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.6,
  },
  bankVerificationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 5,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.15)',
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  verifiedBadgeText: {
    fontSize: 9.5,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.9)',
  },
  cardCopyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  cardCopyBtnText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  cardSlotShadow: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 38,
  },
  // Layer 3: Front Pocket Sleeve
  pocketSleeveWrapper: {
    borderRadius: 26,
    position: 'relative',
    zIndex: 3,
  },
  pouchContentContainer: {
    ...StyleSheet.absoluteFill,
    paddingHorizontal: 24,
    paddingTop: 36,
    paddingBottom: 22,
  },
  pocketBalanceLabel: {
    fontSize: 13.5,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.88)',
    marginBottom: 4,
    textShadowColor: 'rgba(0, 0, 0, 0.12)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  pocketBalanceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginBottom: 18,
  },
  pocketBalanceNumber: {
    ...Typography.largeHeading,
    fontSize: 32,
    color: '#FFFFFF',
    letterSpacing: -0.5,
    textShadowColor: 'rgba(0, 0, 0, 0.18)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  pocketCurrencyText: {
    ...Typography.button,
    fontSize: 14.5,
    color: 'rgba(255, 255, 255, 0.95)',
    marginLeft: 6,
    letterSpacing: 0.3,
  },
  pocketActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 'auto',
  },
  addBalancePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    borderTopColor: 'rgba(255, 255, 255, 0.38)',
    ...Platform.select({
      web: {
        cursor: 'pointer',
        boxShadow: '0 4px 14px rgba(0, 0, 0, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.25)',
      },
      default: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
      },
    }),
  },
  addBalanceText: {
    ...Typography.button,
    fontSize: 13.5,
    color: '#FFFFFF',
    letterSpacing: -0.1,
  },
  pocketMiniButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pocketRoundIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    borderTopColor: 'rgba(255, 255, 255, 0.38)',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer',
        boxShadow: '0 4px 14px rgba(0, 0, 0, 0.08), inset 0 1px 0 rgba(255, 255, 255, 0.25)',
      },
      default: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 4,
      },
    }),
  },
  pocketActionPressed: {
    opacity: 0.8,
    transform: [{ scale: 0.95 }],
  },
  // Layer 4: Soft Diffuse Contact Shadow
  walletDropShadow: {
    height: 24,
    borderRadius: 14,
    backgroundColor: '#250E56',
    marginTop: -14,
    marginBottom: 20,
    alignSelf: 'center',
    ...Platform.select({
      web: {
        filter: 'blur(16px)',
        opacity: 0.55,
      },
      default: {
        shadowColor: '#250E56',
        shadowOffset: { width: 0, height: 14 },
        shadowOpacity: 0.5,
        shadowRadius: 20,
        elevation: 14,
      },
    }),
  },
  // Section Headers
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  sectionTitle: {
    ...Typography.largeHeading,
    fontSize: 17,
    letterSpacing: -0.2,
  },
  seeMoreLink: {
    ...Typography.button,
    fontSize: 12.5,
  },
  // Quick Top-Up Avatars
  quickTopUpScroll: {
    flexDirection: 'row',
    gap: 16,
    paddingRight: 10,
  },
  contactAvatarItem: {
    alignItems: 'center',
    width: 58,
    ...Platform.select({
      web: { cursor: 'pointer' },
    }),
  },
  dashedAddCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 1.8,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  avatarCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
    overflow: 'hidden',
  },
  avatarImg: {
    width: 44,
    height: 44,
    resizeMode: 'contain',
  },
  contactNameText: {
    ...Typography.chatName,
    fontSize: 12,
    textAlign: 'center',
  },
  // Transactions Carousel Cards
  transactionsScroll: {
    flexDirection: 'row',
    gap: 14,
    paddingRight: 10,
    paddingBottom: 6,
  },
  transactionCard: {
    width: 140,
    paddingVertical: 18,
    paddingHorizontal: 12,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    ...Platform.select({
      web: {
        boxShadow: '0 6px 18px rgba(0, 0, 0, 0.05)',
      },
      default: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
        elevation: 3,
      },
    }),
  },
  txCardAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    overflow: 'hidden',
  },
  txCardAvatarImg: {
    width: 38,
    height: 38,
    resizeMode: 'contain',
  },
  txCardName: {
    ...Typography.chatName,
    fontSize: 14,
    marginBottom: 2,
  },
  txCardDate: {
    ...Typography.timestamp,
    fontSize: 10.5,
    marginBottom: 12,
  },
  txCardAmount: {
    ...Typography.largeHeading,
    fontSize: 13,
  },
  // Floating Bottom Navigation Bar (Dock)
  bottomDockWrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 30,
    pointerEvents: 'box-none',
  },
  bottomDock: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '88%',
    maxWidth: 320,
    height: 60,
    paddingHorizontal: 16,
    borderRadius: 30,
    backgroundColor: '#FFFFFF',
    ...Platform.select({
      web: {
        boxShadow: '0 8px 30px rgba(0, 0, 0, 0.12)',
      },
      default: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.12,
        shadowRadius: 16,
        elevation: 8,
      },
    }),
  },
  dockIconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer',
      },
    }),
  },
  dockScannerBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: {
        cursor: 'pointer',
        boxShadow: '0 4px 14px rgba(0, 0, 0, 0.25)',
      },
      default: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.25,
        shadowRadius: 6,
        elevation: 4,
      },
    }),
  },
  dockScannerBtnPressed: {
    backgroundColor: '#1E293B',
    transform: [{ scale: 0.94 }],
  },
  qrScannerIconWrapper: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  qrInnerIcon: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // QR Modal Styles
  qrModalCard: {
    borderRadius: 24,
    padding: 22,
    alignItems: 'center',
  },
  qrModeSwitchRow: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0, 0, 0, 0.05)',
    borderRadius: 14,
    padding: 3,
    marginBottom: 18,
    width: '100%',
  },
  qrModeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 11,
  },
  qrModeTabText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  scannerBody: {
    alignItems: 'center',
    width: '100%',
  },
  qrModalTitle: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 4,
    textAlign: 'center',
  },
  qrModalSubtitle: {
    fontSize: 12,
    marginBottom: 18,
    textAlign: 'center',
  },
  viewfinderContainer: {
    width: 210,
    height: 210,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.04)',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginBottom: 20,
  },
  scannerCorner: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderColor: '#7C3AED',
  },
  cornerTL: {
    top: 10,
    left: 10,
    borderTopWidth: 3.5,
    borderLeftWidth: 3.5,
    borderTopLeftRadius: 8,
  },
  cornerTR: {
    top: 10,
    right: 10,
    borderTopWidth: 3.5,
    borderRightWidth: 3.5,
    borderTopRightRadius: 8,
  },
  cornerBL: {
    bottom: 10,
    left: 10,
    borderBottomWidth: 3.5,
    borderLeftWidth: 3.5,
    borderBottomLeftRadius: 8,
  },
  cornerBR: {
    bottom: 10,
    right: 10,
    borderBottomWidth: 3.5,
    borderRightWidth: 3.5,
    borderBottomRightRadius: 8,
  },
  laserScanLine: {
    position: 'absolute',
    left: 20,
    right: 20,
    height: 2,
    backgroundColor: '#A855F7',
    ...Platform.select({
      web: {
        boxShadow: '0 0 10px #A855F7',
      },
    }),
  },
  qrScanActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: 46,
    borderRadius: 23,
    marginBottom: 12,
  },
  qrScanActionBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
  myQrBox: {
    padding: 14,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  qrAccountCaption: {
    fontSize: 11.5,
    fontWeight: '600',
    marginBottom: 16,
    textAlign: 'center',
  },
  qrDoneButton: {
    width: '100%',
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrDoneText: {
    fontSize: 14,
    fontWeight: '700',
  },
  // Modal
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 24,
    padding: 22,
  },
  friendPickerCard: {
    maxHeight: '78%',
    borderRadius: 26,
    padding: 20,
  },
  friendPickerHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
  },
  friendPickerSubtitle: {
    fontSize: 12.5,
    marginTop: 2,
  },
  friendPickerList: {
    maxHeight: 420,
  },
  friendPickerListContent: {
    paddingBottom: 4,
  },
  friendPickerRow: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  friendPickerIdentity: {
    flex: 1,
  },
  friendPickerName: {
    fontSize: 15,
    fontWeight: '700',
  },
  friendPickerHandle: {
    fontSize: 12,
    marginTop: 3,
  },
  emptyFriendsState: {
    alignItems: 'center',
    paddingVertical: 36,
    paddingHorizontal: 20,
  },
  emptyFriendsTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 12,
  },
  emptyFriendsText: {
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 6,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 4,
  },
  modalSubtitle: {
    fontSize: 12.5,
    marginBottom: 16,
  },
  paystackTrustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    marginBottom: 16,
  },
  paystackBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  paystackBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#059669',
  },
  paystackChannelsText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  testModeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    marginBottom: 12,
  },
  testModeBannerText: {
    flex: 1,
    fontSize: 10,
    color: '#D97706',
    fontWeight: '600',
    lineHeight: 13,
  },
  topUpInputCard: {
    borderRadius: 18,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 14,
  },
  topUpCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  topUpInputLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  minDepositBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
    backgroundColor: 'rgba(124, 58, 237, 0.1)',
  },
  minDepositBadgeText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#7C3AED',
  },
  topUpInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  currencyBadge: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  currencyBadgeText: {
    fontSize: 20,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  topUpTextInput: {
    flex: 1,
    fontSize: 28,
    fontWeight: '800',
    padding: 0,
  },
  clearAmountBtn: {
    padding: 4,
  },
  presetSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    marginTop: 4,
  },
  presetHelperText: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  topUpChipsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
    marginBottom: 16,
  },
  topUpChip: {
    width: '31%',
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    borderWidth: 1.5,
  },
  chipCheckmarkBadge: {
    position: 'absolute',
    top: 3,
    right: 4,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topUpChipActive: {
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 2,
  },
  topUpChipText: {
    fontSize: 13,
    fontWeight: '700',
  },
  // Paystack In-App Modal Styles
  paystackModalContainer: {
    flex: 1,
  },
  paystackModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  paystackHeaderBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  paystackLogoBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: 'rgba(0, 195, 247, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  paystackHeaderTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  paystackHeaderSubtitle: {
    fontSize: 11,
    marginTop: 1,
  },
  paystackHeaderCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.05)',
  },
  paystackLoadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  paystackLoadingText: {
    fontSize: 13,
    fontWeight: '600',
  },
  paystackFooterBar: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  paystackVerifyActionBtn: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  paystackVerifyActionGradient: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  paystackVerifyActionText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '700',
  },
  paystackPayBtn: {
    borderRadius: 16,
    overflow: 'hidden',
    marginTop: 14,
  },
  paystackPayBtnGradient: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  paystackPayBtnText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
  },
  paystackFootnote: {
    fontSize: 10,
    textAlign: 'center',
    marginTop: 10,
    fontWeight: '500',
  },
  modalPrimaryBtn: {
    backgroundColor: '#6D28D9',
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalPrimaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 18,
    gap: 8,
  },
  inputPrefix: {
    fontSize: 20,
    fontWeight: '800',
  },
  amountInput: {
    fontSize: 32,
    fontWeight: '800',
    minWidth: 100,
    textAlign: 'center',
  },
  avatarInitialText: {
    fontSize: 16,
    fontWeight: '700',
  },
  emptyTxCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    width: 280,
    marginHorizontal: 4,
  },
  emptyTxIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  emptyTxTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    marginBottom: 4,
    textAlign: 'center',
  },
  emptyTxSubtitle: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 16,
    maxWidth: 220,
  },

  // Empty Card Slot Styles
  emptyCardSlotContainer: {
    ...StyleSheet.absoluteFill,
    borderRadius: 20,
    overflow: 'hidden',
    padding: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(216, 180, 254, 0.45)',
  },
  emptyCardSlotDashed: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  emptyCardIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCardTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#F3E8FF',
    letterSpacing: 0.3,
  },
  emptyCardAddBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#7C3AED',
    paddingHorizontal: 12,
    paddingVertical: 4.5,
    borderRadius: 12,
    marginTop: 2,
  },
  emptyCardAddBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  cardUnlinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-end',
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 3.5,
    borderRadius: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
  },
  cardUnlinkText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.85)',
  },

  // Add Card Modal Styles
  addCardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.05)',
  },
  instantCardBtn: {
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 14,
  },
  instantCardGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
  },
  instantCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  instantCardIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  instantCardTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  instantCardSubtitle: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.85)',
    marginTop: 1,
  },
  dividerOrRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 12,
    gap: 10,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerOrText: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  inputFieldLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 6,
    marginTop: 8,
  },
  bankPickerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 6,
  },
  bankPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bankPillActive: {
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 2,
  },
  bankPillText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  cardInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
  },
  cardTextInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
});
