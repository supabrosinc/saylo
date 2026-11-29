export type CallMediaType = 'audio' | 'video';

export interface JoinCallOptions {
  appId: string;
  channel: string;
  token: string | null;
  uid: number;
  isVideo?: boolean;
}

export type JoinVoiceOptions = JoinCallOptions;

export interface AgoraEngineCallbacks {
  onRemoteJoined?: (uid: string | number) => void;
  onRemoteLeft?: (uid: string | number) => void;
  onConnectionStateChange?: (state: string) => void;
  onRemoteVideoPublished?: (user: any) => void;
  onRemoteVideoUnpublished?: (user: any) => void;
}
