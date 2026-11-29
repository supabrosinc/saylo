import AsyncStorage from '@react-native-async-storage/async-storage';
import { StoryData } from '@/components/story-viewer-modal';

const SAVED_STORIES_STORAGE_KEY = '@saylo_saved_stories_v2';

export interface SavedStory {
  id: string;
  storyId: string;
  userId?: string;
  name: string;
  avatarUrl?: string;
  avatarInitial?: string;
  bgColor: string;
  quote?: string;
  mediaUri?: string;
  mediaType?: 'image' | 'video' | 'gradient';
  gradientColors?: [string, string];
  savedAt: string;
  createdAt?: string;
}

type SavedStoriesListener = (stories: SavedStory[]) => void;
const listeners = new Set<SavedStoriesListener>();

export async function getSavedStories(): Promise<SavedStory[]> {
  try {
    const raw = await AsyncStorage.getItem(SAVED_STORIES_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Filter out any legacy demo seeds if they were previously stored in AsyncStorage
    const realStoriesOnly = parsed.filter(
      (s: SavedStory) =>
        !s.id?.startsWith('saved-highlight-') &&
        !s.storyId?.startsWith('highlight-') &&
        !s.id?.startsWith('sample-') &&
        !s.storyId?.startsWith('sample-')
    );
    if (realStoriesOnly.length !== parsed.length) {
      await AsyncStorage.setItem(SAVED_STORIES_STORAGE_KEY, JSON.stringify(realStoriesOnly));
    }
    return realStoriesOnly;
  } catch (err) {
    console.warn('Error reading saved stories:', err);
    return [];
  }
}

export async function saveStory(story: StoryData): Promise<SavedStory[]> {
  try {
    const current = await getSavedStories();
    if (current.some((s) => s.storyId === story.id)) {
      return current;
    }

    const newSaved: SavedStory = {
      id: `saved-${story.id}-${Date.now()}`,
      storyId: story.id,
      userId: story.userId,
      name: story.name,
      avatarUrl: story.avatarUrl,
      avatarInitial: story.avatarInitial,
      bgColor: story.bgColor,
      quote: story.quote,
      mediaUri: story.mediaUri,
      mediaType: story.mediaType,
      gradientColors: story.gradientColors,
      savedAt: new Date().toISOString(),
      createdAt: story.createdAt || 'Just now',
    };

    const updated = [newSaved, ...current];
    await AsyncStorage.setItem(SAVED_STORIES_STORAGE_KEY, JSON.stringify(updated));
    listeners.forEach((l) => l(updated));
    return updated;
  } catch (err) {
    console.warn('Error saving story:', err);
    return [];
  }
}

export async function removeSavedStory(storyId: string): Promise<SavedStory[]> {
  try {
    const current = await getSavedStories();
    const updated = current.filter((s) => s.storyId !== storyId && s.id !== storyId);
    await AsyncStorage.setItem(SAVED_STORIES_STORAGE_KEY, JSON.stringify(updated));
    listeners.forEach((l) => l(updated));
    return updated;
  } catch (err) {
    console.warn('Error removing saved story:', err);
    return [];
  }
}

export async function isStorySaved(storyId: string): Promise<boolean> {
  try {
    const current = await getSavedStories();
    return current.some((s) => s.storyId === storyId || s.id === storyId);
  } catch {
    return false;
  }
}

export function subscribeToSavedStories(listener: SavedStoriesListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
