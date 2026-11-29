import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  TextInput,
  Platform,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '@/context/theme-context';

const RECENT_EMOJIS_KEY = '@saylo_recent_emojis_v1';

interface EmojiItem {
  char: string;
  keywords: string;
}

interface EmojiCategory {
  id: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  emojis: EmojiItem[];
}

const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: 'smileys',
    label: 'Smileys',
    icon: 'happy-outline',
    emojis: [
      { char: '😀', keywords: 'grinning happy smile' },
      { char: '😃', keywords: 'smile happy joy' },
      { char: '😄', keywords: 'laugh happy smile' },
      { char: '😁', keywords: 'grin teeth happy' },
      { char: '😆', keywords: 'laughing haha lol' },
      { char: '😅', keywords: 'sweat laugh relief' },
      { char: '🤣', keywords: 'rofl lol laugh' },
      { char: '😂', keywords: 'tears joy laugh lol' },
      { char: '🙂', keywords: 'slight smile ok' },
      { char: '😉', keywords: 'wink flirt' },
      { char: '😊', keywords: 'blush smile happy' },
      { char: '😇', keywords: 'angel halo innocent' },
      { char: '🥰', keywords: 'love hearts adore' },
      { char: '😍', keywords: 'heart eyes love crush' },
      { char: '🤩', keywords: 'star struck wow amazed' },
      { char: '😘', keywords: 'kiss love blow' },
      { char: '😋', keywords: 'yum delicious tongue' },
      { char: '😜', keywords: 'crazy wink tongue silly' },
      { char: '🤪', keywords: 'zany goofy crazy' },
      { char: '🤨', keywords: 'raised eyebrow skeptical' },
      { char: '🧐', keywords: 'monocle inspect curious' },
      { char: '🤓', keywords: 'nerd glasses geek' },
      { char: '😎', keywords: 'cool sunglasses' },
      { char: '🥳', keywords: 'party celebrate birthday' },
      { char: '😏', keywords: 'smirk smug' },
      { char: '😒', keywords: 'unamused meh' },
      { char: '😞', keywords: 'disappointed sad' },
      { char: '😔', keywords: 'pensive sad sorry' },
      { char: '😟', keywords: 'worried anxious' },
      { char: '😕', keywords: 'confused unsure' },
      { char: '🙁', keywords: 'frown sad' },
      { char: '😣', keywords: 'persevere struggle' },
      { char: '😖', keywords: 'confounded frustrated' },
      { char: '😫', keywords: 'tired exhausted' },
      { char: '😩', keywords: 'weary tired' },
      { char: '🥺', keywords: 'pleading puppy eyes please' },
      { char: '😢', keywords: 'cry sad tear' },
      { char: '😭', keywords: 'sob crying loud sad' },
      { char: '😤', keywords: 'triumph huff mad' },
      { char: '😠', keywords: 'angry mad' },
      { char: '😡', keywords: 'rage furious angry' },
      { char: '🤯', keywords: 'mind blown shocked' },
      { char: '😳', keywords: 'flushed embarrassed shy' },
      { char: '🥵', keywords: 'hot heat' },
      { char: '🥶', keywords: 'cold freezing' },
      { char: '😱', keywords: 'scream scared shocked' },
      { char: '😨', keywords: 'fearful scared' },
      { char: '🤗', keywords: 'hug warm' },
      { char: '🤔', keywords: 'thinking hmm wonder' },
      { char: '🤭', keywords: 'giggle oops' },
      { char: '🤫', keywords: 'shush quiet secret' },
      { char: '🤐', keywords: 'zipper mouth secret' },
      { char: '😶', keywords: 'no mouth speechless' },
      { char: '😐', keywords: 'neutral poker' },
      { char: '🙄', keywords: 'eye roll whatever' },
      { char: '😴', keywords: 'sleep zzz tired' },
      { char: '🤤', keywords: 'drool hungry' },
      { char: '🤢', keywords: 'sick nauseous' },
      { char: '🤧', keywords: 'sneeze cold' },
      { char: '🤒', keywords: 'fever sick' },
      { char: '🤕', keywords: 'bandage hurt' },
      { char: '🤑', keywords: 'money rich cash' },
      { char: '🤠', keywords: 'cowboy hat' },
      { char: '😈', keywords: 'devil mischievous' },
      { char: '👻', keywords: 'ghost boo' },
      { char: '💀', keywords: 'skull dead lol' },
      { char: '🤖', keywords: 'robot bot' },
      { char: '👽', keywords: 'alien ufo' },
    ],
  },
  {
    id: 'gestures',
    label: 'Gestures',
    icon: 'hand-left-outline',
    emojis: [
      { char: '👍', keywords: 'thumbs up yes ok good like' },
      { char: '👎', keywords: 'thumbs down no bad dislike' },
      { char: '👌', keywords: 'ok hand perfect' },
      { char: '✌️', keywords: 'peace victory two' },
      { char: '🤞', keywords: 'crossed fingers luck hope' },
      { char: '🤟', keywords: 'love you hand' },
      { char: '🤘', keywords: 'rock on metal' },
      { char: '🤙', keywords: 'call me shaka' },
      { char: '👋', keywords: 'wave hello hi bye' },
      { char: '🤚', keywords: 'raised back hand stop' },
      { char: '✋', keywords: 'hand stop high five' },
      { char: '👏', keywords: 'clap applause bravo' },
      { char: '🙌', keywords: 'raising hands hooray praise' },
      { char: '🙏', keywords: 'pray please thank you' },
      { char: '🤝', keywords: 'handshake deal agree' },
      { char: '💪', keywords: 'muscle strong gym flex' },
      { char: '🫶', keywords: 'heart hands love' },
      { char: '✍️', keywords: 'writing pen' },
      { char: '👀', keywords: 'eyes look watch' },
      { char: '🧠', keywords: 'brain smart think' },
      { char: '🫂', keywords: 'hug people care' },
      { char: '💃', keywords: 'dance woman party' },
      { char: '🕺', keywords: 'dance man party' },
      { char: '🤷', keywords: 'shrug dunno whatever' },
      { char: '🤦', keywords: 'facepalm omg' },
      { char: '🫡', keywords: 'salute respect' },
    ],
  },
  {
    id: 'hearts',
    label: 'Hearts',
    icon: 'heart-outline',
    emojis: [
      { char: '❤️', keywords: 'red heart love' },
      { char: '🧡', keywords: 'orange heart' },
      { char: '💛', keywords: 'yellow heart' },
      { char: '💚', keywords: 'green heart' },
      { char: '💙', keywords: 'blue heart' },
      { char: '💜', keywords: 'purple heart' },
      { char: '🖤', keywords: 'black heart' },
      { char: '🤍', keywords: 'white heart' },
      { char: '🤎', keywords: 'brown heart' },
      { char: '💔', keywords: 'broken heart sad' },
      { char: '❤️‍🔥', keywords: 'heart fire passion' },
      { char: '💕', keywords: 'two hearts love' },
      { char: '💖', keywords: 'sparkling heart' },
      { char: '💗', keywords: 'growing heart' },
      { char: '💘', keywords: 'cupid arrow heart' },
      { char: '💝', keywords: 'gift ribbon heart' },
      { char: '💯', keywords: '100 hundred perfect' },
      { char: '🔥', keywords: 'fire hot lit flame' },
      { char: '✨', keywords: 'sparkles magic shine' },
      { char: '⭐', keywords: 'star favorite' },
      { char: '🌟', keywords: 'glowing star' },
      { char: '⚡', keywords: 'lightning bolt fast' },
      { char: '💥', keywords: 'boom explosion' },
      { char: '💫', keywords: 'dizzy star' },
      { char: '✅', keywords: 'check done yes' },
      { char: '❌', keywords: 'cross no cancel' },
      { char: '❓', keywords: 'question what' },
      { char: '❗', keywords: 'exclamation important' },
    ],
  },
  {
    id: 'food',
    label: 'Food',
    icon: 'fast-food-outline',
    emojis: [
      { char: '🍕', keywords: 'pizza food' },
      { char: '🍔', keywords: 'burger food' },
      { char: '🍟', keywords: 'fries food' },
      { char: '🌭', keywords: 'hotdog' },
      { char: '🌮', keywords: 'taco' },
      { char: '🍗', keywords: 'chicken leg' },
      { char: '🍚', keywords: 'rice bowl' },
      { char: '🍜', keywords: 'noodles ramen' },
      { char: '🍣', keywords: 'sushi' },
      { char: '🥗', keywords: 'salad healthy' },
      { char: '🍩', keywords: 'donut sweet' },
      { char: '🍪', keywords: 'cookie' },
      { char: '🎂', keywords: 'birthday cake' },
      { char: '🍰', keywords: 'cake slice' },
      { char: '🍫', keywords: 'chocolate' },
      { char: '🍦', keywords: 'ice cream' },
      { char: '🍓', keywords: 'strawberry fruit' },
      { char: '🍉', keywords: 'watermelon fruit' },
      { char: '🍌', keywords: 'banana fruit' },
      { char: '🍎', keywords: 'apple fruit' },
      { char: '☕', keywords: 'coffee tea morning' },
      { char: '🍵', keywords: 'tea green' },
      { char: '🧃', keywords: 'juice box' },
      { char: '🥤', keywords: 'soda cup drink' },
      { char: '🍺', keywords: 'beer drink' },
      { char: '🥂', keywords: 'champagne cheers toast' },
      { char: '🍷', keywords: 'wine drink' },
    ],
  },
  {
    id: 'activities',
    label: 'Activities',
    icon: 'football-outline',
    emojis: [
      { char: '⚽', keywords: 'soccer football sport' },
      { char: '🏀', keywords: 'basketball sport' },
      { char: '🏈', keywords: 'football sport' },
      { char: '🎾', keywords: 'tennis sport' },
      { char: '🎮', keywords: 'video game controller play' },
      { char: '🎧', keywords: 'headphones music listen' },
      { char: '🎵', keywords: 'music note song' },
      { char: '🎶', keywords: 'music notes' },
      { char: '🎤', keywords: 'microphone sing karaoke' },
      { char: '🎬', keywords: 'movie film clapper' },
      { char: '🎨', keywords: 'art paint' },
      { char: '🎯', keywords: 'target bullseye goal' },
      { char: '🏆', keywords: 'trophy win champion' },
      { char: '🥇', keywords: 'gold medal first' },
      { char: '🎉', keywords: 'party popper congrats celebrate' },
      { char: '🎊', keywords: 'confetti ball party' },
      { char: '🎈', keywords: 'balloon birthday' },
      { char: '🎁', keywords: 'gift present' },
      { char: '✈️', keywords: 'airplane travel flight' },
      { char: '🚗', keywords: 'car drive' },
      { char: '🚀', keywords: 'rocket launch space' },
      { char: '🏠', keywords: 'house home' },
      { char: '🌍', keywords: 'earth globe world' },
      { char: '☀️', keywords: 'sun sunny weather' },
      { char: '🌙', keywords: 'moon night' },
      { char: '🌈', keywords: 'rainbow' },
    ],
  },
  {
    id: 'objects',
    label: 'Objects',
    icon: 'bulb-outline',
    emojis: [
      { char: '📱', keywords: 'phone mobile smartphone' },
      { char: '💻', keywords: 'laptop computer work' },
      { char: '📷', keywords: 'camera photo' },
      { char: '📹', keywords: 'video camera' },
      { char: '📞', keywords: 'telephone call' },
      { char: '💡', keywords: 'lightbulb idea' },
      { char: '💰', keywords: 'money bag cash' },
      { char: '💳', keywords: 'credit card pay' },
      { char: '💸', keywords: 'money wings spend' },
      { char: '📅', keywords: 'calendar date' },
      { char: '⏰', keywords: 'alarm clock time' },
      { char: '🔒', keywords: 'lock secure private' },
      { char: '🔑', keywords: 'key unlock' },
      { char: '📌', keywords: 'pin location' },
      { char: '📍', keywords: 'round pushpin map' },
      { char: '✉️', keywords: 'envelope mail' },
      { char: '📦', keywords: 'package box delivery' },
      { char: '📝', keywords: 'memo note write' },
      { char: '📚', keywords: 'books study read' },
      { char: '🔔', keywords: 'bell notification' },
      { char: '🇳🇬', keywords: 'nigeria flag ng' },
      { char: '🇺🇸', keywords: 'usa america flag us' },
      { char: '🇬🇧', keywords: 'uk britain flag gb' },
      { char: '🇨🇦', keywords: 'canada flag ca' },
      { char: '🇬🇭', keywords: 'ghana flag gh' },
      { char: '🇰🇪', keywords: 'kenya flag ke' },
      { char: '🇿🇦', keywords: 'south africa flag za' },
    ],
  },
];

interface EmojiPickerProps {
  visible: boolean;
  onSelect: (emoji: string) => void;
  onBackspace?: () => void;
  onClose?: () => void;
}

export function EmojiPicker({ visible, onSelect, onBackspace, onClose }: EmojiPickerProps) {
  const { isDark, colors } = useAppTheme();
  const [activeCategory, setActiveCategory] = useState<string>('smileys');
  const [searchQuery, setSearchQuery] = useState('');
  const [recentEmojis, setRecentEmojis] = useState<string[]>([]);

  useEffect(() => {
    AsyncStorage.getItem(RECENT_EMOJIS_KEY)
      .then((raw) => {
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setRecentEmojis(parsed);
        }
      })
      .catch(() => {});
  }, []);

  const handlePick = (emoji: string) => {
    onSelect(emoji);
    setRecentEmojis((prev) => {
      const updated = [emoji, ...prev.filter((e) => e !== emoji)].slice(0, 24);
      AsyncStorage.setItem(RECENT_EMOJIS_KEY, JSON.stringify(updated)).catch(() => {});
      return updated;
    });
  };

  const displayedEmojis = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const results: string[] = [];
      for (const cat of EMOJI_CATEGORIES) {
        for (const item of cat.emojis) {
          if (item.keywords.includes(q) || item.char === q) {
            results.push(item.char);
          }
        }
      }
      return results;
    }

    if (activeCategory === 'recent') {
      return recentEmojis;
    }

    const cat = EMOJI_CATEGORIES.find((c) => c.id === activeCategory);
    return cat ? cat.emojis.map((e) => e.char) : [];
  }, [activeCategory, searchQuery, recentEmojis]);

  if (!visible) return null;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.card,
          borderTopColor: colors.cardBorder,
        },
      ]}>
      {/* Search + Backspace/Close row */}
      <View style={styles.topRow}>
        <View style={[styles.searchBox, { backgroundColor: colors.inputBg }]}>
          <Ionicons name="search-outline" size={16} color={colors.textSecondary} />
          <TextInput
            style={[styles.searchInput, { color: colors.text }]}
            placeholder="Search emojis..."
            placeholderTextColor={colors.textSecondary}
            value={searchQuery}
            onChangeText={setSearchQuery}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {searchQuery.length > 0 && (
            <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
              <Ionicons name="close-circle" size={16} color={colors.textSecondary} />
            </Pressable>
          )}
        </View>

        {onBackspace && (
          <Pressable
            style={[styles.utilBtn, { backgroundColor: colors.inputBg }]}
            onPress={onBackspace}
            accessibilityLabel="Backspace">
            <Ionicons name="backspace-outline" size={19} color={colors.text} />
          </Pressable>
        )}

        {onClose && (
          <Pressable
            style={[styles.utilBtn, { backgroundColor: colors.inputBg }]}
            onPress={onClose}
            accessibilityLabel="Close emoji picker">
            <Ionicons name="chevron-down" size={19} color={colors.text} />
          </Pressable>
        )}
      </View>

      {/* Category Tabs */}
      {!searchQuery.trim() && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsRow}>
          <Pressable
            style={[
              styles.tabBtn,
              activeCategory === 'recent' && {
                backgroundColor: isDark ? 'rgba(99, 102, 241, 0.2)' : '#EEF2FF',
              },
            ]}
            onPress={() => setActiveCategory('recent')}
            accessibilityLabel="Recent emojis">
            <Ionicons
              name="time-outline"
              size={18}
              color={activeCategory === 'recent' ? '#6366F1' : colors.textSecondary}
            />
          </Pressable>

          {EMOJI_CATEGORIES.map((cat) => {
            const active = activeCategory === cat.id;
            return (
              <Pressable
                key={cat.id}
                style={[
                  styles.tabBtn,
                  active && {
                    backgroundColor: isDark ? 'rgba(99, 102, 241, 0.2)' : '#EEF2FF',
                  },
                ]}
                onPress={() => setActiveCategory(cat.id)}
                accessibilityLabel={cat.label}>
                <Ionicons
                  name={cat.icon}
                  size={18}
                  color={active ? '#6366F1' : colors.textSecondary}
                />
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {/* Emoji Grid */}
      <ScrollView
        style={styles.gridScroll}
        contentContainerStyle={styles.gridContent}
        keyboardShouldPersistTaps="always"
        showsVerticalScrollIndicator={false}>
        {displayedEmojis.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
              {activeCategory === 'recent'
                ? 'No recent emojis yet — pick one from another tab!'
                : 'No matching emojis found.'}
            </Text>
          </View>
        ) : (
          <View style={styles.gridWrap}>
            {displayedEmojis.map((emoji, idx) => (
              <Pressable
                key={`${emoji}-${idx}`}
                style={({ pressed }) => [
                  styles.emojiCell,
                  pressed && {
                    backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(15,23,42,0.06)',
                    transform: [{ scale: 1.15 }],
                  },
                ]}
                onPress={() => handlePick(emoji)}>
                <Text style={styles.emojiChar}>{emoji}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    height: 270,
    borderTopWidth: StyleSheet.hairlineWidth,
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 6,
    gap: 8,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 36,
    borderRadius: 18,
    paddingHorizontal: 12,
    gap: 6,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    paddingVertical: 0,
  },
  utilBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({ web: { cursor: 'pointer' } }),
  },
  tabsRow: {
    paddingHorizontal: 10,
    paddingBottom: 6,
    gap: 6,
    alignItems: 'center',
  },
  tabBtn: {
    width: 36,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({ web: { cursor: 'pointer' } }),
  },
  gridScroll: {
    flex: 1,
  },
  gridContent: {
    paddingHorizontal: 8,
    paddingBottom: 14,
  },
  gridWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  emojiCell: {
    width: '12.5%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    ...Platform.select({ web: { cursor: 'pointer' } }),
  },
  emojiChar: {
    fontSize: 25,
  },
  emptyBox: {
    paddingVertical: 40,
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  emptyText: {
    fontSize: 13,
    textAlign: 'center',
  },
});
