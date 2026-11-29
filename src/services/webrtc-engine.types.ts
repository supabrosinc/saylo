export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface WebRtcSessionDescription {
  type: 'offer' | 'answer';
  sdp: string;
}

export interface WebRtcIceCandidate {
  candidate: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
}

export interface StartPeerOptions {
  isVideo: boolean;
  iceServers: IceServerConfig[];
}

export interface WebRtcEngineCallbacks {
  onLocalStream?: (stream: any) => void;
  onRemoteStream?: (stream: any) => void;
  onIceCandidate?: (candidate: WebRtcIceCandidate) => void;
  onConnectionStateChange?: (state: string) => void;
  onDisconnected?: () => void;
}
