export type MessageType =
  | "fetchSessionData"
  | "sessionData"
  | "addBookmark"
  | "bookmarkAdded"
  | "deleteBookmark"
  | "bookmarkDeleted"
  | "runOptimization"
  | "optimizationResult"
  | "openFile"
  | "liveUpdate"
  | "liveBacklog"
  | "apiError";

export interface BaseMessage {
  type: MessageType;
}

export interface FetchSessionDataMessage extends BaseMessage {
  type: "fetchSessionData";
  sessionId: string;
}

export interface SessionDataMessage extends BaseMessage {
  type: "sessionData";
  sessionId: string;
  summary: any;
  files: any[];
  events: any[];
  bookmarks: any[];
  wasteFindings: any[];
}

export interface AddBookmarkMessage extends BaseMessage {
  type: "addBookmark";
  sessionId: string;
  eventId: string;
  note: string;
}

export interface BookmarkAddedMessage extends BaseMessage {
  type: "bookmarkAdded";
  bookmark: any;
}

export interface DeleteBookmarkMessage extends BaseMessage {
  type: "deleteBookmark";
  bookmarkId: string;
}

export interface BookmarkDeletedMessage extends BaseMessage {
  type: "bookmarkDeleted";
  bookmarkId: string;
}

export interface RunOptimizationMessage extends BaseMessage {
  type: "runOptimization";
  sessionId: string;
  budget: number;
  compressWithLlm: boolean;
  confirm: boolean;
}

export interface OptimizationResultMessage extends BaseMessage {
  type: "optimizationResult";
  plan: any;
}

export interface OpenFileMessage extends BaseMessage {
  type: "openFile";
  filePath: string;
  line?: number;
}

export interface LiveUpdateMessage extends BaseMessage {
  type: "liveUpdate";
  sessionId: string;
  event: any; // broadcast type
}

export interface LiveBacklogMessage extends BaseMessage {
  type: "liveBacklog";
  sessionId: string;
  events: any[];
  fileRelevance: any[];
}

export interface ApiErrorMessage extends BaseMessage {
  type: "apiError";
  action: string;
  error: string;
}

export type WebviewMessage =
  | FetchSessionDataMessage
  | AddBookmarkMessage
  | DeleteBookmarkMessage
  | RunOptimizationMessage
  | OpenFileMessage;

export type ExtensionMessage =
  | SessionDataMessage
  | BookmarkAddedMessage
  | BookmarkDeletedMessage
  | OptimizationResultMessage
  | LiveUpdateMessage;
