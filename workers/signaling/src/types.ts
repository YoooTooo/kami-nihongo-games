import type { SignalingRoom } from "./room.js";
import type { ShareCardStore } from "./share-card.js";

export interface Env {
  ROOMS: DurableObjectNamespace<SignalingRoom>;
  SHARE_CARDS: DurableObjectNamespace<ShareCardStore>;
  ALLOWED_ORIGINS: string;
}

export interface ParticipantRecord {
  id: string;
  role: "host" | "guest";
  token: string;
}

export interface SocketAttachment {
  participantId: string;
  role: "host" | "guest";
  authenticated: true;
}
