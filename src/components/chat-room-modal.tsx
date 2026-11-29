import React, { useState, useRef } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  Image,
  ScrollView,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '@/context/theme-context';

export interface ChatContact {
  id: string;
  name: string;
  avatar: any;
  bgColor: string;
  lastMessage: string;
  time: string;
}

interface ChatMessage {
  id: string;
  sender: 'me' | 'them';
  text: string;
  time: string;
}

interface ChatRoomModalProps {
  visible: boolean;
  contact: ChatContact | null;
  onClose: () => void;
}

function getInitialMessages(contact: ChatContact): ChatMessage[] {
  return [
    {
      id: '1',
      sender: 'them',
      text: `Hey Saad! ${contact.lastMessage}`,
      time: '19:42',
    },
    {
      id: '2',
      sender: 'me',
      text: 'Great! Let me check the component variant in the design library right away.',
      time: '19:44',
    },
    {
      id: '3',
      sender: 'them',
      text: 'Awesome, let me know if you need any adjustments to the auto-layout!',
      time: '19:45',
    },
  ];
}

export function ChatRoomModal({ visible, contact, onClose }: ChatRoomModalProps) {
  const insets = useSafeAreaInsets();
  const { isDark, colors } = useAppTheme();
  const [inputText, setInputText] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    contact ? getInitialMessages(contact) : []
  );
  const scrollViewRef = useRef<React.ElementRef<typeof ScrollView>>(null);

  const handleSend = () => {
    if (!inputText.trim()) return;
    const newMsg: ChatMessage = {
      id: Date.now().toString(),
      sender: 'me',
      text: inputText.trim(),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };
    setMessages((prev) => [...prev, newMsg]);
    setInputText('');
    setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }, 100);
  };

  if (!visible || !contact) return null;

  return (
    <Modal
      animationType="slide"
      transparent={false}
      visible={visible}
      onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={[styles.keyboardContainer, { backgroundColor: colors.background }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.container, { backgroundColor: colors.background }]}>
          {/* Header Bar */}
          <View
            style={[
              styles.header,
              {
                backgroundColor: colors.card,
                borderBottomColor: colors.cardBorder,
                paddingTop: Math.max(insets.top + 8, 20),
                paddingLeft: Math.max(insets.left + 16, 20),
                paddingRight: Math.max(insets.right + 16, 20),
              },
            ]}>
            <Pressable
              style={[styles.backButton, { backgroundColor: colors.circleBtnBg }]}
              onPress={onClose}
              accessibilityLabel="Back to chats">
              <Ionicons name="arrow-back" size={22} color={colors.text} />
            </Pressable>

            <View style={styles.contactInfo}>
              <View style={[styles.avatarBadge, { backgroundColor: contact.bgColor }]}>
                <Image source={contact.avatar} style={styles.avatarImg} />
                <View style={styles.onlineDot} />
              </View>
              <View style={styles.nameContainer}>
                <Text style={[styles.contactName, { color: colors.text }]}>
                  {contact.name}
                </Text>
                <Text style={styles.onlineStatus}>Active now</Text>
              </View>
            </View>

            <View style={styles.headerRightActions}>
              <Pressable
                style={[styles.iconButton, { backgroundColor: colors.circleBtnBg }]}
                onPress={() => alert(`Calling ${contact.name}...`)}>
                <Ionicons name="call-outline" size={20} color={colors.text} />
              </Pressable>
              <Pressable
                style={[styles.iconButton, { backgroundColor: colors.circleBtnBg }]}
                onPress={() => alert(`Video call with ${contact.name}...`)}>
                <Ionicons name="videocam-outline" size={21} color={colors.text} />
              </Pressable>
            </View>
          </View>

          {/* Conversation Messages */}
          <ScrollView
            ref={scrollViewRef}
            style={styles.messageList}
            contentContainerStyle={styles.messageContent}
            onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: false })}>
            <View style={styles.dateBadgeWrapper}>
              <View
                style={[
                  styles.dateBadge,
                  {
                    backgroundColor: isDark
                      ? 'rgba(255, 255, 255, 0.08)'
                      : 'rgba(0, 0, 0, 0.04)',
                  },
                ]}>
                <Text style={[styles.dateBadgeText, { color: colors.textSecondary }]}>
                  Today
                </Text>
              </View>
            </View>

            {messages.map((item) => {
              const isMe = item.sender === 'me';
              return (
                <View
                  key={item.id}
                  style={[
                    styles.messageRow,
                    isMe ? styles.messageRowMe : styles.messageRowThem,
                  ]}>
                  {!isMe && (
                    <View style={[styles.miniAvatar, { backgroundColor: contact.bgColor }]}>
                      <Image source={contact.avatar} style={styles.miniAvatarImg} />
                    </View>
                  )}
                  <View
                    style={[
                      styles.bubble,
                      isMe
                        ? [styles.bubbleMe, { backgroundColor: colors.chatBubbleMe }]
                        : [
                            styles.bubbleThem,
                            {
                              backgroundColor: colors.chatBubbleThem,
                              borderColor: colors.chatBubbleThemBorder,
                            },
                          ],
                    ]}>
                    <Text
                      style={[
                        styles.bubbleText,
                        isMe
                          ? [styles.bubbleTextMe, { color: colors.chatBubbleMeText }]
                          : { color: colors.chatBubbleThemText },
                      ]}>
                      {item.text}
                    </Text>
                    <View style={styles.timeRow}>
                      <Text
                        style={[
                          styles.timeText,
                          isMe
                            ? [styles.timeTextMe, { color: 'rgba(255, 255, 255, 0.7)' }]
                            : { color: colors.textSecondary },
                        ]}>
                        {item.time}
                      </Text>
                      {isMe && (
                        <Ionicons
                          name="checkmark-done"
                          size={13}
                          color="rgba(255, 255, 255, 0.75)"
                          style={{ marginLeft: 3 }}
                        />
                      )}
                    </View>
                  </View>
                </View>
              );
            })}
          </ScrollView>

          {/* Bottom Chat Input Bar */}
          <View
            style={[
              styles.inputBar,
              {
                backgroundColor: colors.card,
                borderTopColor: colors.cardBorder,
                paddingBottom: Math.max(insets.bottom + 10, 16),
              },
            ]}>
            <Pressable
              style={styles.attachButton}
              onPress={() => alert('Add attachment or photo')}>
              <Ionicons name="add-circle-outline" size={26} color={colors.textSecondary} />
            </Pressable>

            <TextInput
              style={[
                styles.textInput,
                {
                  backgroundColor: colors.inputBg,
                  color: colors.text,
                },
              ]}
              placeholder="Type a message..."
              placeholderTextColor={colors.textSecondary}
              value={inputText}
              onChangeText={setInputText}
              onSubmitEditing={handleSend}
              returnKeyType="send"
            />

            <Pressable
              style={[
                styles.sendButton,
                inputText.trim()
                  ? [styles.sendButtonActive, { backgroundColor: colors.pillBtnBg }]
                  : [styles.sendButtonDisabled, { backgroundColor: colors.inputBg }],
              ]}
              onPress={handleSend}
              disabled={!inputText.trim()}>
              <Ionicons
                name="send"
                size={17}
                color={inputText.trim() ? colors.pillBtnText : colors.textSecondary}
              />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  keyboardContainer: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
    zIndex: 10,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F9',
  },
  contactInfo: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 12,
  },
  avatarBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  avatarImg: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  onlineDot: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#10B981',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  nameContainer: {
    marginLeft: 10,
  },
  contactName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  onlineStatus: {
    fontSize: 11.5,
    color: '#10B981',
    fontWeight: '500',
  },
  headerRightActions: {
    flexDirection: 'row',
    gap: 6,
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  messageList: {
    flex: 1,
  },
  messageContent: {
    paddingHorizontal: 16,
    paddingVertical: 16,
    gap: 12,
  },
  dateBadgeWrapper: {
    alignItems: 'center',
    marginVertical: 8,
  },
  dateBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.04)',
    borderRadius: 12,
  },
  dateBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  messageRowThem: {
    justifyContent: 'flex-start',
  },
  messageRowMe: {
    justifyContent: 'flex-end',
  },
  miniAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  miniAvatarImg: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  bubble: {
    maxWidth: '75%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
  },
  bubbleThem: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  bubbleMe: {
    backgroundColor: '#0F172A',
    borderTopRightRadius: 4,
  },
  bubbleText: {
    fontSize: 14,
    lineHeight: 20,
    color: '#1E293B',
  },
  bubbleTextMe: {
    color: '#FFFFFF',
  },
  timeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 4,
  },
  timeText: {
    fontSize: 10,
    color: '#94A3B8',
  },
  timeTextMe: {
    color: 'rgba(255, 255, 255, 0.65)',
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E2E8F0',
    gap: 8,
  },
  attachButton: {
    padding: 4,
  },
  textInput: {
    flex: 1,
    height: 42,
    backgroundColor: '#F1F5F9',
    borderRadius: 21,
    paddingHorizontal: 16,
    fontSize: 14,
    color: '#0F172A',
  },
  sendButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonActive: {
    backgroundColor: '#0F172A',
  },
  sendButtonDisabled: {
    backgroundColor: '#F1F5F9',
  },
});
