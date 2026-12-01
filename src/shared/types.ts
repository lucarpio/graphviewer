export type GraphQLOperationType = 'query' | 'mutation' | 'subscription' | 'unknown';

export interface GraphQLOperationEntry {
  id: string;
  tabId: number;
  timestamp: number;
  url: string;
  method: string;
  requestHeaders: Record<string, string>;
  operationName: string;
  operationType: GraphQLOperationType;
  query: string;
  variables: unknown;
  extensions?: unknown;
  requestPayload?: unknown;
  isPersistedQuery: boolean;
  isBatched: boolean;
  batchIndex?: number;
  batchSize?: number;
  status: number;
  statusText: string;
  durationMs: number;
  responseSizeBytes: number;
  responseBody: unknown;
  responseRawText?: string;
  hasGraphQLErrors: boolean;
  graphQLErrors?: Array<{ message?: string; [key: string]: unknown }>;
  networkError?: string;
}

export type CapturedOperationPayload = Omit<GraphQLOperationEntry, 'tabId'>;

export type ThemePreference = 'auto' | 'light' | 'dark';

export const WINDOW_MESSAGE_SOURCE = 'GRAPHVIEWER_EXT_V1';

export interface WindowCapturedMessage {
  source: typeof WINDOW_MESSAGE_SOURCE;
  type: 'GQL_CAPTURED';
  entries: CapturedOperationPayload[];
}

export type RuntimeMessage =
  | {
      type: 'GQL_CAPTURED';
      entries: CapturedOperationPayload[];
    }
  | {
      type: 'GQL_NEW_ENTRIES';
      tabId: number;
      entries: GraphQLOperationEntry[];
    }
  | {
      type: 'GQL_TAB_CLEARED';
      tabId: number;
    }
  | {
      type: 'GET_TAB_ENTRIES';
      tabId: number;
    }
  | {
      type: 'CLEAR_TAB_ENTRIES';
      tabId: number;
    }
  | {
      type: 'SET_PRESERVE_LOG';
      preserveLog: boolean;
    }
  | {
      type: 'GET_PRESERVE_LOG';
    };
