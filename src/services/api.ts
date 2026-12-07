import {
  UserProfile,
  Publication,
  PublicationDecision,
  PublicationPage,
  Conversation,
  ForumTopic,
  ForumReply,
  BlogArticle,
  AcademicEvent,
  NotificationItem,
  ReportItem,
  AuditLogItem,
  AISettingsView,
  StorageSettingsView,
  SuggestedPublication,
  AccountType,
  AssistantModelChoice,
} from '../types/galileo';

import { AUTH_TOKEN_STORAGE_KEY, purgeOfflineDocuments } from './offlineDocuments';

function readStoredAuthToken(): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage access errors
  }
  return null;
}

let currentAuthToken: string | null = readStoredAuthToken();

export function setApiAuthToken(token: string | null) {
  if (!token || currentAuthToken !== token) purgeOfflineDocuments();
  currentAuthToken = token;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (token) {
        window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
      } else {
        window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
      }
    }
  } catch {
    // ignore storage access errors
  }
}

export function getApiAuthToken(): string | null {
  return currentAuthToken;
}

async function requestJson<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (currentAuthToken) {
    headers.set('Authorization', `Bearer ${currentAuthToken}`);
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  if (!res.ok) {
    let errPayload: { message?: string; code?: string } = {};
    try {
      errPayload = await res.json();
    } catch {
      // ignore
    }
    throw new Error(errPayload.message || `Erreur serveur (${res.status})`);
  }

  return res.json() as Promise<T>;
}

export const api = {
  getPublicConfig() {
    return requestJson<{ demoMode: boolean; aiProvider: string; aiModel: string }>('/api/v1/config');
  },

  // Auth & Profile
  demoSwitch(demoUserId: string) {
    return requestJson<{ token: string | null; user: UserProfile | null }>('/api/v1/auth/demo-switch', {
      method: 'POST',
      body: JSON.stringify({ demoUserId }),
    });
  },
  login(email: string, password: string) {
    return requestJson<{ token: string; user: UserProfile }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },
  register(payload: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    institution?: string;
    faculty?: string;
    accountType?: AccountType;
    matricule?: string;
  }) {
    return requestJson<{ token: string; user: UserProfile }>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  getMe() {
    return requestJson<{ user: UserProfile | null }>('/api/v1/users/me');
  },
  updateProfile(payload: {
    firstName?: string;
    lastName?: string;
    institution?: string;
    faculty?: string;
  }) {
    return requestJson<{ user: UserProfile }>('/api/v1/users/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  switchSubscription(planCode: 'STANDARD' | 'PREMIUM') {
    return requestJson<{ user: UserProfile }>('/api/v1/users/me/subscription', {
      method: 'POST',
      body: JSON.stringify({ planCode }),
    });
  },

  // Publications & PDF Extraction
  listPublications(params: {
    q?: string;
    workType?: string;
    faculty?: string;
    department?: string;
    year?: string;
    domain?: string;
    sort?: string;
    limit?: number;
    page?: number;
  } = {}) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) qs.set(k, String(v));
    });
    return requestJson<{ items: Publication[]; total: number; limit?: number; page?: number; pages?: number }>(`/api/v1/publications?${qs.toString()}`);
  },
  getPublication(id: string) {
    return requestJson<{
      publication: Publication;
      pages: PublicationPage[];
      file: { id: string; original_filename: string; size_bytes: number } | null;
    }>(`/api/v1/publications/${id}`);
  },
  getPdfFileUrl(publicationId: string, download = false) {
    const params = new URLSearchParams();
    if (download) params.set('download', '1');
    if (currentAuthToken) params.set('token', currentAuthToken);
    return `/api/v1/publications/${publicationId}/file?${params.toString()}`;
  },
  extractPdfPreview(file: File) {
    const form = new FormData();
    form.append('file', file);
    return requestJson<{
      filename: string;
      sizeBytes: number;
      extractedMetadata: {
        title: string | null;
        workType: string | null;
        authorName: string | null;
        promoterName: string | null;
        faculty: string | null;
        department: string | null;
        academicYear: string | null;
        domain: string | null;
        abstract: string | null;
      };
      summaryProposedByAi?: boolean;
      pageCount: number;
      probablyScanned: boolean;
      extractionMethod: string;
    }>('/api/v1/publications/extract-preview', {
      method: 'POST',
      body: form,
    });
  },
  submitPublication(formData: FormData) {
    return requestJson<{ publication: Publication; pagesExtracted: number }>('/api/v1/publications', {
      method: 'POST',
      body: formData,
    });
  },

  resubmitPublication(id: string, file: File) {
    const form = new FormData();
    form.append('file', file);
    return requestJson<{ publication: Publication; pagesExtracted: number }>(`/api/v1/publications/${encodeURIComponent(id)}/resubmit`, { method: 'POST', body: form });
  },
  getPublicationDecisions(id: string) {
    return requestJson<{ items: PublicationDecision[] }>(`/api/v1/publications/${encodeURIComponent(id)}/decisions`);
  },
  getMySubmissions() {
    return requestJson<{ items: Publication[] }>('/api/v1/me/submissions');
  },

  // Dashboard, Favorites, History & Notifications
  getDashboard() {
    return requestJson<{
      metrics: {
        favoritesCount: number;
        submissionsCount: number;
        discussionsCount: number;
        historyCount: number;
        conversationsCount: number;
      };
      notifications: NotificationItem[];
      submissions: Publication[];
      recentFavorites: Publication[];
    }>('/api/v1/me/dashboard');
  },
  getFavorites() {
    return requestJson<{ items: Publication[] }>('/api/v1/me/favorites');
  },
  addFavorite(publicationId: string) {
    return requestJson<{ status: string }>(`/api/v1/me/favorites/${publicationId}`, { method: 'POST' });
  },
  removeFavorite(publicationId: string) {
    return requestJson<{ status: string }>(`/api/v1/me/favorites/${publicationId}`, { method: 'DELETE' });
  },
  getReadingHistory() {
    return requestJson<{ items: Publication[] }>('/api/v1/me/reading-history');
  },
  recordReadingProgress(publicationId: string, lastPage: number) {
    return requestJson<{ ok: boolean }>('/api/v1/me/reading-history', {
      method: 'POST',
      body: JSON.stringify({ publicationId, lastPage }),
    });
  },
  markAllNotificationsRead() {
    return requestJson<{ ok: boolean }>('/api/v1/me/notifications/read-all', { method: 'POST' });
  },

  // Native AI Assistant & Conversations
  getAssistantRecommendations() {
    return requestJson<{ items: SuggestedPublication[]; userDomain: string }>(
      '/api/v1/assistant/recommendations'
    );
  },
  listConversations() {
    return requestJson<{ items: Conversation[] }>('/api/v1/conversations');
  },
  createConversation(payload: { title?: string; publicationIds?: string[] }) {
    return requestJson<{ conversation: Conversation }>('/api/v1/conversations', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  getConversation(id: string) {
    return requestJson<{ conversation: Conversation }>(`/api/v1/conversations/${id}`);
  },
  renameConversation(id: string, title: string) {
    return requestJson<{ conversation: Conversation }>(`/api/v1/conversations/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    });
  },
  deleteConversation(id: string) {
    return requestJson<{ ok: boolean }>(`/api/v1/conversations/${id}`, { method: 'DELETE' });
  },
  attachPublications(conversationId: string, publicationIds: string[]) {
    return requestJson<{ conversation: Conversation }>(
      `/api/v1/conversations/${conversationId}/publications`,
      {
        method: 'POST',
        body: JSON.stringify({ publicationIds }),
      }
    );
  },
  detachPublication(conversationId: string, publicationId: string) {
    return requestJson<{ conversation: Conversation }>(
      `/api/v1/conversations/${conversationId}/publications/${publicationId}`,
      { method: 'DELETE' }
    );
  },
  sendMessage(
    conversationId: string,
    content: string,
    studyTool?: 'COMPARATIVE_SYNTHESIS' | 'LITERATURE_REVIEW' | 'DEFENSE_PREP',
    modelChoice?: AssistantModelChoice
  ) {
    return requestJson<{
      conversation: Conversation;
      suggestedPublications?: SuggestedPublication[];
      providerUsed: string;
      modelUsed: string;
      aiMessagesUsedToday?: number;
      dailyAiMessages?: number;
    }>(`/api/v1/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content, studyTool, modelChoice }),
    });
  },

  // Community Forum, Blog & Events
  listTopics(params: { q?: string; category?: string } = {}) {
    const qs = new URLSearchParams();
    if (params.q) qs.set('q', params.q);
    if (params.category) qs.set('category', params.category);
    return requestJson<{ items: ForumTopic[] }>(`/api/v1/forum/topics?${qs.toString()}`);
  },
  getTopic(id: string) {
    return requestJson<{ topic: ForumTopic; replies: ForumReply[] }>(`/api/v1/forum/topics/${id}`);
  },
  createTopic(payload: { title: string; category: string; content: string }) {
    return requestJson<{ topic: ForumTopic }>('/api/v1/forum/topics', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  replyToTopic(topicId: string, content: string) {
    return requestJson<{ replies: ForumReply[] }>(`/api/v1/forum/topics/${topicId}/replies`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    });
  },
  likeTopic(topicId: string) {
    return requestJson<{ topic: ForumTopic }>(`/api/v1/forum/topics/${topicId}/like`, {
      method: 'POST',
    });
  },
  reportContent(payload: {
    resourceType: string;
    resourceId: string;
    targetTitle: string;
    reason: string;
  }) {
    return requestJson<{ ok: boolean; reportId: string }>('/api/v1/reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  listArticles() {
    return requestJson<{ items: BlogArticle[] }>('/api/v1/articles');
  },
  listEvents() {
    return requestJson<{ items: AcademicEvent[] }>('/api/v1/events');
  },
  registerForEvent(eventId: string) {
    return requestJson<{ ok: boolean; eventId: string }>(`/api/v1/events/${eventId}/register`, {
      method: 'POST',
    });
  },
  listCategories() {
    return requestJson<{
      items: Array<{ id: string; kind: string; name: string; parent_name: string | null }>;
    }>('/api/v1/categories');
  },

  // Moderation & Admin
  getAdminOverview() {
    return requestJson<{
      metrics: {
        pendingPublicationsCount: number;
        publishedCount: number;
        pendingReportsCount: number;
        usersCount: number;
      };
    }>('/api/v1/admin/overview');
  },
  listAdminPublications() {
    return requestJson<{ items: Publication[] }>('/api/v1/admin/publications/pending');
  },
  updatePublicationMetadata(
    id: string,
    payload: {
      title?: string;
      workType?: string;
      authorName?: string | null;
      promoterName?: string | null;
      faculty?: string | null;
      department?: string | null;
      academicYear?: string | null;
      domain?: string | null;
      abstract?: string | null;
    }
  ) {
    return requestJson<{ publication: Publication }>(`/api/v1/admin/publications/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  approvePublication(id: string) {
    return requestJson<{ publication: Publication }>(`/api/v1/admin/publications/${id}/approve`, {
      method: 'POST',
    });
  },
  rejectPublication(id: string, reason: string) {
    return requestJson<{ publication: Publication }>(`/api/v1/admin/publications/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },
  requestPublicationCorrections(id: string, reason: string) {
    return requestJson<{ publication: Publication }>(`/api/v1/admin/publications/${encodeURIComponent(id)}/request-corrections`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },
  listReports() {
    return requestJson<{ items: ReportItem[] }>('/api/v1/admin/reports');
  },
  resolveReport(id: string, status: 'RESOLVED' | 'DISMISSED', decisionNote: string) {
    return requestJson<{ items: ReportItem[] }>(`/api/v1/admin/reports/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ status, decisionNote }),
    });
  },
  listUsers() {
    return requestJson<{
      items: Array<{
        id: string;
        email: string;
        first_name: string;
        last_name: string;
        institution: string | null;
        faculty: string | null;
        matricule: string | null;
        status: string;
        plan_code: 'STANDARD' | 'PREMIUM';
        max_attached_docs: number;
        roles: string[];
      }>;
    }>('/api/v1/admin/users');
  },
  updateUserRoleOrPlan(userId: string, payload: { roleCode?: string; planCode?: string }) {
    return requestJson<{ user: UserProfile }>(`/api/v1/admin/users/${userId}/roles`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  updateUserMatricule(userId: string, matricule: string | null) {
    return requestJson<{ user: UserProfile }>(`/api/v1/admin/users/${userId}/matricule`, {
      method: 'PATCH',
      body: JSON.stringify({ matricule }),
    });
  },
  activateUser(userId: string) {
    return requestJson<{ user: UserProfile }>(`/api/v1/admin/users/${userId}/activate`, {
      method: 'POST',
    });
  },
  resetUserPassword(userId: string, password: string) {
    return requestJson<{ ok: boolean; userId: string }>(`/api/v1/admin/users/${userId}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },
  createCategory(payload: { kind: string; name: string; parentName?: string }) {
    return requestJson<{
      items: Array<{ id: string; kind: string; name: string; parent_name: string | null }>;
    }>('/api/v1/admin/categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  deleteCategory(id: string) {
    return requestJson<{
      items: Array<{ id: string; kind: string; name: string; parent_name: string | null }>;
    }>(`/api/v1/admin/categories/${id}`, { method: 'DELETE' });
  },
  getAISettings() {
    return requestJson<AISettingsView>('/api/v1/admin/ai-settings');
  },
  updateAISettings(payload: {
    provider: 'OPENAI' | 'ANTHROPIC' | 'CUSTOM';
    model: string;
    baseUrl?: string;
    timeoutSeconds?: number;
  }) {
    return requestJson<AISettingsView>('/api/v1/admin/ai-settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },
  testAISettings() {
    return requestJson<{
      ok: boolean;
      message: string;
      latencyMs: number;
      provider: string;
      model: string;
    }>('/api/v1/admin/ai-settings/test', { method: 'POST' });
  },
  getStorageSettings() {
    return requestJson<StorageSettingsView>('/api/v1/admin/storage-settings');
  },
  updateStorageSettings(payload: {
    provider: 'CLOUDFLARE_R2' | 'LOCAL';
    bucketName: string;
    publicDomain?: string;
  }) {
    return requestJson<StorageSettingsView>('/api/v1/admin/storage-settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },
  testStorageSettings() {
    return requestJson<{
      ok: boolean;
      provider: string;
      message: string;
      latencyMs: number;
    }>('/api/v1/admin/storage-settings/test', { method: 'POST' });
  },
  listAuditLogs() {
    return requestJson<{ items: AuditLogItem[] }>('/api/v1/admin/audit-logs');
  },

  // Deepgram Voice (TTS & Flux STT temporary token)
  async voiceSpeak(text: string, model: VoiceTtsModel = 'aura-2-agathe-fr'): Promise<Blob> {
    const headers = new Headers({ 'Content-Type': 'application/json' });
    if (currentAuthToken) {
      headers.set('Authorization', `Bearer ${currentAuthToken}`);
    }
    const res = await fetch('/api/v1/voice/speak', {
      method: 'POST',
      headers,
      body: JSON.stringify({ text, model }),
    });
    if (!res.ok) {
      let errPayload: { message?: string } = {};
      try {
        errPayload = await res.json();
      } catch {
        // ignore
      }
      throw new Error(errPayload.message || `Erreur vocale (${res.status})`);
    }
    return res.blob();
  },
  voiceToken() {
    return requestJson<{
      accessToken: string;
      expiresIn: number;
      wsUrl: string;
      model: string;
      language: string;
    }>('/api/v1/voice/token', { method: 'POST' });
  },
};

export type VoiceTtsModel = 'aura-2-agathe-fr' | 'flux-camille-fr';

